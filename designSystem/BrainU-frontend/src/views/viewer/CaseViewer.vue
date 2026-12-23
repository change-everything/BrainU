<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { DialogContent, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import AppButton from '@/components/ui/AppButton.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import AppSlider from '@/components/ui/AppSlider.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import BrainView from '@/components/BrainView.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import RegionList from '@/components/RegionList.vue'
import SliceImage from '@/components/SliceImage.vue'
import { getSurfaces } from '@/api/segment'
import { toast } from '@/util/feedback'
import { formatAge, formatGender, saveBlob } from '@/util/format'
import { crosshair, frames, locate, PLANES, SIZE } from '@/util/geometry'
import { slicePng } from '@/util/slices'
import { wheelSteps } from '@/util/wheel'

const props = defineProps({
  patient: { type: Object, required: true },
  stats: { type: Object, default: null }
})
const open = defineModel('open', { type: Boolean, required: true })
const position = defineModel('position', { type: Object, required: true })
const show = defineModel('show', { type: Object, required: true })

const KEYS = Object.keys(PLANES)
const HIDDEN = { edema: false, tumor: false, necrosis: false }
const VIEWS = [...KEYS.map(key => ({ value: key, label: PLANES[key].name })), { value: 'volume', label: '3D' }]
const MODALS = ['T1c', 'T1', 'Flair', 'T2'].map(name => ({ value: name, label: name }))

const main = ref('se')
const outline = ref(true) // 是否显示分割结果
const brightness = ref(100)
const contrast = ref(100)
const modal = ref('T1c') // 3D 用哪一种影像
const brain = ref(100)
const cut = ref(true)
const panel = ref(false) // 手机上的设置面板
function closePanel(event) {
  if (!panel.value) return
  event.preventDefault()
  panel.value = false
}
const volume = ref(null)
const downloading = ref(false)

const frame = computed(() => frames(props.stats))
const visible = computed(() => (outline.value ? show.value : HIDDEN))
const tone = computed(() => `brightness(${brightness.value}%) contrast(${contrast.value}%)`)
// 看 3D 模型时，底部的层谱控制轴位，也就是切面的高度
const plane = computed(() => PLANES[main.value === 'volume' ? 'se' : main.value])
const layer = computed({ get: () => position.value[plane.value.key], set: value => move(plane.value.key, value) })

function move(key, value) {
  position.value = { ...position.value, [key]: Math.max(0, Math.min(PLANES[key].count - 1, value)) }
}
const wheels = Object.fromEntries(KEYS.map(key => [key, wheelSteps(steps => move(key, position.value[key] + steps))]))

// 在大图上点按或拖动，另外两个方向跳到同一位置
let locating = false
function pointTo(key, event) {
  const image = event.currentTarget.querySelector('[data-frame]')
  if (!image) return null
  const box = image.getBoundingClientRect()
  const { x, y, side } = frame.value[key]
  return { x: x + (event.clientX - box.left) / box.width * side, y: y + (event.clientY - box.top) / box.height * side }
}
function press(key, event) {
  if (main.value !== key || event.button !== 0) return
  const point = pointTo(key, event)
  if (!point || [point.x, point.y].some(value => value < 0 || value >= SIZE)) return
  event.currentTarget.setPointerCapture(event.pointerId)
  locating = true
  position.value = { ...position.value, ...locate(key, point) }
}
function drag(key, event) {
  const point = locating && pointTo(key, event)
  if (point) position.value = { ...position.value, ...locate(key, point) }
}

function keydown(event) {
  const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
  if (step && !event.target.closest?.('[role=slider],[role=radio]')) {
    event.preventDefault()
    layer.value += step
  } else if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    outline.value = !outline.value
  }
}
onMounted(() => window.addEventListener('keydown', keydown))
onBeforeUnmount(() => window.removeEventListener('keydown', keydown))

async function download() {
  const { patientName, slices } = props.patient
  downloading.value = true
  const { key, name } = plane.value
  const index = layer.value
  try {
    if (main.value === 'volume') saveBlob(await getSurfaces(slices), `${patientName}_3D模型.glb`)
    else saveBlob(await slicePng(slices, key, index, outline.value), `${patientName}_${name}_第${index + 1}层.png`)
  } catch (error) {
    toast('没有下载：' + error.message, true)
  } finally {
    downloading.value = false
  }
}

