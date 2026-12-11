<script setup>
import Icon from '../../shared/Icon.vue';

defineProps({
  careKeys: {type: Array, required: true},
  states: {type: Object, required: true}
});
defineEmits(['care']);
</script>

<template>
  <div class="care-dock" id="care-dock" role="group" aria-label="照顾小金">
    <button v-for="key in careKeys" :key="key" class="care-action" :data-care="key" type="button"
      :disabled="states[key]?.disabled" :title="states[key]?.title" @click="$emit('care', key)">
      <Icon :name="key" />
    </button>
  </div>
</template>
