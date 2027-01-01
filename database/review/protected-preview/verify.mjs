// Local check only. Does not materialise, bind or execute any release input.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const root = new URL('./', import.meta.url);
const read = file => readFileSync(new URL(file, root));
const manifest = JSON.parse(read('files.json'));
const sha = b => createHash('sha256').update(b).digest('hex');
assert.equal(sha(JSON.stringify(manifest)), '0ea088faf724c6d30ccf81df9a1acc685e4840d504ef60d3a0bde7c10ec94656');
const entries = Object.values(manifest.files).flatMap(group => Object.values(group));
const bases = entries.filter(e => e.source.startsWith('base/'));
const input = bases.map(e => manifest.baseline + ':' + e.source.slice(5) + '\n').join('');
const batch = execFileSync('git', ['cat-file', '--batch'], {
  cwd: root, windowsHide: true, input, maxBuffer: 128 * 1024 * 1024
});
let at = 0;
for (const {source, sha256} of entries) {
  let bytes;
  if (source.startsWith('base/')) {
    const end = batch.indexOf(10, at);
    const header = batch.toString('ascii', at, end);
    assert.match(header, /^[a-f0-9]+ blob \d+$/, source);
    const size = Number(header.split(' ')[2]);
    bytes = batch.subarray(end + 1, end + 1 + size);
    at = end + 2 + size;
  } else {
    assert(source.startsWith('source/') && source.endsWith('.source') && !source.includes('..'));
    bytes = read(source);
  }
  assert.equal(sha(bytes.includes(0) ? bytes : bytes.toString().replaceAll('\r\n','\n')), sha256, source);
}
assert.equal(at, batch.length);
console.log('Verified', entries.length, 'review inputs. No target selected.');
