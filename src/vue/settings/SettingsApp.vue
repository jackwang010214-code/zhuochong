<script setup>
import {computed, onBeforeUnmount, onMounted} from 'vue';
import AppSidebar from './components/AppSidebar.vue';
import ConnectView from './components/ConnectView.vue';
import GrowthView from './components/GrowthView.vue';
import NoticeBar from './components/NoticeBar.vue';
import OverviewView from './components/OverviewView.vue';
import RulesView from './components/RulesView.vue';
import SettingsView from './components/SettingsView.vue';
import {useSettingsStore} from './useSettingsStore.js';

const store = useSettingsStore();
const {state} = store;
let detach = null;

const pageTitle = computed(() => ({
  overview: '当前工单', growth: '养成陪伴', rules: '规则库',
  connect: '网页连接', settings: '识别与桌宠'
})[state.activeView] || '当前工单');

onMounted(() => { detach = store.attachBridge(); });
onBeforeUnmount(() => detach?.());
</script>

<template>
  <div class="app-shell">
    <AppSidebar :config="state.config" :active-view="state.activeView" @navigate="store.navigate($event)" />
    <main class="workspace">
      <header class="workspace-head">
        <div><span class="eyebrow">工单风险桌宠 · 桌面端</span><h1 id="page-title">{{ pageTitle }}</h1></div>
        <div class="head-actions">
          <button id="pet-fixed-mode" class="secondary small" type="button" @click="store.toggleRoaming()">
            {{ state.config.roaming ? '固定桌宠' : '允许走动' }}
          </button>
          <button id="show-pet" class="secondary small" type="button" @click="store.togglePetVisibility()">
            {{ state.petVisible ? '隐藏桌宠' : '显示桌宠' }}
          </button>
        </div>
      </header>
      <NoticeBar :text="state.noticeText" :error="state.noticeError" />

      <OverviewView v-show="state.activeView === 'overview'"
        :risk="state.risk" :manual-text="state.manualText" :manual-busy="state.manualBusy"
        @update:manualText="state.manualText = $event" @analyze="store.analyzeManual()"
        @clear="store.clearRisk()" />

      <GrowthView v-show="state.activeView === 'growth'"
        :growth="state.growth" :care-states="state.careStates" :ready="state.growthReady"
        :renaming="state.renaming" :rename-value="state.renameValue" :level-up="state.levelUp"
        :load-error="state.loadError"
        :skin="state.config.skin" @care="store.care($event)" @start-rename="store.startRename()"
        @commit-rename="store.commitRename($event)" @cancel-rename="store.cancelRename()" />

      <RulesView v-show="state.activeView === 'rules'"
        :rules-view="state.rulesView"
        @import-file="store.importRulesFile()" @import-text="store.importRulesText($event)"
        @mode="store.setRuleMode($event)" @clear="store.clearRules()" />

      <ConnectView v-show="state.activeView === 'connect'"
        :config="state.config" @retry="store.retryBridge()" @copy="store.copyPairing()"
        @open-extension="store.openExtension($event)" />

      <SettingsView v-show="state.activeView === 'settings'"
        :config="state.config" :api-key="state.apiKey" :clear-api-key="state.clearApiKey"
        @theme="store.setTheme($event)" @skin="store.setSkin($event)"
        @scale="store.changePetScale($event)" @test-voice="store.testVoice()"
        @set-roaming="store.setRoaming($event)"
        @submit="store.saveSettings()"
        @update:apiKey="state.apiKey = $event" @update:clearApiKey="state.clearApiKey = $event" />
    </main>
    <div v-if="state.bootError" id="boot-error" class="boot-error">{{ state.bootError }}</div>
  </div>
</template>

<style>
.boot-error {
  position: fixed;
  left: 16px;
  right: 16px;
  bottom: 16px;
  z-index: 99;
  padding: 10px 14px;
  border-radius: 8px;
  background: #fff0f0;
  color: #9f2f3d;
  font: 12px/1.6 "Microsoft YaHei", sans-serif;
  box-shadow: 0 6px 20px #0002;
}
</style>
