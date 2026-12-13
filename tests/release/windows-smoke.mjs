// On the disposable Windows runner, drive the installed WebView2 app with a
// temporary profile. Debugging is enabled only for this child process.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Tauri's bundler patches the first bundle marker, then restores the raw
// cargo output. Compare every installed byte against the expected NSIS build.
const expected = await readFile('src-tauri/target/release/pentim.exe');
const offset = expected.indexOf('__TAURI_BUNDLE_TYPE_VAR_UNK');
assert.ok(offset >= 0, 'Missing Tauri bundle marker');
expected.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset, 'ascii');
assert.ok(expected.equals(await readFile(process.argv[2])), 'Installed executable does not match the NSIS build');

const endpoint = 'http://127.0.0.1:9222';
const app = spawn(process.argv[2], [], { env: {
  ...process.env,
  WEBVIEW2_USER_DATA_FOLDER: await mkdtemp(join(tmpdir(), 'pentim-webview-')),
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222',
}});
let browser;
try {
  for (let i = 0; i < 90; i++) {
    assert.equal(app.exitCode, null, 'Installed app exited');
    if (await fetch(endpoint + '/json/version').then(r => r.ok).catch(() => false)) break;
    await delay(500);
  }
  browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  async function findPage(isPreview) {
    for (let i = 0; i < 100; i++) {
      const pages = browser.contexts().flatMap(c => c.pages());
      const page = pages.find(p => p.url().includes('tauri.localhost') && p.url().includes('preview=') === isPreview);
      if (page) return page;
      await delay(200);
    }
    throw new Error('No WebView2 page found for ' + (isPreview ? 'preview' : 'workspace'));
  }
  const page = await findPage(false);
  page.setDefaultTimeout(20000);
  await page.getByRole('button', { name: /双稿校对/ }).first().click();
  const original = page.getByRole('button', { name: /快速查看原件 · 左侧/ });
  await original.waitFor();
  await original.click();
  const viewer = await findPage(true);
  viewer.setDefaultTimeout(20000);
  await viewer.locator('.preview-window').waitFor();
  await viewer.getByText(/Ctrl\+滚轮缩放/).waitFor();
  const file = viewer.locator('header strong');
  const title = await file.innerText();
  assert.ok((await viewer.locator('.preview-page').innerText()).trim());
  await viewer.keyboard.press('ArrowRight');
  await viewer.getByRole('button', { name: 'B', exact: true, pressed: true }).waitFor();
  assert.notEqual(await file.innerText(), title);
  await viewer.getByRole('button', { name: '放大', exact: true }).click();
  await viewer.getByText('125%', { exact: true }).waitFor();
  await Promise.all([viewer.waitForEvent('close', { timeout: 10000 }), viewer.keyboard.down('Escape').catch(e => { if (!viewer.isClosed()) throw e; })]);
  await original.waitFor();
  console.log('Installed Windows build passed comparison, preview, version switch, zoom and Esc');
} finally {
  for (const page of browser?.contexts().flatMap(c => c.pages()) ?? []) {
    if (!page.isClosed()) console.log(page.url(), (await page.locator('body').innerText({ timeout: 2000 }).catch(() => '')).slice(0, 250));
  }
  await browser?.close();
  app.kill();
}
