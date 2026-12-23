<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import SliceImage from '@/components/SliceImage.vue'
import { useStats } from '@/util/caseStats'
import { formatAge, formatDate, formatGender } from '@/util/format'
import { frames } from '@/util/geometry'
import { segmentJob, segmentProgress } from '@/util/segmentJob'

const props = defineProps({ patient: { type: Object, required: true } })

const PEAK = 40 // 平方厘米。所有病例用同一个高度，能直接比较大小
const { stats, statsError } = useStats(() => props.patient.slices)
const thumbnail = computed(() => {
  if (!stats.value && !statsError.value) return null // 等知道肿瘤在哪一层再读图片
  return { index: stats.value ? stats.value.layers.se.peak : 80, frame: frames(stats.value).se }
})
const mine = computed(() => segmentJob.patientId === props.patient.id)
const day = computed(() => formatDate(props.patient.isHandle ? props.patient.updateTime : props.patient.createTime).slice(5))
</script>

<template>
  <button type="button" class="row">
    <span class="th" :class="{ blank: !patient.slices }">
      <SliceImage v-if="patient.slices && thumbnail" :base="patient.slices" :index="thumbnail.index" :frame="thumbnail.frame" :fill="0.6" :line="0" quiet />
      <AppIcon v-else-if="!patient.slices" name="cases" />
    </span>
    <span class="tx"><b>{{ patient.patientName }}</b><span>{{ formatGender(patient.patientGender) }}，{{ formatAge(patient.patientAge) }}</span></span>
    <span class="rt">
      <LayerSpectrum v-if="stats" :layers="stats.layers.se" :peak="PEAK" mini />
      <em v-else-if="mine && segmentJob.status === 'running'">分割中 {{ segmentProgress(segmentJob).percent }}%</em>
      <em v-else-if="mine && segmentJob.status === 'failed'" class="bad">没有完成</em>
      <time>{{ day }}</time>
    </span>
  </button>
</template>
