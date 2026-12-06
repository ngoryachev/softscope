/**
 * Mentions inside the specification text of a view (`GraphView.narrative`).
 *
 * The agent writes prose and names a node of its own reply as `[[slug]]`. Validation
 * rewrites every mention to `[[<final node id>]]` (or to plain text when the node did
 * not survive), so what the UI reads is prose with `[[id]]` links into the node/edge
 * model. Shared by the server (rewriting, the parent text in prompts) and the UI
 * (rendering a mention as a link).
 */

/** `[[target]]`: no brackets and no line break inside, so a stray `[[` cannot swallow a paragraph. */
export const MENTION_RE = /\[\[([^[\]\n]+?)\]\]/g;

export type MentionPart = { type: 'text'; text: string } | { type: 'mention'; target: string };

/** The text split into plain runs and mentions, in order. Empty runs are left out. */
export function splitMentions(text: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of text.matchAll(MENTION_RE)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ type: 'text', text: text.slice(last, at) });
    parts.push({ type: 'mention', target: match[1]!.trim() });
    last = at + match[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
  return parts;
}

/** Every mention replaced by what `replace` returns for its (trimmed) target. */
export function rewriteMentions(text: string, replace: (target: string) => string): string {
  return text.replace(MENTION_RE, (_whole, target: string) => replace(target.trim()));
}

/**
 * The text with every mention turned into plain words: the title `titleOf` knows for
 * the id, or the bare target. Used where the text leaves the linked view — the parent
 * text handed to the agent of the level below reads as prose, not as ids.
 */
export function plainNarrative(text: string, titleOf: (target: string) => string | undefined): string {
  return rewriteMentions(text, (target) => titleOf(target) ?? target);
}

/** A body split into paragraphs on blank lines; whitespace-only paragraphs are dropped. */
export function paragraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
