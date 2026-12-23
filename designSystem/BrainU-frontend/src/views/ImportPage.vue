<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import PatientForm from '@/components/PatientForm.vue'
import { uploadFile } from '@/api/segment'
import { toast } from '@/util/feedback'
import { middleSlice } from '@/util/mha'
import { MODALITIES } from '@/util/modalities'

const router = useRouter()
const emptySlots = () => MODALITIES.map(({ key, name, hint, optional }) => ({ key, name, hint, optional, file: null, preview: '', size: '' }))

const slots = ref(emptySlots())
const folder = ref('')
const warnings = ref([])
const over = ref(false)
const uploading = ref(false)
const progress = ref(0)
const patient = ref({ patientName: '', patientAge: '', patientGender: null, patientPhone: '', patientIdcard: '' })
const form = ref(null)
const input = ref(null)

const found = computed(() => slots.value.filter(slot => slot.file))
const missing = computed(() => slots.value.filter(slot => !slot.file && !slot.optional).map(slot => slot.name))
const summary = computed(() => {
  if (!found.value.length) return '没有识别出影像'
  const sizes = [...new Set(found.value.map(slot => slot.size).filter(Boolean))]
  return `识别出 ${found.value.length} 个文件` + (sizes.length === 1 && sizes[0] !== '无法预览' ? `，尺寸 ${sizes[0]}` : '')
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
    toast('文件夹没有读取出来，请改用“选择文件夹”', true)
  }
}

function accept(files, name) {
  if (uploading.value) return
  const images = files.filter(file => /\.mha$/i.test(file.name))
  const problems = []
  slots.value = emptySlots()
  MODALITIES.forEach((modality, i) => {
    const matched = images.filter(file => modality.test(file.name))
    if (matched.length === 1) slots.value[i].file = matched[0]
    if (matched.length > 1) problems.push(`有 ${matched.length} 个文件都像 ${modality.name}，请只保留同一次扫描的文件`)
  })
  const unknown = images.filter(file => !MODALITIES.some(modality => modality.test(file.name)))
  if (!images.length) problems.push('这个文件夹里没有 mha 文件')
  if (unknown.length) problems.push(`没有识别出 ${unknown.map(file => file.name).join('、')}，请检查文件名里的模态和大小写`)
  warnings.value = problems
  folder.value = name || '已选择的文件'
  found.value.forEach(async slot => {
    try {
      Object.assign(slot, await middleSlice(slot.file).then(({ url, size }) => ({ preview: url, size })))
    } catch {
      slot.size = '无法预览'
    }
  })
}

async function submit() {
  const checked = form.value.validate()
  if (!checked || uploading.value) return
  if (checked.patientAge === '') delete checked.patientAge
  const data = new FormData()
  found.value.forEach(slot => data.append('files', slot.file))
  data.append('patientInfo', JSON.stringify(checked))
  uploading.value = true
  progress.value = 0
  try {
    await uploadFile(data, value => { progress.value = value })
    toast('病例已导入')
    router.push({ path: '/cases', query: { tab: 'pending' } })
  } catch (error) {
    toast('没有导入：' + error.message, true)
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <main class="sheet solo imp">
    <header class="bar"><div class="who"><h1 class="h1">导入影像</h1><span class="sub">选一个病例文件夹，系统按文件名识别模态</span></div></header>
    <form class="body" novalidate @submit.prevent="submit">
      <section class="left" :class="{ over }" aria-label="影像文件" @dragover.prevent="over = true" @dragleave="$event.currentTarget.contains($event.relatedTarget) || (over = false)" @drop.prevent="drop">
        <button v-if="!folder" type="button" class="drop" @click="input.click()"><AppIcon name="folder" /><b>选择文件夹</b><span class="sub">或把文件夹拖到这里</span></button>
        <div v-else class="picked"><AppIcon name="folder" /><b class="truncate">{{ folder }}</b><span class="sub">{{ summary }}</span><AppButton size="s" :disabled="uploading" @click="input.click()">重新选择</AppButton></div>
        <input ref="input" type="file" webkitdirectory multiple hidden @change="pick">
        <ul v-if="warnings.length" class="mt-3 grid gap-2" role="status"><li v-for="text in warnings" :key="text" class="note-bar"><AppIcon name="warn" />{{ text }}</li></ul>
        <ul class="tiles">
          <li v-for="slot in slots" :key="slot.key">
            <div class="tile" :class="{ has: slot.preview }"><img v-if="slot.preview" :src="slot.preview" :alt="slot.name + '，中间一层'"><LayerSpectrum v-else :progress="slot.file ? 155 : 0" :label="slot.file ? '已识别' : '还没有文件'" /></div>
            <b>{{ slot.name }}</b><span class="small sub" :title="slot.file?.name">{{ slot.file ? slot.file.name : slot.hint }}</span>
          </li>
        </ul>
      </section>
      <aside class="info">
        <section><h3>患者</h3><PatientForm ref="form" v-model="patient" /></section>
        <div class="send">
          <div v-if="uploading" class="up" role="progressbar" aria-label="上传进度" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100"><i :style="{ width: progress + '%' }"></i></div>
          <AppButton type="submit" kind="primary" size="l" class="full" :disabled="missing.length > 0" :busy="uploading">{{ uploading ? `正在上传 ${progress}%` : '导入病例' }}</AppButton>
          <p v-if="missing.length" class="small sub">还缺少 {{ missing.join('、') }}</p>
        </div>
      </aside>
    </form>
  </main>
</template>
