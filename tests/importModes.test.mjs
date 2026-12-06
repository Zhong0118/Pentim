import assert from 'node:assert/strict';
import test from 'node:test';
import { askModel } from '../src/lib/ai.ts';
import { compareFolders } from '../src/lib/folders.ts';
import { compareWorkbooks } from '../src/lib/comparison/workbook.ts';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import { asFile, asFolder, droppedCandidates, nativeCandidates, placeSources, readImport } from '../src/lib/importSources.ts';
import { readBrowserFile } from '../src/lib/fileIO.ts';
import { clipboardCandidates } from '../src/lib/clipboardImport.ts';

test('原生导入先检查槽位：一次六份、四加二均零读取，满五份替换一份只读一次', async () => {
  globalThis.window = {};
  const reads = [];
  mockIPC((cmd, args) => {
    if (cmd === 'inspect_paths') return args.paths.map(() => 'file');
    if (cmd === 'local_file_stamp') return 'test-file';
    if (cmd === 'read_local_file') { reads.push(args.path); return [65]; }
    throw Error(cmd);
  });
  try {
    const stage = Array.from({ length: 5 }, (_, i) => asFile({ name: String(i), family: 'text', formatLabel: '纯文本' }));
    const read = async (slots, n, target) => readImport(slots, target,
      await nativeCandidates(Array.from({ length: n }, (_, i) => '/v' + i)), () => {});
    await assert.rejects(read([null, null], 6, 'b'), /最多.*5/);
    await assert.rejects(read(stage.slice(0, 4), 2, 'next'), /最多.*5/);
    assert.deepEqual(reads, []);
    const placed = placeSources(stage, await read(stage, 1, 'b'), 'b');
    assert.deepEqual(placed.map(s => s.value.name), ['0', 'v0', '2', '3', '4']);
    assert.deepEqual(reads, ['/v0']);
  } finally { clearMocks(); delete globalThis.window; }
});

test('目录超额在读取目录项前拒绝，替换已有目录仍可用', async () => {
  let scans = 0;
  const item = { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: '目录',
    createReader() { scans++; return { readEntries(ok) { ok([]); } }; },
  }) };
  const stage = [asFolder({ name: 'A' }), asFolder({ name: 'B' })];
  const candidates = droppedCandidates({ items: [item], files: [] });
  await assert.rejects(readImport(stage, 'next', candidates, () => {}), /两份/);
  assert.equal(scans, 0);
  await readImport(stage, 'a', candidates, () => {});
  assert.equal(scans, 1);
});

test('粘贴按钮先统计剪贴板中的文件，超额时不请求图片数据', async () => {
  let blobs = 0;
  const item = { types: ['image/png'], async getType() { blobs++; return new Blob(); } };
  const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [item, item] } });
  try {
    const candidates = await clipboardCandidates(() => 'E');
    await assert.rejects(readImport(Array(4).fill(asFile({})), 'next', candidates, () => {}, true), /最多.*5/);
    assert.equal(blobs, 0);
  } finally {
    if (previous) Object.defineProperty(navigator, 'clipboard', previous);
    else delete navigator.clipboard;
  }
});

test('单字节二进制与含 NUL 的文件都报告文件名和原因，无扩展名 Unicode 正文仍可比', async () => {
  for (const data of [[0xff], [0xfe], [65, 0, 66], [65, 0x1f, 66]])
    await assert.rejects(readBrowserFile(new File([Uint8Array.from(data)], '合同.txt')), /合同\.txt.*正文/);
  for (const ext of ['csv', 'tsv'])
    await assert.rejects(readBrowserFile(new File([Uint8Array.of(0xff)], '合同.' + ext)), /合同\.(csv|tsv).*正文/);
  for (const contents of ['甲\r\n乙', Uint8Array.of(0xff, 0xfe, 0x32, 0x75, 10, 0, 0x59, 0x4e)])
    assert.deepEqual((await readBrowserFile(new File([contents], '合同'))).lines, ['甲', '乙']);
});

test('文件夹按路径与实际字节区分文件、空目录及同名类型改变', async () => {
  const file = text => new File([text], 'file');
  const folder = entries => ({ name: 'folder', entries: new Map(entries) });
  const a = folder([['x', file('1')], ['empty', null], ['nested', null], ['nested/y', file('same')]]);
  const b = folder([['x', file('2')], ['empty', file('')], ['nested', null], ['nested/y', file('same')], ['new', null]]);
  assert.deepEqual((await compareFolders(a,b)).map(r => [r.path,r.status]),
    [['empty','modified'],['nested','same'],['nested/y','same'],['new','added'],['x','modified']]);
});

test('Excel 可选择对齐内容或按原行号检查插行后的地址变化', () => {
  function book(values) { return [{ name: 'Sheet', rows: values.map((value,i) =>
    ({number:i+1,cells:[{column:0,address:'A'+(i+1),type:'text',value}]})) }]; }
  const a = book(['ID','One','Two']), b = book(['ID','New','One','Two']);
  assert.equal(compareWorkbooks(a,b)[0].changes.length,1);
  assert.equal(compareWorkbooks(a,b,true)[0].changes.length,3);
});

test('测试与解读使用相同模型协议，支持完整中转路径和异常响应', async t => {
  let captured;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    captured = { url: String(url), ...init };
    return Response.json({choices:[{message:{content:'OK'}}]});
  });
  const cfg = {provider:'openai',model:'local-model',baseUrl:'https://relay.example/custom/v1/',apiKey:'test-key'};
  assert.equal(await askModel(cfg,'Reply with OK.',true),'OK');
  assert.equal(captured.url,'https://relay.example/custom/v1/chat/completions');
  assert.equal(captured.headers.Authorization,'Bearer test-key');
  assert.deepEqual(JSON.parse(captured.body).messages,[{role:'user',content:'Reply with OK.'}]);
  fetch.mock.mockImplementation(async () => new Response('login page'));
  await assert.rejects(askModel({...cfg,baseUrl:captured.url},'extract'),/JSON/);
  fetch.mock.mockImplementation(async () => new Response('denied',{status:401}));
  await assert.rejects(askModel(cfg,'extract'),/401/);
  fetch.mock.mockImplementation(async (url,init) => {
    assert.match(String(url),/v1\/messages$/); assert.equal(init.headers['x-api-key'],'test-key');
    return Response.json({content:[{type:'text',text:'claude'}]});
  });
  assert.equal(await askModel({...cfg,provider:'claude',baseUrl:'https://relay.example'},'extract'),'claude');
  fetch.mock.mockImplementation(async url => {
    assert.match(String(url),/api\/chat$/); return Response.json({message:{content:'ollama'}});
  });
  assert.equal(await askModel({...cfg,provider:'ollama',baseUrl:'http://127.0.0.1:11434'},'extract'),'ollama');
});
