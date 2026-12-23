<script setup>
// 一层切片：原始影像加上各区域的轮廓
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import AppButton from './ui/AppButton.vue'
import { downloadSlice } from '@/api/segment'
import { loadSlice } from '@/util/slices'
import { PLANES, SIZE } from '@/util/geometry'

const props = defineProps({
  base: { type: String, required: true }, // 病例的 slices 字段
  plane: { type: String, default: 'se' },
  index: { type: Number, required: true },
  frame: { type: Object, default: () => ({ x: 0, y: 0, side: SIZE }) }, // 取景范围，单位是影像的像素
  show: { type: Object, default: () => ({ edema: true, tumor: true, necrosis: true }) },
  fill: { type: Number, default: 0.18 },
  line: { type: Number, default: 1.6 },
  tone: { type: String, default: null },
  cross: { type: Object, default: null }, // 十字线的像素位置
  alt: { type: String, default: '' },
  ahead: Boolean, // 提前读取相邻的层
  quiet: Boolean // 缩略图里不显示出错原因
})

const REGIONS = [['edema', 'var(--ede)'], ['tumor', 'var(--core)'], ['necrosis', 'var(--nec)']]
const slice = shallowRef(null)
const failure = ref('')
const attempt = ref(0)
let alive = true
onBeforeUnmount(() => { alive = false })

watch(() => [props.base, props.plane, props.index, attempt.value], async ([base, plane, index], before) => {
  const isCurrent = () => alive && base === props.base && plane === props.plane && index === props.index
  if (before && before[0] !== base) slice.value = null
  try {
    // 新的一层加载好之前保留上一层，翻层时不会闪黑
    const loaded = await loadSlice(base, plane, index)
    if (!isCurrent()) return
    slice.value = loaded
    failure.value = ''
  } catch (error) {
    if (!isCurrent()) return
    slice.value = null
    failure.value = error.message
    // <img> 不会告诉我们原因，用普通请求再取一次。登录过期时会转到登录页
    if (!props.quiet && error.url) downloadSlice(error.url).catch(reason => { if (isCurrent()) failure.value = reason.message })
    return
  }
  if (props.ahead) {
    [1, -1, 2, -2].map(offset => index + offset).filter(near => near >= 0 && near < PLANES[plane].count)
      .forEach(near => loadSlice(base, plane, near).catch(() => {}))
  }
}, { immediate: true })

const placed = computed(() => {
  const { x, y, side } = props.frame
  const percent = value => value / side * 100 + '%'
  return { left: percent(-x), top: percent(-y), width: percent(SIZE), height: percent(SIZE) }
})
const lines = computed(() => props.cross && {
  top: (props.cross.y - props.frame.y) / props.frame.side * 100 + '%',
  left: (props.cross.x - props.frame.x) / props.frame.side * 100 + '%'
})
const regions = computed(() => (slice.value ? REGIONS.filter(([key]) => props.show[key] && slice.value.paths[key]) : []))
</script>

<template>
  <div class="slice">
    <div v-if="slice" class="slice__frame" data-frame>
      <img :src="slice.url" :alt="alt" :style="{ ...placed, filter: tone }" draggable="false">
      <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" :style="placed" aria-hidden="true">
        <path v-for="[key, color] in regions" :key="key" :d="slice.paths[key]" fill-rule="evenodd" :style="{ fill: color, stroke: color }"
          :fill-opacity="fill" :stroke-width="line" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
      </svg>
      <template v-if="lines"><i class="slice__line h" :style="{ top: lines.top }"></i><i class="slice__line v" :style="{ left: lines.left }"></i></template>
    </div>
    <div v-else-if="failure && !quiet" class="slice__message" role="status">{{ failure }}<AppButton size="s" @click="attempt++">重新读取</AppButton></div>
  </div>
</template>
