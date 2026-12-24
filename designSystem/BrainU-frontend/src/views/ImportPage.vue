<script setup>
import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import PatientForm from '@/components/PatientForm.vue'
import { identifySeries, uploadDicom, uploadFile } from '@/api/segment'
import { demo } from '@/util/demo'
import { toast } from '@/util/feedback'
import { middleSlice } from '@/util/mha'
import { isLabel, MODALITIES, nameOf } from '@/util/modalities'

// 读 DICOM 的部分，选了 DICOM 文件夹时才下载
const DicomSeries = defineAsyncComponent(() => import('@/components/DicomSeries.vue'))

const router = useRouter()
// 演示模式不能导入，直接打开这个地址时回到病例页
watch(demo, on => { if (on) router.replace('/cases') }, { immediate: true })
const MODALS = MODALITIES.map(({ key }) => key)
const names = keys => keys.map(nameOf).join('、')
const emptySlots = () => MODALITIES.map(({ key, name }) => ({ key, name, file: null, preview: null })) // preview 画不出来时是空字符串

const slots = ref(emptySlots())
const labelFile = ref(null) // 可选的标注
const folder = ref('')
const warnings = ref([])
const reading = ref(null) // 正在读 DICOM 时是 { done, total }
const dicom = shallowRef(null) // { series, suggested, others }，选的是 mha 时为空
const picked = ref({}) // { 模态: 用第几个序列 }
let turn = 0 // 第几次选择文件夹
const over = ref(false)
const uploading = ref(false)
const progress = ref(0)
const patient = ref({ patientName: '', patientAge: '', patientGender: null, patientPhone: '', patientIdcard: '' })
const form = ref(null)
const input = ref(null)

const found = computed(() => slots.value.filter(slot => slot.file))
const chosen = computed(() => MODALS.map(key => dicom.value?.series[picked.value[key]]).filter(Boolean))
const blocked = computed(() => {
  if (!folder.value || reading.value) return ''
  const missing = MODALS.filter(key => (dicom.value ? picked.value[key] === undefined : !found.value.some(slot => slot.key === key)))
  if (missing.length) return `还缺少 ${names(missing)}`
  const same = MODALS.filter(key => dicom.value && MODALS.some(other => other !== key && picked.value[other] === picked.value[key]))
  if (same.length) return `${names(same)} 选了同一个序列`
  if (new Set(chosen.value.map(series => series.patientId)).size > 1) return '选的序列不是同一位患者的'
  return ''
})
const notes = computed(() => {
  if (!dicom.value) return warnings.value
  const { suggested, others } = dicom.value
  const alike = MODALS.filter(key => others[key] && picked.value[key] === suggested[key])
  return [
    alike.length && `${names(alike)} 有不止一个相似的序列，请核对`,
    new Set(chosen.value.map(series => series.date)).size > 1 && '选的序列不是同一天扫描的，请核对'
  ].filter(Boolean)
})
const summary = computed(() => {
  if (dicom.value) return `${dicom.value.series.length} 个序列`
  if (!found.value.length) return ''
  return `${found.value.length} 个序列` + (labelFile.value ? '，含标注' : '')
})

function pick(event) {
  const files = Array.from(event.target.files)
  event.target.value = ''
  if (files.length) accept(files, files[0].webkitRelativePath.split('/')[0])
}

async function filesOf(entry) {
  if (entry.isFile) return [await new Promise((resolve, reject) => entry.file(resolve, reject))]
  const reader = entry.createReader()
  const entries = []
  for (;;) { // readEntries 每次最多返回 100 个
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
    if (!batch.length) break
    entries.push(...batch)
  }
  return (await Promise.all(entries.map(filesOf))).flat()
}

async function drop(event) {
  over.value = false
  const entries = Array.from(event.dataTransfer.items).map(item => item.webkitGetAsEntry?.()).filter(Boolean)
  if (!entries.length) return
  try {
    const files = (await Promise.all(entries.map(filesOf))).flat()
    accept(files, entries.length === 1 && entries[0].isDirectory ? entries[0].name : '')
  } catch {
    toast('文件夹没有读取出来，请点按选择', true)
  }
}

function accept(files, name) {
  if (uploading.value) return
  folder.value = name || '已选择的文件'
  slots.value = emptySlots()
  labelFile.value = null
  warnings.value = []
  dicom.value = reading.value = null
  picked.value = {}
  turn++
  const images = files.filter(file => /\.mha$/i.test(file.name))
  if (images.length) acceptMha(images)
  else acceptDicom(files)
}

async function acceptDicom(files) {
  const mine = turn
  reading.value = { done: 0, total: files.length }
  try {
    const { describe, readSeries } = await import('@/util/dicom')
    const series = await readSeries(files, done => { if (mine === turn) reading.value = { done, total: files.length } })
    if (mine !== turn) return // 读的过程中又选了别的文件夹
    if (!series.length) throw new Error('没有找到 mha 文件或核磁共振的 DICOM 影像')
    const { chosen: suggested, others } = await identifySeries(series.map(describe))
    if (mine !== turn) return
    dicom.value = { series, suggested, others }
    picked.value = { ...suggested }
  } catch (error) {
    if (mine === turn) warnings.value = [error.message]
  } finally {
    if (mine === turn) reading.value = null
  }
}

