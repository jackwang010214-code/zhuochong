<script setup>
import {computed, nextTick, ref, watch} from 'vue';
import Icon from '../../shared/Icon.vue';
import {MASCOT_IMAGE, NEUTRAL_IMAGE} from '../../shared/constants.js';

const props = defineProps({
  skin: {type: String, default: 'golden'},
  growth: {type: Object, default: null},
  careStates: {type: Object, required: true},
  ready: Boolean,
  renaming: Boolean,
  renameValue: {type: String, default: ''},
  levelUp: Boolean,
  loadError: {type: String, default: ''}
});
const emit = defineEmits(['care', 'start-rename', 'commit-rename', 'cancel-rename']);

const renameInput = ref(null);
const mascot = computed(() => props.skin === 'keyword' ? NEUTRAL_IMAGE : MASCOT_IMAGE);
watch(() => props.renaming, async active => {
  if (!active) return;
  await nextTick();
  renameInput.value?.focus();
  renameInput.value?.select();
});
const careItems = [
  {key: 'feed', label: '投喂', short: '小饼干'},
  {key: 'pet', label: '摸摸头', short: '拍一拍'},
  {key: 'play', label: '陪它玩', short: '小游戏'}
];
const statItems = [
  {key: 'hunger', label: '饱食度', icon: 'hunger', tone: 'tone-amber'},
  {key: 'mood', label: '心情', icon: 'mood', tone: 'tone-rose'},
  {key: 'energy', label: '精力', icon: 'energy', tone: 'tone-teal'},
  {key: 'bond', label: '亲密度', icon: 'bond', tone: 'tone-clay'}
];

function commit() {
  emit('commit-rename', renameInput.value?.value);
}
</script>

<template>
  <section id="growth" class="view">
    <div id="growth-loading" class="growth-loading" aria-live="polite" :hidden="ready">
      <template v-if="!loadError">
        <div class="growth-skeleton"></div>
        <div class="growth-skeleton short"></div>
        <p>正在唤醒小金…</p>
      </template>
      <p v-else>{{ loadError }}</p>
    </div>
    <div id="growth-content" class="growth-content" :hidden="!ready" v-if="growth">
      <div id="growth-hero" class="growth-hero" :class="{'level-up': levelUp}" :data-mood="growth.statusKey">
        <div class="hero-orbit">
          <span class="orbit orbit-a" aria-hidden="true"></span>
          <span class="orbit orbit-b" aria-hidden="true"></span>
          <span class="orbit-glow" aria-hidden="true"></span>
          <img :src="mascot" alt="当前桌宠形象">
          <span class="level-tag">等级 <b id="growth-level">{{ growth.level }}</b></span>
        </div>
        <div class="hero-body">
          <div class="hero-kicker"><span>陪伴成长</span><span id="growth-day-chip" class="day-chip">第 {{ growth.days }} 天</span></div>
          <div class="hero-name">
            <div class="name-wrap">
              <h2 id="growth-name" :hidden="renaming">{{ growth.name }}</h2>
              <button id="rename-pet" class="rename" type="button" title="给小金改名" aria-label="给小金改名" @click="emit('start-rename')">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4 20 4.2-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m13.5 7.5 3 3" stroke="currentColor" stroke-width="1.6"/></svg>
              </button>
              <input ref="renameInput" id="rename-input" class="rename-input" maxlength="12" :hidden="!renaming"
                :value="renameValue" aria-label="新名字" @blur="commit"
                @keydown.enter.prevent="commit" @keydown.esc.prevent="emit('cancel-rename')">
            </div>
            <span id="growth-stage" class="stage-tag">{{ growth.stage }}</span>
          </div>
          <p class="hero-status"><span class="mood-dot" aria-hidden="true"></span><span id="growth-status-text">{{ growth.statusText }}</span><span class="hero-dot">·</span><span id="growth-streak">{{ growth.streak }}</span></p>
          <div class="xp">
            <div class="xp-head"><span>默契经验</span><b id="growth-xp-text">{{ growth.xpText }}</b></div>
            <div id="growth-xp" class="xp-track" role="progressbar" aria-label="默契经验" aria-valuemin="0" aria-valuemax="100"
              :aria-valuenow="Math.round(growth.xpPercent)">
              <span id="growth-xp-fill" class="xp-fill" :style="{width: growth.xpPercent + '%'}"></span>
            </div>
            <p id="growth-xp-hint" class="xp-hint">{{ growth.xpHint }}</p>
          </div>
          <div class="care-bar" role="group" aria-label="照顾小金">
            <button v-for="item in careItems" :key="item.key" class="care" :data-care="item.key" type="button"
              :disabled="careStates[item.key]?.disabled" :title="careStates[item.key]?.title" @click="emit('care', item.key)">
              <span class="care-icon" aria-hidden="true"><Icon :name="item.key" /></span>
              <span class="care-text"><strong>{{ item.label }}</strong><small>{{ item.short }}</small></span>
              <span :id="'care-cd-' + item.key" class="care-cd" :hidden="(careStates[item.key]?.remaining || 0) < 500">
                {{ Math.ceil((careStates[item.key]?.remaining || 0) / 1000) + 's' }}
              </span>
            </button>
          </div>
          <p id="growth-today" class="hero-foot">{{ growth.today }}</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>小金的状态</h3><span>会随时间慢慢变化</span></div>
        <div class="stat-grid">
          <div v-for="item in statItems" :key="item.key" class="stat">
            <span class="stat-ico" :class="item.tone" aria-hidden="true"><Icon :name="item.icon" /></span>
            <div class="stat-body">
              <div class="stat-line"><span>{{ item.label }}</span><b :id="'stat-' + item.key">{{ growth.stats[item.key] }}</b></div>
              <div class="stat-track" role="progressbar" :aria-label="item.label" aria-valuemin="0" aria-valuemax="100"
                :aria-valuenow="growth.stats[item.key]">
                <span :id="'stat-' + item.key + '-fill'" class="stat-fill" :class="item.tone" :style="{width: growth.stats[item.key] + '%'}"></span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="growth-lower">
        <div class="panel">
          <div class="panel-head"><h3>成长里程碑</h3><span id="growth-ach-count">{{ growth.milestoneCount }}</span></div>
          <ul id="growth-milestones" class="milestones">
            <li v-for="(item, index) in growth.milestones" :key="index" class="milestone" :class="item.unlocked ? 'unlocked' : 'locked'">
              <span class="milestone-mark"></span>
              <div class="milestone-text"><strong>{{ item.title }}</strong><small>{{ item.detail }}</small></div>
            </li>
          </ul>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>照顾记录</h3><span>只保存在本机</span></div>
          <ul id="growth-log" class="care-log">
            <li v-for="(entry, index) in growth.logs" :key="index" :class="entry.empty ? 'log-empty' : 'care-log-row'">
              <template v-if="entry.empty">{{ entry.text }}</template>
              <template v-else>
                <span class="log-mark" :class="entry.action"><Icon :name="entry.action" /></span>
                <span class="log-text"><p>{{ entry.text }}</p><time>{{ entry.time }}</time></span>
              </template>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>
