<template>
  <el-dialog :visible.sync="visible" fullscreen custom-class="station" :show-close="false" append-to-body @opened="start3d" @closed="release">
    <template #title>
      <div class="station__bar">
        <div class="station__patient"><strong>{{ patient.patientName }}</strong><span>{{ gender }}，{{ age }}</span><span>病例号 {{ patient.id }}</span></div>
        <div class="station__tools">
          <label class="station__switch" title="快捷键 S"><el-switch v-model="overlay" :disabled="!loaded" />显示分割结果</label>
          <label class="station__tone">亮度<el-slider v-model="brightness" :min="50" :max="200" :show-tooltip="false" /></label>
          <label class="station__tone">对比度<el-slider v-model="contrast" :min="50" :max="250" :show-tooltip="false" /></label>
          <button type="button" @click="reset">复位</button>
          <button v-if="mainKey === 'volume'" type="button" :disabled="surfaceState !== 'ready'" @click="downloadSurfaces">下载 3D 模型</button>
          <button v-else type="button" :disabled="!loaded" @click="download">下载当前切片</button>
          <button type="button" class="station__close" @click="visible = false">关闭</button>
        </div>
      </div>
    </template>

    <div v-if="error" class="station__error">
      <strong>影像没有读取出来</strong><p>{{ error }}</p><button type="button" @click="retry">重新读取</button>
    </div>
    <div v-show="!error" class="station__grid">
      <slice-viewport v-for="key in order" :key="key + attempt" :class="'station__' + (key === mainKey ? 'main' : 'sub')" :plane="planes[key]" :main="key === mainKey"
        :urls="urls[key]" :value="position[key]" :cross="cross(key)" :tone="tone" @input="move({ [key]: $event })"
        @locate="move(locate(key, $event))" @enlarge="mainKey = key" @failed="explain" />
      <section class="station__volume" :class="mainKey === 'volume' ? 'station__main' : 'station__sub'">
        <header>
          <h3>3D 模型</h3><span>拖动旋转，滚轮缩放</span>
          <button v-if="mainKey !== 'volume'" type="button" @click="mainKey = 'volume'">放大</button>
        </header>
        <div ref="volume" class="station__scene">
          <p v-if="no3d">这个浏览器没有开启 WebGL，无法显示 3D 模型</p>
          <p v-else-if="surfaceState === 'loading'" role="status">正在生成 3D 模型，第一次需要几秒</p>
          <p v-else-if="surfaceState === 'failed'" role="status">3D 模型没有生成：{{ surfaceError }}<button type="button" @click="loadSurfaces">重试</button></p>
        </div>
        <div v-if="mainKey === 'volume' && surfaceState === 'ready'" class="station__layers">
          <label class="station__tone">脑的不透明度<el-slider v-model="brainOpacity" :min="0" :max="100" :show-tooltip="false" aria-label="脑的不透明度" /></label>
          <label v-for="region in regions" :key="region.name">
            <input v-model="layers[region.name]" type="checkbox" :disabled="!overlay"><i :style="{ background: region.color }"></i>{{ region.label }}
          </label>
          <label><input v-model="layers.planes" type="checkbox">切片</label>
        </div>
      </section>
    </div>
    <p class="station__help">滚轮或 ↑ ↓ 翻层，在图上点按或拖动可让其他方向跳到同一位置，S 键切换分割结果，Esc 关闭</p>
  </el-dialog>
</template>

<script>
import { downloadSlice, getSurfaces, sliceUrl } from '@/api/segment'
import { formatAge, formatGender, saveBlob } from '@/util/format'
import SliceViewport from './sliceViewport'
import { crosshair, locate, PLANES } from './geometry'
import { BrainScene } from './brainScene'

const KEYS = Object.keys(PLANES)
const CENTER = { se: 77, seSide: 120, seFont: 120 }
// 名称与后端 surfaces.py 一致，颜色与切片一致
const REGIONS = [
  { name: 'necrosis', label: '坏死', color: 'rgb(255, 69, 0)' },
  { name: 'tumor', label: '增强和非增强肿瘤', color: 'rgb(240, 230, 140)' },
  { name: 'edema', label: '水肿', color: 'rgb(127, 255, 0)' }
]
const BRAIN_OPACITY = 15
const LAYERS = { necrosis: true, tumor: true, edema: true, planes: false }

