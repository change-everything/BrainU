<script setup>
// 模型卡片上的结构示意：普通 U-Net 一个编码器，多模态 U-Net 四个编码器交叉连接
import { computed } from 'vue'

const props = defineProps({ multi: Boolean })

const DECODER = [28, 46, 68, 92].map((height, i) => [206 + i * 26, 65 - height / 2, 11, height, 'dec'])
const MIDDLE = [172, 58, 17, 14, 'mid']
const range = n => Array.from({ length: n }, (_, i) => i)

const blocks = computed(() => {
  if (!props.multi) {
    return [...range(4).map(i => [22 + i * 6, 19, 3, 92, 'in']), ...[92, 68, 46, 28].map((height, i) => [62 + i * 26, 65 - height / 2, 11, height, 'enc']), MIDDLE, ...DECODER]
  }
  const rows = range(4).flatMap(row => [[22, 10 + row * 30, 3, 20, 'in'], ...[20, 15, 11, 7].map((height, i) => [46 + i * 26, 20 + row * 30 - height / 2, 11, height, 'enc'])])
  return [...rows, MIDDLE, ...DECODER]
})
const links = computed(() => {
  if (!props.multi) return []
  const crossed = range(3).flatMap(i => range(4).flatMap(from => [from - 1, from + 1].filter(to => to >= 0 && to < 4)
    .map(to => `M${57 + i * 26} ${20 + from * 30}L${72 + i * 26} ${20 + to * 30}`)))
  return [...crossed, ...range(4).map(from => `M135 ${20 + from * 30}L172 65`)]
})
</script>

<template>
  <svg class="unet" viewBox="0 0 320 130" aria-hidden="true">
    <path v-for="link in links" :key="link" :d="link" />
    <rect v-for="([x, y, width, height, kind], i) in blocks" :key="i" :x="x" :y="y" :width="width" :height="height" rx="2.5" :class="kind" />
  </svg>
</template>
