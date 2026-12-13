import assert from 'node:assert/strict';
import test from 'node:test';
import { childPath, fileName, pathParts } from '../src/lib/platform.ts';

test('Windows 盘符、UNC 和长路径保留根目录，文件清单使用统一相对路径', () => {
  for (const root of ['D:\\', 'D:\\校样', '\\\\server\\share', '\\\\?\\C:\\校样', '\\\\?\\UNC\\server\\share']) {
    const path = childPath(root, '合同/初稿.docx');
    assert.equal(path, root.replace(/\\$/, '') + '\\合同\\初稿.docx');
    assert.equal(fileName(path), '初稿.docx');
    assert.deepEqual(pathParts(path).slice(-2), ['合同', '初稿.docx']);
  }
  assert.equal(fileName('C:/Users/editor/file.txt'), 'file.txt');
  assert.equal(childPath('/Users/test/', '校样/a\\b'), '/Users/test/校样/a\\b');
  assert.equal(fileName('/tmp/a\\b'), 'a\\b');
});
