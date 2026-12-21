/** Daily.co / Cal.com Video portal — MutationObserver for `div.volume` and `div.activeBorder`. */

import { observedAt } from "../../time";
import { parseScaleY, type VolumeSample } from "./detector";

export type DailyMeterWatch = {
  stop: () => void;
  meterCount: () => number;
  hasVolumeMeters: () => boolean;
  lastChangeAt: () => number | null;
};

const VOLUME_SELECTOR = "div.tile[id] div.mic div.volume";

export function watchDailyMeters(
  doc: Document,
  onVolume: (sample: VolumeSample) => void,
  onActiveBorders: (ids: Set<string>) => void,
  onStructure: () => void,
): DailyMeterWatch {
  let lastChange: number | null = null;

  const readVolumeElement = (element: Element) => {
    const tile = element.closest("div.tile[id]");
    const participantId = tile?.getAttribute("id")?.trim();
    if (!participantId) return;
    const styleTransform =
      (element as HTMLElement).style?.transform || element.getAttribute("style") || "";
    const level = parseScaleY(styleTransform);
    if (level == null) return;
    const at = observedAt();
    lastChange = at;
    onVolume({ participantId, level, at });
  };

  const scanActiveBorders = () => {
    const active = new Set<string>();
    doc.querySelectorAll("div.tile[id] div.activeBorder").forEach((border) => {
      const id = border.closest("div.tile[id]")?.getAttribute("id")?.trim();
      if (id) active.add(id);
    });
    onActiveBorders(active);
  };

  const scanVolumes = () => {
    doc.querySelectorAll(VOLUME_SELECTOR).forEach((element) => {
      if (element instanceof Element) readVolumeElement(element);
    });
  };

  const styleObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      const target = mutation.target;
      if (!(target instanceof Element)) continue;
      if (target.classList.contains("volume") && target.closest("div.tile[id]")) {
        readVolumeElement(target);
      }
    }
  });

  const structureObserver = new MutationObserver(() => {
    scanActiveBorders();
    scanVolumes();
    onStructure();
  });

  if (doc.body) {
    styleObserver.observe(doc.body, {
      attributes: true,
      attributeFilter: ["style"],
      subtree: true,
    });
    structureObserver.observe(doc.body, { childList: true, subtree: true });
  }

  scanActiveBorders();
  scanVolumes();

  return {
    stop() {
      styleObserver.disconnect();
      structureObserver.disconnect();
    },
    meterCount() {
      const volumes = doc.querySelectorAll(VOLUME_SELECTOR).length;
      if (volumes > 0) return volumes;
      return doc.querySelectorAll("div.tile[id] div.activeBorder").length;
    },
    hasVolumeMeters: () => doc.querySelectorAll(VOLUME_SELECTOR).length > 0,
    lastChangeAt: () => lastChange,
  };
}
