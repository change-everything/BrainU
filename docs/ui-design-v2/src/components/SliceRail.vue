<script setup>
// 大图右侧的翻层滑块。轨道上的色条是病灶所在的层
import { computed, ref } from 'vue'

const props = defineProps({
  count: { type: Number, required: true },
  layers: { type: Object, default: null },
  label: { type: String, required: true }
})
const value = defineModel({ type: Number, required: true })
const root = ref(null)
const at = index => (1 - (index + 0.5) / props.count) * 100
const span = range => range && { top: at(range[1] + 0.5) + '%', bottom: 100 - at(range[0] - 0.5) + '%' }
const whole = computed(() => span(props.layers?.whole))
const core = computed(() => span(props.layers?.core))
const go = index => { value.value = Math.max(0, Math.min(props.count - 1, index)) }
let dragging = false
function follow(event) {
  const box = root.value.getBoundingClientRect()
  go(Math.floor((1 - (event.clientY - box.top) / box.height) * props.count))
}
function press(event) {
  if (event.button !== 0) return
  root.value.setPointerCapture(event.pointerId)
  dragging = true
  follow(event)
}
function key(event) {
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -Infinity, End: Infinity }[event.key]
  if (!step) return
  event.preventDefault()
  event.stopPropagation()
  go(value.value + step)
}
</script>

<template>
  <div ref="root" class="rail2" role="slider" tabindex="0" aria-orientation="vertical" :aria-label="label" :aria-valuenow="value + 1" aria-valuemin="1" :aria-valuemax="count"
    @pointerdown.stop="press" @pointermove.stop="dragging && follow($event)" @pointerup="dragging = false" @pointercancel="dragging = false" @keydown="key">
    <span class="rail2__track"></span>
    <span v-if="whole" class="rail2__whole" :style="whole"></span>
    <span v-if="core" class="rail2__core" :style="core"></span>
    <i :style="{ top: at(value) + '%' }"></i>
  </div>
</template>
