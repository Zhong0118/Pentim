import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
import { parseHTML } from 'linkedom';
import { createServer } from 'vite';
import { createAiCache } from '../src/lib/aiCache.ts';

test('真实卡片收起再展开零请求，重新挂载命中缓存，重新解读仅刷新当前结果', async () => {
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  try {
    const { ExcerptExplanation } = await server.ssrLoadModule('/src/components/inspector/ExcerptExplanation.tsx');
    const cache = createAiCache();
    let requests = 0;
    const review = {
      aiScope: 'relay',
      explain: (a, b, refresh) => cache.resolve(a + b, async () => 'note' + ++requests, refresh),
    };
    const render = (id) =>
      act(() => root.render(createElement(ExcerptExplanation, { key: id, review, left: 'a', right: 'b' })));
    const click = (label) =>
      act(async () => {
        const b = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === label);
        assert.ok(b, label);
        b.click();
      });
    await render(1);
    assert.equal(requests, 0);
    await click('解读这处');
    assert.match(document.body.textContent, /校对参考 · 仅供参考.*note1/);
    await click('收起解读');
    assert.doesNotMatch(document.body.textContent, /note1/);
    await click('解读这处');
    assert.equal(requests, 1);
    assert.match(document.body.textContent, /已缓存 · 仅供参考.*note1/);
    await render(2);
    await click('解读这处');
    assert.equal(requests, 1);
    assert.match(document.body.textContent, /已缓存 · 仅供参考.*note1/);
    await click('重新解读');
    assert.equal(requests, 2);
    assert.match(document.body.textContent, /校对参考 · 仅供参考.*note2/);
  } finally {
    await act(() => root.unmount());
    await server.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
