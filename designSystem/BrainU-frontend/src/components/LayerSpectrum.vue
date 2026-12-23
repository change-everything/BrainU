<script setup>
// 层谱：每一根竖线是一层扫描，彩色部分的高度是这一层的肿瘤面积
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { DEPTH } from '@/util/geometry'

const props = defineProps({
  layers: { type: Object, default: null }, // caseStats.js 里一个方向的数据。没有时只画刻度
  count: { type: Number, default: DEPTH },
  show: { type: Object, default: () => ({ edema: true, tumor: true, necrosis: true }) },
  progress: { type: Number, default: -1 }, // 0 到 count，亮起多少层
  busy: Boolean, // 正在分割，亮光来回扫过
  scrub: Boolean, // 可以拖动选层
  label: { type: String, default: '各层肿瘤面积' },
  text: { type: String, default: '' }, // 读屏时对当前层的说明
  mini: Boolean,
  peak: { type: Number, default: 0 } // 画满高度时的面积。列表里用同一个值，病例之间才能比较大小
})
const value = defineModel({ type: Number, default: 0 }) // 从 0 开始

const root = ref(null)
// 一层分不到 3 个物理像素时，竖线之间的空隙会糊成杂乱的条纹，这时连成一片
const dense = ref(props.mini)
let observer
onMounted(() => {
  if (props.mini) return
  observer = new ResizeObserver(([entry]) => { dense.value = entry.contentRect.width * devicePixelRatio / props.count < 3 })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

const bar = computed(() => (dense.value ? 1.02 : 0.6))
const top = computed(() => props.peak || Math.max(...(props.layers?.edema ?? [])) || 1)
const isBrain = i => {
  const [first, last] = props.layers?.brain ?? [props.count * 0.26, props.count * 0.92]
  return i >= first && i <= last
}
// 没有实际数据时，用脑的大致轮廓表示进度
const dome = i => {
  const y = i - props.count * 0.61
  const side = props.count * (y >= 0 ? 0.3 : 0.36)
  return 8 + 66 * Math.sqrt(Math.max(0, 1 - Math.abs(y / side) ** (y >= 0 ? 2.25 : 2.8)))
}
const column = (i, height) => `M${(i + (1 - bar.value) / 2).toFixed(2)} ${(50 - height / 2).toFixed(1)}h${bar.value}v${height.toFixed(1)}h-${bar.value}z`

const lit = computed(() => (props.busy ? props.count : props.progress))
const ticks = computed(() => {
  let path = ''
  for (let i = 0; i < props.count; i++) {
    const height = lit.value >= 0 ? dome(i) : props.mini ? (isBrain(i) ? 7 : 3) : (isBrain(i) ? 9 : 4)
    path += column(i, height)
  }
  return path
})
const finished = computed(() => {
  let path = ''
  for (let i = 0; i < Math.min(lit.value, props.count); i++) path += column(i, dome(i))
  return path
})
const regions = computed(() => ['edema', 'tumor', 'necrosis'].filter(key => props.layers && props.show[key]).map(key => ({
  key,
  path: props.layers[key].map((area, i) => (area > 0 ? column(i, Math.min(100, Math.max(5, area / top.value * 100))) : '')).join('')
})))

let dragging = false

const go = index => { value.value = Math.max(0, Math.min(props.count - 1, index)) }
function follow(event) {
  const box = root.value.getBoundingClientRect()
  go(Math.floor((event.clientX - box.left) / box.width * props.count))
}
function press(event) {
  if (!props.scrub || event.button !== 0) return
  root.value.setPointerCapture(event.pointerId)
  dragging = true
  follow(event)
}
function key(event) {
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -Infinity, End: Infinity }[event.key]
  if (!props.scrub || !step) return
  event.preventDefault()
  event.stopPropagation()
  go(value.value + step)
}
</script>

<template>
  <div ref="root" class="spec" :class="{ scrub }" :role="scrub ? 'slider' : 'img'" :tabindex="scrub ? 0 : null" :aria-label="label"
    :aria-valuenow="scrub ? value + 1 : null" :aria-valuemin="scrub ? 1 : null" :aria-valuemax="scrub ? count : null" :aria-valuetext="scrub && text ? text : null"
    @pointerdown="press" @pointermove="dragging && follow($event)" @pointerup="dragging = false" @pointercancel="dragging = false" @keydown="key">
    <svg :viewBox="`0 0 ${count} 100`" preserveAspectRatio="none" aria-hidden="true">
      <path class="t" :d="ticks" />
      <path v-if="lit > 0" class="d" :class="{ busy }" :d="finished" />
      <path v-for="region in regions" :key="region.key" :class="region.key" :d="region.path" />
    </svg>
    <i v-if="scrub" class="hand" :style="{ left: (value + 0.5) / count * 100 + '%' }"></i>
  </div>
</template>
