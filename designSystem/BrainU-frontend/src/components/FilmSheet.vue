<template>
  <!-- 一张胶片。blank 表示还没有影像，显示为淡蓝色的未曝光片基 -->
  <figure class="film" :class="{ 'film--blank': blank }">
    <slot></slot>
    <figcaption class="film__marks">
      <span v-if="$slots.topLeft" class="film__mark film__mark--tl"><slot name="topLeft"></slot></span>
      <span v-if="$slots.topRight" class="film__mark film__mark--tr"><slot name="topRight"></slot></span>
      <span v-if="$slots.bottomLeft" class="film__mark film__mark--bl"><slot name="bottomLeft"></slot></span>
      <span v-if="$slots.bottomRight" class="film__mark film__mark--br"><slot name="bottomRight"></slot></span>
    </figcaption>
  </figure>
</template>

<script>
export default {
  name: 'FilmSheet',
  props: { blank: { type: Boolean, default: false } }
}
</script>

<style lang="scss">
.film {
  position: relative; margin: 0; overflow: hidden; border-radius: var(--film-radius); background: #000; color: #e9eef3;

  img { display: block; width: 100%; height: 100%; object-fit: contain; }
}
.film--blank { background: var(--blank-film); color: #2a3d4f; box-shadow: inset 0 0 0 1px var(--blank-film-line); }
.film__mark { position: absolute; max-width: 48%; font-size: 13px; line-height: 1.5; text-shadow: 0 0 3px #000, 0 0 3px #000; }
.film--blank .film__mark { text-shadow: none; }
.film__mark--tl { top: 14px; left: 16px; }
.film__mark--tr { top: 14px; right: 16px; text-align: right; }
.film__mark--bl { bottom: 14px; left: 16px; }
.film__mark--br { bottom: 14px; right: 16px; text-align: right; }
</style>
