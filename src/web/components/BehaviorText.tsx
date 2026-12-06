/**
 * The behaviour of one entity (L1, SPEC §5.3) as text, built from the view's nodes and
 * edges alone — the agent's prose explains it, but this part does not depend on it:
 *
 *  - flow: the steps as an ordered list from the start, each with where it goes next and
 *    the branch condition when it leaves a decision;
 *  - state machine: a From | Event / condition | To table, initial and final states
 *    marked;
 *  - sequence: the messages numbered in execution order, consecutive messages of one
 *    branch or loop (`group`) under its label, the style (call, async, return) in words.
 *
 * Every transition, message and step link is a relation of the model: it has a basket
 * checkbox, opens in the Inspector on click, and an unverified one carries the mark and
 * the reason (SPEC §5.4).
 */
import { findNode, sequenceOrdered, type GraphEdge, type GraphNode, type GraphView } from '../../shared/graph';
import type { SelectableRef } from '../selection';
import { BasketBox, clickHandler, inBasket, isFocused, Mention, UnconfirmedMark, type DocContext } from './DocLinks';

const rowClass = (ctx: DocContext, edge: GraphEdge, base: string) =>
  [
    base,
    edge.status === 'unverified' ? 'sz-relation-unverified' : '',
    inBasket(ctx, { kind: 'edge', id: edge.id }) ? 'sz-relation-selected' : '',
    isFocused(ctx, { kind: 'edge', id: edge.id }) ? 'sz-relation-focused' : '',
  ]
    .filter(Boolean)
    .join(' ');

function NodeRef({ ctx, id }: { ctx: DocContext; id: string }) {
  const node = findNode(ctx.view, id);
  return node ? <Mention ctx={ctx} node={node} /> : <span>{id}</span>;
}

/** How a node's role reads after its name: "(initial)", "(final)", "(decision)". */
function roleNote(node: GraphNode | undefined): string {
  switch (node?.role) {
    case 'initial':
      return 'initial';
    case 'final':
      return 'final';
    case 'start':
      return 'start';
    case 'end':
      return 'end';
    case 'decision':
      return 'decision';
    default:
      return '';
  }
}

function RoleNote({ node }: { node: GraphNode | undefined }) {
  const note = roleNote(node);
  return note ? <span className={`sz-role-note sz-role-${note}`}> ({note})</span> : null;
}

/* ---- State machine ------------------------------------------------------------------- */

