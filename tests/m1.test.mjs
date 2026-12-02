import assert from 'node:assert/strict';
import test from 'node:test';
import { asFile, asFolder, placeSources, removeSource, stagedComparison } from '../src/lib/importSources.ts';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { middleEllipsis } from '../src/lib/middleEllipsis.ts';
import { activeModel, defaultView, readSettings } from '../src/lib/preferences.ts';
import { askModel } from '../src/lib/ai.ts';

const file = (id, family = 'text') => asFile({ id, family, formatLabel: family });
const folder = (name) => asFolder({ name, entries: new Map() });

test('A and B become ready only when both are compatible, including explicit replacement', () => {
  const a = file('a'),
    b = file('b'),
    c = folder('c'),
    d = folder('d');
  let stage = placeSources([null, null], [b], 'b');
  assert.deepEqual(stagedComparison(stage), {});
  stage = placeSources(stage, [c], 'a');
  assert.match(stagedComparison(stage).error, /文件和文件夹/);
  assert.deepEqual(stagedComparison(placeSources(stage, [a], 'a')).files, [a.value, b.value]);
  assert.deepEqual(stagedComparison(placeSources(stage, [d], 'b')).folders, [c.value, d.value]);
  assert.match(stagedComparison([file('x', 'image'), file('y', 'table')]).error, /跨类型/);
  assert.match(stagedComparison([c, d, folder('e')]).error, /两份/);
});

test('removing an incompatible item makes the remaining pair ready in import order', () => {
  const a = file('sample'),
    b = file('revised');
  assert.deepEqual(stagedComparison(removeSource([folder('directory'), a, b], 0)).files, [a.value, b.value]);
  assert.deepEqual(removeSource([a, b], 0), [null, b]);
});

test('batch keeps gesture order, rejects overflow and accepts mixed document bodies', () => {
  const list = ['a', 'b', 'c', 'd', 'e'].map((id) => file(id));
  assert.deepEqual(
    stagedComparison(placeSources([null, null], list, 'next')).files,
    list.map((x) => x.value),
  );
  assert.deepEqual(placeSources([list[0], null], list.slice(1), 'b'), list);
  assert.throws(() => placeSources(list, [file('f')], 'next'), /最多/);
  assert.throws(() => placeSources([], [...list, file('f')], 'next'), /最多/);
  assert.equal(stagedComparison([file('w', 'word'), file('md')]).files.length, 2);
});

test('measured middle ellipsis preserves complete graphemes, version suffix and extension', () => {
  const measure = (s) => [...new Intl.Segmenter().segment(s)].length;
  const long = '📑合同' + 'e\u0301'.repeat(80) + '_v12.docx';
  const label = middleEllipsis(long, 21, measure);
  assert.match(label, /^📑合同.*….*_v12\.docx$/u);
  assert.equal(measure(label), 21);
  assert.ok(!label.includes('…\u0301'));
  assert.equal(middleEllipsis('a.txt', 8, measure), 'a.txt');
});

test('migration isolates the legacy active provider and round-trips saved profiles and defaults', () => {
  const old = {
    provider: 'openai',
    baseUrl: 'https://relay.example/v1',
    apiKey: 'example',
    model: 'custom',
    theme: 'dark',
  };
  const settings = readSettings(JSON.stringify(old));
  assert.equal(activeModel(settings).baseUrl, old.baseUrl);
  assert.equal(settings.providers.claude.apiKey, '');
  settings.providers.claude.apiKey = 'second';
  settings.providers.claude.auth = 'bearer';
  settings.provider = 'claude';
  settings.defaultViews = { text: 'uni', document: 'pixels', table: 'address', image: 'split' };
  const saved = readSettings(JSON.stringify(settings));
  assert.deepEqual(saved, settings);
  assert.equal(activeModel(saved).auth, 'bearer');
  for (const [family, count, mode] of [
    ['text', 2, 'uni'],
    ['text', 3, 'ov'],
    ['text', 5, 'ov'],
    ['word', 2, 'original'],
    ['pdf', 2, 'pixels'],
    ['presentation', 3, 'pixels'],
    ['table', 2, 'address'],
    ['image', 2, 'split'],
  ])
    assert.equal(defaultView(family, count, saved.defaultViews), mode);
  assert.equal(readSettings('{"defaultViews":{"text":"invalid"}}').defaultViews.text, 'split');
});

