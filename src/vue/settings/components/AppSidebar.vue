<script setup>

defineProps({
  config: {type: Object, required: true},
  activeView: {type: String, default: 'overview'}
});
defineEmits(['navigate']);

const mascot = '../assets/ui/brand-icon.png';
const items = [
  {view: 'overview', label: '当前工单'},
  {view: 'growth', label: '养成陪伴'},
  {view: 'rules', label: '规则库'},
  {view: 'connect', label: '网页连接'},
  {view: 'settings', label: '识别与桌宠'}
];
</script>

<template>
  <aside class="sidebar">
    <div class="brand"><img :src="mascot" alt=""><div><strong>风险桌宠</strong><span>客服接单助手</span></div></div>
    <div class="sidebar-caption">工作台</div>
    <nav aria-label="工作台导航">
      <button v-for="item in items" :key="item.view" class="nav-item" :class="{active: activeView === item.view}"
        :aria-current="activeView === item.view ? 'page' : undefined" :data-view="item.view" type="button" @click="$emit('navigate', item.view)">
        <span class="nav-mark"></span>{{ item.label }}
      </button>
    </nav>
    <div class="sidebar-bottom" :class="{offline: !config.bridgeReady}">
      <span class="live-dot"></span><span id="bridge-status">{{ config.bridgeReady ? '本机连接服务已就绪' : '本机服务未连接' }}</span><small v-if="config.version">v{{ config.version }}</small>
    </div>
  </aside>
</template>
