<script setup>
// 已分割列表里的一行。体积按病例分别读取，第一次要由后端算
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import { useStats } from '@/util/caseStats'
import { demo } from '@/util/demo'
import { formatDate, formatGender } from '@/util/format'
import { formatVolume } from '@/util/regions'

const props = defineProps({ patient: { type: Object, required: true } })
const emit = defineEmits(['edit', 'remove'])
const router = useRouter()
const { stats, statsError } = useStats(() => props.patient.slices)
const volume = pick => (stats.value ? formatVolume(pick(stats.value)) : statsError.value || !props.patient.slices ? '–' : '')
</script>

<template>
  <tr class="go" @click="router.push('/cases/' + patient.id)">
    <td><RouterLink :to="'/cases/' + patient.id" @click.stop><b>{{ patient.patientName }}</b></RouterLink></td>
    <td class="mid-col">{{ formatGender(patient.patientGender) }}</td>
    <td>{{ patient.patientAge }}</td>
    <td class="n" :title="statsError || null">{{ volume(({ volumes }) => volumes.tumor) }}</td>
    <td class="n mid-col" :title="statsError || null">{{ volume(({ total }) => total) }}</td>
    <td class="opt-col">{{ formatDate(patient.updateTime) }}</td>
    <td class="mid-col">{{ patient.handleByName }}</td>
    <td class="end" @click.stop>
      <DropdownMenuRoot v-if="!demo" :modal="false">
        <DropdownMenuTrigger as-child><AppButton kind="ghost" size="s" icon="more" :aria-label="patient.patientName + '的更多操作'" /></DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="pop" align="end" :side-offset="4" :collision-padding="12">
            <DropdownMenuItem class="opt" @select="emit('edit')"><AppIcon name="edit" />修改信息</DropdownMenuItem>
            <DropdownMenuItem class="opt danger" @select="emit('remove')"><AppIcon name="trash" />删除病例</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </td>
  </tr>
</template>
