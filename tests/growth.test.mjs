import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, applyDecay, care, awardWork, viewOf,
  xpForLevel, stageFor, statusOf, dayKey, MAX_LEVEL, DAILY_XP_CAP, WORK_DAILY_LIMIT
} from '../src/growth.js';

const close = (actual, expected, epsilon = 1e-6) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const at = new Date(2026, 10, 28, 10, 0, 0).getTime(); // 2026-11-28 10:00 本地时间

test('默认状态：1 级、见习搭档、经验条从 0 开始', () => {
  const state = defaultState(at);
  const view = viewOf(state, at);
  assert.equal(view.level, 1);
  assert.equal(view.stage.name, '见习搭档');
  assert.equal(view.xpNeeded, xpForLevel(1));
  assert.equal(view.xp, 0);
  assert.equal(view.status.key, 'ok');
  assert.equal(view.stats.hunger, 78);
  assert.equal(view.achievements.length, 10);
  assert.ok(view.achievements.every(a => !a.unlocked));
});

test('时间衰减：饱食度/心情下降，精力回升，且不修改原状态', () => {
  const state = defaultState(at);
  const later = at + 2 * 3600000;
  const next = applyDecay(state, later);
  close(next.hunger, 78 - 2.6 * 2, 1e-9);
  close(next.mood, 82 - 1.7 * 2, 1e-9);
  close(next.energy, 90 + 4.5 * 2, 1e-9);
  assert.equal(next.updatedAt, later);
  assert.equal(state.hunger, 78, '不应修改入参');
  assert.equal(state.updatedAt, at);
});

test('精力上限 100，长时间不互动也不会变成负数', () => {
  const state = defaultState(at);
  const next = applyDecay(state, at + 24 * 14 * 3600000);
  assert.equal(next.energy, 100);
  assert.equal(next.hunger, 0);
  assert.equal(next.mood, 0);
});

test('投喂：提升饱食度、经验与亲密度，并进入冷却', () => {
  const state = defaultState(at);
  const result = care(state, 'feed', at);
  assert.equal(result.ok, true);
  assert.equal(result.state.hunger, 96);
  assert.equal(result.state.mood, 85);
  assert.equal(result.state.xp, 10);
  assert.equal(result.state.bond, 1);
  assert.equal(result.state.careCount, 1);
  assert.equal(result.state.feedCount, 1);
  assert.equal(result.state.daily.care, 1);
  assert.equal(result.state.streak, 1);
  assert.equal(result.state.cooldowns.feed, at + 45000);
  assert.match(result.state.log[0].text, /小饼干/);
  assert.equal(result.unlocked[0].id, 'first');

  const blocked = care(result.state, 'feed', at + 1000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'cooldown');
  assert.ok(blocked.remaining > 40000);

  const again = care(result.state, 'feed', at + 45000);
  assert.equal(again.ok, true);
});

test('陪玩需要精力，精力不足时拒绝并给出提示', () => {
  const state = {...defaultState(at), energy: 10, updatedAt: at};
  const result = care(state, 'play', at);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'tired');
  assert.match(result.message, /精力/);
  assert.equal(result.state.playCount, 0);
});

test('经验溢出会升级，并保留多余经验', () => {
  const state = {...defaultState(at), xp: 55, updatedAt: at};
  const result = care(state, 'feed', at);
  assert.equal(result.ok, true);
  assert.equal(result.leveledUp, true);
  assert.equal(result.state.level, 2);
  assert.equal(result.state.xp, 5);
  assert.equal(result.unlocked.some(x => x.id === 'level5'), false);
});

test('等级封顶后经验不会无限累积', () => {
  const state = {...defaultState(at), level: MAX_LEVEL, xp: 99999, updatedAt: at};
  const next = normalizeState(state, at);
  assert.equal(next.level, MAX_LEVEL);
  assert.ok(next.xp <= xpForLevel(MAX_LEVEL));
  assert.equal(viewOf(next, at).xpPercent, 100);
  assert.equal(viewOf(next, at).isMax, true);
});

test('阶段按等级划分', () => {
  assert.equal(stageFor(1).name, '见习搭档');
  assert.equal(stageFor(3).name, '见习搭档');
  assert.equal(stageFor(4).name, '默契搭档');
  assert.equal(stageFor(7).name, '资深搭档');
  assert.equal(stageFor(11).name, '王牌搭档');
  assert.equal(stageFor(16).name, '黄金传说');
  assert.equal(stageFor(20).name, '黄金传说');
});

test('连续陪伴：同日不重复累加，断一天重新计数', () => {
  const t1 = at;
  const t2 = t1 + 86400000;
  const t3 = t2 + 86400000;
  let state = care(defaultState(t1), 'pet', t1).state;
  assert.equal(state.streak, 1);
  state = care(state, 'pet', t2).state;
  assert.equal(state.streak, 2);
  state = care(state, 'pet', t3 + 2 * 86400000).state;
  assert.equal(state.streak, 1, '中断一天后从 1 重新开始');
  assert.equal(state.lastCareDay, dayKey(t3 + 2 * 86400000));
});

