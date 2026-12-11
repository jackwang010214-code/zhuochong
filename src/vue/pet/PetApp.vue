<script setup>
import {computed, ref} from 'vue';
import CareDock from './components/CareDock.vue';
import CareToast from './components/CareToast.vue';
import PetAvatar from './components/PetAvatar.vue';
import PetTopBar from './components/PetTopBar.vue';
import RiskBubble from './components/RiskBubble.vue';
import StatusPill from './components/StatusPill.vue';
import {usePetRuntime} from './usePetRuntime.js';

const scene = ref(null);
const avatarComponent = ref(null);
const petFx = ref(null);
const careParticles = ref(null);
const avatar = computed(() => avatarComponent.value?.el);

const runtime = usePetRuntime({scene, avatar, petFx, careParticles});
const roamingLabel = computed(() => runtime.config.roaming ? '固定在当前位置' : '允许自由走动');
</script>

<template>
  <main id="scene" ref="scene" class="scene idle" data-theme="day" data-skin="golden" aria-live="polite"
    @contextmenu.prevent="runtime.openPetMenu()">
    <PetTopBar
      :voice-muted="runtime.view.voiceMuted"
      :voice-label="runtime.view.voiceLabel"
      :roaming="runtime.config.roaming"
      :roaming-label="roamingLabel"
      @drag-down="runtime.beginPointerDrag"
      @drag-move="runtime.movePointerDrag"
      @drag-up="runtime.endDrag(false)"
      @drag-cancel="runtime.endDrag(false)"
      @toggle-voice="runtime.toggleVoice()"
      @toggle-roaming="runtime.toggleRoaming()"
      @open-settings="runtime.openSettings('settings')" />

    <div class="notice-stack">
      <RiskBubble
        :visible="runtime.view.bubbleVisible"
        :kicker="runtime.view.bubbleKicker"
        :message="runtime.view.bubbleMessage"
        @open="runtime.openSettings('overview')" />
      <CareToast :visible="runtime.view.toastVisible" :text="runtime.view.toastText" :hint="runtime.view.toastHint" />
    </div>

    <PetAvatar
      ref="avatarComponent"
      :frame="runtime.idleFrame"
      :label="runtime.view.avatarLabel"
      @drag-down="runtime.beginPointerDrag"
      @drag-move="runtime.movePointerDrag"
      @drag-up="runtime.endDrag(true)"
      @drag-cancel="runtime.endDrag(false)" />

    <div ref="petFx" class="pet-fx" aria-hidden="true"></div>
    <CareDock :care-keys="runtime.careKeys" :states="runtime.careStates" @care="runtime.handleCare($event)" />
    <div ref="careParticles" class="care-particles" aria-hidden="true"></div>
    <StatusPill :text="runtime.view.statusText" @open="runtime.openSettings('overview')" />
  </main>
</template>
