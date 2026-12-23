<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppButton from './ui/AppButton.vue'
import { BrainScene } from '@/scene/brainScene'
import { loadSurfaces } from '@/scene/surfaces'
import { loadSlice } from '@/util/slices'

const props = defineProps({
  base: { type: String, required: true }, // 病例的 slices 字段
  index: { type: Number, required: true }, // 轴位的第几层
  show: { type: Object, required: true },
  cut: { type: Boolean, default: true },
  brain: { type: Number, default: 45 } // 上半部分脑的浓淡，0 到 100
})
const emit = defineEmits(['ready'])

const dom = ref(null)
const state = ref('loading') // loading、ready、failed、unsupported
const error = ref('')
let engine = null

async function load() {
  const mine = engine
  state.value = 'loading'
  try {
    const { file, geometries } = await loadSurfaces(props.base)
    if (mine !== engine) return
    engine.setSurfaces(geometries)
    state.value = 'ready'
    emit('ready', file)
  } catch (reason) {
    if (mine !== engine) return
    error.value = reason.message
    state.value = 'failed'
  }
}

async function showSlice(index) {
  const mine = engine
  const slice = await loadSlice(props.base, 'se', index).catch(() => null)
  if (mine && mine === engine && index === props.index) engine.set({ slice, index })
}

onMounted(() => {
  try {
    engine = new BrainScene(dom.value)
  } catch {
    state.value = 'unsupported'
    return
  }
  engine.set({ index: props.index, show: props.show, cut: props.cut, brain: props.brain / 100 })
  showSlice(props.index)
  load()
})
onBeforeUnmount(() => {
  engine?.dispose()
  engine = null
})
// 影像读出来以后再移动切面，两者始终是同一层
watch(() => props.index, showSlice)
watch(() => [props.show, props.cut, props.brain], ([show, cut, brain]) => engine?.set({ show, cut, brain: brain / 100 }))

defineExpose({ reset: () => engine?.reset() })
</script>

<template>
  <div ref="dom" class="b3">
    <p v-if="state === 'loading'" class="b3__state" role="status"><i class="spin"></i>正在读取 3D 模型，第一次打开需要几秒</p>
    <p v-else-if="state === 'unsupported'" class="b3__state" role="status">这个浏览器没有开启 WebGL，无法显示 3D 模型</p>
    <p v-else-if="state === 'failed'" class="b3__state" role="status">3D 模型没有生成：{{ error }}<AppButton size="s" @click="load">重试</AppButton></p>
  </div>
</template>
