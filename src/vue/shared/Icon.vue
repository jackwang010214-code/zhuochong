<script setup>
defineProps({name: {type: String, required: true}});
</script>

<template>
  <svg v-if="name === 'feed' || name === 'hunger'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 11h18a9 9 0 0 1-9 9 9 9 0 0 1-9-9Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M8 8c0-1.4 1-1.9 1-3M12 8c0-1.8 1-2.3 1-3.6M16 8c0-1.4 1-1.9 1-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  </svg>
  <svg v-else-if="name === 'pet' || name === 'bond' || name === 'care'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 20s-7-4.3-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.7-7 9-7 9Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
  </svg>
  <svg v-else-if="name === 'play'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M18.5 15.5 19.4 18l2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
  </svg>
  <svg v-else-if="name === 'mood'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3v3m0 12v3M3 12h3m12 0h3M6.2 6.2l2.1 2.1m7.4 7.4 2.1 2.1M17.8 6.2l-2.1 2.1M8.3 15.7l-2.1 2.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.6"/>
  </svg>
  <svg v-else-if="name === 'energy'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M13 2 4.8 13.2H11l-1 8.8 8.2-11.2H12L13 2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>
  <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 20s-7-4.3-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.7-7 9-7 9Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
  </svg>
</template>