function resetTone() {
  brightness.value = contrast.value = 100
}
function resetVolume() {
  modal.value = 'T1c'
  cut.value = true
  brain.value = 100
  volume.value.reset()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogContent class="viewer t-dark" :aria-describedby="undefined" @open-auto-focus.prevent="$event.target.focus()" @escape-key-down="closePanel">
        <header>
          <AppButton kind="ghost" icon="x" aria-label="关闭" @click="open = false" />
          <DialogTitle class="h2">{{ patient.patientName }}</DialogTitle><span class="sub">{{ formatGender(patient.patientGender) }}，{{ formatAge(patient.patientAge) }}</span>
          <span class="gap"></span>
          <AppButton class="wide" icon="download" :busy="downloading" :aria-label="main === 'volume' ? '下载 3D 模型' : '下载这一层'" @click="download">{{ main === 'volume' ? '下载 3D 模型' : '下载这一层' }}</AppButton>
          <AppButton class="narrow" kind="ghost" icon="panel" aria-label="显示设置" :aria-expanded="panel" @click="panel = !panel" />
        </header>

        <div class="panes">
          <section v-for="key in KEYS" :key="key" class="pane" :class="{ main: main === key }" :aria-label="PLANES[key].name" @wheel.prevent="wheels[key]"
            @pointerdown="press(key, $event)" @pointermove="drag(key, $event)" @pointerup="locating = false" @pointercancel="locating = false">
            <SliceImage :base="patient.slices" :plane="key" :index="position[key]" :frame="frame[key]" :show="visible" :fill="main === key ? 0.16 : 0.24" :line="main === key ? 1.8 : 1.3"
              :tone="tone" :cross="crosshair(key, position)" :alt="`${PLANES[key].name}切片，第 ${position[key] + 1} 层`" />
            <h2>{{ PLANES[key].name }}<span>{{ position[key] + 1 }} / {{ PLANES[key].count }}</span></h2>
            <template v-if="main === key"><span v-for="(side, i) in ['t', 'r', 'b', 'l']" :key="side" class="edge" :class="side">{{ PLANES[key].edges[i] }}</span></template>
            <button v-else type="button" class="pane__zoom" :aria-label="'放大' + PLANES[key].name" @click="main = key"></button>
          </section>
          <section class="pane" :class="{ main: main === 'volume' }" aria-label="3D 影像">
            <BrainView ref="volume" :base="patient.slices" :index="position.se" :show="visible" :modal="modal" :cut="cut" :brain="brain" />
            <h2>3D<span>{{ modal }}</span></h2>
            <button v-if="main !== 'volume'" type="button" class="pane__zoom" aria-label="放大 3D 影像" @click="main = 'volume'"></button>
          </section>
        </div>

        <AppSegment v-model="main" class="which" label="显示哪一个方向" :options="VIEWS" />
        <aside :class="{ show: panel }">
          <section>
            <h3>肿瘤区域<AppSwitch v-model="outline" aria-label="显示分割结果" title="快捷键 S" /></h3>
            <RegionList v-model="show" :volumes="stats?.volumes" />
          </section>
          <section v-if="main !== 'volume'">
            <h3>影像<button type="button" class="lk" @click="resetTone">复位</button></h3>
            <div class="sl">亮度<AppSlider v-model="brightness" label="亮度" :min="50" :max="200" /></div>
            <div class="sl">对比度<AppSlider v-model="contrast" label="对比度" :min="50" :max="250" /></div>
          </section>
          <section v-else>
            <h3>3D 影像<button type="button" class="lk" @click="resetVolume">复位</button></h3>
            <AppSegment v-model="modal" class="modals" label="3D 用哪一种影像" :options="MODALS" />
            <div class="sl">切到当前层<span class="gap"></span><AppSwitch v-model="cut" aria-label="切到当前层" /></div>
            <div class="sl">脑的浓淡<AppSlider v-model="brain" label="脑的浓淡" /></div>
          </section>
          <p class="tips small">滚轮或方向键翻层<br>在大图上点按，其他方向跳到同一位置<br>点小图放大<br>按 S 对比原始影像</p>
        </aside>

        <footer>
          <p class="small"><b>{{ plane.name }}第 {{ layer + 1 }} 层</b><span class="sub">共 {{ plane.count }} 层</span></p>
          <div class="ft"><LayerSpectrum v-model="layer" :layers="stats?.layers[plane.key]" :count="plane.count" :show="show" scrub :label="plane.name + '的层'" :text="`第 ${layer + 1} 层，共 ${plane.count} 层`" /></div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
