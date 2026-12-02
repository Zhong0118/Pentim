import assert from 'node:assert/strict';
import test from 'node:test';
import { askModel } from '../src/lib/ai.ts';
import { compareFolders } from '../src/lib/folders.ts';
import { compareWorkbooks } from '../src/lib/comparison/workbook.ts';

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
