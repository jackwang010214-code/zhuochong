// 桌宠养成：纯函数状态机，不依赖 Electron，方便单测。
// 只有数值与互动记录，不含任何工单正文。

import {clamp, finite} from './util.js';

export const VERSION = 1;
export const MAX_LEVEL = 20;
export const DAILY_XP_CAP = 200;
export const WORK_DAILY_LIMIT = 12;
export const WORK_XP = 8;
export const LOG_LIMIT = 24;

export const STAGES = [
  {min: 1, name: '见习搭档', note: '刚开始一起接单，还在熟悉彼此的节奏。'},
  {min: 4, name: '默契搭档', note: '一个眼神，就知道该先看哪句话。'},
  {min: 7, name: '资深搭档', note: '再乱的工单，也能一起理出头绪。'},
  {min: 11, name: '王牌搭档', note: '关键时刻，总能把重点稳稳接住。'},
  {min: 16, name: '黄金传说', note: '并肩久了，连提醒都带着默契的温度。'}
];

export const ACTIONS = {
  feed: {
    key: 'feed', label: '投喂', short: '小饼干', cooldown: 45000, xp: 10, bond: 1,
    hunger: 18, mood: 3, energy: 2, count: 'feedCount',
    messages: ['小饼干真香，饱食度 +18。', '谢谢你，我正好有点饿了。', '吃完了，感觉又能多接几单。'],
    logText: '吃掉一份小饼干，饱食度 +18。'
  },
  pet: {
    key: 'pet', label: '摸摸头', short: '拍一拍', cooldown: 20000, xp: 5, bond: 3,
    mood: 7, count: 'petCount',
    messages: ['被摸摸头了，心情 +7。', '嗯……再摸一下也可以。', '嘿嘿，头盔会不会太亮？'],
    logText: '被摸了摸头，心情 +7。'
  },
  play: {
    key: 'play', label: '陪它玩', short: '小游戏', cooldown: 90000, xp: 12, bond: 4,
    mood: 12, energy: -14, requiresEnergy: 20, count: 'playCount',
    messages: ['一起玩了一会儿，心情 +12。', '刚才那局不算，再来！', '笑出声了，今天没那么紧绷。'],
    logText: '一起玩了会儿小游戏，心情 +12，精力 -14。'
  }
};

export const ACHIEVEMENTS = [
  {id: 'first', title: '第一次照护', desc: '完成一次互动', test: s => s.careCount >= 1},
  {id: 'feed5', title: '投喂员', desc: '投喂 5 次', test: s => s.feedCount >= 5},
  {id: 'pet20', title: '摸摸头搭档', desc: '摸摸 20 次', test: s => s.petCount >= 20},
  {id: 'play10', title: '最佳玩伴', desc: '陪玩 10 次', test: s => s.playCount >= 10},
  {id: 'level5', title: '默契初成', desc: '升到 Lv.5', test: s => s.level >= 5},
  {id: 'bond50', title: '值得信赖', desc: '亲密度达到 50', test: s => s.bond >= 50},
  {id: 'streak3', title: '三日陪伴', desc: '连续互动 3 天', test: s => s.streak >= 3},
  {id: 'work10', title: '并肩十单', desc: '一起完成 10 次识别', test: s => s.workCount >= 10},
  {id: 'level10', title: '资深搭档', desc: '升到 Lv.10', test: s => s.level >= 10},
  {id: 'full', title: '状态满格', desc: '四项状态同时 ≥ 90', test: s => s.hunger >= 90 && s.mood >= 90 && s.energy >= 90 && s.bond >= 90}
];

export function dayKey(timestamp = Date.now()) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function yesterdayKey(timestamp = Date.now()) {
  const date = new Date(timestamp);
  date.setDate(date.getDate() - 1);
  return dayKey(date.getTime());
}

export function xpForLevel(level) {
  return 60 + (Math.max(1, Math.min(MAX_LEVEL, level)) - 1) * 40;
}

export function stageFor(level) {
  let current = STAGES[0];
  for (const stage of STAGES) if (level >= stage.min) current = stage;
  return current;
}

export function stageInfo(level) {
  const index = STAGES.indexOf(stageFor(level));
  return {index, count: STAGES.length, current: STAGES[index], next: STAGES[index + 1] || null};
}

export function defaultState(now = Date.now()) {
  return {
    version: VERSION,
    name: '小金',
    level: 1,
    xp: 0,
    bond: 0,
    hunger: 78,
    mood: 82,
    energy: 90,
    careCount: 0,
    workCount: 0,
    feedCount: 0,
    petCount: 0,
    playCount: 0,
    streak: 0,
    lastCareDay: '',
    createdAt: now,
    updatedAt: now,
    cooldowns: {},
    daily: {day: dayKey(now), care: 0, work: 0, xp: 0},
    achievements: {},
    log: [],
    lastAction: null
  };
}

