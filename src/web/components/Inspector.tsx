/**
 * Details of the focused item — the mention, section or relation clicked last: what it is, which
 * subsystems it belongs to, and the code links that back it up. The selection basket
 * and the structured context built from it live in the ContextPanel next door.
 */
import {
  findNode,
  membersOf,
  sequenceOrdered,
  subsystemsOf,
  type Evidence,
  type GraphEdge,
  type GraphView,
  type NodeRole,
} from '../../shared/graph';
import type { SelectableRef } from '../selection';

export interface InspectorProps {
  view: GraphView;
  /** The view this one was opened from, when there is one: names the linked subsystems. */
  parentView?: GraphView | null;
  /** The item clicked last; null shows the scope itself. */
  focused: SelectableRef | null;
  onOpenEvidence: (evidence: Evidence) => void;
  onOpenNode: (id: string) => void;
  onSelectNode: (id: string) => void;
  /** A boundary node names the subsystem it belongs to; this takes the user there. */
  onGoToSubsystem?: (subsystemId: string) => void;
}

/** How a behaviour role reads in a badge: "initial state", "decision", "participant". */
export function roleLabel(role: NodeRole): string {
  switch (role) {
    case 'initial':
      return 'initial state';
    case 'final':
      return 'final state';
    case 'state':
      return 'state';
    default:
      return role;
  }
}

/** "message #3 (async)" for a sequence message, "transition" for a state machine edge, else the kind. */
export function edgeHeading(view: GraphView, edge: GraphEdge): string {
  if (edge.order !== undefined) return `message #${edge.order}${edge.style ? ` (${edge.style})` : ''}`;
  if (view.diagramKind === 'state-machine') return `transition${edge.label ? `: ${edge.label}` : ''}`;
  if (view.diagramKind === 'flow' && edge.label) return `branch: ${edge.label}`;
  return edge.kind;
}

/** The title of a sibling subsystem, or the readable tail of its id when the view is not at hand. */
function subsystemTitle(parentView: GraphView | null | undefined, id: string): string {
  const found = parentView ? findNode(parentView, id) : undefined;
  if (found) return found.title;
  const slash = id.lastIndexOf('/');
  return slash >= 0 ? id.slice(slash + 1) : id;
}

function EvidenceList({
  evidence,
  onOpen,
}: {
  evidence: Evidence[];
  onOpen: (e: Evidence) => void;
}) {
  if (evidence.length === 0) return <p className="sz-muted">No code links.</p>;
  return (
    <ul className="sz-evidence">
      {evidence.map((e) => (
        <li key={`${e.file}:${e.startLine}-${e.endLine}`}>
          <button type="button" className="sz-link" onClick={() => onOpen(e)}>
            {e.file}:{e.startLine}
            {e.endLine !== e.startLine ? `-${e.endLine}` : ''}
          </button>
          {e.note ? <span className="sz-muted"> — {e.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function Inspector({
  view,
  parentView,
  focused,
  onOpenEvidence,
  onOpenNode,
  onSelectNode,
  onGoToSubsystem,
}: InspectorProps) {
  const node = focused?.kind === 'node' ? findNode(view, focused.id) : undefined;
  const edge = focused?.kind === 'edge' ? view.edges.find((e) => e.id === focused.id) : undefined;

  if (!node && !edge) {
    return (
      <aside className="sz-inspector">
        <h2>{view.scope.label}</h2>
        <p className="sz-muted">
          {view.scope.level} · {view.diagramKind} · {view.nodes.length} nodes, {view.edges.length} relations
        </p>
        {!view.behavior.supported ? (
          <p className="sz-warn">No behaviour view could be built: {view.behavior.reason}</p>
        ) : (
          <p className="sz-muted">
            Click a mention, a section heading or a relation to inspect it. Tick its box, or Shift/Ctrl/Cmd+click it, to
            add it to the context.{view.scope.level === 'L1' ? '' : ' A section with more detail opens the level below.'}
          </p>
        )}
        {view.notes.length > 0 ? (
          <section>
            <h3>What the analysis could not establish</h3>
            <ul className="sz-notes">
              {view.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </aside>
    );
  }

  if (edge) {
    return (
      <aside className="sz-inspector">
        <h2>
          {edgeHeading(view, edge)}
          {edge.status === 'unverified' ? <span className="sz-badge sz-badge-warn">unverified</span> : null}
        </h2>
        <p className="sz-muted">
          {findNode(view, edge.from)?.title ?? edge.from} → {findNode(view, edge.to)?.title ?? edge.to}
          {edge.order !== undefined || view.diagramKind === 'state-machine' ? ` (${edge.kind})` : ''}
        </p>
        {edge.label && edge.order !== undefined ? <p>{edge.label}</p> : null}
        {edge.group ? <p className="sz-muted">in {edge.group}</p> : null}
        {edge.status === 'unverified' ? <p className="sz-warn">{edge.reason}</p> : null}
        <section>
          <h3>Code</h3>
          <EvidenceList evidence={edge.evidence} onOpen={onOpenEvidence} />
        </section>
      </aside>
    );
  }

  const owners = subsystemsOf(view, node!);
  const children = membersOf(view, node!);
  // In reading order: a sequence's messages by their number, anything else as listed.
  const related = sequenceOrdered(view).filter((e) => e.from === node!.id || e.to === node!.id);

  return (
    <aside className="sz-inspector">
      <h2>
        {node!.title}
        {node!.boundary ? <span className="sz-badge">boundary</span> : null}
        {node!.role ? <span className="sz-badge sz-badge-role">{roleLabel(node!.role)}</span> : null}
      </h2>
      <p className="sz-muted">{node!.kind}</p>
      <p>{node!.summary || <span className="sz-muted">No description.</span>}</p>

      {node!.childScope ? (
        <button type="button" className="sz-button" onClick={() => onOpenNode(node!.id)}>
          Open {node!.childScope.level} of {node!.title}
        </button>
      ) : null}

      {node!.boundary && node!.subsystemId ? (
        <button type="button" className="sz-button" onClick={() => onGoToSubsystem?.(node!.subsystemId)}>
          Go to subsystem {subsystemTitle(parentView, node!.subsystemId)}
        </button>
      ) : null}

      {owners.length > 0 ? (
        <section>
          <h3>Belongs to</h3>
          <div className="sz-chips">
            {owners.map((o) => (
              <button key={o.id} type="button" className="sz-chip" onClick={() => onSelectNode(o.id)}>
                {o.title}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {children.length > 0 ? (
        <section>
          <h3>Contains</h3>
          <div className="sz-chips">
            {children.map((c) => (
              <button key={c.id} type="button" className="sz-chip" onClick={() => onSelectNode(c.id)}>
                {c.title}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h3>Code</h3>
        <EvidenceList evidence={node!.evidence} onOpen={onOpenEvidence} />
      </section>

      {related.length > 0 ? (
        <section>
          <h3>Relations</h3>
          <ul className="sz-relations">
            {related.map((e) => (
              <li key={e.id}>
                {e.order !== undefined ? <span className="sz-muted">#{e.order} </span> : null}
                {e.from === node!.id ? '→ ' : '← '}
                {findNode(view, e.from === node!.id ? e.to : e.from)?.title}
                <span className="sz-muted"> ({[e.kind, e.label, e.style].filter(Boolean).join(', ')})</span>
                {e.status === 'unverified' ? <span className="sz-badge sz-badge-warn">unverified</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}
