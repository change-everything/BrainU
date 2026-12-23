<script setup>
import { CheckboxRoot } from 'reka-ui'
import AppIcon from './ui/AppIcon.vue'
import { formatVolume, REGIONS } from '@/util/caseStats'

defineProps({ volumes: { type: Object, default: null } }) // 单位 ml，还没有算出来时为 null
const show = defineModel({ type: Object, required: true })
const toggle = (key, value) => { show.value = { ...show.value, [key]: value === true } }
</script>

<template>
  <div>
    <CheckboxRoot v-for="region in REGIONS" :key="region.key" class="reg" :style="{ '--c': region.color }" :disabled="volumes ? !volumes[region.key] : false"
      :model-value="show[region.key] && !(volumes && !volumes[region.key])" @update:model-value="toggle(region.key, $event)">
      <span class="chk" :class="{ 'on-light': region.key !== 'necrosis' }"><AppIcon name="check" /></span>
      <span class="nm">{{ region.name }}</span>
      <template v-if="volumes"><b v-if="volumes[region.key]">{{ formatVolume(volumes[region.key]) }}</b><span v-else class="sub">没有</span></template>
    </CheckboxRoot>
  </div>
</template>
