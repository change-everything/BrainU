<template>
  <section class="viewport" :class="{ 'viewport--main': main }" @wheel.prevent="wheel">
    <header>
      <h3>{{ plane.name }}</h3>
      <span>第 {{ urls.length ? value + 1 : 0 }} 层，共 {{ urls.length }} 层</span>
      <button v-if="!main" type="button" @click="$emit('enlarge')">放大</button>
    </header>
    <div ref="stage" class="viewport__stage">
      <div class="viewport__frame" :style="{ width: side + 'px', height: side + 'px' }" @pointerdown="startLocate" @pointermove="moveLocate">
        <img v-if="shown" :src="shown" :alt="plane.name + '切片'" :style="{ filter: tone }" draggable="false">
        <p v-if="failed" class="viewport__failed">这一层没有加载出来</p>
        <template v-if="shown">
          <i class="viewport__line viewport__line--h" :style="{ top: cross.y + '%' }"></i>
          <i class="viewport__line viewport__line--v" :style="{ left: cross.x + '%' }"></i>
        </template>
        <span v-for="(label, edge) in plane.orientation" :key="edge" class="viewport__edge" :class="'viewport__edge--' + edge">{{ label }}</span>
      </div>
    </div>
    <el-slider :value="value" :min="0" :max="Math.max(urls.length - 1, 0)" :show-tooltip="false" :aria-label="plane.name + '层数'" @input="go" />
  </section>
</template>

<script>
const KEEP = 24

export default {
  name: 'SliceViewport',
  props: {
    plane: { type: Object, required: true },
    urls: { type: Array, default: () => [] },
    value: { type: Number, default: 0 },
    cross: { type: Object, required: true },
    tone: { type: String, default: 'none' },
    main: { type: Boolean, default: false }
  },
  data() { return { side: 0, shown: '', failed: false } },
  computed: {
    url() { return this.urls[this.value] || '' }
  },
  watch: {
    url: { immediate: true, handler: 'show' }
  },
  mounted() {
    this.observer = new ResizeObserver(() => {
      const stage = this.$refs.stage
      this.side = Math.floor(Math.min(stage.clientWidth, stage.clientHeight))
    })
    this.observer.observe(this.$refs.stage)
  },
  beforeDestroy() { this.observer.disconnect() },
  methods: {
    go(index) {
      const next = Math.min(this.urls.length - 1, Math.max(0, index))
      if (next >= 0 && next !== this.value) this.$emit('input', next)
    },
    wheel(event) {
      if (!event.deltaY) return
      // 触控板一次滑动会产生很多小位移，累计到一定距离才换一层
      this.travel = (this.travel || 0) + (event.deltaMode ? event.deltaY * 30 : event.deltaY)
      const steps = Math.trunc(this.travel / 30)
      if (!steps) return
      this.travel -= steps * 30
      this.go(this.value + Math.max(-5, Math.min(5, steps)))
    },
    // 新的一层加载好之前保留上一层，翻层时不会闪黑
    show(url) {
      this.failed = false
      if (!url) {
        this.shown = ''
        return
      }
      const image = this.fetch(url)
      const done = () => { if (url === this.url) this.shown = url }
      if (image.complete && image.naturalWidth) done()
      else {
        image.addEventListener('load', done, { once: true })
        image.addEventListener('error', () => {
          if (url === this.url) {
            this.shown = ''
            this.failed = true
            this.$emit('failed', url)
          }
        }, { once: true })
      }
      const neighbours = [1, -1, 2, -2].map(offset => this.urls[this.value + offset])
      neighbours.filter(Boolean).forEach(near => this.fetch(near))
    },
    fetch(url) {
      if (!this.cache) this.cache = new Map()
      let image = this.cache.get(url)
      if (!image) {
        image = new Image()
        // 预读失败的不保留，翻到那一层时重新读取
        image.addEventListener('error', () => this.cache.delete(url), { once: true })
        image.src = url
      }
      this.cache.delete(url)
      this.cache.set(url, image)
      if (this.cache.size > KEEP) this.cache.delete(this.cache.keys().next().value)
      return image
    },
    startLocate(event) {
      if (event.button !== 0 || !this.shown) return
      event.currentTarget.setPointerCapture(event.pointerId)
      this.emitLocate(event)
    },
    moveLocate(event) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) this.emitLocate(event)
    },
    emitLocate(event) {
      const box = event.currentTarget.getBoundingClientRect()
      this.$emit('locate', { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height })
    }
  }
}
</script>

<style lang="scss" scoped>
.viewport {
  min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: #000; border-radius: var(--film-radius);
  header { display: flex; align-items: baseline; gap: 10px; padding: 8px 14px 4px; color: var(--room-ink-soft); font-size: 12px; }
  h3 { color: var(--room-ink); font-size: 14px; font-weight: 700; }
  header button { margin-left: auto; padding: 2px 6px; color: var(--room-ink); background: none; border: 0; border-radius: 3px; cursor: pointer; &:hover { background: var(--room-raised); } }
}
.viewport--main header { padding: 12px 16px 6px; font-size: 13px; h3 { font-size: 16px; } }
.viewport__stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.viewport__frame { position: relative; flex: none; cursor: crosshair; touch-action: none; user-select: none; img { display: block; width: 100%; height: 100%; } }
.viewport__line { position: absolute; pointer-events: none; background: var(--locator); opacity: .6; }
/* 两端留空，不压住方位字母 */
.viewport__line--h { left: 26px; right: 26px; height: 1px; }
.viewport__line--v { top: 26px; bottom: 26px; width: 1px; }
.viewport__edge { position: absolute; color: var(--room-ink); font-size: 12px; line-height: 1; pointer-events: none; }
.viewport--main .viewport__edge { font-size: 15px; }
.viewport__edge--top { top: 8px; left: 50%; transform: translateX(-50%); }
.viewport__edge--bottom { bottom: 8px; left: 50%; transform: translateX(-50%); }
.viewport__edge--left { left: 8px; top: 50%; transform: translateY(-50%); }
.viewport__edge--right { right: 8px; top: 50%; transform: translateY(-50%); }
.viewport__failed { position: absolute; inset: 0; display: grid; place-items: center; color: var(--room-ink-soft); }

/* 窄屏上下排列，竖滑留给页面滚动，点按仍然定位 */
@media (max-width: 860px) { .viewport__frame { touch-action: pan-y; } }

.el-slider { margin: 0 18px; }
.viewport ::v-deep .el-slider__runway { height: 4px; margin: 10px 0 12px; background: var(--room-line); }
.viewport ::v-deep .el-slider__bar { height: 4px; background: var(--locator); }
.viewport ::v-deep .el-slider__button-wrapper { top: -16px; }
.viewport ::v-deep .el-slider__button { width: 12px; height: 12px; background: #000; border-color: var(--locator); }
</style>