export function normalizeState(raw, now = Date.now()) {
  const base = defaultState(now);
  if (!raw || typeof raw !== 'object') return base;
  const state = {
    ...base,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 12) : base.name,
    level: Math.round(clamp(finite(raw.level, 1), 1, MAX_LEVEL)),
    xp: clamp(finite(raw.xp, 0), 0, 100000),
    bond: clamp(finite(raw.bond, 0), 0, 100),
    hunger: clamp(finite(raw.hunger, base.hunger), 0, 100),
    mood: clamp(finite(raw.mood, base.mood), 0, 100),
    energy: clamp(finite(raw.energy, base.energy), 0, 100),
    careCount: Math.max(0, Math.round(finite(raw.careCount, 0))),
    workCount: Math.max(0, Math.round(finite(raw.workCount, 0))),
    feedCount: Math.max(0, Math.round(finite(raw.feedCount, 0))),
    petCount: Math.max(0, Math.round(finite(raw.petCount, 0))),
    playCount: Math.max(0, Math.round(finite(raw.playCount, 0))),
    streak: Math.max(0, Math.round(finite(raw.streak, 0))),
    lastCareDay: typeof raw.lastCareDay === 'string' ? raw.lastCareDay : '',
    createdAt: finite(raw.createdAt, now),
    updatedAt: finite(raw.updatedAt, now)
  };
  if (raw.cooldowns && typeof raw.cooldowns === 'object') {
    for (const key of Object.keys(ACTIONS)) {
      const value = finite(raw.cooldowns[key], 0);
      if (value > 0) state.cooldowns[key] = value;
    }
  }
  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const item of ACHIEVEMENTS) {
      const value = raw.achievements[item.id];
      if (value) state.achievements[item.id] = finite(value, 1) || 1;
    }
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log
      .filter(entry => entry && typeof entry.text === 'string' && finite(entry.at, 0) > 0)
      .slice(0, LOG_LIMIT)
      .map(entry => ({at: finite(entry.at, now), action: typeof entry.action === 'string' ? entry.action : 'care', text: entry.text.slice(0, 120)}));
  }
  if (raw.lastAction && typeof raw.lastAction === 'object') {
    const action = ACTIONS[raw.lastAction.action];
    if (action) {
      state.lastAction = {
        id: Math.round(finite(raw.lastAction.id, 0)),
        action: action.key,
        at: finite(raw.lastAction.at, 0),
        text: typeof raw.lastAction.text === 'string' ? raw.lastAction.text.slice(0, 120) : ''
      };
    }
  }
  if (raw.daily && typeof raw.daily === 'object' && raw.daily.day === dayKey(now)) {
    state.daily = {
      day: dayKey(now),
      care: Math.max(0, Math.round(finite(raw.daily.care, 0))),
      work: Math.max(0, Math.round(finite(raw.daily.work, 0))),
      xp: clamp(Math.round(finite(raw.daily.xp, 0)), 0, DAILY_XP_CAP)
    };
  }
  return levelUp(state);
}

function levelUp(state) {
  while (state.level < MAX_LEVEL && state.xp >= xpForLevel(state.level)) {
    state.xp -= xpForLevel(state.level);
    state.level += 1;
  }
  if (state.level >= MAX_LEVEL) state.xp = Math.min(state.xp, xpForLevel(MAX_LEVEL));
  return state;
}

function resetDaily(state, now) {
  const today = dayKey(now);
  if (state.daily.day !== today) state.daily = {day: today, care: 0, work: 0, xp: 0};
}

function evaluateAchievements(state, now) {
  const unlocked = [];
  for (const item of ACHIEVEMENTS) {
    if (!state.achievements[item.id] && item.test(state)) {
      state.achievements[item.id] = now;
      unlocked.push({id: item.id, title: item.title, desc: item.desc});
    }
  }
  return unlocked;
}

export function applyDecay(state, now = Date.now()) {
  const next = structuredClone(state);
  const last = finite(next.updatedAt, now);
  const hours = clamp((now - last) / 3600000, 0, 24 * 14);
  next.updatedAt = now;
  const today = dayKey(now);
  if (!next.daily || next.daily.day !== today) {
    next.daily = {day: today, care: 0, work: 0, xp: 0};
  }
  if (hours <= 0) return next;
  next.hunger = clamp(next.hunger - 2.6 * hours, 0, 100);
  next.mood = clamp(next.mood - 1.7 * hours - (next.hunger < 35 ? 1.2 * hours : 0), 0, 100);
  next.energy = clamp(next.energy + 4.5 * hours, 0, 100);
  return next;
}

