<script setup>
defineProps({
  risk: {type: Object, required: true},
  manualText: {type: String, default: ''},
  manualBusy: Boolean
});
defineEmits(['update:manualText', 'analyze', 'clear']);
</script>

<template>
  <section id="overview" class="view">
    <div class="section-intro"><h2>接单风险一眼可见</h2><p>桌宠会在识别新工单后说话提醒，完整依据在这里查看。</p></div>
    <div id="risk-card" :class="risk.className">
      <div class="risk-top"><span id="risk-label" class="risk-label">{{ risk.label }}</span><span id="risk-source" class="risk-source">{{ risk.source }}</span></div>
      <h3 id="risk-title">{{ risk.title }}</h3><p id="risk-summary">{{ risk.summary }}</p>
      <div id="findings" class="findings">
        <div v-for="(item, index) in risk.findings" :key="index" class="finding">
          <strong>{{ item.heading }}</strong>
          <blockquote>{{ item.evidence }}</blockquote>
          <p>{{ item.reason }}</p>
        </div>
      </div>
      <div id="missing" class="missing">
        <template v-if="risk.missing.length">
          <strong>需要核实</strong>
          <div>{{ risk.missing.join(' · ') }}</div>
        </template>
      </div>
    </div>
    <div class="risk-actions">
      <button id="clear-risk" class="secondary small" type="button" :disabled="risk.label === '等待工单'"
        @click="$emit('clear')">清除这次提醒</button>
      <span class="hint">清除后桌宠回到待机；下一张工单会重新提醒。</span>
    </div>
    <div class="manual">
      <div class="manual-head"><div><h2>手动检查</h2><p>适合附件转写或网页暂时无法自动读取的工单。</p></div><span>仅本次使用</span></div>
      <textarea id="manual-text" aria-label="待检查的工单原文" :value="manualText" placeholder="在此粘贴客户原文…" maxlength="24000"
        @input="$emit('update:manualText', $event.target.value)"></textarea>
      <div class="manual-footer"><span id="char-count">{{ manualText.length }} / 24000 字</span>
        <button id="manual-run" class="primary" type="button" :disabled="manualBusy" @click="$emit('analyze')">识别风险</button>
      </div>
    </div>
  </section>
</template>

<style>
.risk-actions{display:flex;align-items:center;gap:10px;margin:12px 0 2px}
.risk-actions .hint{margin:0;color:var(--ui-muted);font-size:12px}
</style>
