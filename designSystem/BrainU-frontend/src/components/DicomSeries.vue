<script setup>
// 四种序列各用哪个 DICOM 序列。先由后端推荐，使用者看着中间一层核对
import { computed, reactive, watch } from 'vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { middleOf } from '@/util/dicom'
import { MODALITIES } from '@/util/modalities'

const props = defineProps({ series: { type: Array, required: true } }) // readSeries 的结果
const picked = defineModel({ type: Object, required: true }) // { 序列名: 第几个，从 0 开始 }

const options = computed(() => {
  const days = new Set(props.series.map(one => one.date)).size
  return props.series.map(({ name, order, images, thickness, date }, value) => ({
    value,
    label: name || `序列 ${order}`,
    detail: [`${images} 张`, thickness && `${Number(thickness.toFixed(1))} mm`, days > 1 && date.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')].filter(Boolean).join('，')
  }))
})

const previews = reactive(new Map()) // 序列的 key 对应图片，画不出来时是空字符串
watch(picked, () => {
  Object.values(picked.value).forEach(async i => {
    const series = props.series[i]
    if (!series || previews.has(series.key)) return
    previews.set(series.key, null)
    previews.set(series.key, await middleOf(series).catch(() => ''))
  })
}, { immediate: true })

const shots = computed(() => MODALITIES.map(({ key, name }) => {
  const series = props.series[picked.value[key]]
  return { key, name, chosen: Boolean(series), preview: series && previews.get(series.key) }
}))
</script>

<template>
  <div class="series">
    <div v-for="{ key, name, chosen, preview } in shots" :key="key">
      <div class="shot">
        <img v-if="preview" :src="preview" :alt="name + '，中间一层'">
        <span v-else-if="preview === ''">不能预览</span>
        <i v-else-if="chosen" class="spin"></i>
        <p>{{ name }}</p>
      </div>
      <AppSelect :model-value="picked[key]" :aria-label="name + '的序列'" placeholder="选择序列" :options="options" @update:model-value="value => { picked = { ...picked, [key]: value } }" />
    </div>
  </div>
</template>
