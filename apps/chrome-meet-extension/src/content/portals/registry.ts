/** Amie for meetings — registry of supported browser call portals. */

import { dailyPortal } from "./daily";
import { googleMeetPortal } from "./google-meet";
import type { CallPortal } from "./types";

export const PORTALS: readonly CallPortal[] = [googleMeetPortal, dailyPortal];

export function resolvePortal(
  loc: Pick<Location, "hostname" | "pathname" | "search">,
  isTopFrame: boolean,
): CallPortal | null {
  for (const portal of PORTALS) {
    if (portal.matches(loc, isTopFrame)) return portal;
  }
  return null;
}
