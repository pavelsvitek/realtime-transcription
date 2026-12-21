/** Amie for meetings — content script entrypoint (resolves matching call portal). */

import { resolvePortal } from "./portals/registry";
import { startPortalRuntime } from "./runtime";

const isTopFrame = window === window.top;
const portal = resolvePortal(window.location, isTopFrame);
if (portal) {
  startPortalRuntime(portal, document, window.location);
}
