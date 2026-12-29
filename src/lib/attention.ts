const RECOMMENDED_LINE_RE = /^\s*recommended option:\s*\d+\s*$/gim;
const DUPLICATE_QUESTION_PREFIX_RE = /^(question:\s*){2,}/i;

/**
 * Strip machine-parsed protocol trailers (like `Recommended option: N`) from
 * rendered attention context/summary text so they don't duplicate the button
 * recommendation badge.
 */
export function cleanAttentionBody(text: string): string {
  return text
    .replace(RECOMMENDED_LINE_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Collapse doubled `Question: question:` prefixes in displayed attention titles.
 */
export function cleanAttentionTitle(title: string): string {
  return title.replace(DUPLICATE_QUESTION_PREFIX_RE, "Question: ");
}

/**
 * Extract the target item ID from an `attention:<kind>:<id>` or
 * `escalation:<id>` / `escalate:<id>` session key, or null for regular chats.
 */
export function attentionChatItemId(key: string | undefined): string | null {
  if (!key) return null;
  if (key.startsWith("attention:")) {
    const rest = key.slice("attention:".length);
    const sep = rest.indexOf(":");
    return sep >= 0 ? rest.slice(sep + 1) || null : rest || null;
  }
  if (key.startsWith("escalation:")) {
    return key.slice("escalation:".length) || null;
  }
  if (key.startsWith("escalate:")) {
    return key.slice("escalate:".length) || null;
  }
  return null;
}
