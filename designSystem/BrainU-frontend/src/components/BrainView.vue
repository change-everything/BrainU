<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppButton from './ui/AppButton.vue'
import { BrainScene } from '@/scene/brainScene'
import { loadVolume } from '@/util/scan'

const props = defineProps({
  base: { type: String, required: true }, // 病例的 slices 字段
  index: { type: Number, required: true }, // 轴位的第几层
  show: { type: Object, required: true },
  cut: { type: Boolean, default: false },
  brain: { type: Number, required: true } // 脑的浓淡，0 到 100，变淡后能看到里面的肿瘤
})
const dom = ref(null)
const state = ref('loading') // loading、ready、failed、unsupported
const error = ref('')
let engine = null

async function load() {
  state.value = 'loading'
  try {
    const volume = await loadVolume(props.base)
    engine?.setVolume(volume)
    state.value = 'ready'
  } catch (reason) {
    error.value = reason.message
    state.value = 'failed'
  }
}

const settings = () => ({ index: props.index, show: props.show, cut: props.cut, brain: props.brain / 100 })
onMounted(() => {
  try {
    engine = new BrainScene(dom.value)
  } catch {
    state.value = 'unsupported'
    return
  }
  engine.set(settings())
  load()
})
onBeforeUnmount(() => {
  engine?.dispose()
  engine = null
})
watch(settings, value => engine?.set(value))
defineExpose({
  reset: () => engine?.reset(),
  picture: () => (state.value === 'ready' ? engine?.picture() : null)
})
</script>

<template>
  <div ref="dom" class="b3">
    <p v-if="state === 'loading'" class="pane__state" role="status" aria-label="正在读取"><i class="spin"></i></p>
    <p v-else-if="state === 'unsupported'" class="pane__state" role="status">浏览器没有开启 WebGL</p>
    <p v-else-if="state === 'failed'" class="pane__state" role="alert">{{ error }}<AppButton size="s" @click="load">重试</AppButton></p>
  </div>
</template>
