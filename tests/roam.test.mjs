import test from 'node:test';
import assert from 'node:assert/strict';
import {clampToArea, planWalk, positionVisible, MARGIN} from '../src/roam.js';

const area = {x: 0, y: 0, width: 1920, height: 1040};
const size = {width: 236, height: 304};

test('clampToArea 把窗口限制在工作区内', () => {
  assert.deepEqual(clampToArea(-100, -100, area, size), {x: MARGIN, y: MARGIN});
  assert.deepEqual(clampToArea(5000, 5000, area, size), {x: 1920 - 236 - MARGIN, y: 1040 - 304 - MARGIN});
  assert.deepEqual(clampToArea(800, 500, area, size), {x: 800, y: 500});
});

test('clampToArea 兼容小于桌宠尺寸的可用区域', () => {
  const tiny = {x: 0, y: 0, width: 100, height: 100};
  assert.deepEqual(clampToArea(50, 50, tiny, size), {x: MARGIN, y: MARGIN});
});

test('planWalk 只在有空间的方向上选择目标，并保持安全距离', () => {
  const walk = planWalk({x: 800, area, size, random: () => 0.9});
  assert.equal(walk.direction, 'right');
  assert.ok(walk.targetX <= 1920 - 236 - MARGIN);
  assert.ok(walk.targetX - 800 >= 90);

  const left = planWalk({x: 1720, area, size, random: () => 0});
  assert.equal(left.direction, 'left');
  assert.ok(left.targetX < 1720);

  const stuck = planWalk({x: 1920 - 236 - MARGIN, area, size, random: () => 0.99});
  assert.equal(stuck.direction, 'left');
});

test('planWalk 在空间不足时返回 null', () => {
  assert.equal(planWalk({x: 10, area: {x: 0, y: 0, width: 260, height: 400}, size}), null);
  const narrow = planWalk({x: 500, area: {x: 0, y: 0, width: 300, height: 400}, size});
  assert.equal(narrow, null);
});

test('positionVisible 判断窗口是否仍在工作区里', () => {
  assert.equal(positionVisible(800, 500, area, size), true);
  assert.equal(positionVisible(5000, 500, area, size), false);
  assert.equal(positionVisible(-300, 500, area, size), false);
});

test('clampToArea 在带负偏移的显示器工作区同样生效', () => {
  const second = {x: -1920, y: 0, width: 1920, height: 1080};
  assert.deepEqual(clampToArea(-5000, -500, second, size), {x: -1920 + MARGIN, y: MARGIN});
  assert.deepEqual(clampToArea(100, 100, second, size),
    {x: second.x + second.width - size.width - MARGIN, y: 100});
  assert.equal(positionVisible(-5000, -500, second, size), false);
  assert.equal(positionVisible(-600, 500, second, size), true);
});

test('planWalk 在偏移工作区内不会越过边界', () => {
  const second = {x: -1920, y: 0, width: 1920, height: 1080};
  const x = second.x + second.width - size.width - MARGIN - 10;
  const walk = planWalk({x, area: second, size, random: () => 0.99});
  assert.equal(walk.direction, 'left');
  assert.ok(walk.targetX >= second.x + MARGIN);
  assert.ok(walk.targetX <= second.x + second.width - size.width - MARGIN);
});
