<script setup>
// 待分割列表里的一行，正在分割时显示做到第几步
import { computed } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import { demo } from '@/util/demo'
import { formatDate, formatGender } from '@/util/format'
import { segmentJob, startSegment, stepsOf } from '@/util/segmentJob'

const props = defineProps({ patient: { type: Object, required: true } })
const emit = defineEmits(['edit'])
const status = computed(() => (segmentJob.patientId === props.patient.id ? segmentJob.status : 'idle'))
const steps = computed(() => stepsOf(segmentJob))
const step = computed(() => steps.value.findIndex(({ stage }) => stage === segmentJob.stage))
</script>

<template>
  <tr>
    <td><b>{{ patient.patientName }}</b></td>
    <td class="mid-col">{{ formatGender(patient.patientGender) }}</td>
    <td class="mid-col">{{ patient.patientAge }}</td>
    <td class="opt-col">{{ formatDate(patient.createTime) }}</td>
    <td class="wrap">
      <span v-if="status === 'running'" class="stage" role="status">
        <span class="stage__bar" aria-hidden="true"><i v-for="(one, i) in steps" :key="one.stage" :class="{ done: i < step, now: i === step }"></i></span>{{ steps[step]?.name ?? '准备' }}
      </span>
      <span v-else-if="status === 'failed'" class="bad">{{ segmentJob.error }}</span>
    </td>
    <td class="end"><div>
      <AppButton v-if="status !== 'running'" size="s" :disabled="segmentJob.status === 'running'" @click="startSegment(patient)">{{ status === 'failed' ? '重试' : '开始分割' }}</AppButton>
      <AppButton v-if="!demo" kind="ghost" size="s" icon="edit" :aria-label="'修改' + patient.patientName + '的信息'" title="修改信息" @click="emit('edit')" />
    </div></td>
  </tr>
</template>
