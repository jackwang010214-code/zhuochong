// 桌宠动图的播放时长与待机动作挑选。纯逻辑，不依赖界面，方便单元测试。
//
// 每个动图本身是无限循环的，所以动作要按“整数轮”播放，在一轮刚结束的时刻切走，
// 否则动图会播到一半被切回第一帧。时长由 tests/clip-timing.test.mjs 对照实际动图校验。

export const CLIP_MS = {
  golden: {idle: 2880, walk: 748, happy: 935, stretch: 1260, look: 975, doze: 1890, dance: 1020, eat: 1125, wave: 1260, salute: 1260, alert: 1020},
  keyword: {idle: 2728, walk: 816, happy: 1080, stretch: 1350, look: 1050, doze: 1890, dance: 1105, eat: 1200, wave: 1260, salute: 1260, alert: 1365}
};

const DEFAULT_MS = 1200;

export function clipMs(skin, name) {
  return (CLIP_MS[skin] || CLIP_MS.golden)[name] || DEFAULT_MS;
}

export function actionMs(skin, name, loops = 1) {
  return clipMs(skin, name) * Math.max(1, Math.round(loops));
}

export const IDLE_ACTIONS = ['stretch', 'look', 'doze', 'dance', 'wave', 'salute'];

export function pickIdleAction(random = Math.random, last = '', energy = 100) {
  if (energy < 28) return 'doze';
  const choices = IDLE_ACTIONS.filter(name => name !== last);
  return choices[Math.floor(random() * choices.length)] || 'stretch';
}
