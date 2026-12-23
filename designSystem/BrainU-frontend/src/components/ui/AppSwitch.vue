<script setup>
import { SwitchRoot, SwitchThumb } from 'reka-ui'

const model = defineModel({ type: Boolean, default: false })
</script>

<template>
  <SwitchRoot v-model="model" class="sw"><SwitchThumb class="sw__thumb" /></SwitchRoot>
</template>