test('structured snippets preserve legacy summary and keep repeated edits separately reviewable', () => {
  const diff = (a, b) => computePairDiff({ id: 'A', lines: a }, { id: 'B', lines: b }).changes;
  const [punct, space, edit, repeat] = diff(
    ['第一条。', '甲  乙', '交付 20 件', '边界', '交付 20 件'],
    ['第一条！', '甲 乙', '交付 30 件', '边界', '交付 30 件'],
  );
  assert.deepEqual([punct.changeTag, punct.removedSnippet, punct.addedSnippet], ['punct', '。', '！']);
  assert.deepEqual(
    [space.changeTag, space.removedSnippet, space.addedSnippet],
    ['whitespace', '2 个空格', '1 个空格'],
  );
  assert.deepEqual([edit.changeTag, edit.removedSnippet, edit.addedSnippet], ['edit', '20', '30']);
  const [insert] = diff(['甲方确认'], ['甲方，确认']);
  assert.deepEqual([insert.changeTag, insert.removedSnippet, insert.addedSnippet], ['punct', '', '，']);
  assert.match(edit.summary, /改为/);
  assert.notEqual(edit.sig, repeat.sig);
  for (const [a, b, field] of [
    [[], ['a', 'b', 'c'], 'addedSnippet'],
    [['a', 'b', 'c'], [], 'removedSnippet'],
  ]) {
    const [block] = diff(a, b);
    assert.equal(block.lineCount, 3);
    assert.equal(block[field], 'a\nb');
  }
  assert.equal(diff(['原话'], ['全新句'])[0].changeTag, 'rewrite');
  assert.equal(diff(['保留'], ['', '保留'])[0].changeTag, 'whitespace');
});

test('Claude probes send only the chosen relay authentication header', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    requests.push(init);
    return Response.json({ content: [{ type: 'text', text: 'OK' }] });
  });
  const config = { provider: 'claude', baseUrl: 'https://relay.example/v1', apiKey: 'example', model: 'test' };
  for (const auth of ['bearer', 'x-api-key'])
    assert.equal(await askModel({ ...config, auth }, 'Reply with OK.', true), 'OK');
  assert.equal(requests[0].headers.Authorization, 'Bearer example');
  assert.equal(requests[0].headers['x-api-key'], undefined);
  assert.equal(requests[1].headers.Authorization, undefined);
  assert.equal(requests[1].headers['x-api-key'], 'example');
});

test('Ollama uses its own optional key for a protected endpoint', async (t) => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    seen.push(init.headers.Authorization);
    return Response.json({ message: { content: 'OK' } });
  });
  for (const key of ['', 'local-example']) {
    await askModel(
      { provider: 'ollama', model: 'local', baseUrl: 'http://127.0.0.1:11434', apiKey: key },
      'Reply with OK.',
      true,
    );
  }
  assert.deepEqual(seen, [undefined, 'Bearer local-example']);
});

test('block previews omit trailing blank lines but keep interior and all-blank lines', () => {
  for (const kind of ['a', 'd']) {
    const preview = (lines) => {
      const [change] = computePairDiff(
        { id: 'A', lines: kind === 'd' ? lines : [] },
        { id: 'B', lines: kind === 'a' ? lines : [] },
      ).changes;
      assert.equal(change.lineCount, lines.length);
      return kind === 'a' ? change.addedSnippet : change.removedSnippet;
    };
    assert.equal(preview(['条款  ', '', ' \t']), '条款  ');
    assert.equal(preview(['条款', ' \t']), '条款');
    assert.equal(preview(['条款', '', '签字', '']), '条款\n空行');
    assert.equal(preview(['', '签字', '']), '空行\n签字');
    assert.equal(preview(['', '  ', '\t']), '空行\n2 个空格');
  }
});

test('a single-sided inline edit renders only the side with a snippet', async () => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { parseHTML } = await import('linkedom');
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const { ChangeItem } = await server.ssrLoadModule('/src/components/inspector/ChangeItem.tsx');
    for (const [before, after, sides] of [
      ['甲方确认', '甲方，确认', ['added']],
      ['甲方，确认', '甲方确认', ['removed']],
      ['甲方，确认', '甲方。确认', ['removed', 'added']],
    ]) {
      const [change] = computePairDiff({ id: 'A', lines: [before] }, { id: 'B', lines: [after] }).changes;
      const html = renderToStaticMarkup(createElement(ChangeItem, { change, selected: false }));
      const rows = parseHTML(html).document.querySelectorAll('.review-snippets [data-side]');
      assert.deepEqual(Array.from(rows, row => row.getAttribute('data-side')), sides);
    }
  } finally {
    await server.close();
  }
});
