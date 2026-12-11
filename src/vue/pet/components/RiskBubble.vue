<script setup>
import {onBeforeUnmount, ref, watch} from 'vue';

const props = defineProps({
  visible: Boolean,
  kicker: {type: String, default: '工单提醒'},
  message: {type: String, default: ''}
});
defineEmits(['open']);

// 出现时立即显示；消失时先播完淡出再真正隐藏。
const shown = ref(props.visible);
let timer = null;
watch(() => props.visible, value => {
  clearTimeout(timer);
  if (value) {
    shown.value = true;
    return;
  }
  if (!shown.value) return;
  timer = setTimeout(() => { shown.value = false; }, 170);
});
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <button id="bubble" class="bubble" :class="{'is-leaving': shown && !visible}" type="button" title="点击查看风险依据" :hidden="!shown" @click="$emit('open')">
    <span class="bubble-head"><span class="bubble-dot"></span><span id="bubble-kicker">{{ kicker }}</span></span>
    <span id="bubble-message" class="bubble-message">{{ message }}</span>
  </button>
</template>
