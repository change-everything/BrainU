<script setup>
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'

defineProps({
  options: { type: Array, required: true }, // [{ value, label, count }]
  label: { type: String, required: true }
})
const model = defineModel({ type: String, required: true })
</script>

<template>
  <RadioGroupRoot v-model="model" class="seg" orientation="horizontal" :aria-label="label">
    <RadioGroupItem v-for="option in options" :key="option.value" :value="option.value">
      {{ option.label }}<i v-if="option.count !== undefined && option.count !== ''">{{ option.count }}</i>
    </RadioGroupItem>
  </RadioGroupRoot>
</template>
