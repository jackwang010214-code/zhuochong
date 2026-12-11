import {onBeforeUnmount, onMounted, reactive} from 'vue';
import {CARE_KEYS, LEVEL_NAMES} from '../shared/constants.js';
import {actionMs, clipMs, pickIdleAction} from './clipTiming.js';

const IDLE_CANVAS = {width: 236, height: 304};
const ALERT_CANVAS = {width: 300, height: 380};
const ANIMATIONS = {
  idle: '../assets/pet/idle.webp',
  walk: '../assets/pet/walk.webp',
  happy: '../assets/pet/happy.webp',
  stretch: '../assets/pet/stretch.webp',
  look: '../assets/pet/look.webp',
  doze: '../assets/pet/doze.webp',
  dance: '../assets/pet/dance.webp',
  eat: '../assets/pet/eat.webp',
  wave: '../assets/pet/wave.webp',
  salute: '../assets/pet/salute.webp',
  alert: '../assets/pet/alert.webp'
};
const ROBOT_ANIMATIONS = Object.fromEntries(
  Object.keys(ANIMATIONS).map(name => [name, `../assets/skins/pet/${name}.webp`])
);
const FX_COLORS = {
  idle: ['#ffe9a6', '#ffe9a666'], scan: ['#eec66c', '#eec66c88'],
  tier1: ['#87cbe6', '#87cbe688'], tier2: ['#f1bd64', '#f1bd6488'],
  tier3: ['#f48c89', '#f48c8988'], pet: ['#f3a9b9', '#f3a9b988'],
  feed: ['#e8bc70', '#e8bc7088'], play: ['#85d8cb', '#85d8cb88'],
  levelup: ['#f8d477', '#f8d477aa']
};

