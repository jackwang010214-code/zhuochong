// 动图时长表与待机动作挑选逻辑的单元测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';
import {CLIP_MS, IDLE_ACTIONS, actionMs, clipMs, pickIdleAction} from '../src/vue/pet/clipTiming.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// 直接读动图文件，累加每一帧的停留时间（毫秒）。
function webpDuration(file) {
  const bytes = readFileSync(file);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${file} 不是 WebP`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${file} 不是 WebP`);
  let total = 0;
  let offset = 12;
  let frames = 0;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'ANMF') {
      frames += 1;
      total += bytes[body + 12] | (bytes[body + 13] << 8) | (bytes[body + 14] << 16);
    }
    offset = body + size + (size % 2);
  }
  assert.ok(frames > 0, `${file} 没有动画帧`);
  return total;
}

for (const [skin, folder] of [['golden', 'assets/pet'], ['keyword', 'assets/skins/pet']]) {
  test(`时长表与 ${skin} 皮肤的实际动图一致`, () => {
    for (const name of readdirSync(join(root, folder)).filter(file => file.endsWith('.webp'))) {
      const clip = name.replace('.webp', '');
      assert.equal(clipMs(skin, clip), webpDuration(join(root, folder, name)), `${skin}/${clip} 的时长表过期了`);
    }
    for (const clip of Object.keys(CLIP_MS[skin])) {
      assert.ok(readdirSync(join(root, folder)).includes(`${clip}.webp`), `${skin}/${clip} 没有对应的动图`);
    }
  });
}

test('动作时长总是整数轮，且至少播一轮', () => {
  for (const skin of Object.keys(CLIP_MS)) {
    for (const clip of Object.keys(CLIP_MS[skin])) {
      assert.equal(actionMs(skin, clip, 1), clipMs(skin, clip));
      assert.equal(actionMs(skin, clip, 3), clipMs(skin, clip) * 3);
      assert.equal(actionMs(skin, clip, 0), clipMs(skin, clip));
      assert.equal(actionMs(skin, clip, 1.4), clipMs(skin, clip));
    }
  }
  assert.equal(actionMs('未知皮肤', 'wave', 1), clipMs('golden', 'wave'));
  assert.equal(clipMs('golden', '不存在的动作'), 1200);
});

test('精力不足时待机动作是打瞌睡', () => {
  assert.equal(pickIdleAction(() => 0, 'doze', 10), 'doze');
  assert.equal(pickIdleAction(() => 0, '', 27.9), 'doze');
});

test('待机动作不会连续重复，且都来自动作列表', () => {
  for (let index = 0; index < 200; index += 1) {
    const last = IDLE_ACTIONS[index % IDLE_ACTIONS.length];
    const pick = pickIdleAction(Math.random, last, 100);
    assert.ok(IDLE_ACTIONS.includes(pick));
    assert.notEqual(pick, last);
  }
  assert.equal(pickIdleAction(() => 0.999, 'salute', 100), 'wave');
  assert.equal(pickIdleAction(() => 0, '', 100), 'stretch');
});
