/** Amie for meetings — service worker, one WebSocket to Amie `meet_bridge`. */

import { detectBrowser } from "./browser";
import {
  PORT_NAME,
  PROTOCOL_VERSION,
  parseServerMessage,
  type ClientMessage,
  type ContentEvent,
  type PortalId,
  type SelectorOverride,
} from "./protocol";
import {
  activePortals,
  applyContentEvent,
  createPendingQueue,
  emptyTab,
  frameStorageKey,
  hasInCallTab,
  remoteSpeakingNames,
  selfSpeakingNames,
  wireTabKey,
  type TabModel,
} from "./sw-state";
import { backoffDelay, nextPort } from "./transport";

/** Brief delay before closing the WebSocket so an outgoing `call: left` frame flushes first. */
const SOCKET_CLOSE_FLUSH_MS = 200;

type PopupStatus = {
  connected: boolean;
  appVersion: string | null;
  recording: boolean;
  inCallTabs: number;
  portals: PortalId[];
  speakingNames: string[];
  selfSpeakingNames: string[];
  lastError: string | null;
  port: number | null;
};

const tabs = new Map<string, { tabKey: string; model: TabModel; port: chrome.runtime.Port }>();
let attachSerial = 0;
const tabAttach = new Map<string, number>();
let instanceIdPromise: Promise<string> | null = null;
let socket: WebSocket | null = null;
let pending: WebSocket | null = null;
let stopSocketTimer: ReturnType<typeof setTimeout> | null = null;
let connecting = false;
let generation = 0;
let connected = false;
let appVersion: string | null = null;
let recording = false;
let lastError: string | null = null;
let lastGood: number | null = null;
let traceEnabled = false;
let latestTrace: unknown = null;

void chrome.storage.local.get("lastPort").then((stored) => {
  if (typeof stored.lastPort === "number") lastGood = stored.lastPort;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME) return;
  const tabId = port.sender?.tab?.id;
  if (tabId == null) {
    port.disconnect();
    return;
  }
  const frameId = port.sender?.frameId ?? 0;
  void attachTab(port, tabId, frameId);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message && typeof message === "object" ? (message as { type?: string }).type : undefined;
  if (type === "popup:status") {
    sendResponse(status());
    return undefined;
  }
  if (type === "popup:trace") {
    traceEnabled = Boolean((message as { enabled?: boolean }).enabled);
    for (const tab of tabs.values()) {
      tab.port.postMessage({ type: "trace", enabled: traceEnabled });
    }
    sendResponse({ ok: true });
    return undefined;
  }
  if (type === "popup:trace-dump") {
    latestTrace = null;
    for (const tab of tabs.values()) tab.port.postMessage({ type: "trace-dump" });
    setTimeout(() => sendResponse(latestTrace), 400);
    return true;
  }
  return undefined;
});

function attachTab(port: chrome.runtime.Port, tabId: number, frameId: number) {
  const storageKey = frameStorageKey(tabId, frameId);
  const queue = createPendingQueue<unknown>();
  let entry: { tabKey: string; model: TabModel; port: chrome.runtime.Port } | null = null;
  let closed = false;
  const attachGen = ++attachSerial;
  tabAttach.set(storageKey, attachGen);

  // Register before any await. Chrome drops port messages that arrive with no listener,
  // and the content script posts call + roster in the same turn as connect().
  port.onMessage.addListener((message) => {
    queue.push(message, handleContentMessage);
  });
  port.onDisconnect.addListener(() => {
    closed = true;
    const current = tabs.get(storageKey);
    if (!current || current.port !== port) return;
    tabs.delete(storageKey);
    if (entry?.model.joined && socket && connected) {
      send({
        type: "call",
        tab: entry.tabKey,
        state: "left",
        meeting_code: entry.model.meetingCode ?? undefined,
        portal: entry.model.portal ?? undefined,
        reason: "closed",
        observed_at: Date.now(),
      });
    }
    if (!hasInCallTab(models())) scheduleStopSocket();
  });

  void (async () => {
    const instanceId = await getInstanceId();
    if (closed || tabAttach.get(storageKey) !== attachGen) return;
    const tabKey = wireTabKey(instanceId, tabId, frameId);
    entry = { tabKey, model: emptyTab(tabKey), port };
    tabs.set(storageKey, entry);
    if (traceEnabled) port.postMessage({ type: "trace", enabled: true });
    queue.open(handleContentMessage);
  })();

  function handleContentMessage(message: unknown) {
    if (!entry || !isContentEvent(message)) return;
    if (message.type === "trace-dump") {
      latestTrace = message.payload;
      return;
    }
    const previous = entry.model;
    entry.model = applyContentEvent(entry.model, message);
    forward(entry.model.tabKey, previous, message);
    ensureSocket();
  }
}

