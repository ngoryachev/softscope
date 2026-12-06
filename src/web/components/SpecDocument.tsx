/**
 * One level of the specification as a linked document (SPEC §5): the scope's title and
 * intro, then a section per node in the agent's reading order, written over the view's
 * nodes and edges.
 *
 * What the text links to is always the model, never the prose:
 *  - a mention `[[<node id>]]` is a link: a click inspects the node (the Inspector shows
 *    what it is and its code links), Shift/Ctrl/Cmd+click puts it in the basket;
 *  - every section has a basket checkbox and, when its node has more detail, the way to
 *    open the level below;
 *  - every section lists its relations from `edges`, each with its own checkbox, and an
 *    unverified relation is marked as such from `status`/`reason` — whatever the prose
 *    says about it (SPEC §5.4);
 *  - nodes the text has no section for are listed after it, so nothing of the view is
 *    unreachable;
 *  - an L1 view adds the behaviour itself, built from the nodes and edges
 *    (`BehaviorText`): steps, a transition table or a numbered message list.
 *
 * Plain markup, no layout engine and no browser APIs at render time: the document
 * renders on the server as well as in the browser.
 */
import { useEffect, useRef } from 'react';
import {
  findNode,
  levelTitle,
  sequenceOrdered,
  type GraphEdge,
  type GraphNode,
  type GraphView,
} from '../../shared/graph';
import { paragraphs, splitMentions } from '../../shared/narrative';
import type { Basket, SelectableRef } from '../selection';
import { BehaviorText } from './BehaviorText';
import {
  BasketBox,
  clickHandler,
  inBasket,
  isFocused,
  Mention,
  sectionAnchor,
  UnconfirmedMark,
  type DocContext,
} from './DocLinks';
import { edgeHeading, roleLabel } from './Inspector';

export interface SpecDocumentProps {
  view: GraphView;
  basket: Basket;
  /** The item the Inspector shows. */
  focused: SelectableRef | null;
  /** A plain click on a mention, a heading or a relation: inspect it. */
  onFocus: (item: SelectableRef) => void;
  /** A checkbox, or Shift/Ctrl/Cmd+click: the item goes in or out of the basket. */
  onToggle: (item: SelectableRef) => void;
  /** Opens a node one level deeper. */
  onOpenNode: (id: string) => void;
  /** Whether the server generates the level below; without it no "open" affordance is shown. */
  canOpenDeeper: boolean;
  /** Nodes an open change touches (SPEC §6.5): highlighted in the text. */
  affected?: ReadonlySet<string>;
}

/** One paragraph of prose with its mentions as links. A mention of an id not in the view reads as plain text. */
function Prose({ ctx, text }: { ctx: DocContext; text: string }) {
  return (
    <>
      {splitMentions(text).map((part, i) => {
        if (part.type === 'text') return <span key={i}>{part.text}</span>;
        const node = findNode(ctx.view, part.target);
        if (node) return <Mention key={i} ctx={ctx} node={node} />;
        const slash = part.target.lastIndexOf('/');
        return <span key={i}>{slash >= 0 ? part.target.slice(slash + 1) : part.target}</span>;
      })}
    </>
  );
}

function Paragraphs({ ctx, body }: { ctx: DocContext; body: string }) {
  return (
    <>
      {paragraphs(body).map((p, i) => (
        <p key={i} className="sz-doc-p">
          <Prose ctx={ctx} text={p} />
        </p>
      ))}
    </>
  );
}

