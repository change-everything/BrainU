<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import AppSlider from '@/components/ui/AppSlider.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import BrainView from '@/components/BrainView.vue'
import HelpDialog from '@/components/HelpDialog.vue'
import SliceRail from '@/components/SliceRail.vue'
import SliceView from '@/components/SliceView.vue'
import { cases, genders } from '@/proto/db'
import { toast } from '@/util/feedback'
import { formatDate, maskIdcard, saveBlob } from '@/util/format'
import { crosshair, frames, locate, PLANES, SIZE } from '@/util/geometry'
import { paint, shapesOf } from '@/util/paint'
import { allRegions, formatVolume, noRegions, REGIONS } from '@/util/regions'
import { cut, loadScan } from '@/util/scan'
import { nameOf, SEQUENCES } from '@/util/sequences'
import { wheelSteps } from '@/util/wheel'

const props = defineProps({ id: { type: String, required: true } })
const router = useRouter()
const patient = computed(() => cases.find(one => one.id === props.id) || cases[0])
const scan = shallowRef(null)
const failure = ref('')

const KEYS = Object.keys(PLANES)
const layout = ref('planes') // planes 三个方向加 3D；sequences 同一层的四种序列
const main = ref('se')
const modal = ref('T1c')
const position = ref({ se: 77, seSide: 120, seFont: 120 })
const show = ref(allRegions())
const opacity = ref(70)
const DEFAULTS = { T1: [270, 165], T1c: [212, 120], T2: [216, 112], Flair: [226, 127] }
const tones = reactive(Object.fromEntries(SEQUENCES.map(({ value }) => [value, toneOf(value)])))
const sliced = ref(false) // 3D 切到当前层
const brain = ref(45)
const lines = ref(true) // 定位线
const volume = ref(null)
const help = ref(false)
const side = ref(false) // 窄屏时的设置面板

function toneOf(name) {
  const [width, level] = DEFAULTS[name]
  return { width, level }
}
const setTone = (key, value) => { tones[modal.value] = { ...tones[modal.value], [key]: value } }
const frame = computed(() => frames(scan.value?.stats))
const anyShown = computed(() => REGIONS.some(({ key }) => show.value[key]))
const plane = computed(() => PLANES[main.value === 'volume' || layout.value === 'sequences' ? 'se' : main.value])

function move(key, value) {
  position.value = { ...position.value, [key]: Math.max(0, Math.min(PLANES[key].count - 1, value)) }
}
const wheels = Object.fromEntries(KEYS.map(key => [key, wheelSteps(steps => move(key, position.value[key] + steps))]))

let locating = false
function pointTo(key, event) {
  const box = event.currentTarget.getBoundingClientRect()
  const { x, y, side: length } = frame.value[key]
  const scale = length / Math.min(box.width, box.height)
  return { x: x + length / 2 + (event.clientX - box.left - box.width / 2) * scale, y: y + length / 2 + (event.clientY - box.top - box.height / 2) * scale }
}
function press(key, event) {
  if (event.button !== 0) return
  const point = pointTo(key, event)
  if ([point.x, point.y].some(value => value < 0 || value >= SIZE)) return
  event.currentTarget.setPointerCapture(event.pointerId)
  locating = true
  position.value = { ...position.value, ...locate(key, point) }
}
function drag(key, event) {
  if (locating) position.value = { ...position.value, ...locate(key, pointTo(key, event)) }
}

const toggle = key => { show.value = { ...show.value, [key]: !show.value[key] } }
const toggleAll = () => { show.value = anyShown.value ? noRegions() : allRegions() }