// 姓名、年龄和性别先用影像里的。使用者自己改过的不动，换了文件夹时去掉上一位患者的
let filled = {}
const inFiles = computed(() => chosen.value[0]?.patient ?? { patientName: '', patientAge: '', patientGender: null })
watch(inFiles, values => {
  const next = { ...patient.value }
  Object.keys(values).forEach(key => {
    if (next[key] === '' || next[key] === null || next[key] === filled[key]) next[key] = values[key]
  })
  filled = values
  patient.value = next
})

function acceptMha(images) {
  const problems = []
  const only = (matched, name) => {
    if (matched.length > 1) problems.push(`有 ${matched.length} 个 ${name} 文件，请只保留同一次扫描的`)
    return matched.length === 1 ? matched[0] : null
  }
  MODALITIES.forEach(({ name, test }, i) => { slots.value[i].file = only(images.filter(file => test(file.name)), name) })
  labelFile.value = only(images.filter(file => isLabel(file.name)), '标注')
  const unknown = images.filter(file => !isLabel(file.name) && !MODALITIES.some(({ test }) => test(file.name)))
  if (unknown.length) problems.push(`没有识别出 ${unknown.map(file => file.name).join('、')}`)
  warnings.value = problems
  found.value.forEach(async slot => { slot.preview = await middleSlice(slot.file).catch(() => '') })
}

async function submit() {
  const checked = form.value.validate()
  if (!checked || uploading.value) return
  if (checked.patientAge === '') delete checked.patientAge
  uploading.value = true
  progress.value = 0
  const onProgress = value => { progress.value = value }
  try {
    if (dicom.value) {
      const { pack } = await import('@/util/dicom')
      const data = pack(Object.fromEntries(MODALS.map((key, i) => [key, chosen.value[i]])))
      data.append('patientInfo', JSON.stringify(checked))
      await uploadDicom(data, onProgress)
    } else {
      const data = new FormData()
      found.value.forEach(slot => data.append('files', slot.file))
      if (labelFile.value) data.append('files', labelFile.value)
      data.append('patientInfo', JSON.stringify(checked))
      await uploadFile(data, onProgress)
    }
    toast('已导入')
    router.push({ path: '/cases', query: { tab: 'pending' } })
  } catch (error) {
    toast('没有导入：' + error.message, true)
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <main class="page">
    <header class="page__head"><h1 class="t1">导入影像</h1></header>
    <form class="imp" novalidate @submit.prevent="submit">
      <section aria-label="影像" @dragover.prevent="over = true" @dragleave="$event.currentTarget.contains($event.relatedTarget) || (over = false)" @drop.prevent="drop">
        <button v-if="!folder || reading" type="button" class="drop" :class="{ over }" @click="input.click()">
          <template v-if="reading"><i class="spin"></i><span class="quiet" role="status">正在读取 {{ reading.done }} / {{ reading.total }}</span></template>
          <template v-else><AppIcon name="folder" /><b>选择文件夹</b><span class="quiet">DICOM 文件夹，或 4 个 mha 文件</span></template>
        </button>
        <template v-else>
          <div class="chosen"><AppIcon name="folder" /><b>{{ folder }}</b><span class="quiet">{{ summary }}</span><AppButton size="s" :disabled="uploading" @click="input.click()">重新选择</AppButton></div>
          <ul v-if="notes.length" class="notes" role="status"><li v-for="text in notes" :key="text"><AppIcon name="warn" />{{ text }}</li></ul>
          <DicomSeries v-if="dicom" v-model="picked" :series="dicom.series" />
          <div v-else-if="found.length" class="series">
            <div v-for="{ key, name, file, preview } in slots" :key="key">
              <div class="shot"><img v-if="preview" :src="preview" :alt="name + '，中间一层'"><span v-else-if="preview === ''">不能预览</span><i v-else-if="file" class="spin"></i><p>{{ name }}</p></div>
              <p class="file" :class="{ quiet: !file }" :title="file?.name">{{ file?.name ?? '缺少' }}</p>
            </div>
          </div>
        </template>
        <input ref="input" type="file" webkitdirectory multiple hidden @change="pick">
      </section>
      <aside>
        <PatientForm ref="form" v-model="patient" />
        <AppButton type="submit" kind="primary" class="full" :disabled="!folder || Boolean(reading || blocked)" :busy="uploading">{{ uploading ? `正在上传 ${progress}%` : '导入' }}</AppButton>
        <p v-if="blocked" class="why">{{ blocked }}</p>
      </aside>
    </form>
  </main>
</template>
