<script setup>
defineProps({text: {type: String, default: '等待工单'}});
defineEmits(['open']);
</script>

<template>
  <button id="status" class="status-pill" type="button" title="查看工单详情" @click="$emit('open')">
    <span class="status-indicator"></span><span id="status-text">{{ text }}</span>
  </button>
</template>
