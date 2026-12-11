<script setup>
defineProps({
  text: {type: String, default: ''},
  error: Boolean
});
</script>

<template>
  <div id="notice" class="notice" :class="{error}" role="status" aria-live="polite" :hidden="!text">{{ text }}</div>
</template>
