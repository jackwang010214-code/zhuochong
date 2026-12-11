<script setup>
import {onBeforeUnmount, ref, watch} from 'vue';

const props = defineProps({
  visible: Boolean,
  text: {type: String, default: ''},
  hint: Boolean
});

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
  <div id="care-toast" class="care-toast" :class="{'care-toast-hint': hint, 'is-leaving': shown && !visible}" role="status" :hidden="!shown">
    <span class="care-toast-mark" aria-hidden="true"></span>
    <span id="care-toast-text">{{ text }}</span>
  </div>
</template>
