<template>
  <el-dialog :visible.sync="visible" fullscreen custom-class="station" :show-close="false" append-to-body @opened="start3d" @closed="release">
    <template #title>
      <div class="station__bar">
        <div class="station__patient"><strong>{{ patient.patientName }}</strong><span>{{ gender }}，{{ age }}</span><span>病例号 {{ patient.id }}</span></div>
        <div class="station__tools">
          <label class="station__switch" title="快捷键 S"><el-switch :value="overlay" :disabled="switching || !loaded" @change="setOverlay" />显示分割结果</label>
          <label class="station__tone">亮度<el-slider v-model="brightness" :min="50" :max="200" :show-tooltip="false" /></label>
          <label class="station__tone">对比度<el-slider v-model="contrast" :min="50" :max="250" :show-tooltip="false" /></label>
          <button type="button" @click="reset">复位</button>
          <button type="button" :disabled="!loaded" @click="download">下载当前切片</button>
          <button type="button" class="station__close" @click="visible = false">关闭</button>
        </div>
      </div>
    </template>

    <div v-if="error" class="station__error">
      <strong>影像没有读取出来</strong><p>{{ error }}</p><button type="button" @click="load">重新读取</button>
    </div>
    <div v-else v-loading="loading" element-loading-background="rgba(32, 39, 46, .85)" class="station__grid">
      <slice-viewport v-for="key in order" :key="key" :class="'station__' + (key === mainKey ? 'main' : 'sub')" :plane="planes[key]" :main="key === mainKey"
        :urls="urls[key]" :value="position[key]" :cross="cross(key)" :tone="tone" @input="move({ [key]: $event })"
        @locate="move(locate(key, $event))" @enlarge="mainKey = key" />
      <section class="station__sub station__volume">
        <header><h3>三平面</h3><span>拖动旋转，滚轮缩放</span></header>
        <div ref="volume" class="station__scene"><p v-if="no3d">这个浏览器没有开启 WebGL，无法显示三平面视图</p></div>
      </section>
    </div>
    <p class="station__help">滚轮或 ↑ ↓ 翻层，在图上点按或拖动可让其他方向跳到同一位置，S 键切换分割结果，Esc 关闭</p>
  </el-dialog>
</template>

<script>
import { changePicUrl, downloadPic, getPicUrl } from '@/api/segment'
import { formatAge, formatGender, saveBlob } from '@/util/format'
import SliceViewport from './sliceViewport'
import { crosshair, locate, PLANES } from './geometry'
import { TriPlanar } from './triPlanar'

const KEYS = Object.keys(PLANES)
const EMPTY = { se: [], seSide: [], seFont: [] }
const CENTER = { se: 77, seSide: 120, seFont: 120 }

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
      urls: EMPTY,
      overlay: true,
      switching: false,
      loading: false,
      error: '',
      brightness: 100,
      contrast: 100,
      no3d: false
    }
  },
  computed: {
    gender() { return formatGender(this.patient.patientGender) },
    age() { return formatAge(this.patient.patientAge) },
    loaded() { return this.urls.se.length > 0 },
    order() { return [this.mainKey, ...KEYS.filter(key => key !== this.mainKey)] },
    tone() { return `brightness(${this.brightness}%) contrast(${this.contrast}%)` }
  },
  watch: {
    position: 'sync3d',
    urls: 'sync3d'
  },
  beforeDestroy() { this.release() },
  methods: {
    locate,
    cross(key) { return crosshair(key, this.position) },
    open(patient) {
      this.patient = patient
      this.mainKey = 'se'
      this.reset()
      this.visible = true
      window.addEventListener('keydown', this.keydown)
      this.load()
    },
    async load() {
      const patient = this.patient
      this.loading = true
      this.error = ''
      this.urls = EMPTY
      this.sets = {}
      this.overlay = true
      try {
        const data = await getPicUrl(patient.imgPath)
        if (patient !== this.patient || !this.visible) return
        this.urls = this.sets.segmented = { se: data.seList || [], seFont: data.seFontList || [], seSide: data.seSideList || [] }
      } catch (error) {
        if (patient === this.patient) this.error = error.message
      } finally {
        if (patient === this.patient) this.loading = false
      }
    },
    async setOverlay(on) {
      if (this.switching || !this.loaded) return
      const patient = this.patient
      this.switching = true
      try {
        if (!on && !this.sets.original) {
          const lists = await Promise.all(KEYS.map(key => changePicUrl(patient.imgPath + '/original', key)))
          if (patient !== this.patient) return
          this.sets.original = KEYS.reduce((set, key, i) => ({ ...set, [key]: lists[i] || [] }), {})
        }
        this.urls = on ? this.sets.segmented : this.sets.original
        this.overlay = on
      } catch (error) {
        this.$message.error('原始影像没有读取出来：' + error.message)
      } finally {
        this.switching = false
      }
    },
    move(change) { this.position = { ...this.position, ...change } },
    reset() {
      this.position = { ...CENTER }
      this.brightness = this.contrast = 100
      if (this.engine) this.engine.reset()
    },
    keydown(event) {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
      const onSlider = event.target.closest && event.target.closest('.el-slider')
      if (step && !onSlider && this.loaded) {
        event.preventDefault()
        const last = this.urls[this.mainKey].length - 1
        this.move({ [this.mainKey]: Math.min(last, Math.max(0, this.position[this.mainKey] + step)) })
      } else if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        this.setOverlay(!this.overlay)
      }
    },
    start3d() {
      if (this.engine || !this.$refs.volume) return
      try {
        this.engine = new TriPlanar(this.$refs.volume)
        this.sync3d()
      } catch (error) {
        this.no3d = true
      }
    },
    sync3d() {
      if (this.engine) KEYS.forEach(key => this.engine.setSlice(key, this.position[key], this.urls[key][this.position[key]]))
    },
    async download() {
      const name = `image_${this.position[this.mainKey]}.png`
      const root = this.patient.imgPath + (this.overlay ? '' : '/original')
      try {
        saveBlob(await downloadPic(`${root}/${this.mainKey}/${name}`, name), `${this.patient.patientName}_${PLANES[this.mainKey].name}_${name}`)
      } catch (error) {
        this.$message.error('没有下载：' + error.message)
      }
    },
    release() {
      window.removeEventListener('keydown', this.keydown)
      if (this.engine) this.engine.dispose()
      this.engine = null
      this.urls = EMPTY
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
}
.station__scene { position: relative; flex: 1; min-height: 0; overflow: hidden; canvas { position: absolute; inset: 0; display: block; cursor: grab; } p { padding: 24px; color: var(--room-ink-soft); font-size: 13px; text-align: center; } }
.station__help { padding: 6px 8px 0; color: var(--room-ink-soft); font-size: 12px; }
.station__error { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--room-ink-soft); strong { color: var(--room-ink); font-size: 18px; } button { margin-top: 16px; height: 36px; padding: 0 16px; color: var(--room-ink); background: var(--room-raised); border: 1px solid var(--room-line); border-radius: 4px; cursor: pointer; } }

@media (max-width: 860px) {
  .station.el-dialog { overflow-y: auto; }
  .station__bar { position: relative; }
  .station__patient { padding-right: 72px; }
  .station__close { position: absolute; top: 10px; right: 16px; }
  .station__grid { flex: none; grid-template-columns: 1fr; grid-template-rows: none; grid-auto-rows: min(92vw, 420px); .station__main, .station__sub { grid-column: 1; grid-row: auto; } }
}
</style>