/** The relations of one node, in reading order, each selectable and inspectable. */
function Relations({ ctx, node }: { ctx: DocContext; node: GraphNode }) {
  const edges = sequenceOrdered(ctx.view).filter((e) => e.from === node.id || e.to === node.id);
  if (edges.length === 0) return null;
  return (
    <div className="sz-relations-block">
      <h4>Relations</h4>
      <ul className="sz-relations">
        {edges.map((edge) => {
          const item: SelectableRef = { kind: 'edge', id: edge.id };
          const outgoing = edge.from === node.id;
          const other = findNode(ctx.view, outgoing ? edge.to : edge.from);
          // The heading of a message, a transition or a flow branch already carries the label.
          const labelled =
            edge.order !== undefined || ctx.view.diagramKind === 'state-machine' || ctx.view.diagramKind === 'flow';
          const what = [edgeHeading(ctx.view, edge), labelled ? '' : edge.label].filter(Boolean).join(': ');
          return (
            <li
              key={edge.id}
              className={[
                'sz-relation',
                edge.status === 'unverified' ? 'sz-relation-unverified' : '',
                inBasket(ctx, item) ? 'sz-relation-selected' : '',
                isFocused(ctx, item) ? 'sz-relation-focused' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              data-edge-id={edge.id}
            >
              <BasketBox ctx={ctx} item={item} label={`the relation ${what}`} />
              <a href="#" className="sz-relation-link" onClick={clickHandler(ctx, item)}>
                {outgoing ? '→' : '←'} {what}
              </a>{' '}
              {other ? <Mention ctx={ctx} node={other} /> : <span>{outgoing ? edge.to : edge.from}</span>}{' '}
              <UnconfirmedMark edge={edge} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The marks next to a section heading: boundary, role, shared, changed. */
function NodeBadges({ ctx, node }: { ctx: DocContext; node: GraphNode }) {
  return (
    <>
      {node.boundary ? <span className="sz-badge">boundary</span> : null}
      {node.role ? <span className="sz-badge sz-badge-role">{roleLabel(node.role)}</span> : null}
      {node.memberOf.length > 1 ? <span className="sz-badge">shared</span> : null}
      {ctx.affected.has(node.id) ? <span className="sz-badge sz-badge-affected">changed by the open change</span> : null}
    </>
  );
}

function NodeSection({
  ctx,
  node,
  heading,
  body,
  canOpenDeeper,
  onOpenNode,
}: {
  ctx: DocContext;
  node: GraphNode;
  heading: string;
  body: string;
  canOpenDeeper: boolean;
  onOpenNode: (id: string) => void;
}) {
  const item: SelectableRef = { kind: 'node', id: node.id };
  const classes = [
    'sz-section',
    inBasket(ctx, item) ? 'sz-section-selected' : '',
    isFocused(ctx, item) ? 'sz-section-focused' : '',
    ctx.affected.has(node.id) ? 'sz-section-affected' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <section id={sectionAnchor(node.id)} className={classes} data-node-id={node.id}>
      <h3 className="sz-section-head">
        <BasketBox ctx={ctx} item={item} label={node.title} />
        <a href={`#${sectionAnchor(node.id)}`} className="sz-section-title" onClick={clickHandler(ctx, item)}>
          {heading}
        </a>
        <NodeBadges ctx={ctx} node={node} />
      </h3>
      <p className="sz-section-meta">
        {node.kind}
        {node.paths.length > 0 ? (
          <>
            {' · '}
            {node.paths.map((p, i) => (
              <span key={p}>
                {i > 0 ? ', ' : ''}
                <code>{p}</code>
              </span>
            ))}
          </>
        ) : null}
      </p>
      {body ? <Paragraphs ctx={ctx} body={body} /> : <p className="sz-doc-p">{node.summary}</p>}
      {node.childScope && canOpenDeeper ? (
        <button type="button" className="sz-button sz-open-deeper" onClick={() => onOpenNode(node.id)}>
          Open level below: {node.childScope.level} · {levelTitle(node.childScope.level)} of {node.title}
        </button>
      ) : null}
      <Relations ctx={ctx} node={node} />
    </section>
  );
}

/** Scrolls the document's scroll container (`.sz-doc-scroll`) back to the top. */
export function resetDocumentScroll(article: Pick<Element, 'closest'> | null): void {
  const container = article?.closest('.sz-doc-scroll');
  if (container) container.scrollTop = 0;
}

export function SpecDocument({
  view,
  basket,
  focused,
  onFocus,
  onToggle,
  onOpenNode,
  canOpenDeeper,
  affected = new Set<string>(),
}: SpecDocumentProps) {
  const ctx: DocContext = { view, basket, focused, onFocus, onToggle, affected };
  const anchored = new Set(view.narrative.sections.flatMap((s) => (s.nodeId ? [s.nodeId] : [])));
  const rest = view.nodes.filter((n) => !anchored.has(n.id));
  const isBehavior = view.scope.level === 'L1';

  // Another level or scope starts at its top, where the intro continues the parent text.
  // Declared before the focus effect: when the new view comes with a focused node, the
  // reset runs first and the scroll to that node's section wins.
  const articleRef = useRef<HTMLElement>(null);
  const scopeKey = `${view.scope.level}:${view.scope.id}`;
  useEffect(() => {
    resetDocumentScroll(articleRef.current);
  }, [scopeKey]);

  // Following a link — a mention, an Inspector chip — brings the node's section into view.
  const focusedNodeId = focused?.kind === 'node' ? focused.id : null;
  useEffect(() => {
    if (!focusedNodeId) return;
    document.getElementById(sectionAnchor(focusedNodeId))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedNodeId]);

  return (
    <article ref={articleRef} className="sz-doc" data-level={view.scope.level}>
      <header className="sz-doc-head">
        <p className="sz-doc-level">
          {view.scope.level} · {levelTitle(view.scope.level)} · {view.diagramKind}
        </p>
        <h2 className="sz-doc-title">{view.scope.label}</h2>
      </header>

      {view.narrative.intro ? (
        <div className="sz-doc-intro">
          <Paragraphs ctx={ctx} body={view.narrative.intro} />
        </div>
      ) : (
        <p className="sz-muted sz-doc-notext">
          The agent gave no text for this level; its parts and relations are listed below.
        </p>
      )}

      {isBehavior ? <BehaviorText ctx={ctx} /> : null}

      {view.narrative.sections.map((section, i) => {
        const node = section.nodeId ? findNode(view, section.nodeId) : undefined;
        if (node) {
          return (
            <NodeSection
              key={node.id}
              ctx={ctx}
              node={node}
              heading={section.heading || node.title}
              body={section.body}
              canOpenDeeper={canOpenDeeper}
              onOpenNode={onOpenNode}
            />
          );
        }
        // The agent wrote it for a node that did not survive validation: the text stays,
        // unlinked, and the notes say why.
        return (
          <section key={`unlinked-${i}`} className="sz-section sz-section-unlinked">
            <h3 className="sz-section-head">
              <span className="sz-section-title">{section.heading}</span>
              <span className="sz-badge sz-badge-warn">not linked to the code</span>
            </h3>
            <Paragraphs ctx={ctx} body={section.body} />
          </section>
        );
      })}

      {rest.length > 0 ? (
        <section className="sz-doc-rest">
          <h3>{view.narrative.sections.length > 0 || view.narrative.intro ? 'Also in this view' : 'Parts of this view'}</h3>
          <ul className="sz-rest">
            {rest.map((node) => {
              const item: SelectableRef = { kind: 'node', id: node.id };
              return (
                <li
                  key={node.id}
                  id={sectionAnchor(node.id)}
                  data-node-id={node.id}
                  className={[
                    'sz-rest-item',
                    inBasket(ctx, item) ? 'sz-section-selected' : '',
                    isFocused(ctx, item) ? 'sz-section-focused' : '',
                    affected.has(node.id) ? 'sz-section-affected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="sz-rest-head">
                    <BasketBox ctx={ctx} item={item} label={node.title} />
                    <Mention ctx={ctx} node={node} />
                    <span className="sz-muted"> — {node.kind}</span>
                    <NodeBadges ctx={ctx} node={node} />
                  </div>
                  {node.summary ? <p className="sz-doc-p sz-rest-summary">{node.summary}</p> : null}
                  {node.childScope && canOpenDeeper ? (
                    <button type="button" className="sz-button sz-button-small sz-open-deeper" onClick={() => onOpenNode(node.id)}>
                      Open level below: {node.childScope.level} · {levelTitle(node.childScope.level)} of {node.title}
                    </button>
                  ) : null}
                  <Relations ctx={ctx} node={node} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
