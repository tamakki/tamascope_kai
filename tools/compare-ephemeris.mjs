import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async name => (await readFile(`.build/output/${name}.tsv`, 'utf8')).trim().split(/\r?\n/);
const [native, wasm] = await Promise.all([read('native'), read('wasm')]);
assert.equal(native.length, wasm.length);
assert.equal(native[0], '2.10.04');
assert.equal(wasm[0], native[0]);

let angles = 0;
let labels = 0;
let maximum = 0;
for (let index = 1; index < native.length; index++) {
  const fields = native[index].split('\t');
  const wasmFields = wasm[index].split('\t');
  assert.deepEqual(wasmFields.slice(0, 3), fields.slice(0, 3), `row ${index}`);
  if (fields[0] !== 'angle') {
    assert.equal(wasmFields[3], fields[3], `${fields[1]} at row ${index}`);
    labels++;
    continue;
  }
  const gap = Math.abs(Number(fields[3]) - Number(wasmFields[3]));
  const arcseconds = Math.min(gap, 360 - gap) * 3600;
  assert(Number.isFinite(arcseconds) && arcseconds <= 0.001, `${fields[1]} at row ${index}: ${arcseconds}`);
  maximum = Math.max(maximum, arcseconds);
  angles++;
}
assert(angles > 2000 && labels > 5000, 'incomplete output');
console.log(JSON.stringify({ version: native[0], angles, labels, maxArcseconds: maximum }));
