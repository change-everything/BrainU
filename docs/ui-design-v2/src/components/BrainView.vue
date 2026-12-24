<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BrainScene } from '@/scene/brainScene'
import { loadVolume } from '@/scene/volume'

const props = defineProps({
  index: { type: Number, required: true },
  show: { type: Object, required: true },
  cut: { type: Boolean, default: false },
  brain: { type: Number, default: 22 }
})
const dom = ref(null)
const state = ref('loading')
let engine = null
const settings = () => ({ index: props.index, show: props.show, cut: props.cut, brain: props.brain / 100 })

onMounted(async () => {
  try {
    engine = new BrainScene(dom.value)
    engine.set(settings())
    const volume = await loadVolume()
    engine?.setVolume(volume)
    state.value = 'ready'
  } catch (error) {
    console.error(error)
    state.value = 'failed'
  }
})
onBeforeUnmount(() => {
  engine?.dispose()
  engine = null
})
watch(settings, value => engine?.set(value))
defineExpose({
  reset: () => engine?.reset(),
  picture: () => engine?.picture()
})
</script>

<template>
  <div ref="dom" class="b3">
    <p v-if="state === 'loading'" class="pane__state" role="status"><i class="spin"></i></p>
    <p v-else-if="state === 'failed'" class="pane__state" role="status">3D 无法显示</p>
  </div>
</template>