test('每日经验上限生效，但仍可互动', () => {
  const state = {...defaultState(at), daily: {day: dayKey(at), care: 5, work: 10, xp: 198}, updatedAt: at};
  const result = care(state, 'pet', at);
  assert.equal(result.ok, true);
  assert.equal(result.xpGain, 2);
  assert.equal(result.capped, true);
  assert.equal(result.state.daily.xp, DAILY_XP_CAP);
  assert.equal(result.state.mood, 89);
});

test('并肩作战：每次识别给经验，达到每日上限后不再增加', () => {
  let state = defaultState(at);
  let awarded = 0;
  for (let i = 0; i < WORK_DAILY_LIMIT + 3; i += 1) {
    const result = awardWork(state, at);
    state = result.state;
    if (result.xpGain > 0) awarded += 1;
  }
  assert.equal(awarded, WORK_DAILY_LIMIT);
  assert.equal(state.workCount, WORK_DAILY_LIMIT + 3);
  assert.equal(state.daily.work, WORK_DAILY_LIMIT);
  assert.equal(state.daily.xp, WORK_DAILY_LIMIT * 8);
  assert.ok(state.achievements.work10, '完成 10 次识别应解锁里程碑');
});

test('状态文案随数值变化', () => {
  assert.equal(statusOf({hunger: 10, mood: 80, energy: 80}).key, 'hungry');
  assert.equal(statusOf({hunger: 80, mood: 10, energy: 80}).key, 'low');
  assert.equal(statusOf({hunger: 80, mood: 80, energy: 10}).key, 'tired');
  assert.equal(statusOf({hunger: 30, mood: 80, energy: 80}).key, 'peckish');
  assert.equal(statusOf({hunger: 50, mood: 50, energy: 80}).text, '有点安静');
  assert.equal(statusOf({hunger: 90, mood: 90, energy: 90}).key, 'great');
});

test('存档容错：损坏/越界/旧数据会被清洗，不抛异常', () => {
  const next = normalizeState({
    name: '   ', level: 99, xp: -8, hunger: 'x', mood: 500, energy: null,
    careCount: -3, streak: 'oops', cooldowns: {feed: 'bad', pet: 123},
    daily: {day: '2000-01-01', care: 9, work: 9, xp: 999},
    log: [{at: 123, action: 'feed', text: 'ok'}, {at: 'bad', text: 'x'}, null],
    achievements: {first: true}
  }, at);
  assert.equal(next.name, '小金');
  assert.equal(next.level, MAX_LEVEL);
  assert.equal(next.xp, 0);
  assert.equal(next.hunger, 78);
  assert.equal(next.mood, 100);
  assert.equal(next.energy, 90);
  assert.equal(next.careCount, 0);
  assert.equal(next.streak, 0);
  assert.equal(next.cooldowns.feed, undefined);
  assert.equal(next.daily.day, dayKey(at));
  assert.equal(next.daily.xp, 0);
  assert.equal(next.log.length, 1);
  assert.equal(next.achievements.first, 1);
  assert.equal(viewOf(next, at).actions.feed.available, true);
});

test('视图动作状态：冷却与精力不足会禁用按钮', () => {
  const state = {...defaultState(at), energy: 5, cooldowns: {feed: at + 10000}, updatedAt: at};
  const view = viewOf(state, at);
  assert.equal(view.actions.feed.available, false);
  assert.equal(view.actions.feed.remaining, 10000);
  assert.equal(view.actions.play.available, false);
  assert.match(view.actions.play.reason, /精力/);
  assert.equal(view.actions.pet.available, true);
  assert.equal(view.daily.workLimit, 12);
  assert.equal(view.daily.xpCap, 200);
});

test('存档往返：等级、经验、状态与记录都能保留', () => {
  let state = care(defaultState(at), 'feed', at).state;
  state = care(state, 'play', at + 20000).state;
  const restored = normalizeState(JSON.parse(JSON.stringify(state)), at + 30000);
  assert.equal(restored.level, state.level);
  assert.equal(restored.xp, state.xp);
  assert.equal(restored.hunger, state.hunger);
  assert.equal(restored.mood, state.mood);
  assert.equal(restored.bond, state.bond);
  assert.equal(restored.feedCount, 1);
  assert.equal(restored.playCount, 1);
  assert.equal(restored.log.length, 2);
  assert.equal(viewOf(restored, at + 30000).achievements.find(a => a.id === 'first').unlocked, true);
});

test('跨天重置每日协作次数，但保留累计进度', () => {
  let state = defaultState(at);
  for (let i = 0; i < 12; i += 1) state = awardWork(state, at).state;
  assert.equal(state.daily.work, 12);
  const nextDay = at + 86400000;
  const result = awardWork(state, nextDay);
  assert.equal(result.xpGain, 8);
  assert.equal(result.state.daily.work, 1);
  assert.equal(result.state.workCount, 13);
});

test('跨天后的状态视图不会显示昨天的今日计数', () => {
  const state = {...defaultState(at), daily: {day: dayKey(at), care: 3, work: 2, xp: 50}, updatedAt: at};
  const nextDay = at + 86400000;
  const view = viewOf(applyDecay(state, nextDay), nextDay);
  assert.equal(view.daily.care, 0);
  assert.equal(view.daily.work, 0);
  assert.equal(view.daily.xp, 0);
  assert.equal(state.daily.care, 3, '不应修改传入状态');
});
