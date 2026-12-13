import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const publisher = fileURLToPath(new URL('../../scripts/publish-mac-release.sh', import.meta.url));
const mockGh = `#!/bin/bash
echo "$*" >> "$CALLS"
case "$1 $2" in
  "release view")
    if [[ -z "$EXISTING" ]]; then exit 1; fi
    echo "$EXISTING" ;;
  "release upload") exit "$UPLOAD_EXIT" ;;
  "api repos/fixture/Pentim/releases/latest") jq -n --arg latest "$LATEST" '{tag_name:$latest}' ;;
esac
`;
async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pentim-publish-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const name = 'Pentim-0.1.10-arm64.dmg';
  const win = 'Pentim-0.1.10-x64-setup.exe';
  const update = 'Pentim-0.1.10-arm64.app.tar.gz';
  const bytes = 'verified installer';
  const sha = createHash('sha256').update(bytes).digest('hex');
  const calls = join(dir, 'calls');
  await Promise.all([
    writeFile(join(dir, 'gh'), mockGh, { mode: 0o700 }),
    writeFile(calls, ''),
    writeFile(join(dir, name), bytes),
    writeFile(join(dir, win), bytes),
    writeFile(join(dir, win + '.sig'), options.winSignature ?? 'win-signature'),
    writeFile(join(dir, win + '.sha256'), (options.winChecksum ?? sha) + '  ' + win + (options.lineEnding ?? '\r\n')),
    writeFile(join(dir, update), 'signed archive'),
    writeFile(join(dir, update + '.sig'), options.signature ?? 'test-signature\n'),
    writeFile(join(dir, name + '.sha256'), (options.checksum ?? sha) + '  ' + name + '\n'),
  ]);
  const env = { ...process.env, GITHUB_REPOSITORY: 'fixture/Pentim', PATH: dir + ':' + process.env.PATH,
    CALLS: calls, EXISTING: options.existing ?? '', UPLOAD_EXIT: options.uploadExit ?? '0', LATEST: options.latest ?? 'v0.1.9' };
  const result = spawnSync('bash', [publisher, 'v0.1.10', dir], { env, encoding: 'utf8' });
  return { dir, name, sha, status: result.status, calls: await readFile(calls, 'utf8') };
}

test('publish only after all assets upload, with a matching manifest', async t => {
  const run = await fixture(t);
  assert.equal(run.status, 0);
  const win = 'Pentim-0.1.10-x64-setup.exe';
  assert.equal(await readFile(join(run.dir, win + '.sha256'), 'utf8'), run.sha + '  ' + win + '\n');
  assert.match(run.calls, /release create .*--draft.*\nrelease upload .*\.dmg .*\.dmg\.sha256 pentim-release.json.*\napi .*\nrelease edit .*--draft=false --latest=true/);
  assert.deepEqual(JSON.parse(await readFile(join(run.dir, 'pentim-release.json'))),
    { version: '0.1.10', sha256: run.sha, bytes: 18, platforms: { 'darwin-aarch64': {
      url: 'https://github.com/fixture/Pentim/releases/download/v0.1.10/Pentim-0.1.10-arm64.app.tar.gz',
      signature: 'test-signature',
    }, 'windows-x86_64': {
      url: 'https://github.com/fixture/Pentim/releases/download/v0.1.10/Pentim-0.1.10-x64-setup.exe',
      signature: 'win-signature', sha256: run.sha, bytes: 18,
    } } });
  assert.match(run.calls, /release upload .*Pentim-0.1.10-arm64.app.tar.gz Pentim-0.1.10-arm64.app.tar.gz.sig/);
});

test('corrupt bytes and interrupted uploads cannot publish', async t => {
  for (const options of [{ winSignature: '' }, { winChecksum: '0'.repeat(64) }]) {
    const invalid = await fixture(t, options);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.calls, '');
  }
  const unsigned = await fixture(t, { signature: '' });
  assert.notEqual(unsigned.status, 0);
  assert.equal(unsigned.calls, '');
  const corrupt = await fixture(t, { checksum: '0'.repeat(64) });
  assert.notEqual(corrupt.status, 0);
  assert.equal(corrupt.calls, '');
  const interrupted = await fixture(t, { existing: '{"isDraft":true}', uploadExit: '1' });
  assert.notEqual(interrupted.status, 0);
  assert.doesNotMatch(interrupted.calls, /release create|release edit/);
});

test('publishing an older tag keeps the newer release on the website', async t => {
  const run = await fixture(t, { latest: 'v0.2.0', lineEnding: '\n' });
  assert.equal(run.status, 0);
  assert.match(run.calls, /release edit .*--latest=false/);
});

test('retry leaves the published assets untouched', async t => {
  const existing = { isDraft: false, isPrerelease: false,
    assets: ['Pentim-0.1.10-x64-setup.exe', 'Pentim-0.1.10-x64-setup.exe.sig', 'Pentim-0.1.10-x64-setup.exe.sha256',
      'Pentim-0.1.10-arm64.dmg', 'Pentim-0.1.10-arm64.dmg.sha256', 'pentim-release.json',
      'Pentim-0.1.10-arm64.app.tar.gz', 'Pentim-0.1.10-arm64.app.tar.gz.sig']
      .map(name => ({ name, state: 'uploaded' })) };
  const run = await fixture(t, { existing: JSON.stringify(existing) });
  assert.equal(run.status, 0);
  assert.doesNotMatch(run.calls, /release upload|release edit/);
});
