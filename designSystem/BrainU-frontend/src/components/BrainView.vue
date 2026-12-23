<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppButton from './ui/AppButton.vue'
import { BrainScene } from '@/scene/brainScene'
import { loadVolume } from '@/scene/volume'

const props = defineProps({
  base: { type: String, required: true }, // 病例的 slices 字段
  index: { type: Number, required: true }, // 轴位的第几层
  show: { type: Object, required: true },
  modal: { type: String, default: 'T1c' }, // 用哪一种影像。T1c 通常三个方向都清楚，脑沟最分明
  cut: { type: Boolean, default: true },
  brain: { type: Number, default: 100 } // 脑的浓淡，0 到 100，变淡后能看到里面的肿瘤
})

const dom = ref(null)
const state = ref('loading') // loading、ready、failed、unsupported
const error = ref('')
let engine = null

async function load() {
  const { base, modal } = props
  const isCurrent = () => engine && base === props.base && modal === props.modal
  state.value = 'loading'
  try {
    const volume = await loadVolume(base, modal)
    if (!isCurrent()) return
    engine.setVolume(volume)
    state.value = 'ready'
  } catch (reason) {
    if (!isCurrent()) return
    engine.clearVolume() // 不把上一种影像留在画面上，免得看错
    engine.render()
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
watch(() => [props.base, props.modal], () => { if (engine) load() })

defineExpose({ reset: () => engine?.reset() })
</script>

<template>
  <div ref="dom" class="b3">
    <p v-if="state === 'loading'" class="b3__state" role="status"><i class="spin"></i>正在读取 {{ modal }} 影像，第一次打开需要几秒</p>
    <p v-else-if="state === 'unsupported'" class="b3__state" role="status">这个浏览器没有开启 WebGL，无法显示 3D 影像</p>
    <p v-else-if="state === 'failed'" class="b3__state" role="status">3D 影像没有显示：{{ error }}<AppButton size="s" @click="load">重试</AppButton></p>
  </div>
</template>
