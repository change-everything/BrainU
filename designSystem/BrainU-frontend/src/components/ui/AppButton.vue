<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  kind: { type: String, default: '' }, // primary、ghost、danger，可以组合
  size: { type: String, default: '' }, // s、l
  icon: { type: String, default: '' },
  type: { type: String, default: 'button' },
  disabled: Boolean,
  busy: Boolean
})
</script>

<template>
  <button :type="type" class="btn" :class="[kind, size, { only: !$slots.default, busy }]" :disabled="disabled || busy">
    <i v-if="busy" class="spin"></i><AppIcon v-else-if="icon" :name="icon" /><slot />
  </button>
</template>