export default {
  name: 'Station',
  components: { SliceViewport },
  data() {
    return {
      visible: false,
      patient: {},
      planes: PLANES,
      mainKey: 'se',
      position: { ...CENTER },
      overlay: true,
      error: '',
      attempt: 0,
      brightness: 100,
      contrast: 100,
      no3d: false,
      surfaceState: '', // loading、ready、failed
      surfaceError: '',
      surfaceNames: [],
      brainOpacity: BRAIN_OPACITY,
      layers: { ...LAYERS }
    }
  },
  computed: {
    gender() { return formatGender(this.patient.patientGender) },
    age() { return formatAge(this.patient.patientAge) },
    loaded() { return Boolean(this.patient.slices) && !this.error },
    urls() {
      const { slices } = this.patient
      return KEYS.reduce((set, key) => ({
        ...set,
        [key]: slices ? Array.from({ length: PLANES[key].count }, (_, i) => sliceUrl(slices, key, i, !this.overlay)) : []
      }), {})
    },
    order() { return [...KEYS.filter(key => key === this.mainKey), ...KEYS.filter(key => key !== this.mainKey)] },
    regions() { return REGIONS.filter(region => this.surfaceNames.includes(region.name)) },
    tone() { return `brightness(${this.brightness}%) contrast(${this.contrast}%)` }
  },
  watch: {
    position: 'sync3d',
    urls: 'sync3d',
    overlay: 'syncLayers',
    brainOpacity: 'syncLayers',
    layers: { deep: true, handler: 'syncLayers' }
  },
  beforeDestroy() { this.release() },
  methods: {
    locate,
    cross(key) { return crosshair(key, this.position) },
    open(patient) {
      this.patient = patient
      this.mainKey = 'se'
      this.reset()
      this.overlay = true
      this.error = ''
      this.visible = true
      window.addEventListener('keydown', this.keydown)
    },
    // 有一张切片没读出来时，用普通请求再取一次来得到原因。登录过期会转到登录页
    async explain(url) {
      if (this.explaining || this.error) return
      this.explaining = true
      const { patient } = this
      try {
        await downloadSlice(url)
      } catch (error) {
        if (patient === this.patient) this.error = error.message
      } finally {
        this.explaining = false
      }
    },
    retry() {
      this.error = ''
      this.attempt++
      this.sync3d()
    },
    move(change) { this.position = { ...this.position, ...change } },
    reset() {
      this.position = { ...CENTER }
      this.brightness = this.contrast = 100
      this.brainOpacity = BRAIN_OPACITY
      this.layers = { ...LAYERS }
      if (this.engine) this.engine.reset()
    },
    keydown(event) {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
      const onSlider = event.target.closest && event.target.closest('.el-slider')
      if (step && !onSlider && this.loaded) {
        event.preventDefault()
        const key = this.mainKey === 'volume' ? 'se' : this.mainKey
        this.move({ [key]: Math.min(this.urls[key].length - 1, Math.max(0, this.position[key] + step)) })
      } else if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (this.loaded) this.overlay = !this.overlay
      }
    },
    start3d() {
      if (this.engine || !this.$refs.volume) return
      try {
        this.engine = new BrainScene(this.$refs.volume)
      } catch (error) {
        this.no3d = true
        return
      }
      this.sync3d()
      this.loadSurfaces()
    },
    // 模型读取出来之前，或者没能生成时，先用三张切片代替
    async loadSurfaces() {
      const { engine, patient } = this
      if (!patient.slices) return
      this.surfaceState = 'loading'
      this.syncLayers()
      try {
        const file = await getSurfaces(patient.slices)
        const names = await engine.addSurfaces(await file.arrayBuffer())
        if (engine !== this.engine) return
        this.surfaceFile = file
        this.surfaceNames = names
        this.surfaceState = 'ready'
        this.syncLayers()
      } catch (error) {
        if (engine !== this.engine) return
        this.surfaceError = error.message
        this.surfaceState = 'failed'
      }
    },
    syncLayers() {
      if (!this.engine) return
      const surfaces = { brain: this.brainOpacity / 100 }
      REGIONS.forEach(({ name }) => { surfaces[name] = this.overlay && this.layers[name] })
      this.engine.setLayers(this.surfaceState !== 'ready' || this.layers.planes, surfaces)
    },
    sync3d() {
      if (this.engine) KEYS.forEach(key => this.engine.setSlice(key, this.position[key], this.urls[key][this.position[key]]))
    },
    async download() {
      const index = this.position[this.mainKey]
      try {
        saveBlob(await downloadSlice(this.urls[this.mainKey][index]), `${this.patient.patientName}_${PLANES[this.mainKey].name}_image_${index}.png`)
      } catch (error) {
        this.$message.error('没有下载：' + error.message)
      }
    },
    downloadSurfaces() { saveBlob(this.surfaceFile, `${this.patient.patientName}_3D模型.glb`) },
    release() {
      window.removeEventListener('keydown', this.keydown)
      if (this.engine) this.engine.dispose()
      this.engine = this.surfaceFile = null
      this.surfaceState = ''
      this.surfaceNames = []
      this.patient = {}
    }
  }
}
</script>