function Transitions({ ctx }: { ctx: DocContext }) {
  const { view } = ctx;
  const states = [...view.nodes].sort((a, b) => rank(a) - rank(b));
  return (
    <section className="sz-behavior">
      <h3>States and transitions</h3>
      <p className="sz-doc-p">
        States:{' '}
        {states.map((n, i) => (
          <span key={n.id}>
            {i > 0 ? ', ' : ''}
            <Mention ctx={ctx} node={n} />
            <RoleNote node={n} />
          </span>
        ))}
        .
      </p>
      {view.edges.length > 0 ? (
        <table className="sz-transitions">
          <thead>
            <tr>
              <th aria-label="In the context" />
              <th>From</th>
              <th>Event / condition</th>
              <th>To</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {view.edges.map((edge) => {
              const item: SelectableRef = { kind: 'edge', id: edge.id };
              return (
                <tr key={edge.id} className={rowClass(ctx, edge, 'sz-transition')} data-edge-id={edge.id}>
                  <td>
                    <BasketBox ctx={ctx} item={item} label={`the transition ${edge.label || edge.kind}`} />
                  </td>
                  <td>
                    <NodeRef ctx={ctx} id={edge.from} />
                    <RoleNote node={findNode(view, edge.from)} />
                  </td>
                  <td>
                    <a href="#" className="sz-relation-link" onClick={clickHandler(ctx, item)}>
                      {edge.label || <span className="sz-muted">({edge.kind})</span>}
                    </a>
                  </td>
                  <td>
                    <NodeRef ctx={ctx} id={edge.to} />
                    <RoleNote node={findNode(view, edge.to)} />
                  </td>
                  <td>
                    <UnconfirmedMark edge={edge} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="sz-muted">No transitions survived validation.</p>
      )}
    </section>
  );
}

/** Initial states first, final states last, the rest as the agent listed them. */
function rank(node: GraphNode): number {
  if (node.role === 'initial' || node.role === 'start') return 0;
  if (node.role === 'final' || node.role === 'end') return 2;
  return 1;
}

/* ---- Sequence ------------------------------------------------------------------------ */

const STYLE_WORDS: Record<string, string> = {
  sync: 'call',
  async: 'async message',
  return: 'returns',
};

function Message({ ctx, edge }: { ctx: DocContext; edge: GraphEdge }) {
  const item: SelectableRef = { kind: 'edge', id: edge.id };
  return (
    <li className={rowClass(ctx, edge, `sz-message${edge.style ? ` sz-message-${edge.style}` : ''}`)} data-edge-id={edge.id}>
      <BasketBox ctx={ctx} item={item} label={`message ${edge.order ?? ''} ${edge.label}`} />
      <span className="sz-message-no">{edge.order !== undefined ? `${edge.order}.` : '·'}</span>{' '}
      <NodeRef ctx={ctx} id={edge.from} /> → <NodeRef ctx={ctx} id={edge.to} />:{' '}
      <a href="#" className="sz-relation-link" onClick={clickHandler(ctx, item)}>
        {edge.label || edge.kind}
      </a>{' '}
      <span className="sz-muted">({edge.style ? STYLE_WORDS[edge.style] : edge.kind})</span> <UnconfirmedMark edge={edge} />
    </li>
  );
}

/** Consecutive messages with the same non-empty group form one block. */
function groupMessages(view: GraphView): Array<{ group: string; edges: GraphEdge[] }> {
  const blocks: Array<{ group: string; edges: GraphEdge[] }> = [];
  for (const edge of sequenceOrdered(view)) {
    const group = edge.group ?? '';
    const last = blocks[blocks.length - 1];
    if (last && last.group === group) last.edges.push(edge);
    else blocks.push({ group, edges: [edge] });
  }
  return blocks;
}

function Messages({ ctx }: { ctx: DocContext }) {
  const { view } = ctx;
  return (
    <section className="sz-behavior">
      <h3>Messages in order</h3>
      <p className="sz-doc-p">
        Participants:{' '}
        {view.nodes.map((n, i) => (
          <span key={n.id}>
            {i > 0 ? ', ' : ''}
            <Mention ctx={ctx} node={n} />
          </span>
        ))}
        .
      </p>
      {view.edges.length > 0 ? (
        <ul className="sz-messages">
          {groupMessages(view).map((block, i) =>
            block.group ? (
              <li key={`group-${i}`} className="sz-message-group">
                <span className="sz-message-group-label">{block.group}</span>
                <ul className="sz-messages">
                  {block.edges.map((edge) => (
                    <Message key={edge.id} ctx={ctx} edge={edge} />
                  ))}
                </ul>
              </li>
            ) : (
              block.edges.map((edge) => <Message key={edge.id} ctx={ctx} edge={edge} />)
            ),
          )}
        </ul>
      ) : (
        <p className="sz-muted">No messages survived validation.</p>
      )}
    </section>
  );
}

/* ---- Flow ---------------------------------------------------------------------------- */

/**
 * The steps in reading order: from each start (or, without one, the first step) along
 * the edges as listed, breadth first; steps no path reaches come last, as listed.
 */
function flowOrder(view: GraphView): GraphNode[] {
  const starts = view.nodes.filter((n) => n.role === 'start');
  const queue = (starts.length > 0 ? starts : view.nodes.slice(0, 1)).map((n) => n.id);
  const seen = new Set<string>();
  const order: GraphNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = findNode(view, id);
    if (!node) continue;
    order.push(node);
    for (const e of view.edges) if (e.from === id && !seen.has(e.to)) queue.push(e.to);
  }
  for (const n of view.nodes) if (!seen.has(n.id)) order.push(n);
  return order;
}

function Steps({ ctx }: { ctx: DocContext }) {
  const { view } = ctx;
  return (
    <section className="sz-behavior">
      <h3>Steps</h3>
      <ol className="sz-steps">
        {flowOrder(view).map((node) => {
          const next = view.edges.filter((e) => e.from === node.id);
          return (
            <li key={node.id} className={`sz-step${node.role ? ` sz-step-${node.role}` : ''}`} data-node-id={node.id}>
              <Mention ctx={ctx} node={node} />
              <RoleNote node={node} />
              {next.length > 0 ? (
                <ul className="sz-step-next">
                  {next.map((edge) => {
                    const item: SelectableRef = { kind: 'edge', id: edge.id };
                    return (
                      <li key={edge.id} className={rowClass(ctx, edge, 'sz-relation')} data-edge-id={edge.id}>
                        <BasketBox ctx={ctx} item={item} label={`the step to ${findNode(view, edge.to)?.title ?? edge.to}`} />
                        <a href="#" className="sz-relation-link" onClick={clickHandler(ctx, item)}>
                          {edge.label ? `if ${edge.label}` : 'then'}
                        </a>{' '}
                        → <NodeRef ctx={ctx} id={edge.to} /> <UnconfirmedMark edge={edge} />
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The behaviour block of an L1 view; nothing for a view that is not a behaviour kind. */
export function BehaviorText({ ctx }: { ctx: DocContext }) {
  switch (ctx.view.diagramKind) {
    case 'state-machine':
      return <Transitions ctx={ctx} />;
    case 'sequence':
      return <Messages ctx={ctx} />;
    case 'flow':
      return <Steps ctx={ctx} />;
    default:
      return null;
  }
}