function forward(tabKey: string, previous: TabModel, event: ContentEvent) {
  if (event.type === "trace-dump") return;
  if (event.type === "call") {
    send({
      type: "call",
      tab: tabKey,
      state: event.state,
      meeting_code: event.meeting_code ?? previous.meetingCode ?? undefined,
      portal: event.portal ?? previous.portal ?? undefined,
      reason: event.reason,
      observed_at: event.observed_at,
    });
    if (event.state === "left" && !hasInCallTab(models())) scheduleStopSocket();
    return;
  }
  if (event.type === "roster") {
    send({ type: "roster", tab: tabKey, participants: event.participants });
    return;
  }
  if (event.type === "speakers") {
    send({
      type: "speakers",
      tab: tabKey,
      seq: event.seq,
      observed_at: event.observed_at,
      speaking: event.speaking,
    });
    return;
  }
  if (event.type === "heartbeat") {
    send({
      type: "heartbeat",
      tab: tabKey,
      seq: event.seq,
      observed_at: event.observed_at,
      speaking: event.speaking,
      visibility: event.visibility,
      health: event.health,
      ...(event.mic_muted == null ? {} : { mic_muted: event.mic_muted }),
    });
    return;
  }
  if (event.type === "mic") {
    send({ type: "mic", tab: tabKey, muted: event.muted });
    return;
  }
  send({ type: "health", tab: tabKey, status: event.status, reason: event.reason });
}

function ensureSocket() {
  if (!hasInCallTab(models())) return;
  cancelScheduledStopSocket();
  if (socket || connecting) return;
  const gen = generation;
  connecting = true;
  void connectLoop(gen);
}

async function connectLoop(gen: number) {
  let failures = 0;
  let attempt = 0;
  while (gen === generation && hasInCallTab(models())) {
    const port = nextPort(lastGood, attempt);
    attempt += 1;
    try {
      await openSocket(port, gen);
      failures = 0;
      attempt = 0;
    } catch (error) {
      if (gen !== generation) return;
      connected = false;
      socket = null;
      lastError = error instanceof Error ? error.message : "meet_bridge connection failed";
      await sleep(backoffDelay(failures));
      failures += 1;
    }
  }
  connecting = false;
}

function openSocket(port: number, gen: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    pending = ws;
    let opened = false;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      if (pending === ws) pending = null;
      if (error) reject(error);
      else resolve();
    };
    timer = setTimeout(() => {
      ws.close();
      finish(new Error(`meet_bridge timeout on ${port}`));
    }, 1_500);
    ws.addEventListener("open", () => {
      if (gen !== generation) {
        ws.close();
        finish(new Error("meet_bridge connect cancelled"));
        return;
      }
      opened = true;
      if (timer !== undefined) clearTimeout(timer);
      void sendHello(ws);
    });
    ws.addEventListener("message", (event) => {
      if (gen !== generation) return;
      const welcome = parseServerMessage(String(event.data));
      if (!welcome) return;
      if (welcome.protocol !== PROTOCOL_VERSION) {
        lastError = `Amie meet_bridge speaks protocol ${welcome.protocol}`;
        ws.close();
        return;
      }
      connected = true;
      appVersion = welcome.app_version;
      recording = welcome.recording;
      lastError = null;
      lastGood = port;
      socket = ws;
      void chrome.storage.local.set({ lastPort: port });
      if (welcome.selectors) pushSelectors(welcome.selectors);
      replay(ws);
    });
    ws.addEventListener("error", () => {
      if (!opened) finish(new Error(`meet_bridge refused ws://127.0.0.1:${port}`));
    });
    ws.addEventListener("close", (event) => {
      if (socket === ws) socket = null;
      if (gen === generation) connected = false;
      if (event.reason) lastError = event.reason;
      finish(opened ? undefined : new Error(event.reason || `meet_bridge closed ${port}`));
    });
  });
}

