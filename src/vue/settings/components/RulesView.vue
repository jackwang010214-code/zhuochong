<script setup>
import {ref} from 'vue';

defineProps({
  rulesView: {type: Object, required: true}
});
const emit = defineEmits(['import-file', 'import-text', 'mode', 'clear']);
const rulesTextarea = ref(null);

function importText() {
  emit('import-text', rulesTextarea.value?.value);
}
</script>

<template>
  <section id="rules" class="view">
    <div class="section-intro"><h2>让你的规则文档变成提醒</h2><p>导入后，桌宠会在工单文字命中你规则里的关键词时提醒，并把命中的条件写进详情。</p></div>
    <div class="panel">
      <div class="panel-head"><h3>当前规则库</h3><span id="rules-summary">{{ rulesView.summary }}</span></div>
      <div class="rule-actions">
        <button id="import-rules-file" class="primary" type="button" @click="emit('import-file')">选择规则文档</button>
        <button id="use-builtin-rules" class="secondary" :class="{primary: !rulesView.custom, secondary: rulesView.custom}" type="button" @click="emit('mode', 'builtin')">使用内置规则</button>
        <button id="use-custom-rules" class="secondary" :class="{primary: rulesView.custom, secondary: !rulesView.custom}" type="button" @click="emit('mode', 'custom')">使用自定义规则</button>
        <button id="clear-rules" class="secondary" type="button" @click="emit('clear')">清除自定义</button>
      </div>
      <p class="hint" id="rules-hint">{{ rulesView.hint }}</p>
      <details class="rules-template"><summary>推荐文档格式</summary><pre>一级
关键词：投诉, 监管, 起诉
条件：客户明确表示要向监管投诉。

二级
关键词：曝光, 媒体, 发帖
条件：客户威胁在社交平台曝光。</pre></details>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>粘贴规则文本</h3><span>适合从网页或文档复制</span></div>
      <textarea ref="rulesTextarea" id="rules-text" class="rules-text"
        placeholder="一级&#10;关键词：投诉, 监管&#10;条件：客户明确表示要向监管投诉。"></textarea>
      <button id="import-rules-text" class="primary small" type="button" @click="importText">从文本生成规则库</button>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>识别结果</h3><span id="rules-count">{{ rulesView.count }}</span></div>
      <ul id="rules-list" class="rules-list">
        <li v-if="!rulesView.rules.length" class="rules-empty">还没有自定义规则。选择文档或粘贴文本后，这里会列出识别出的规则。</li>
        <li v-for="(rule, index) in rulesView.rules" :key="index" class="rules-item">
          <div class="rules-item-head"><span class="rules-level" :class="rule.levelClass">{{ rule.levelText }}</span><strong>{{ rule.title }}</strong></div>
          <p>{{ rule.condition }}</p><small>{{ rule.keywords }}</small>
        </li>
      </ul>
    </div>
  </section>
</template>
