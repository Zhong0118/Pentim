import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Tauri's bundler patches the first bundle marker, then restores the raw
// cargo output. Compare every installed byte against the expected NSIS build.
const expected = await readFile('src-tauri/target/release/pentim.exe');
const offset = expected.indexOf('__TAURI_BUNDLE_TYPE_VAR_UNK');
assert.ok(offset >= 0, 'Missing Tauri bundle marker');
expected.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset, 'ascii');
assert.ok(expected.equals(await readFile(process.argv[2])), 'Installed executable does not match the NSIS build');
