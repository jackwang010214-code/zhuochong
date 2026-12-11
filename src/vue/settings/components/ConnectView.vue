<script setup>
defineProps({config: {type: Object, required: true}});
const emit = defineEmits(['retry', 'copy', 'open-extension']);
</script>

<template>
  <section id="connect" class="view">
    <div class="section-intro"><h2>让桌宠看见当前工单</h2><p>浏览器伴侣插件只读取你选定的客户正文，桌宠在本机完成提醒。</p></div>
    <div class="connect-card"><div class="connect-icon">01</div><div><h3>安装浏览器伴侣插件</h3><p>从 Edge 加载项或 Chrome 应用商店安装「工单风险桌宠 · 浏览器伴侣」。开发调试时也可以加载本地插件文件夹。</p><button id="open-browser-extension" class="secondary small" type="button" @click="emit('open-extension', 'browser')">打开本地插件文件夹（开发用）</button></div></div>
    <div class="connect-card"><div class="connect-icon">02</div><div><h3>插件会自动连接本机桌宠</h3><p>安装插件后打开工单网页即可，不需要填写配对码。只有自动配对失败时，才使用下面的备用配对码。</p>
      <label for="bridge-url">本机接口</label><div class="readout"><input id="bridge-url" :value="config.bridgeUrl" readonly><span>固定地址</span></div>
      <label for="pairing-token">备用配对码</label><div class="readout"><input id="pairing-token" type="password" :value="config.pairingToken" readonly><button id="copy-token" type="button" @click="emit('copy')">复制配对码</button></div>
      <p id="bridge-health" class="hint">{{ config.bridgeReady ? '本机服务运行中，浏览器伴侣可以直接连接。' : (config.bridgeMessage || '本机服务未启动，请点下方按钮重试。') }}</p>
      <button id="retry-bridge" class="secondary small" type="button" :disabled="!!config.bridgeReady" @click="emit('retry')">重新连接本机服务</button>
    </div></div>
    <div class="connect-card"><div class="connect-icon">03</div><div><h3>刷新工单网页</h3><p>插件会自动扫描页面、框出风险词并同步给桌宠，不需要再选择正文区域。</p></div></div>
    <div class="connect-card"><div class="connect-icon">04</div><div><h3>关键词窗宠插件（随附）</h3><p>随应用附带的独立网页关键词高亮插件，可扫描页面并框出命中词。需要在扩展管理页以“加载解压缩的扩展”方式加载。</p><button id="open-keyword-extension" class="secondary small" type="button" @click="emit('open-extension', 'keyword')">打开插件文件夹</button></div></div>
    <p class="footnote">当前只能自动读取网页里可见的文字。图片、跨域 iframe、历史工单和附件仍需人工核实。网页权限由浏览器单独管理。</p>
  </section>
</template>
