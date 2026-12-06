/**
 * What the user can pick in a view (SPEC §6.3): a node — a section or a mention in the
 * text — or a relation. The basket collects them across levels; the ContextPanel turns
 * it into the structured AI context.
 */

export type SelectableKind = 'node' | 'edge';

export interface SelectableRef {
  kind: SelectableKind;
  id: string;
}

/** The context basket: ids of every selected node and relation, across levels. */
export interface Basket {
  nodeIds: ReadonlySet<string>;
  edgeIds: ReadonlySet<string>;
}

/** Shift, Ctrl or Cmd held: the click toggles the item in the basket instead of inspecting it. */
export const isToggleClick = (event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean =>
  event.shiftKey || event.ctrlKey || event.metaKey;
