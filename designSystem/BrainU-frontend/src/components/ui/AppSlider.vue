<script setup>
import { computed } from 'vue'
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from 'reka-ui'

defineProps({
  min: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  label: { type: String, required: true }
})
const model = defineModel({ type: Number, required: true })
const values = computed({ get: () => [model.value], set: ([value]) => { model.value = value } })
</script>

<template>
  <SliderRoot v-model="values" class="rng" :min="min" :max="max">
    <SliderTrack class="track"><SliderRange class="range" /></SliderTrack>
    <SliderThumb class="thumb" :aria-label="label" />
  </SliderRoot>
</template>
