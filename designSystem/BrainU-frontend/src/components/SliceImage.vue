<script setup>
// 一层切片：原始影像加上各区域的轮廓
import { computed, ref, shallowRef, watch } from 'vue'
import AppButton from './ui/AppButton.vue'
import { SIZE } from '@/util/geometry'
import { cut, draw, loadScan, loadThumbnail, outlines } from '@/util/slices'

const props = defineProps({
  base: { type: String, required: true }, // 病例的 slices 字段
  plane: { type: String, default: 'se' },
  index: { type: Number, default: 0 },
  frame: { type: Object, default: () => ({ x: 0, y: 0, side: SIZE }) }, // 取景范围，单位是影像的像素
  show: { type: Object, default: () => ({ edema: true, tumor: true, necrosis: true }) },
  fill: { type: Number, default: 0.18 },
  line: { type: Number, default: 1.6 },
  tone: { type: String, default: null },
  cross: { type: Object, default: null }, // 十字线的像素位置
  alt: { type: String, default: '' },
  thumbnail: Boolean // 只读肿瘤最大的一层，用在列表里。不显示读取进度和出错原因
})

const REGIONS = [['edema', 'var(--ede)'], ['tumor', 'var(--core)'], ['necrosis', 'var(--nec)']]
const scan = shallowRef(null)
const failure = ref('')
const attempt = ref(0)
const canvas = ref(null)

watch(() => [props.base, attempt.value], ([base], before, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  scan.value = null
  failure.value = ''
  ;(props.thumbnail ? loadThumbnail(base) : loadScan(base))
    .then(loaded => { if (current) scan.value = loaded }, error => { if (current) failure.value = error.message })
}, { immediate: true })

const slice = computed(() => scan.value && cut(scan.value, props.plane, props.thumbnail ? 0 : props.index))
const paths = computed(() => (slice.value ? outlines(slice.value) : {}))
watch([slice, canvas], () => { if (slice.value && canvas.value) draw(canvas.value, slice.value) }, { flush: 'post' })

const placed = computed(() => {
  const { x, y, side } = props.frame
  const percent = value => value / side * 100 + '%'
  return { left: percent(-x), top: percent(-y), width: percent(SIZE), height: percent(SIZE) }
})
const lines = computed(() => props.cross && {
  top: (props.cross.y - props.frame.y) / props.frame.side * 100 + '%',
  left: (props.cross.x - props.frame.x) / props.frame.side * 100 + '%'
})
const regions = computed(() => REGIONS.filter(([key]) => props.show[key] && paths.value[key]))
</script>

<template>
  <div class="slice">
    <div v-if="slice" class="slice__frame" data-frame>
      <canvas ref="canvas" role="img" :aria-label="alt" :style="{ ...placed, filter: tone }"></canvas>
      <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" :style="placed" aria-hidden="true">
        <path v-for="[key, color] in regions" :key="key" :d="paths[key]" fill-rule="evenodd" :style="{ fill: color, stroke: color }"
          :fill-opacity="fill" :stroke-width="line" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
      </svg>
      <template v-if="lines"><i class="slice__line h" :style="{ top: lines.top }"></i><i class="slice__line v" :style="{ left: lines.left }"></i></template>
    </div>
    <template v-else-if="!thumbnail">
      <div v-if="failure" class="slice__message" role="status">{{ failure }}<AppButton size="s" @click="attempt++">重新读取</AppButton></div>
      <div v-else class="slice__message" role="status"><i class="spin"></i>正在读取影像</div>
    </template>
  </div>
</template>
