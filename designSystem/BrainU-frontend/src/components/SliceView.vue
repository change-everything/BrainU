<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { paint, shapesOf } from '@/util/paint'
import { cut } from '@/util/scan'

const props = defineProps({
  image: { type: Object, required: true }, // 影像块，格式见 scan.js
  labels: { type: Object, required: true },
  plane: { type: String, required: true },
  index: { type: Number, required: true },
  frame: { type: Object, required: true },
  show: { type: Object, required: true },
  opacity: { type: Number, default: 1 },
  tone: { type: Object, required: true }, // { width, level }
  cross: { type: Object, default: null },
  line: { type: Number, default: 1.6 },
  label: { type: String, default: '' }
})
const canvas = ref(null)
const gray = computed(() => cut(props.image, props.plane, props.index))
const marks = computed(() => cut(props.labels, props.plane, props.index))
const shapes = computed(() => shapesOf(marks.value, props.show))
const draw = () => canvas.value && paint(canvas.value, { gray: gray.value, shapes: shapes.value, frame: props.frame, opacity: props.opacity, tone: props.tone, cross: props.cross, line: props.line })
watch([gray, shapes, () => props.frame, () => props.opacity, () => props.tone, () => props.cross], draw, { flush: 'post' })
let observer
onMounted(() => {
  observer = new ResizeObserver(draw)
  observer.observe(canvas.value)
  draw()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template><canvas ref="canvas" class="slice" role="img" :aria-label="label"></canvas></template>
