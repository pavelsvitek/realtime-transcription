/** Daily.co / Cal.com Video portal — participant id → display name and self. */

import type { Participant } from "../../../protocol";
import { looksLikeYou, stripYou } from "../google-meet/self";

/**
 * Read participants from Daily Prebuilt tiles (`div.tile[id]`) and, when open, the People
 * sidebar (`div.participant-row`).
 *
 * Important: In Speaker view (`div.speaker`), Daily renders the active remote speaker in TWO
 * `div.tile` nodes with the same `id` (`div.speaker > div.active` and `div.speaker > div.sidebar`).
 * We deduplicate by session UUID `id` so each participant appears once.
 */
export function readDailyRoster(root: ParentNode, previous: Participant[]): Participant[] {
  const known = new Map(previous.map((participant) => [participant.id, participant]));
  const found = new Map<string, Participant>();

  const tiles = root.querySelectorAll("div.tile[id]");
  tiles.forEach((tile) => {
    if (!(tile instanceof Element)) return;
    const id = tile.getAttribute("id")?.trim();
    if (!id) return;
    const rawName = readTileRawName(tile);
    const name = rawName ? stripYou(rawName) : "";
    const isSelf = marksTileSelf(tile, rawName);

    const current = found.get(id) ?? {
      id,
      name: known.get(id)?.name ?? "",
      self: known.get(id)?.self ?? false,
    };
    if (name && !current.name) current.name = name;
    if (isSelf) current.self = true;
    found.set(id, current);
  });

  // Also inspect the People sidebar if open (captures off-screen participants in large calls).
  const rows = root.querySelectorAll("div.participant-row");
  rows.forEach((row) => {
    if (!(row instanceof Element)) return;
    const actionsBtn = row.querySelector('button[id$="-actions-btn"]');
    const btnId = actionsBtn?.getAttribute("id") ?? "";
    const id = btnId.endsWith("-actions-btn") ? btnId.slice(0, -"-actions-btn".length).trim() : "";
    if (!id) return;
    const rawName = row.querySelector("p.robots-display-name")?.textContent?.trim() ?? "";
    const name = rawName ? stripYou(rawName) : "";
    const isSelf = looksLikeYou(rawName);

    const current = found.get(id) ?? {
      id,
      name: known.get(id)?.name ?? "",
      self: known.get(id)?.self ?? false,
    };
    if (name) current.name = name;
    if (isSelf) current.self = true;
    found.set(id, current);
  });

  return [...found.values()];
}

function readTileRawName(tile: Element): string {
  const infoName = tile.querySelector("div.tile-info div.info div.name")?.textContent?.trim();
  if (infoName) return infoName;
  const noVideoName = tile.querySelector("div.content div.noVideo strong")?.textContent?.trim();
  if (noVideoName) return noVideoName;
  return "";
}

function marksTileSelf(tile: Element, rawName: string): boolean {
  if (tile.classList.contains("local")) return true;
  if (tile.querySelector('video[data-local="true"]') != null) return true;
  return looksLikeYou(rawName);
}
