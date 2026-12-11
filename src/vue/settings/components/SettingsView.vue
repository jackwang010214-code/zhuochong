<script setup>
import {MASCOT_IMAGE, NEUTRAL_IMAGE} from '../../shared/constants.js';

defineProps({
  config: {type: Object, required: true},
  apiKey: {type: String, default: ''},
  clearApiKey: Boolean
});
const emit = defineEmits(['theme', 'skin', 'scale', 'test-voice', 'submit', 'set-roaming', 'update:apiKey', 'update:clearApiKey']);

const mascot = MASCOT_IMAGE;
const neutral = NEUTRAL_IMAGE;
</script>

<template>
  <section id="settings" class="view">
    <div class="section-intro"><h2>识别与语音</h2><p>本地规则可直接试用；接入你们的接口后可做更完整的语义判断。</p></div>
    <form id="settings-form" @submit.prevent="emit('submit')">
      <div class="form-card"><div class="form-head"><h3>外观</h3><span>同步工作台与桌宠</span></div>
        <div class="theme-row" role="group" aria-label="外观模式">
          <button class="theme-choice" :class="{active: config.theme !== 'night'}" data-theme-choice="day" type="button" @click="emit('theme', 'day')">白天</button>
          <button class="theme-choice" :class="{active: config.theme === 'night'}" data-theme-choice="night" type="button" @click="emit('theme', 'night')">黑夜</button>
        </div>
        <p class="hint">只有白天和黑夜两套中性配色；切换后立即生效并记住。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>识别方式</h3><span>风险分级速查表 · 36 类</span></div>
        <div class="mode-grid">
          <label class="mode-choice"><input type="radio" name="mode" value="local" v-model="config.mode"><span><strong>本地规则</strong><small>无需联网，覆盖部分明确中文线索</small></span></label>
          <label class="mode-choice"><input type="radio" name="mode" value="api" v-model="config.mode"><span><strong>接口语义识别</strong><small>调用你配置的接口并校验返回依据</small></span></label>
        </div>
        <p class="hint">未命中不代表无风险。所有等级均为辅助提醒，需人工复核。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>接口设置</h3><span>仅接口模式调用</span></div>
        <label for="endpoint">完整请求地址</label><input id="endpoint" v-model="config.endpoint" type="url" placeholder="https://your-company.example/api/risk/analyze" autocomplete="off">
        <div class="two-cols">
          <div><label for="api-format">接口格式</label><select id="api-format" v-model="config.apiFormat"><option value="custom">自定义数据格式</option><option value="openai">聊天补全兼容接口</option></select></div>
          <div><label for="model">模型名称</label><input id="model" v-model="config.model" placeholder="兼容格式时必填" autocomplete="off"></div>
        </div>
        <label for="api-key">接口密钥</label>
        <input id="api-key" :value="apiKey" type="password" :placeholder="config.hasApiKey ? '已保存密钥；留空则保留' : '可选，留空不保存'" autocomplete="new-password"
          @input="emit('update:apiKey', $event.target.value)">
        <label class="inline-check"><input id="clear-key" type="checkbox" :checked="clearApiKey" @change="emit('update:clearApiKey', $event.target.checked)">清除已保存的密钥</label>
        <p class="hint">接口模式会向所填地址发送选定的工单文字与规则；不会发送网页登录信息。密钥使用系统提供的加密存储。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>桌宠大小</h3><span>实时预览</span></div>
        <label for="pet-scale">角色与气泡 <output id="pet-scale-value">{{ Math.round(config.petScale * 100) + '%' }}</output></label>
        <input id="pet-scale" v-model.number="config.petScale" type="range" min="0.5" max="2" step="0.05"
          @input="emit('scale', Number($event.target.value))">
        <p class="hint">可调至 50%～200%；鼠标放在桌宠上直接滚轮即可缩放，右键菜单也能调整。屏幕空间不足时会自动适配。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>桌宠皮肤</h3><span>选中立即生效</span></div>
        <div class="skin-row">
          <label class="skin-choice"><input type="radio" name="skin" value="golden" v-model="config.skin" @change="emit('skin', config.skin)"><img :src="mascot" alt="黄金三级头"><span>黄金三级头</span></label>
          <label class="skin-choice"><input type="radio" name="skin" value="keyword" v-model="config.skin" @change="emit('skin', config.skin)"><img :src="neutral" alt="关键词窗宠"><span>关键词窗宠</span></label>
        </div>
        <p class="hint">关键词窗宠皮肤来自随附的关键词插件素材；两种皮肤共用提醒、养成与缩放。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>桌面行为</h3><span>更像住进来的桌宠</span></div>
        <label class="switch-row"><span><strong>允许自由走动</strong><small>开启后桌宠待机时会在桌面散步；关闭即固定在当前位置，出现风险提醒时也会立刻停下</small></span><input id="roaming-enabled" v-model="config.roaming" type="checkbox" @change="emit('set-roaming', config.roaming)"></label>
        <label class="switch-row"><span><strong>偶尔说句话</strong><small>待机时用轻提示陪伴，不朗读客户原文</small></span><input id="chatter-enabled" v-model="config.chatter" type="checkbox"></label>
        <p class="hint">右键桌宠可以打开照顾菜单；直接点它会摸摸头，出现提醒时点它查看工单详情。</p>
      </div>
      <div class="form-card"><div class="form-head"><h3>语音提醒</h3><span>不朗读客户原文</span></div>
        <label class="switch-row"><span><strong>温柔中文女声 · 微软瑶瑶</strong><small>只说固定提示语，避免在办公区域读出客户内容</small></span><input id="voice-enabled" v-model="config.voiceEnabled" type="checkbox"></label>
        <label for="volume">音量 <output id="volume-value">{{ Math.round(config.volume * 100) + '%' }}</output></label>
        <input id="volume" v-model.number="config.volume" type="range" min="0" max="1" step="0.05">
        <button id="test-voice" class="secondary" type="button" @click="emit('test-voice')">试听语音</button>
      </div>
      <div class="form-actions"><button class="primary" type="submit">保存设置</button></div>
    </form>
  </section>
</template>
