import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webkit } from 'playwright';
import { preview } from 'vite';

export async function openDesktop(t, compareFolders) {
  const dir = await mkdtemp(join(tmpdir(), 'pentim-refresh-'));
  const site = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
  const browser = await webkit.launch();
  t.after(async () => { await browser.close(); await site.close(); await rm(dir, { recursive: true, force: true }); });
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  const dialogs = [], reads = [], checks = [];
  let delayedRead;
  await page.exposeFunction('desktopInvoke', async (cmd, args) => {
    if (cmd === 'plugin:dialog|open') return dialogs.shift();
    if (cmd === 'inspect_paths') return Promise.all(args.paths.map(async path => (await stat(path)).isFile() ? 'file' : 'directory'));
    if (cmd === 'compare_folders' && compareFolders) return compareFolders(args);
    if (cmd === 'local_file_stamp') {
      const s = await stat(args.path, { bigint: true });
      checks.push(args.path);
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join('/');
    }
    if (cmd === 'read_local_file') {
      reads.push(args.path);
      const bytes = await readFile(args.path);
      if (args.path === delayedRead?.path) {
        const wait = delayedRead;
        delayedRead = undefined;
        wait.started.resolve();
        await wait.release.promise;
      }
      return Array.from(bytes);
    }
    throw Error('Unexpected desktop command: ' + cmd);
  });
  await page.route('**/desktop-mocks.js', route => route.fulfill({
    contentType: 'text/javascript', body: readMocks,
  }));
  await page.route('**/assets/index-*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: "import {mockIPC, mockWindows} from '/desktop-mocks.js'; mockWindows('main'); mockIPC(window.desktopInvoke, {shouldMockEvents:true});\n" + await response.text() });
  });
  await page.goto(site.resolvedUrls.local[0]);
  const focus = () => page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'tauri://focus' }));
  const button = name => page.getByRole('button', { name, exact: true });
  function pauseRead(path) {
    const wait = { path, started: Promise.withResolvers(), release: Promise.withResolvers() };
    delayedRead = wait;
    return wait;
  }
  return { page, dir, dialogs, reads, checks, focus, button, pauseRead };
}

const readMocks = await readFile(new URL(import.meta.resolve('@tauri-apps/api/mocks')), 'utf8');
