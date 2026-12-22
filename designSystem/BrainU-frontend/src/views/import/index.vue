<template>
  <div class="page import">
    <header class="page__head">
      <div><h1>导入影像</h1><p>选择一个病例文件夹，里面是同一次扫描的 mha 文件。系统按文件名识别模态。</p></div>
    </header>

    <section class="rack" :class="{ 'is-over': over }" aria-label="影像文件" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent="drop">
      <ul class="rack__films">
        <li v-for="slot in slots" :key="slot.key">
          <film-sheet :blank="!slot.file" class="rack__film">
            <img v-if="slot.preview" :src="slot.preview" :alt="slot.name + ' 中间一层'">
            <template #topLeft>{{ slot.name }}</template>
            <template #bottomLeft>{{ slot.size }}</template>
          </film-sheet>
          <p :title="slot.file && slot.file.name">{{ slot.file ? slot.file.name : slot.hint }}</p>
        </li>
      </ul>
      <div class="rack__foot">
        <el-button @click="$refs.input.click()">{{ count ? '重新选择文件夹' : '选择文件夹' }}</el-button>
        <span>也可以把文件夹拖到这里</span>
        <input ref="input" type="file" webkitdirectory multiple hidden @change="pick">
      </div>
      <ul v-if="warnings.length" class="rack__warnings" role="status"><li v-for="text in warnings" :key="text">{{ text }}</li></ul>
    </section>

    <section class="sheet import__patient">
      <h2>患者信息</h2>
      <patient-form ref="form" :value="patient" wide />
      <div class="import__submit">
        <el-button type="primary" :loading="uploading" :disabled="missing.length > 0" @click="submit">{{ uploading ? '正在上传 ' + progress + '%' : '导入病例' }}</el-button>
        <span v-if="missing.length && count">还缺少 {{ missing.join('、') }}</span>
      </div>
    </section>
  </div>
</template>

<script>
import { uploadFile } from '@/api/segment'
import { middleSlice } from '@/util/mha'
import FilmSheet from '@/components/FilmSheet'
import PatientForm from '@/components/PatientForm'

// 识别规则与 python_server/data_loader 一致：区分大小写，标注文件名要包含“OT.”
const KINDS = [
  { key: 'flair', name: 'Flair', hint: '文件名包含 Flair', test: name => name.includes('Flair') },
  { key: 't1', name: 'T1', hint: '文件名包含 T1', test: name => name.includes('T1') && !name.includes('T1c') },
  { key: 't1c', name: 'T1c', hint: '文件名包含 T1c', test: name => name.includes('T1c') },
  { key: 't2', name: 'T2', hint: '文件名包含 T2', test: name => name.includes('T2') },
  { key: 'ot', name: '标注 OT', hint: '可选，文件名包含 OT.', test: name => name.includes('OT.') }
]
const emptySlots = () => KINDS.map(({ key, name, hint }) => ({ key, name, hint, file: null, preview: '', size: '' }))

async function filesOf(entry) {
  if (entry.isFile) return [await new Promise((resolve, reject) => entry.file(resolve, reject))]
  const reader = entry.createReader()
  const entries = []
  for (;;) { // readEntries 每次最多返回 100 个
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
    if (!batch.length) break
    entries.push(...batch)
  }
  return [].concat(...await Promise.all(entries.map(filesOf)))
}

export default {
  name: 'ImportCase',
  components: { FilmSheet, PatientForm },
  data() {
    return {
      slots: emptySlots(),
      warnings: [],
      over: false,
      uploading: false,
      progress: 0,
      patient: { patientName: '', patientAge: '', patientGender: null, patientPhone: '', patientIdcard: '' }
    }
  },
  computed: {
    count() { return this.slots.filter(slot => slot.file).length },
    missing() { return this.slots.filter(slot => !slot.file && slot.key !== 'ot').map(slot => slot.name) }
  },
  methods: {
    pick(event) {
      this.accept(Array.from(event.target.files))
      event.target.value = ''
    },
    async drop(event) {
      this.over = false
      const entries = Array.from(event.dataTransfer.items).map(item => item.webkitGetAsEntry && item.webkitGetAsEntry()).filter(Boolean)
      try {
        this.accept([].concat(...await Promise.all(entries.map(filesOf))))
      } catch (error) {
        this.$message.error('文件夹没有读取出来，请改用“选择文件夹”')
      }
    },
    accept(files) {
      if (this.uploading) return
      const images = files.filter(file => /\.mha$/i.test(file.name))
      const warnings = []
      const slots = emptySlots()
      KINDS.forEach((kind, i) => {
        const matched = images.filter(file => kind.test(file.name))
        if (matched.length === 1) slots[i].file = matched[0]
        if (matched.length > 1) warnings.push(`有 ${matched.length} 个文件都像 ${kind.name}，请只保留同一次扫描的文件`)
      })
      const unknown = images.filter(file => !KINDS.some(kind => kind.test(file.name)))
      if (!images.length) warnings.push('这个文件夹里没有 mha 文件')
      if (unknown.length) warnings.push(`没有识别出 ${unknown.map(file => file.name).join('、')}，请检查文件名里的模态和大小写`)
      this.slots = slots
      this.warnings = warnings
      slots.filter(slot => slot.file).forEach(async slot => {
        try {
          const { url, size } = await middleSlice(slot.file)
          slot.preview = url
          slot.size = size
        } catch (error) {
          slot.size = '无法预览'
        }
      })
    },
    async submit() {
      if (!await this.$refs.form.validate()) return
      const data = new FormData()
      this.slots.filter(slot => slot.file).forEach(slot => data.append('files', slot.file))
      const patient = { ...this.patient }
      if (patient.patientAge === '') delete patient.patientAge
      data.append('patientInfo', JSON.stringify(patient))
      this.uploading = true
      this.progress = 0
      try {
        await uploadFile(data, value => { this.progress = value })
        this.$message.success('病例已导入')
        this.$router.push('/cases').catch(() => {})
      } catch (error) {
        this.$message.error('没有导入：' + error.message)
      } finally {
        this.uploading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.rack { padding: 20px; background: #f2f7fb; border: 1px solid var(--line); border-radius: 6px; &.is-over { background: var(--action-wash); border-color: var(--action); } }
.rack__films {
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px;
  p { margin-top: 8px; overflow: hidden; color: var(--ink-soft); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
}
.rack__film { aspect-ratio: 1; ::v-deep .film__mark { font-size: 12px; } ::v-deep .film__mark--tl { top: 10px; left: 12px; font-size: 14px; font-weight: 700; } ::v-deep .film__mark--bl { bottom: 8px; left: 12px; max-width: 90%; } }
.rack__foot { display: flex; align-items: center; gap: 14px; margin-top: 16px; color: var(--ink-soft); }
.rack__warnings { margin-top: 14px; padding: 10px 14px; color: #6d4b00; background: #fff4d6; border-radius: 4px; }

.import__patient { margin-top: 20px; padding: 24px; h2 { margin-bottom: 16px; font-size: 17px; } }
.import__submit { display: flex; align-items: center; gap: 14px; color: var(--ink-soft); }

@media (max-width: 720px) { .rack__films { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