export function care(state, action, now = Date.now()) {
  const next = applyDecay(state, now);
  const def = ACTIONS[action];
  if (!def) return {ok: false, reason: 'unknown', state: next};

  resetDaily(next, now);
  const remaining = Math.max(0, (next.cooldowns[action] || 0) - now);
  if (remaining > 0) return {ok: false, reason: 'cooldown', remaining, state: next};
  if (def.requiresEnergy && next.energy < def.requiresEnergy) {
    return {ok: false, reason: 'tired', state: next, message: '精力不太够，先让它歇一会儿吧。'};
  }

  const beforeLevel = next.level;
  next.hunger = clamp(next.hunger + (def.hunger || 0), 0, 100);
  next.mood = clamp(next.mood + (def.mood || 0), 0, 100);
  next.energy = clamp(next.energy + (def.energy || 0), 0, 100);
  next.bond = clamp(next.bond + def.bond, 0, 100);
  next[def.count] += 1;
  next.careCount += 1;
  next.daily.care += 1;
  const gained = Math.min(def.xp, Math.max(0, DAILY_XP_CAP - next.daily.xp));
  next.xp += gained;
  next.daily.xp += gained;
  next.cooldowns[action] = now + def.cooldown;

  if (next.lastCareDay !== dayKey(now)) {
    next.streak = next.lastCareDay === yesterdayKey(now) ? next.streak + 1 : 1;
    next.lastCareDay = dayKey(now);
  }

  levelUp(next);
  const message = def.messages[next.careCount % def.messages.length];
  next.lastAction = {id: next.careCount, action, at: now, text: message};
  next.log.unshift({at: now, action, text: def.logText});
  next.log = next.log.slice(0, LOG_LIMIT);
  next.updatedAt = now;
  const unlocked = evaluateAchievements(next, now);
  return {
    ok: true,
    state: next,
    xpGain: gained,
    capped: gained < def.xp,
    leveledUp: next.level > beforeLevel,
    level: next.level,
    message,
    unlocked
  };
}

export function awardWork(state, now = Date.now()) {
  const next = applyDecay(state, now);
  resetDaily(next, now);
  next.workCount += 1;
  const canGain = next.daily.work < WORK_DAILY_LIMIT && next.daily.xp < DAILY_XP_CAP;
  let xpGain = 0;
  if (canGain) {
    xpGain = Math.min(WORK_XP, DAILY_XP_CAP - next.daily.xp);
    next.daily.work += 1;
    next.daily.xp += xpGain;
    next.xp += xpGain;
    next.bond = clamp(next.bond + 0.4, 0, 100);
  }
  levelUp(next);
  next.updatedAt = now;
  const unlocked = evaluateAchievements(next, now);
  return {ok: true, xpGain, capped: !canGain, state: next, unlocked};
}

export function statusOf(state) {
  if (state.energy < 20) return {key: 'tired', text: '有点困了'};
  if (state.hunger < 20) return {key: 'hungry', text: '肚子饿了'};
  if (state.mood < 30) return {key: 'low', text: '情绪低落'};
  if (state.hunger < 45) return {key: 'peckish', text: '有点想吃东西'};
  if (state.mood < 55) return {key: 'quiet', text: '有点安静'};
  if (state.hunger >= 80 && state.mood >= 80 && state.energy >= 60) return {key: 'great', text: '精神满满'};
  return {key: 'ok', text: '状态不错'};
}

export function viewOf(state, now = Date.now()) {
  const stage = stageInfo(state.level);
  const needed = xpForLevel(state.level);
  const atMax = state.level >= MAX_LEVEL;
  const actions = {};
  for (const def of Object.values(ACTIONS)) {
    const remaining = Math.max(0, (state.cooldowns[def.key] || 0) - now);
    const tired = !!def.requiresEnergy && state.energy < def.requiresEnergy;
    actions[def.key] = {
      key: def.key,
      label: def.label,
      short: def.short,
      cooldown: def.cooldown,
      remaining,
      available: remaining === 0 && !tired,
      reason: tired ? '精力不足，先歇一会儿' : remaining > 0 ? '冷却中' : ''
    };
  }
  const status = statusOf(state);
  return {
    name: state.name,
    level: state.level,
    maxLevel: MAX_LEVEL,
    xp: state.xp,
    xpNeeded: needed,
    xpPercent: atMax ? 100 : Math.round(clamp(state.xp / needed, 0, 1) * 1000) / 10,
    xpToNext: atMax ? 0 : Math.max(0, needed - state.xp),
    isMax: atMax,
    stage: {
      index: stage.index + 1,
      count: stage.count,
      name: stage.current.name,
      note: stage.current.note,
      nextName: stage.next ? stage.next.name : null,
      nextLevel: stage.next ? stage.next.min : null
    },
    status,
    stats: {
      hunger: Math.round(state.hunger),
      mood: Math.round(state.mood),
      energy: Math.round(state.energy),
      bond: Math.round(state.bond)
    },
    streak: state.streak,
    careCount: state.careCount,
    workCount: state.workCount,
    daily: {
      care: state.daily.care,
      work: state.daily.work,
      xp: state.daily.xp,
      xpCap: DAILY_XP_CAP,
      workLimit: WORK_DAILY_LIMIT
    },
    actions,
    achievements: ACHIEVEMENTS.map(item => ({
      id: item.id,
      title: item.title,
      desc: item.desc,
      unlocked: Boolean(state.achievements[item.id]),
      at: state.achievements[item.id] || null
    })),
    logs: state.log.slice(0, 10).map(entry => ({at: entry.at, action: entry.action, text: entry.text})),
    lastAction: state.lastAction,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt
  };
}
