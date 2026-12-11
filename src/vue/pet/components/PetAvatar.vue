<script setup>
import {ref} from 'vue';

defineProps({
  frame: {type: String, required: true},
  label: {type: String, default: '摸摸头'}
});
defineEmits(['drag-down', 'drag-move', 'drag-up', 'drag-cancel']);

const el = ref(null);
defineExpose({el});
</script>

<template>
  <button ref="el" id="avatar" class="avatar" type="button" :title="label" :aria-label="label"
    @pointerdown="$emit('drag-down', $event, $event.currentTarget)"
    @pointermove="$emit('drag-move', $event)"
    @pointerup="$emit('drag-up', $event)"
    @pointercancel="$emit('drag-cancel', $event)">
    <span class="avatar-body">
      <img class="pet-frame is-active" :src="frame" alt="戴黄金三级头的Q版桌宠">
      <img class="pet-frame" alt="" aria-hidden="true">
    </span>
    <span class="avatar-ground" aria-hidden="true"></span>
    <span class="avatar-shine" aria-hidden="true"></span>
  </button>
</template>
