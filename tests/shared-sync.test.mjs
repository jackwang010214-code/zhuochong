import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pairs = ['core.js', 'api.js', 'rules.json'];

test('浏览器扩展内嵌的规则副本与 shared/ 保持一致', () => {
  for (const name of pairs) {
    const shared = readFileSync(join(root, 'shared', name), 'utf8');
    const copied = readFileSync(join(root, 'browser-extension', name), 'utf8');
    assert.equal(copied, shared, `browser-extension/${name} 与 shared/${name} 不一致，请同步后再发布`);
  }
});
