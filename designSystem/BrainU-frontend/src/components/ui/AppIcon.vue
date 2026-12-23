<script setup>
import { ICONS } from './icons'

defineProps({ name: { type: String, required: true } })
</script>

<template>
  <!-- 图标内容都写在 icons.js 里，不含外部输入 -->
  <svg class="ico" viewBox="0 0 24 24" aria-hidden="true" v-html="ICONS[name]"></svg>
</template>