async function sendHello(ws: WebSocket) {
  const hello: ClientMessage = {
    type: "hello",
    protocol: PROTOCOL_VERSION,
    extension_version: chrome.runtime.getManifest().version,
    browser: await detectBrowser(),
    instance_id: await getInstanceId(),
  };
  ws.send(JSON.stringify(hello));
}

function replay(ws: WebSocket) {
  for (const tab of models()) {
    if (!tab.joined) continue;
    ws.send(
      JSON.stringify({
        type: "call",
        tab: tab.tabKey,
        state: "joined",
        meeting_code: tab.meetingCode ?? undefined,
        portal: tab.portal ?? undefined,
        observed_at: tab.observedAt || Date.now(),
      }),
    );
    ws.send(JSON.stringify({ type: "roster", tab: tab.tabKey, participants: tab.participants }));
    ws.send(
      JSON.stringify({
        type: "speakers",
        tab: tab.tabKey,
        seq: tab.seq,
        observed_at: tab.observedAt || Date.now(),
        speaking: tab.speaking,
      }),
    );
    if (tab.micMuted != null) {
      ws.send(JSON.stringify({ type: "mic", tab: tab.tabKey, muted: tab.micMuted }));
    }
  }
}

function pushSelectors(selectors: SelectorOverride) {
  for (const tab of tabs.values()) {
    if (tab.model.portal == null || tab.model.portal === "google_meet") {
      tab.port.postMessage({ type: "selectors", selectors });
    }
  }
}

function send(message: ClientMessage) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(message));
}

function scheduleStopSocket() {
  cancelScheduledStopSocket();
  stopSocketTimer = setTimeout(() => {
    stopSocketTimer = null;
    if (!hasInCallTab(models())) stopSocket();
  }, SOCKET_CLOSE_FLUSH_MS);
}

function cancelScheduledStopSocket() {
  if (stopSocketTimer != null) {
    clearTimeout(stopSocketTimer);
    stopSocketTimer = null;
  }
}

function stopSocket() {
  cancelScheduledStopSocket();
  generation += 1;
  connecting = false;
  connected = false;
  appVersion = null;
  recording = false;
  pending?.close();
  pending = null;
  socket?.close();
  socket = null;
}

function status(): PopupStatus {
  const modelsNow = models();
  return {
    connected,
    appVersion,
    recording,
    inCallTabs: modelsNow.filter((tab) => tab.joined).length,
    portals: activePortals(modelsNow),
    speakingNames: remoteSpeakingNames(modelsNow),
    selfSpeakingNames: selfSpeakingNames(modelsNow),
    lastError,
    port: lastGood,
  };
}

function models(): TabModel[] {
  return [...tabs.values()].map((tab) => tab.model);
}

function isContentEvent(value: unknown): value is ContentEvent {
  if (!value || typeof value !== "object") return false;
  const type = (value as { type?: string }).type;
  return (
    type === "call" ||
    type === "roster" ||
    type === "speakers" ||
    type === "heartbeat" ||
    type === "mic" ||
    type === "health" ||
    type === "trace-dump"
  );
}

async function getInstanceId(): Promise<string> {
  if (!instanceIdPromise) {
    instanceIdPromise = chrome.storage.local.get("instanceId").then(async (stored) => {
      if (typeof stored.instanceId === "string" && stored.instanceId) return stored.instanceId;
      const created = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      await chrome.storage.local.set({ instanceId: created });
      return created;
    });
  }
  return instanceIdPromise;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
