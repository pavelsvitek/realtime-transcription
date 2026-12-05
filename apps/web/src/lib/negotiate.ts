import Negotiator from "negotiator";

export const HTML = "text/html";
export const MARKDOWN = "text/markdown";
export type Representation = typeof HTML | typeof MARKDOWN;

/**
 * Pick a representation from an Accept header: highest q, then most specific
 * match, then header order (https://acceptmarkdown.com/guides/accept-parsing).
 * No header or a bare wildcard gives HTML. `null` means 406.
 */
export function negotiate(accept: string | null): Representation | null {
  const header = accept?.trim() || "*/*";
  const [best] = new Negotiator({ headers: { accept: header } }).mediaTypes([HTML, MARKDOWN]);
  if (best) return best as Representation;
  return refusesOnlyOtherTypes(header) ? HTML : null;
}

/** "text/markdown;q=0" means "anything but Markdown", so HTML is still fine. */
function refusesOnlyOtherTypes(header: string): boolean {
  return header.split(",").every((entry) => {
    const [type, ...params] = entry.split(";").map((part) => part.trim().toLowerCase());
    const refused = params.some((p) => /^q=0(\.0{0,3})?$/.test(p));
    return refused && !["text/html", "text/*", "*/*"].includes(type);
  });
}