export function usePetRuntime(refs) {
  const config = reactive({voiceEnabled: true, chatter: true, skin: 'golden', roaming: true});
  const view = reactive({
    statusText: '等待工单',
    voiceMuted: false,
    voiceLabel: '关闭语音',
    bubbleVisible: false,
    bubbleKicker: '工单提醒',
    bubbleMessage: '',
    avatarLabel: '摸摸头',
    toastText: '',
    toastVisible: false,
    toastHint: false
  });
  const careStates = reactive({
    feed: {disabled: false, title: '投喂 · 小饼干'},
    pet: {disabled: false, title: '摸摸头'},
    play: {disabled: false, title: '陪它玩 · 小游戏'}
  });
  const idleFrame = ANIMATIONS.idle;

  let scene;
  let avatar;
  let petFx;
  let careParticles;
  let petImages = [];
  let visibleImage = 0;
  let clipRequest = 0;
  let displayedClip = ANIMATIONS.idle;
  let desiredClip = ANIMATIONS.idle;
  let lastEvent = 0;
  let status = 'idle';
  let level = null;
  let pet = null;
  let petStamp = 0;
  let lastCareId = -1;
  let previousLevel = null;
  let toastTimer = null;
  let actionTimer = null;
  let walking = false;
  let dragState = null;
  let lastClickAt = 0;
  let combo = 0;
  let lastChatterAt = Date.now();
  let wheelAt = 0;
  let animationMode = 'idle';
  let actionMode = 'idle';
  let actionLoops = 1;
  let actionPending = false;
  let actionUntil = 0;
  let lastActionName = '';
  let riskAnimationKey = '';
  let previousSkin = 'golden';
  let lastWalkFxAt = 0;
  let unsubscribeState = null;
  let unsubscribeMotion = null;
  let animationFrame = 0;
  const intervals = [];
  const timeouts = new Set();

  function later(fn, ms) {
    const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
    timeouts.add(id);
    return id;
  }

  function clearTimer(name) {
    if (name === 'toast') { clearTimeout(toastTimer); toastTimer = null; }
    if (name === 'action') { clearTimeout(actionTimer); actionTimer = null; }
  }

  function clipSource(mode) {
    const clips = config.skin === 'keyword' ? ROBOT_ANIMATIONS : ANIMATIONS;
    return clips[mode] || clips.idle;
  }

  function spawnFx(kind, count = 6) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = FX_COLORS[kind] || FX_COLORS.idle;
    for (let i = 0; i < count; i += 1) {
      const bit = document.createElement('span');
      bit.className = 'fx-particle';
      bit.dataset.kind = kind;
      const baseX = kind === 'walk' ? 132 + Math.random() * 70 : 155 + Math.random() * 82;
      const baseY = kind === 'walk' ? 42 + Math.random() * 8 : 115 + Math.random() * 120;
      bit.style.setProperty('--x', `${baseX}px`);
      bit.style.setProperty('--y', `${baseY}px`);
      bit.style.setProperty('--dx', `${(Math.random() - .5) * 56}px`);
      bit.style.setProperty('--dy', `${-20 - Math.random() * 52}px`);
      bit.style.setProperty('--delay', `${i * 32}ms`);
      bit.style.setProperty('--fx-color', colors[0]);
      bit.style.setProperty('--fx-glow', colors[1]);
      petFx?.append(bit);
      later(() => bit.remove(), 1250);
    }
  }

  async function showClip(src) {
    if (src === desiredClip) return;
    desiredClip = src;
    const request = ++clipRequest;
    if (src === displayedClip) return;
    const next = 1 - visibleImage;
    const incoming = petImages[next];
    if (!incoming) return;
    incoming.src = src;
    try { await incoming.decode(); }
    catch {
      // 解码失败就放弃这次切换，并把状态复位，否则之后的同名切换会被当成“已在播放”而一直卡住。
      if (request === clipRequest) {
        desiredClip = displayedClip;
        actionPending = false;
        actionUntil = 0;
      }
      return;
    }
    if (request !== clipRequest) return;
    incoming.classList.add('is-active');
    petImages[visibleImage]?.classList.remove('is-active');
    visibleImage = next;
    displayedClip = src;
    if (actionPending) {
      // 动图从这一刻开始播，所以整轮的结束时间也从这一刻起算。
      actionPending = false;
      actionUntil = performance.now() + actionMs(config.skin, actionMode, actionLoops);
    }
  }

  // 播放某个动作动图：loops 为整数轮，到一轮刚结束的时刻才切回待机。
  function markAction(name, loops = 1) {
    if (!ANIMATIONS[name]) return;
    actionMode = name;
    actionLoops = loops;
    actionPending = true;
    actionUntil = Infinity;
  }

  function scheduleIdleAction() {
    clearTimer('action');
    actionTimer = setTimeout(() => {
      if (isIdle() && !walking && !dragState) {
        lastActionName = pickIdleAction(Math.random, lastActionName, pet?.stats.energy);
        markAction(lastActionName, 1);
      }
      scheduleIdleAction();
    }, 8000 + Math.random() * 7000);
    timeouts.add(actionTimer);
  }

  function isAlerting() {
    return status === 'scanning' || status === 'error' || (status === 'result' && !!level);
  }

  function isIdle() {
    return !isAlerting();
  }

  function renderRisk(current) {
    if (current.eventId < lastEvent) return;
    status = current.status;
    level = current.result?.level || null;
    const type = status === 'result' ? (level ? 'tier' + level : 'idle') : status;
    const animationKey = `${status}:${level || 0}`;
    if (animationKey !== riskAnimationKey) {
      riskAnimationKey = animationKey;
      if (status === 'scanning') markAction('look');
      else if (status === 'error') markAction('look');
      else if (level === 3) markAction('alert', 2);
      else if (level === 2) markAction('salute');
      else if (level === 1) markAction('look');
      const fxKind = status === 'scanning' ? 'scan' : level ? `tier${level}` : null;
      if (fxKind) spawnFx(fxKind, level === 3 ? 7 : 5);
    }
    scene?.classList.remove('idle', 'scanning', 'error', 'tier1', 'tier2', 'tier3');
    scene?.classList.add(type);
    if (!isIdle()) {
      walking = false;
      scene?.classList.remove('walking');
    }
    view.voiceMuted = !config.voiceEnabled;
    view.voiceLabel = config.voiceEnabled ? '关闭语音' : '开启语音';
    view.statusText = status === 'scanning' ? '正在识别' : status === 'error' ? '识别异常' : level ? '疑似' + LEVEL_NAMES[level] + '风险' : '等待工单';
    view.bubbleVisible = status !== 'idle' && !(status === 'result' && !level);
    if (status === 'scanning') {
      view.bubbleKicker = '正在看工单';
      view.bubbleMessage = '稍等一下，我帮你留意重点。';
    } else if (status === 'error') {
      view.bubbleKicker = '识别未完成';
      view.bubbleMessage = '这次没看清楚，点我查看原因。';
    } else if (status === 'result' && level) {
      view.bubbleKicker = '疑似' + LEVEL_NAMES[level] + '风险';
      view.bubbleMessage = level === 3 ? '这单风险较高，我们先按流程核实。' : level === 2 ? '这单先看一下，我帮你标好了重点。' : '这里有条线索，我们一起核对吧。';
    }
    view.avatarLabel = isIdle() ? '摸摸头' : '查看工单风险详情';
    lastEvent = current.eventId;
  }

  function renderPet(next) {
    pet = next;
    petStamp = Date.now();
    for (const key of CARE_KEYS) {
      const action = next.actions?.[key];
      if (!action) continue;
      const state = careStates[key];
      state.disabled = !action.available;
      state.title = action.available ? `${action.label} · ${action.short}` : action.reason;
    }
    const leveledUp = previousLevel !== null && next.level > previousLevel;
    previousLevel = next.level;
    if (next.lastAction && next.lastAction.id !== lastCareId) {
      const fresh = Date.now() - next.lastAction.at < 8000;
      lastCareId = next.lastAction.id;
      if (fresh) react(next.lastAction.action, next.lastAction.text);
    }
    if (leveledUp) celebrate(next.level);
  }

  function react(action, text) {
    if (text) showToast(text);
    spawnHearts(action);
    spawnFx(action, action === 'play' ? 10 : 6);
    markAction(action === 'feed' ? 'eat' : action === 'pet' ? 'wave' : 'happy', 1);
  }

  function celebrate(nextLevel) {
    showToast(`默契升级！Lv.${nextLevel}，谢谢你的照顾。`);
    spawnHearts('levelup', 12);
    spawnFx('levelup', 16);
    markAction('happy', 2);
  }

  function showToast(text, hint = false) {
    view.toastText = text;
    view.toastHint = hint;
    view.toastVisible = true;
    clearTimer('toast');
    toastTimer = setTimeout(() => { view.toastVisible = false; }, 3200);
    timeouts.add(toastTimer);
  }

  function spawnHearts(action, count = null) {
    const amount = count ?? (action === 'play' ? 8 : action === 'levelup' ? 12 : 6);
    for (let index = 0; index < amount; index += 1) {
      const bit = document.createElement('span');
      bit.className = 'heart-bit';
      bit.style.left = (22 + Math.random() * 160) + 'px';
      bit.style.bottom = (56 + Math.random() * 140) + 'px';
      bit.style.animationDelay = (Math.random() * 140) + 'ms';
      bit.style.background = index % 3 === 0 ? '#f0c469' : index % 3 === 1 ? '#f1919b' : '#8ed3c6';
      careParticles?.append(bit);
      later(() => bit.remove(), 1300);
    }
  }

  function chatterLine() {
    const hour = new Date().getHours();
    if (hour >= 22 || hour < 6) return '夜深了，记得给自己留一点休息。';
    if (pet && pet.stats.hunger < 40) return '小饼干好像快吃完了…';
    if (pet && pet.stats.energy < 30) return '我有点困，先靠一会儿。';
    if (hour < 10) return '早上好，今天也一起稳稳接单。';
    return ['我会在这里陪着你。', '有拿不准的工单就叫我。', '记得喝水，别一直盯着屏幕。', '刚刚那单处理得真利落。'][Math.floor(Math.random() * 4)];
  }

  function petClick() {
    if (!isIdle()) {
      window.riskPet.openSettings('overview');
      return;
    }
    combo = Date.now() - lastClickAt < 1300 ? combo + 1 : 1;
    lastClickAt = Date.now();
    scene?.classList.remove('pressing');
    void scene?.offsetWidth;
    scene?.classList.add('pressing');
    later(() => scene?.classList.remove('pressing'), 470);
    if (combo >= 3) {
      showToast(`连续摸摸 ×${combo}，它有点招架不住了。`);
      spawnHearts('pet', 4);
      return;
    }
    window.riskPet.care('pet').then(result => {
      if (!result?.ok && result?.reason === 'cooldown') {
        showToast(['刚摸过啦，等我缓一下。', '嘿嘿，有点痒。', '再摸就要收小饼干了。'][combo % 3]);
        spawnHearts('pet', 3);
      }
    }).catch(() => {});
  }

  function render(payload) {
    Object.assign(config, payload.config);
    const current = payload.current || {};
    const expanded = current.status === 'scanning' || current.status === 'error'
      || (current.status === 'result' && !!current.result?.level);
    const canvas = expanded ? ALERT_CANVAS : IDLE_CANVAS;
    const root = document.documentElement;
    root.style.setProperty('--pet-canvas-w', `${canvas.width}px`);
    root.style.setProperty('--pet-canvas-h', `${canvas.height}px`);
    root.style.setProperty('--pet-scale', String(config.effectivePetScale || config.petScale || 1));
    const skin = config.skin === 'keyword' ? 'keyword' : 'golden';
    if (skin !== previousSkin) {
      previousSkin = skin;
      animationMode = '';
      riskAnimationKey = '';
      desiredClip = displayedClip;
    }
    scene.dataset.skin = skin;
    // 走路时身体的起伏要和步行动图的一轮等长，两者才合拍。
    scene.style.setProperty('--walk-ms', `${clipMs(skin, 'walk')}ms`);
    scene.dataset.theme = config.theme === 'night' ? 'night' : 'day';
    renderRisk(payload.current);
    if (payload.pet) renderPet(payload.pet);
  }

  function endDrag(allowClick) {
    if (!dragState) return;
    const {moved, frame, pointerId, target} = dragState;
    if (frame) cancelAnimationFrame(frame);
    try { target?.releasePointerCapture(pointerId); } catch {}
    dragState = null;
    scene?.classList.remove('dragging');
    window.riskPet.dragEnd();
    if (allowClick && !moved) petClick();
  }

  function beginPointerDrag(event, target) {
    if (event.button !== 0) return;
    event.preventDefault();
    if (dragState) endDrag(false);
    dragState = {
      pointerId: event.pointerId, target,
      x: event.clientX, y: event.clientY,
      moved: false, frame: null
    };
    try { target?.setPointerCapture(event.pointerId); } catch {}
    scene?.classList.add('dragging');
    window.riskPet.dragStart(event.screenX, event.screenY).catch(() => {});
  }

  function movePointerDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const dx = event.clientX - dragState.x;
    const dy = event.clientY - dragState.y;
    if (!dragState.moved && Math.hypot(dx, dy) <= 4) return;
    dragState.moved = true;
    if (dragState.frame) return;
    dragState.frame = requestAnimationFrame(() => {
      if (!dragState) return;
      dragState.frame = null;
      window.riskPet.dragMove().catch(() => {});
    });
  }

  function onWheel(event) {
    event.preventDefault();
    if (dragState) return;
    const now = Date.now();
    if (now - wheelAt < 90) return;
    wheelAt = now;
    window.riskPet.adjustPetScale(event.deltaY < 0 ? 1 : -1)
      .then(scale => showToast(`桌宠大小 ${Math.round(scale * 100)}%`))
      .catch(() => {});
  }

  async function handleCare(key) {
    const state = careStates[key];
    if (!pet || state?.disabled) return;
    state.disabled = true;
    try {
      const result = await window.riskPet.care(key);
      if (!result.ok) {
        showToast(result.message || '现在还不行，等一会儿再试。', true);
        if (result.pet) renderPet(result.pet);
      }
    } catch {
      state.disabled = false;
      showToast('互动失败，请稍后再试。', true);
    }
  }

  function animationTick(now) {
    const mode = walking ? 'walk' : (now < actionUntil ? actionMode : 'idle');
    if (walking && actionPending) {
      // 走路时排队等播的动作直接作废，免得停下之后突然补播一个。
      actionPending = false;
      actionUntil = 0;
    }
    const key = `${config.skin}:${mode}`;
    if (actionPending && key === animationMode) {
      // 要播的动图已经在画面上了（比如连续两次都要求“张望”），从这一刻重新计一轮，
      // 并让身体的跟随动作也从头再播一次。
      actionPending = false;
      actionUntil = now + actionMs(config.skin, actionMode, actionLoops);
      const body = avatar?.querySelector('.avatar-body');
      if (body) {
        body.style.animation = 'none';
        void body.offsetWidth;
        body.style.animation = '';
      }
    }
    if (key !== animationMode) {
      animationMode = key;
      // 播动作动图期间不再叠加整图的样式动画，两套动作叠在一起会显得乱；
      // 改由外层的“身体”做幅度很小的蓄力与回弹，时长与这一轮动图等长。
      scene.classList.toggle('clip-playing', mode !== 'idle');
      if (mode !== 'idle') scene.style.setProperty('--clip-ms', `${actionMs(config.skin, mode, actionLoops)}ms`);
      showClip(clipSource(mode));
    }
    animationFrame = requestAnimationFrame(animationTick);
  }

  onMounted(() => {
    scene = refs.scene.value;
    avatar = refs.avatar.value;
    petFx = refs.petFx.value;
    careParticles = refs.careParticles.value;
    petImages = [...avatar.querySelectorAll('.pet-frame')];
    for (const src of [...Object.values(ANIMATIONS), ROBOT_ANIMATIONS.idle, ROBOT_ANIMATIONS.walk]) {
      // 提前解码，动作开始时才能在当帧切过去，不会先卡一下再播。
      const image = new Image();
      image.src = src;
      image.decode().catch(() => {});
    }
    scene.addEventListener('mouseenter', () => window.riskPet.setHover(true));
    scene.addEventListener('mouseleave', () => window.riskPet.setHover(false));
    window.addEventListener('wheel', onWheel, {passive: false});
    unsubscribeState = window.riskPet.onState(render);
    unsubscribeMotion = window.riskPet.onPetMotion(motion => {
      walking = !!motion.walking;
      scene.classList.toggle('walking', walking);
      if (motion.direction) scene.classList.toggle('facing-left', motion.direction === 'left');
      if (walking) spawnFx('walk', 3);
    });
    window.riskPet.getState().then(render).catch(() => {});
    window.markAction = markAction;
    intervals.push(setInterval(() => {
      if (!pet) return;
      const elapsed = Date.now() - petStamp;
      for (const key of CARE_KEYS) {
        const action = pet.actions?.[key];
        const state = careStates[key];
        if (!action || !state?.disabled) continue;
        const remaining = Math.max(0, action.remaining - elapsed);
        if (remaining === 0 && !String(action.reason).includes('精力')) {
          state.disabled = false;
          state.title = `${action.label} · ${action.short}`;
        }
      }
    }, 1000));
    intervals.push(setInterval(() => {
      if (!walking || dragState) return;
      if (Date.now() - lastWalkFxAt < 220) return;
      lastWalkFxAt = Date.now();
      spawnFx('walk', 2);
    }, 260));
    intervals.push(setInterval(() => {
      if (isIdle() && !walking && !dragState && Math.random() < .45) spawnFx('idle', 2);
    }, 6500));
    intervals.push(setInterval(() => {
      if (!config.chatter || !isIdle() || walking || dragState) return;
      if (Date.now() - lastChatterAt < 180000) return;
      if (view.toastVisible) return;
      if (Math.random() > 0.4) return;
      lastChatterAt = Date.now();
      showToast(chatterLine());
    }, 45000));
    scheduleIdleAction();
    animationFrame = requestAnimationFrame(animationTick);
  });

  onBeforeUnmount(() => {
    unsubscribeState?.();
    unsubscribeMotion?.();
    window.removeEventListener('wheel', onWheel);
    intervals.forEach(clearInterval);
    timeouts.forEach(clearTimeout);
    clearTimer('toast');
    clearTimer('action');
    cancelAnimationFrame(animationFrame);
    if (window.markAction === markAction) delete window.markAction;
  });

  return {
    config,
    view,
    careStates,
    careKeys: CARE_KEYS,
    idleFrame,
    handleCare,
    beginPointerDrag,
    movePointerDrag,
    endDrag,
    openPetMenu: () => window.riskPet.openPetMenu(),
    toggleVoice: () => window.riskPet.setVoice(!config.voiceEnabled),
    toggleRoaming: async () => {
      const next = await window.riskPet.setRoaming(!config.roaming);
      config.roaming = !!next;
      return config.roaming;
    },
    openSettings: viewName => window.riskPet.openSettings(viewName)
  };
}
