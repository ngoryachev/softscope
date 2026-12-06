/**
 * Edge cases of the specification text that the main suites do not pin down: the shared
 * mention helpers, the click semantics of the document view, the defensive rendering of
 * text that no longer matches the view, a fully index-derived fake-agent path, and the
 * prompt when the parent text has no section about the opened node.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FakeSchemaAgent, indexDerivedReply } from '../src/server/agent/fake';
import { buildPrompt } from '../src/server/agent/prompts';
import { repoSnapshot } from '../src/server/indexer/git';
import { RepoSession } from '../src/server/session';
import { validateView } from '../src/server/validation/validate';
import { rootScope, type GraphView, type ScopeRef, type Snapshot } from '../src/shared/graph';
import { MENTION_RE, paragraphs, plainNarrative, rewriteMentions, splitMentions } from '../src/shared/narrative';
import { clickHandler, type DocContext } from '../src/web/components/DocLinks';
import { SpecDocument } from '../src/web/components/SpecDocument';
import { isToggleClick, type Basket } from '../src/web/selection';
import { agentGraph, cleanupTemps, copyFixture, copyFixtureAsGitRepo, SUPPORTED, tempCache } from './helpers';

afterAll(cleanupTemps);

describe('mention helpers', () => {
  it('splits text into runs and trimmed mentions, in order, without empty runs', () => {
    expect(splitMentions('[[a]] and [[ b ]][[c]].')).toEqual([
      { type: 'mention', target: 'a' },
      { type: 'text', text: ' and ' },
      { type: 'mention', target: 'b' },
      { type: 'mention', target: 'c' },
      { type: 'text', text: '.' },
    ]);
    expect(splitMentions('')).toEqual([]);
    expect(splitMentions('no links')).toEqual([{ type: 'text', text: 'no links' }]);
  });

  it('does not let a stray [[ swallow text across a line break or nested brackets', () => {
    const text = 'A stray [[ opener\nthen [[real]] and [[x [y]] z]].';
    const mentions = splitMentions(text).filter((p) => p.type === 'mention');
    expect(mentions).toEqual([{ type: 'mention', target: 'real' }]);
    // The global regex is reused: repeated calls must not depend on lastIndex.
    expect(splitMentions(text)).toEqual(splitMentions(text));
    expect(MENTION_RE.global).toBe(true);
  });

  it('rewrites and flattens mentions', () => {
    expect(rewriteMentions('[[ a ]] to [[b]]', (t) => `<${t}>`)).toBe('<a> to <b>');
    expect(plainNarrative('[[id1]] calls [[id2]]', (t) => (t === 'id1' ? 'Server' : undefined))).toBe('Server calls id2');
  });

  it('splits paragraphs on blank lines, whitespace-only lines included', () => {
    expect(paragraphs('one\nstill one\n\ntwo\n   \nthree\n\n\n')).toEqual(['one\nstill one', 'two', 'three']);
    expect(paragraphs('  \n\n ')).toEqual([]);
  });
});

describe('document clicks', () => {
  const ctx = (): DocContext => ({
    view: {} as GraphView,
    basket: { nodeIds: new Set(), edgeIds: new Set() },
    focused: null,
    onFocus: vi.fn(),
    onToggle: vi.fn(),
    affected: new Set(),
  });
  const event = (mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) => ({
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
    preventDefault: vi.fn(),
  });

  it('inspects on a plain click and toggles the basket on Shift, Ctrl or Cmd', () => {
    const item = { kind: 'node' as const, id: 'n' };
    const plain = ctx();
    const e = event();
    clickHandler(plain, item)(e as never);
    expect(plain.onFocus).toHaveBeenCalledWith(item);
    expect(plain.onToggle).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();

    for (const mod of ['shiftKey', 'ctrlKey', 'metaKey'] as const) {
      const c = ctx();
      clickHandler(c, item)(event({ [mod]: true }) as never);
      expect(c.onToggle).toHaveBeenCalledWith(item);
      expect(c.onFocus).not.toHaveBeenCalled();
    }
    expect(isToggleClick({ shiftKey: false, ctrlKey: false, metaKey: false })).toBe(false);
  });
});

describe('document view, defensive rendering', () => {
  const snapshot: Snapshot = {
    branch: 'main',
    commit: 'b'.repeat(40),
    shortCommit: 'bbbbbbbb',
    dirty: false,
    stateId: 'b'.repeat(40),
    generatedAt: new Date().toISOString(),
  };
  const node = (id: string, title: string, childScope: ScopeRef | null = null) => ({
    id,
    level: 'L4' as const,
    kind: 'application',
    title,
    summary: `${title} summary`,
    evidence: [{ file: 'src/a.ts', startLine: 1, endLine: 1 }],
    boundary: false,
    subsystemId: '',
    memberOf: [],
    paths: ['src'],
    childScope,
  });
  const basket: Basket = { nodeIds: new Set(), edgeIds: new Set() };
  const render = (view: GraphView, canOpenDeeper = true) =>
    renderToStaticMarkup(
      h(SpecDocument, {
        view,
        basket,
        focused: null,
        onFocus: () => {},
        onToggle: () => {},
        onOpenNode: () => {},
        canOpenDeeper,
      }),
    );

  const child: ScopeRef = { level: 'L3', id: 'L4:root/app', label: 'app', paths: ['src'] };
  const view: GraphView = {
    scope: { level: 'L4', id: 'root', label: 'demo', paths: ['.'] },
    diagramKind: 'component-graph',
    nodes: [node('L4:root/app', 'App', child)],
    edges: [],
    notes: [],
    snapshot,
    behavior: SUPPORTED,
    narrative: {
      // A stale mention (not a node of the view) must read as text, never as a dead link.
      intro: '[[L4:root/app]] once used [[L4:root/ghost]].',
      sections: [{ nodeId: 'L4:root/app', heading: 'The app', body: 'Runs.' }],
    },
  };

  it('renders a mention of an id outside the view as its last segment, not a link', () => {
    const html = render(view);
    expect(html).toContain('data-node-id="L4:root/app"');
    expect(html).not.toContain('data-node-id="L4:root/ghost"');
    expect(html).toContain('<span> once used </span><span>ghost</span>');
    expect(html).not.toContain('[[');
  });

  it('offers the level below only when the server can generate it', () => {
    expect(render(view, true)).toContain('Open level below');
    expect(render(view, false)).not.toContain('Open level below');
  });

  it('lists the parts under "Parts of this view" when there is no text at all', () => {
    const html = render({ ...view, narrative: { intro: '', sections: [] } });
    expect(html).toContain('The agent gave no text for this level');
    expect(html).toContain('Parts of this view');
    expect(html).toContain('App summary');
    expect(html).toContain('Open level below');
  });
});

describe('validation of mentions, spelling and empty slugs', () => {
  let repo: string;
  let snapshot: Snapshot;
  beforeAll(() => {
    repo = copyFixture();
    snapshot = repoSnapshot(repo);
  });
  const at = [{ file: 'src/index.ts', startLine: 1, endLine: 1 }];

  it('links a mention that differs from the slug only in spelling', () => {
    const raw = agentGraph([{ slug: 'http-api', title: 'HTTP API', evidence: at }], [], {
      narrative: { intro: 'See [[HTTP API]] and [[Http-Api]].', sections: [{ slug: 'HTTP-API', heading: '', body: 'b' }] },
    });
    const { view } = validateView({ repoPath: repo, scope: rootScope('sample-app'), snapshot, raw });
    expect(view.narrative.intro).toBe('See [[L4:root/http-api]] and [[L4:root/http-api]].');
    expect(view.narrative.sections).toEqual([{ nodeId: 'L4:root/http-api', heading: 'HTTP API', body: 'b' }]);
    expect(view.notes).toEqual([]);
  });

  it('keeps a section without a slug as unlinked text and still reports the node it left without a section', () => {
    const raw = agentGraph([{ slug: 'app', title: 'App', evidence: at }], [], {
      narrative: { intro: 'Intro.', sections: [{ slug: '', heading: 'Overview', body: 'General words.' }] },
    });
    const { view, issues } = validateView({ repoPath: repo, scope: rootScope('sample-app'), snapshot, raw });
    expect(issues).toEqual([]);
    expect(view.narrative.sections).toEqual([{ nodeId: null, heading: 'Overview', body: 'General words.' }]);
    expect(view.notes.some((n) => n.includes('no section for "App"'))).toBe(true);
  });

  it('drops a section with neither heading nor body', () => {
    const raw = agentGraph([{ slug: 'app', title: 'App', evidence: at }], [], {
      narrative: { intro: 'Intro [[app]].', sections: [{ slug: '', heading: '  ', body: '\n' }, { slug: 'app', heading: 'App', body: 'x' }] },
    });
    const { view } = validateView({ repoPath: repo, scope: rootScope('sample-app'), snapshot, raw });
    expect(view.narrative.sections).toEqual([{ nodeId: 'L4:root/app', heading: 'App', body: 'x' }]);
  });
});

describe('fake agent, index-derived all the way', () => {
  it('writes text at L4, L3 and L2 whose every mention and section survives validation', async () => {
    const repo = copyFixtureAsGitRepo();
    const agent = new FakeSchemaAgent({ fallback: indexDerivedReply });
    const session = new RepoSession(repo, { agent, cache: tempCache() });
    let response = await session.graph({ level: 'L4', scopeId: 'root' });
    const seen: string[] = [];
    for (;;) {
      const { view } = response;
      seen.push(view.scope.level);
      expect(view.narrative.intro.length).toBeGreaterThan(0);
      const textNotes = view.notes.filter((n) => /mentions|no section|no specification text|second section|names "/.test(n));
      expect(textNotes).toEqual([]);
      for (const n of view.nodes.filter((x) => !x.boundary)) {
        expect(view.narrative.sections.some((s) => s.nodeId === n.id)).toBe(true);
      }
      const next = view.nodes.find((n) => n.childScope && n.childScope.level !== 'L1');
      if (!next?.childScope) break;
      response = await session.graph({ level: next.childScope.level, scopeId: next.childScope.id });
      if (seen.length > 1) expect(response.view.narrative.intro).toContain('This continues "');
    }
    expect(seen.length).toBeGreaterThanOrEqual(2);
  });
});

describe('prompt when the parent text has no section about the opened node', () => {
  it('quotes the parent intro and falls back to the node summary for the section', async () => {
    const repo = copyFixtureAsGitRepo();
    const agent = new FakeSchemaAgent({ fallback: indexDerivedReply });
    const l4 = agentGraph(
      [
        {
          slug: 'core',
          kind: 'package',
          title: '@sample/core',
          paths: ['packages/core'],
          hasDetail: true,
          evidence: [{ file: 'packages/core/package.json', startLine: 1, endLine: 2 }],
        },
      ],
      [],
      { narrative: { intro: 'Only an intro about [[core]].', sections: [] } },
    );
    agent.set('L4', 'root', l4);
    const session = new RepoSession(repo, { agent, cache: tempCache() });
    await session.graph({ level: 'L4', scopeId: 'root' });
    await session.graph({ level: 'L3', scopeId: 'L4:root/core' });
    const request = agent.calls.at(-1)!;
    expect(request.parent?.text).toEqual({ intro: 'Only an intro about @sample/core.', section: null });
    const { prompt } = buildPrompt(request);
    expect(prompt).toContain('## Continue from the parent level');
    expect(prompt).toContain('> Only an intro about @sample/core.');
    expect(prompt).toContain('(The parent text has no section about "@sample/core". Its summary: core summary)'); // helper summary = `${slug} summary`;
  });
});
