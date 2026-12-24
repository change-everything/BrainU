<script setup>
import { computed, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import PatientForm from '@/components/PatientForm.vue'
import SliceView from '@/components/SliceView.vue'
import { cases } from '@/proto/db'
import { toast } from '@/util/feedback'
import { frames } from '@/util/geometry'
import { noRegions } from '@/util/regions'
import { loadScan } from '@/util/scan'
import { SEQUENCES } from '@/util/sequences'

// 原型里点“选择文件夹”就模拟读到了一个 DICOM 文件夹
const SERIES = [
  { value: 'T1', label: 'AX T1 PRE', detail: '155 张，1 mm' }, { value: 'T1c', label: 'AX T1 POST GAD', detail: '155 张，1 mm' },
  { value: 'T2', label: 'AX T2 FSE', detail: '155 张，1 mm' }, { value: 'Flair', label: 'AX T2 FLAIR', detail: '155 张，1 mm' }
]
const TONES = { T1: { width: 270, level: 165 }, T1c: { width: 212, level: 120 }, T2: { width: 216, level: 112 }, Flair: { width: 226, level: 127 } }
const router = useRouter()
const scan = shallowRef(null)
const reading = ref(false)
const picked = ref({})
const patient = ref({ name: '', age: '', gender: null, phone: '', idcard: '' })
const form = ref(null)
const over = ref(false)
const progress = ref(null)
const frame = computed(() => frames(scan.value?.stats).se)
const same = computed(() => SEQUENCES.filter(({ value }) => SEQUENCES.some(other => other.value !== value && picked.value[other.value] === picked.value[value])).map(({ label }) => label))

async function choose() {
  over.value = false
  if (reading.value) return
  reading.value = true
  const [loaded] = await Promise.all([loadScan(), new Promise(resolve => setTimeout(resolve, 500))])
  picked.value = Object.fromEntries(SEQUENCES.map(({ value }) => [value, value]))
  patient.value = { ...patient.value, name: patient.value.name || '郑海燕', age: patient.value.age || 57, gender: patient.value.gender ?? 0 }
  scan.value = loaded
  reading.value = false
}
function submit() {
  const values = form.value.validate()
  if (!values || progress.value !== null) return
  progress.value = 0
  const timer = setInterval(() => {
    progress.value += 9
    if (progress.value < 100) return
    clearInterval(timer)
    cases.push({ id: String(Date.now()), ...values, done: false, created: Date.now(), state: 'idle', stage: 0, seconds: 0 })
    toast('已导入')
    router.push({ path: '/cases', query: { tab: 'pending' } })
  }, 90)
}
</script>

<template>
  <main class="page">
    <header class="page__head"><h1 class="t1">导入影像</h1></header>
    <form class="imp" novalidate @submit.prevent="submit">
      <section aria-label="影像">
        <button v-if="!scan" type="button" class="drop" :class="{ over }" @click="choose" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="choose">
          <i v-if="reading" class="spin"></i>
          <template v-else><AppIcon name="folder" /><b>选择文件夹</b><span class="quiet">DICOM 文件夹，或 4 个 mha 文件</span></template>
        </button>
        <template v-else>
          <div class="chosen"><AppIcon name="folder" /><b>MR_20261218</b><span class="quiet">4 个序列</span><AppButton size="s" :disabled="progress !== null" @click="scan = null">重新选择</AppButton></div>
          <div class="series">
            <div v-for="{ value, label } in SEQUENCES" :key="value">
              <div class="shot"><SliceView :scan="scan" :modal="picked[value]" plane="se" :index="scan.stats.layers.se.corePeak" :frame="frame" :show="noRegions()" :tone="TONES[picked[value]]" :label="label + '，中间一层'" /><p>{{ label }}</p></div>
              <AppSelect :model-value="picked[value]" :aria-label="label + '的序列'" :options="SERIES" @update:model-value="picked = { ...picked, [value]: $event }" />
            </div>
          </div>
        </template>
      </section>
      <aside>
        <PatientForm ref="form" v-model="patient" />
        <AppButton type="submit" kind="primary" class="full" :disabled="!scan || same.length > 0" :busy="progress !== null">{{ progress === null ? '导入' : `正在上传 ${Math.min(progress, 100)}%` }}</AppButton>
        <p v-if="scan && same.length" class="why">{{ same.join('、') }} 选了同一个序列</p>
      </aside>
    </form>
  </main>
</template>