<style lang="scss">
.station.el-dialog {
  max-width: none; display: flex; flex-direction: column; border-radius: 0; color: var(--room-ink); background: var(--room);
  .el-dialog__header { padding: 0; }
  .el-dialog__body { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0 12px 8px; color: var(--room-ink); }
  button:focus-visible { outline-color: var(--locator); }
}
.station__bar { min-height: 56px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 24px; padding: 8px 20px; font-size: 14px; }
.station__patient { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 16px; white-space: nowrap; color: var(--room-ink-soft); strong { color: var(--room-ink); font-size: 17px; } }
.station__tools {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px 18px;
  > button, .station__error button { height: 34px; padding: 0 12px; color: var(--room-ink); background: var(--room-raised); border: 1px solid var(--room-line); border-radius: 4px; cursor: pointer; }
  > button:hover:not(:disabled) { border-color: var(--room-ink-soft); }
  > button:disabled { opacity: .5; cursor: default; }
  .el-slider__runway { height: 4px; margin: 0; background: var(--room-line); }
  .el-slider__bar { height: 4px; background: var(--locator); }
  .el-slider__button-wrapper { top: -16px; }
  .el-slider__button { width: 12px; height: 12px; background: var(--room); border-color: var(--locator); }
  .el-switch__core { background: var(--room-line); border-color: var(--room-line); }
}
.station__switch, .station__tone { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.station__tone .el-slider { width: 96px; }

.station__grid {
  flex: 1; min-height: 0; display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(260px, 27vw); grid-template-rows: repeat(3, minmax(0, 1fr));
  .station__main { grid-column: 1; grid-row: 1 / -1; }
  .station__sub { grid-column: 2; }
}
.station__volume {
  min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: #000; border-radius: var(--film-radius);
  header { display: flex; align-items: baseline; gap: 10px; padding: 8px 14px 4px; color: var(--room-ink-soft); font-size: 12px; }
  h3 { color: var(--room-ink); font-size: 14px; }
  header button { margin-left: auto; padding: 2px 6px; color: var(--room-ink); background: none; border: 0; border-radius: 3px; cursor: pointer; &:hover { background: var(--room-raised); } }
  &.station__main header { padding: 12px 16px 6px; font-size: 13px; h3 { font-size: 16px; } }
}
.station__layers {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px 22px; padding: 10px 16px 14px; font-size: 13px;
  label { display: flex; align-items: center; gap: 7px; cursor: pointer; }
  input { width: 15px; height: 15px; margin: 0; accent-color: var(--locator); cursor: inherit; }
  i { width: 10px; height: 10px; border-radius: 2px; }
  .station__tone { gap: 14px; }
  .el-slider__runway { height: 4px; margin: 0; background: var(--room-line); }
  .el-slider__bar { height: 4px; background: var(--locator); }
  .el-slider__button-wrapper { top: -16px; }
  .el-slider__button { width: 12px; height: 12px; background: #000; border-color: var(--locator); }
}
.station__scene { position: relative; flex: 1; min-height: 0; overflow: hidden; canvas { position: absolute; inset: 0; display: block; cursor: grab; }
  p { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; padding: 8px 14px 10px; color: var(--room-ink-soft); background: rgba(0, 0, 0, .75); font-size: 12px; text-align: center; }
  p button { margin-left: 8px; padding: 0; color: var(--locator); background: none; border: 0; cursor: pointer; }
}
.station__help { padding: 6px 8px 0; color: var(--room-ink-soft); font-size: 12px; }
.station__error { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--room-ink-soft); strong { color: var(--room-ink); font-size: 18px; } button { margin-top: 16px; height: 36px; padding: 0 16px; color: var(--room-ink); background: var(--room-raised); border: 1px solid var(--room-line); border-radius: 4px; cursor: pointer; } }

@media (max-width: 860px) {
  .station.el-dialog { overflow-y: auto; }
  .station__bar { position: relative; }
  .station__patient { padding-right: 72px; }
  .station__close { position: absolute; top: 10px; right: 16px; }
  .station__grid { flex: none; grid-template-columns: 1fr; grid-template-rows: none; grid-auto-rows: min(92vw, 420px); .station__main, .station__sub { grid-column: 1; grid-row: auto; } .station__main { order: -1; } }
}
</style>