function keydown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, [role=slider], [role=dialog]')) return
  const step = { ArrowUp: 1, ArrowDown: -1 }[event.key]
  if (step) {
    event.preventDefault()
    move(plane.value.key, position.value[plane.value.key] + step)
  } else if (event.key.toLowerCase() === 's') toggleAll()
  else if (SEQUENCES[event.key - 1]) modal.value = SEQUENCES[event.key - 1].value
}
onMounted(async () => {
  window.addEventListener('keydown', keydown)
  try {
    scan.value = await loadScan()
    const { se, seSide, seFont } = scan.value.stats.layers
    position.value = { se: se.corePeak, seSide: seSide.corePeak, seFont: seFont.corePeak }
  } catch (error) {
    console.error(error)
    failure.value = '影像没有读取出来'
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', keydown))

// 导出的图片不带定位线。3D 是主画面时导出 3D
function savePicture() {
  let canvas = document.createElement('canvas')
  let name = '3D'
  if (main.value === 'volume' && layout.value === 'planes') canvas = volume.value.picture()
  else {
    const { key } = plane.value
    const read = data => cut(scan.value, data, key, position.value[key])
    paint(canvas, {
      size: 1200, gray: read(scan.value.images[modal.value]), shapes: shapesOf(read(scan.value.labels), show.value),
      frame: frame.value[key], opacity: opacity.value / 80, tone: tones[modal.value], line: 2
    })
    name = `${plane.value.name}_${nameOf(modal.value)}_${position.value[key] + 1}`
  }
  canvas.toBlob(blob => saveBlob(blob, `${patient.value.name}_${name}.png`))
}
</script>

<template>
  <div class="vw t-dark">
    <header class="vw__bar">
      <AppButton kind="ghost" icon="left" aria-label="返回病例" @click="router.push('/cases')" />
      <PopoverRoot>
        <PopoverTrigger class="vw__who"><b>{{ patient.name }}</b><span>{{ genders[patient.gender] }} {{ patient.age }} 岁</span><AppIcon name="down" /></PopoverTrigger>
        <PopoverPortal>
          <PopoverContent class="pop card t-dark" align="start" :side-offset="8" :collision-padding="12" aria-label="患者信息">
            <dl class="pairs">
              <dt>电话</dt><dd>{{ patient.phone }}</dd>
              <dt>身份证</dt><dd>{{ maskIdcard(patient.idcard) }}</dd>
              <dt>导入</dt><dd>{{ formatDate(patient.created) }}</dd>
              <dt>分割</dt><dd>{{ formatDate(patient.updated) }}</dd>
              <dt>医生</dt><dd>{{ patient.doctor }}</dd>
            </dl>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
      <span class="gap"></span>
      <AppSegment v-if="layout === 'planes'" v-model="modal" class="vw__seq" label="序列" :options="SEQUENCES" />
      <span class="gap"></span>
      <div class="vw__layout" role="group" aria-label="布局">
        <button type="button" title="三个方向" aria-label="三个方向" :aria-pressed="layout === 'planes'" @click="layout = 'planes'"><AppIcon name="planes" /></button>
        <button type="button" title="四种序列" aria-label="四种序列" :aria-pressed="layout === 'sequences'" @click="layout = 'sequences'"><AppIcon name="four" /></button>
      </div>
      <DropdownMenuRoot :modal="false">
        <DropdownMenuTrigger as-child><AppButton icon="download" class="vw__save">导出</AppButton></DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="pop t-dark" align="end" :side-offset="8" :collision-padding="12">
            <DropdownMenuItem class="opt" @select="savePicture">当前图片<small>PNG</small></DropdownMenuItem>
            <DropdownMenuItem class="opt" @select="toast('原型里没有这个文件')">分割文件<small>MHA</small></DropdownMenuItem>
            <DropdownMenuItem class="opt" @select="toast('原型里没有这个文件')">3D 模型<small>GLB</small></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <AppButton kind="ghost" icon="help" aria-label="帮助" title="帮助" @click="help = true" />
      <AppButton kind="ghost" class="vw__more" icon="panel" aria-label="显示设置" :aria-expanded="side" @click="side = !side" />
    </header>

    <div v-if="!scan" class="vw__wait" role="status"><template v-if="failure">{{ failure }}</template><i v-else class="spin"></i></div>
    <main v-else-if="layout === 'planes'" class="vw__grid planes">
      <section v-for="key in KEYS" :key="key" class="pane" :class="{ main: main === key }" :aria-label="PLANES[key].name" @wheel.prevent="wheels[key]">
        <div class="pane__hit" @pointerdown="main === key && press(key, $event)" @pointermove="drag(key, $event)" @pointerup="locating = false" @pointercancel="locating = false">
          <SliceView :scan="scan" :modal="modal" :plane="key" :index="position[key]" :frame="frame[key]" :show="show" :opacity="opacity / 80" :tone="tones[modal]" :line="main === key ? 1.7 : 1.2"
            :cross="lines ? crosshair(key, position) : null" :label="`${PLANES[key].name} ${nameOf(modal)}，第 ${position[key] + 1} 层`" />
        </div>
        <p class="pane__tag">{{ PLANES[key].name }}<span v-if="main === key">{{ nameOf(modal) }}</span></p>
        <p class="pane__no">{{ position[key] + 1 }}<span>/ {{ PLANES[key].count }}</span></p>
        <template v-if="main === key">
          <span v-for="(where, i) in ['t', 'r', 'b', 'l']" :key="where" class="edge" :class="where">{{ PLANES[key].edges[i] }}</span>
          <SliceRail :model-value="position[key]" :count="PLANES[key].count" :layers="scan.stats.layers[key]" :label="PLANES[key].name + '的层'" @update:model-value="move(key, $event)" />
        </template>
        <button v-else type="button" class="pane__zoom" :aria-label="'放大' + PLANES[key].name" @click="main = key"></button>
      </section>
      <section class="pane" :class="{ main: main === 'volume' }" aria-label="3D">
        <BrainView ref="volume" :index="position.se" :show="show" :cut="sliced" :brain="brain" />
        <p class="pane__tag">3D</p>
        <button v-if="main !== 'volume'" type="button" class="pane__zoom" aria-label="放大 3D" @click="main = 'volume'"></button>
      </section>
    </main>
    <main v-else class="vw__grid sequences">
      <section v-for="{ value, label } in SEQUENCES" :key="value" class="pane" :aria-label="label" @wheel.prevent="wheels.se">
        <div class="pane__hit" @pointerdown="press('se', $event)" @pointermove="drag('se', $event)" @pointerup="locating = false" @pointercancel="locating = false">
          <SliceView :scan="scan" :modal="value" plane="se" :index="position.se" :frame="frame.se" :show="show" :opacity="opacity / 80" :tone="tones[value]" :line="1.5" :cross="lines ? crosshair('se', position) : null" :label="`轴位 ${label}，第 ${position.se + 1} 层`" />
        </div>
        <p class="pane__tag">{{ label }}</p>
        <p v-if="value === 'T1c'" class="pane__no">{{ position.se + 1 }}<span>/ {{ PLANES.se.count }}</span></p>
      </section>
      <SliceRail :model-value="position.se" :count="PLANES.se.count" :layers="scan.stats.layers.se" label="轴位的层" @update:model-value="move('se', $event)" />
    </main>

    <ul v-if="scan" class="legend"><li v-for="region in REGIONS.filter(({ key }) => show[key])" :key="region.key"><i :style="{ background: `var(--r-${region.key})` }"></i>{{ region.name }}</li></ul>
    <aside class="vw__side" :class="{ open: side }">
      <ul v-if="scan" class="regs">
        <li v-for="region in REGIONS" :key="region.key" :class="{ off: !show[region.key] }">
          <button type="button" :aria-pressed="show[region.key]" :aria-label="(show[region.key] ? '隐藏' : '显示') + region.name" @click="toggle(region.key)"><AppIcon :name="show[region.key] ? 'eye' : 'eyeoff'" /></button>
          <i :style="{ background: `var(--r-${region.key})` }"></i><span>{{ region.name }}</span><b>{{ formatVolume(scan.stats.volumes[region.key]) }}</b><small>ml</small>
        </li>
        <li class="sum" :class="{ off: !anyShown }">
          <button type="button" :aria-pressed="anyShown" :aria-label="anyShown ? '隐藏全部标注' : '显示全部标注'" @click="toggleAll"><AppIcon :name="anyShown ? 'eye' : 'eyeoff'" /></button>
          <i></i><span>整个病灶</span><b>{{ formatVolume(scan.stats.total) }}</b><small>ml</small>
        </li>
      </ul>
      <div class="sets">
        <label><span>标注浓淡</span><AppSlider v-model="opacity" label="标注浓淡" /></label>
        <template v-if="main === 'volume' && layout === 'planes'">
          <label><span>脑的浓淡</span><AppSlider v-model="brain" label="脑的浓淡" :min="0" :max="100" /></label>
          <label><span>切到当前层</span><i class="gap"></i><AppSwitch v-model="sliced" aria-label="切到当前层" /></label>
        </template>
        <template v-else-if="layout === 'planes'">
          <label><span>窗宽</span><AppSlider :model-value="tones[modal].width" label="窗宽" :min="40" :max="400" @update:model-value="setTone('width', $event)" /></label>
          <label><span>窗位</span><AppSlider :model-value="tones[modal].level" label="窗位" :min="20" :max="220" @update:model-value="setTone('level', $event)" /></label>
        </template>
        <label v-if="main !== 'volume' || layout === 'sequences'"><span>定位线</span><i class="gap"></i><AppSwitch v-model="lines" aria-label="定位线" /></label>
      </div>
      <AppButton kind="ghost" icon="undo" class="reset" @click="opacity = 70; tones[modal] = toneOf(modal); brain = 45; lines = true; sliced = false; show = allRegions(); volume?.reset()">复位</AppButton>
      <p class="fine">仅供教学和科研</p>
    </aside>
    <HelpDialog v-model:open="help" />
  </div>
</template>
