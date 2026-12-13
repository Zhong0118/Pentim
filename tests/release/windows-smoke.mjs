// On the disposable Windows runner, drive the installed WebView2 app with a
// temporary profile. Debugging is enabled only for this child process.
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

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
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] ?? await ctx.waitForEvent('page', { timeout: 20000 });
  page.setDefaultTimeout(20000);
  await page.getByRole('button', { name: /双稿校对/ }).first().click();
  const original = page.getByRole('button', { name: /快速查看原件 · 左侧/ });
  await original.waitFor();
  const child = ctx.waitForEvent('page', { timeout: 20000 });
  await original.click();
  const viewer = await child;
  viewer.setDefaultTimeout(20000);
  await viewer.locator('.preview-window').waitFor();
  const file = viewer.locator('header strong');
  const title = await file.innerText();
  assert.ok((await viewer.locator('.preview-page').innerText()).trim());
  await viewer.keyboard.press('ArrowRight');
  await viewer.getByRole('button', { name: 'B', exact: true, pressed: true }).waitFor();
  assert.notEqual(await file.innerText(), title);
  await viewer.getByRole('button', { name: '放大', exact: true }).click();
  await viewer.getByText('125%', { exact: true }).waitFor();
  await Promise.all([viewer.waitForEvent('close', { timeout: 10000 }), viewer.keyboard.press('Escape')]);
  await original.waitFor();
  console.log('Installed Windows build passed comparison, preview, version switch, zoom and Esc');
} finally {
  for (const page of browser?.contexts().flatMap(c => c.pages()) ?? []) {
    if (!page.isClosed()) console.log(page.url(), (await page.locator('body').innerText({ timeout: 2000 }).catch(() => '')).slice(0, 250));
  }
  await browser?.close();
  app.kill();
}
