<script setup>
defineProps({
  voiceMuted: Boolean,
  voiceLabel: {type: String, default: '关闭语音'},
  roaming: Boolean,
  roamingLabel: {type: String, default: '固定在当前位置'}
});
defineEmits(['drag-down', 'drag-move', 'drag-up', 'drag-cancel', 'toggle-voice', 'toggle-roaming', 'open-settings']);
</script>

<template>
  <div class="topbar">
    <div class="drag-handle" title="拖动桌宠" aria-label="拖动桌宠"
      @pointerdown="$emit('drag-down', $event, $event.currentTarget)"
      @pointermove="$emit('drag-move', $event)"
      @pointerup="$emit('drag-up', $event)"
      @pointercancel="$emit('drag-cancel', $event)">
      <span></span><span></span><span></span><span></span>
    </div>
    <button id="voice" class="icon-button" :class="{muted: voiceMuted}" type="button"
      :aria-label="voiceLabel" title="语音开关" @click="$emit('toggle-voice')">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
        <path class="sound-wave" d="M16 8a6 6 0 0 1 0 8m2.7-10.8a10 10 0 0 1 0 13.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    </button>
    <button id="pet-roaming" class="icon-button" :class="{active: roaming}" type="button"
      :aria-label="roamingLabel" :title="roamingLabel" @click="$emit('toggle-roaming')">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M9 4h6l-.8 5.2 2.8 2.6v2.2H7v-2.2l2.8-2.6L9 4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
        <path d="M12 14v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
      </svg>
    </button>
    <button id="settings" class="icon-button" type="button" aria-label="打开设置" title="设置" @click="$emit('open-settings')">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8"/>
      </svg>
    </button>
  </div>
</template>
