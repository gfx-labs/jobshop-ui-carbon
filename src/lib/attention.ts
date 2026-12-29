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
