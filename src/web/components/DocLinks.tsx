/**
 * The pieces of the specification document that link text to the model: a mention, a
 * basket checkbox, the unverified mark. Shared by `SpecDocument` and `BehaviorText`.
 */
import type { MouseEvent } from 'react';
import type { GraphEdge, GraphNode, GraphView } from '../../shared/graph';
import { isToggleClick, type Basket, type SelectableRef } from '../selection';

/** The DOM id of a node's section, so a mention can be followed to it. */
export const sectionAnchor = (nodeId: string): string => `sz-sec-${nodeId.replace(/[^a-zA-Z0-9_-]+/g, '_')}`;

/** Everything a piece of the document needs to render links and marks. */
export interface DocContext {
  view: GraphView;
  basket: Basket;
  focused: SelectableRef | null;
  onFocus: (item: SelectableRef) => void;
  onToggle: (item: SelectableRef) => void;
  affected: ReadonlySet<string>;
}

export const isFocused = (ctx: DocContext, item: SelectableRef) =>
  ctx.focused?.kind === item.kind && ctx.focused.id === item.id;

export const inBasket = (ctx: DocContext, item: SelectableRef) =>
  (item.kind === 'node' ? ctx.basket.nodeIds : ctx.basket.edgeIds).has(item.id);

/** A click on a link-like element: inspect it, or toggle it with a modifier key. */
export const clickHandler = (ctx: DocContext, item: SelectableRef) => (event: MouseEvent) => {
  event.preventDefault();
  if (isToggleClick(event)) ctx.onToggle(item);
  else ctx.onFocus(item);
};

/** A node named in the text: its title as a link into the model. */
export function Mention({ ctx, node }: { ctx: DocContext; node: GraphNode }) {
  const item: SelectableRef = { kind: 'node', id: node.id };
  const classes = [
    'sz-mention',
    node.boundary ? 'sz-mention-boundary' : '',
    inBasket(ctx, item) ? 'sz-mention-selected' : '',
    isFocused(ctx, item) ? 'sz-mention-focused' : '',
    ctx.affected.has(node.id) ? 'sz-affected-mark' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <a
      href={`#${sectionAnchor(node.id)}`}
      className={classes}
      data-node-id={node.id}
      title={`${node.kind}${node.boundary ? ' · boundary' : ''} — click to inspect, Shift/Ctrl/Cmd+click to add to the context`}
      onClick={clickHandler(ctx, item)}
    >
      {node.title}
    </a>
  );
}

/** The basket checkbox of a node or a relation. */
export function BasketBox({ ctx, item, label }: { ctx: DocContext; item: SelectableRef; label: string }) {
  return (
    <input
      type="checkbox"
      className="sz-basket-box"
      checked={inBasket(ctx, item)}
      aria-label={`Add ${label} to the context`}
      title="Add to the context"
      onChange={() => ctx.onToggle(item)}
    />
  );
}

/** The "unverified" marker of a relation, with the reason: from the model, not from the prose (SPEC §5.4). */
export function UnconfirmedMark({ edge }: { edge: GraphEdge }) {
  if (edge.status !== 'unverified') return null;
  return (
    <>
      <span className="sz-badge sz-badge-warn sz-unconfirmed">unverified</span>
      {edge.reason ? <span className="sz-unconfirmed-reason"> {edge.reason}</span> : null}
    </>
  );
}

