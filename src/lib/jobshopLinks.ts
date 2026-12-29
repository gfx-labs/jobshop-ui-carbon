export type JobshopLinkKind = "ticket" | "session" | "room";

export interface ParsedJobshopLink {
  kind: JobshopLinkKind;
  id: string;
  href: string;
}

export interface ResolvedInlineHref {
  href: string;
  external: boolean;
  jobshop?: ParsedJobshopLink;
}

export interface InlineTextPart {
  text: string;
  link?: ResolvedInlineHref;
  code?: boolean;
}

const VALID_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:@-]*$/;
const JOBSHOP_URI = /^jobshop:\/\/(ticket|run|session|room)\/([^/?#\s]+)$/i;

export function parseJobshopHref(raw: string): ParsedJobshopLink | null {
  const match = JOBSHOP_URI.exec(raw.trim());
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  if (!VALID_ID.test(id)) return null;

  const rawKind = match[1].toLowerCase();
  const kind: JobshopLinkKind = rawKind === "run" ? "ticket" : (rawKind as JobshopLinkKind);
  const param = kind === "ticket" ? "ticket" : kind === "room" ? "room" : "session";
  return {
    kind,
    id,
    href: `?${param}=${encodeURIComponent(id)}`,
  };
}

export function resolveInlineHref(raw: string): ResolvedInlineHref | null {
  if (/^jobshop:\/\//i.test(raw.trim())) {
    const parsed = parseJobshopHref(raw);
    if (!parsed) return null;
    return { href: parsed.href, external: false, jobshop: parsed };
  }
  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return { href: raw, external: true };
    }
  } catch {
    // relative or malformed URL
  }
  return null;
}

// Matches:
// 1-3: complete markdown link [label](url "optional title")
// 4:   truncated/clipped markdown link at end of string [label](https://... or [label](jobshop://...
// 5:   bare jobshop:// URI
// 6:   bare http(s):// URL
// 7:   inline backtick code span `code`
const INLINE_TOKEN =
  /\[([^[\]]+)\]\(\s*(?:<([^<>\s]+)>|([^\s()<>]+))\s*(?:"[^"]*"|'[^']*')?\s*\)|\[([^[\]]+)\]\((?:https?|jobshop):\/\/[^\s)]*$|(\bjobshop:\/\/(?:ticket|run|session|room)\/[a-zA-Z0-9%._:@-]+)|(\bhttps?:\/\/[^\s<>()]+)|`([^`\n]+)`/gi;

function unwrapBackticks(label: string): { text: string; code: boolean } {
  const m = /^`([^`\n]+)`$/.exec(label.trim());
  if (m) return { text: m[1], code: true };
  return { text: label, code: false };
}

function stripTrailingPunct(raw: string): { clean: string; trailing: string } {
  let clean = raw;
  let trailing = "";
  while (clean.length > 0 && /[.,;:!?)]$/.test(clean)) {
    // Keep balanced closing parens in URLs like Wikipedia links.
    if (clean.endsWith(")")) {
      const opens = (clean.match(/\(/g) || []).length;
      const closes = (clean.match(/\)/g) || []).length;
      if (opens >= closes) break;
    }
    trailing = clean.slice(-1) + trailing;
    clean = clean.slice(0, -1);
  }
  return { clean, trailing };
}

export function parseInlineLinks(source: string | undefined | null): InlineTextPart[] {
  const text = source || "";
  if (!text) return [];

  const parts: InlineTextPart[] = [];
  let offset = 0;

  const pushPlain = (chunk: string) => {
    if (!chunk) return;
    const prev = parts.at(-1);
    if (prev && !prev.link && !prev.code) prev.text += chunk;
    else parts.push({ text: chunk });
  };

  for (const match of text.matchAll(INLINE_TOKEN)) {
    const index = match.index ?? 0;
    pushPlain(text.slice(offset, index));

    if (match[1] !== undefined) {
      offset = index + match[0].length;
      const dest = match[2] || match[3] || "";
      const { text: label, code } = unwrapBackticks(match[1]);
      const resolved = resolveInlineHref(dest);
      if (!resolved) {
        if (code) parts.push({ text: label, code: true });
        else pushPlain(label);
        continue;
      }
      parts.push({ text: label, link: resolved, code: code || undefined });
    } else if (match[4] !== undefined) {
      // Truncated markdown link at end of clipped title (e.g. "[account#1518](https://...").
      offset = index + match[0].length;
      const { text: label, code } = unwrapBackticks(match[4]);
      if (code) parts.push({ text: label, code: true });
      else pushPlain(label);
      pushPlain("…");
    } else if (match[5] !== undefined) {
      const { clean, trailing } = stripTrailingPunct(match[5]);
      offset = index + match[0].length;
      const resolved = resolveInlineHref(clean);
      if (!resolved) {
        pushPlain(match[0]);
      } else {
        parts.push({ text: resolved.jobshop?.id || clean, link: resolved });
        pushPlain(trailing);
      }
    } else if (match[6] !== undefined) {
      const { clean, trailing } = stripTrailingPunct(match[6]);
      offset = index + match[0].length;
      const resolved = resolveInlineHref(clean);
      if (!resolved) {
        pushPlain(match[0]);
      } else {
        parts.push({ text: clean, link: resolved });
        pushPlain(trailing);
      }
    } else if (match[7] !== undefined) {
      offset = index + match[0].length;
      parts.push({ text: match[7], code: true });
    }
  }

  pushPlain(text.slice(offset));
  return parts;
}

export function plainInlineText(source: string | undefined | null): string {
  const parts = parseInlineLinks(source);
  if (parts.length === 0) return "";
  return parts.map((p) => p.text).join("");
}
