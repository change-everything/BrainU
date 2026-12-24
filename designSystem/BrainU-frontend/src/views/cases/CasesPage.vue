<script>
import { reactive } from 'vue'

// 看完一个病例回到列表时，还停在原来那一页和原来的条件
const query = reactive({ patientName: '', handleBy: null })
const place = reactive({ tab: '', page: 1 })
</script>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPager from '@/components/ui/AppPager.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import CaseRow from './CaseRow.vue'
import PatientEditor from './PatientEditor.vue'
import PendingRow from './PendingRow.vue'
import { deletePatient, listPatientIsHeadle, listPatientNotHeadle } from '@/api/patient'
import { remember } from '@/util/cases'
import { demo } from '@/util/demo'
import { doctors } from '@/util/doctors'
import { confirm, toast } from '@/util/feedback'
import { segmentJob } from '@/util/segmentJob'

const LISTS = { done: listPatientIsHeadle, pending: listPatientNotHeadle }
const PAGE_SIZE = 10
const route = useRoute()
const router = useRouter()
const tab = computed(() => (route.query.tab === 'pending' ? 'pending' : 'done'))

const rows = ref([])
const total = ref(0)
const loading = ref(true)
const error = ref('')
const counts = reactive({ done: '', pending: '' })
const editing = ref(false)
const edited = ref(null)
const filtered = computed(() => Boolean(query.patientName.trim() || (tab.value === 'done' && query.handleBy)))
const doctorOptions = computed(() => doctors.value.map(doctor => ({ value: String(doctor.doctorId), label: doctor.doctorName })))

let version = 0
async function load() {
  const mine = ++version
  loading.value = true
  error.value = ''
  try {
    const params = { patientName: query.patientName.trim(), handleBy: tab.value === 'done' ? query.handleBy || '' : '' }
    const result = await LISTS[tab.value](place.page, PAGE_SIZE, params)
    if (mine !== version) return
    rows.value = result.records
    total.value = result.total
    if (tab.value === 'done') remember(result.records)
    if (!filtered.value) counts[tab.value] = result.total
    if (place.page > Math.ceil(result.total / PAGE_SIZE)) place.page = 1 // 删掉最后一页仅有的一条后，后端返回第一页
  } catch (reason) {
    if (mine !== version) return
    rows.value = []
    total.value = 0
    error.value = reason.message
  } finally {
    if (mine === version) loading.value = false
  }
}
function loadCounts() {
  Object.entries(LISTS).forEach(([key, list]) => {
    list(1, 1, {}).then(result => { counts[key] = result.total }).catch(() => {})
  })
}
function changePage(page) {
  place.page = page
  load()
}

let typing = 0
watch(query, () => {
  clearTimeout(typing)
  typing = setTimeout(() => changePage(1), 250)
})
const clearQuery = () => Object.assign(query, { patientName: '', handleBy: null })

function enter() {
  if (place.tab !== tab.value) Object.assign(place, { tab: tab.value, page: 1 })
  load()
}
watch(tab, () => {
  if (route.path !== '/cases') return
  rows.value = []
  total.value = 0
  enter()
})
watch(() => segmentJob.finished, () => {
  load()
  loadCounts()
})
onMounted(() => {
  enter()
  loadCounts()
})

function edit(patient) {
  edited.value = patient
  editing.value = true
}
async function remove({ id, patientName }) {
  if (!await confirm({ title: '删除病例？', text: `删除${patientName}的病例后不能恢复。`, action: '删除', danger: true })) return
  try {
    await deletePatient(id)
    toast('已删除')
    load()
    loadCounts()
  } catch (reason) {
    toast('没有删除：' + reason.message, true)
  }
}
</script>

<template>
  <main class="page">
    <header class="page__head">
      <h1 class="t1">病例</h1>
      <AppInput v-model="query.patientName" class="search" type="search" icon="search" placeholder="姓名" aria-label="按姓名查找" />
      <AppSelect v-if="tab === 'done'" v-model="query.handleBy" class="pickone" placeholder="全部医生" clearable :options="doctorOptions" />
      <AppButton v-if="!demo" kind="primary" icon="upload" @click="router.push('/import')">导入影像</AppButton>
    </header>
    <div class="tabs-row">
      <AppSegment class="tabs" :model-value="tab" label="病例状态" :options="[{ value: 'done', label: '已分割', count: counts.done }, { value: 'pending', label: '待分割', count: counts.pending }]"
        @update:model-value="router.replace({ query: $event === 'pending' ? { tab: 'pending' } : {} })" />
    </div>

    <div v-if="error" class="empty" role="alert">{{ error }}<AppButton @click="load">重试</AppButton></div>
    <table v-else-if="rows.length && tab === 'done'" class="tbl done" :aria-busy="loading">
      <thead><tr><th>患者</th><th class="mid-col">性别</th><th>年龄</th><th class="n">强化肿瘤 (ml)</th><th class="n mid-col">整个病灶 (ml)</th><th class="opt-col">分割日期</th><th class="mid-col">医生</th><th class="end"></th></tr></thead>
      <tbody><CaseRow v-for="row in rows" :key="row.id" :patient="row" @edit="edit(row)" @remove="remove(row)" /></tbody>
    </table>
    <table v-else-if="rows.length" class="tbl pending" :aria-busy="loading">
      <thead><tr><th>患者</th><th class="mid-col">性别</th><th class="mid-col">年龄</th><th class="opt-col">导入日期</th><th></th><th class="end"></th></tr></thead>
      <tbody><PendingRow v-for="row in rows" :key="row.id" :patient="row" @edit="edit(row)" /></tbody>
    </table>
    <div v-else-if="loading" class="empty" role="status" aria-label="正在读取"><i class="spin"></i></div>
    <div v-else class="empty">
      <template v-if="filtered">没有符合条件的病例<AppButton @click="clearQuery">清除条件</AppButton></template>
      <template v-else>{{ tab === 'done' ? '还没有分割过的病例' : '没有待分割的病例' }}</template>
    </div>
    <AppPager v-if="!error" :page="place.page" :total="total" :page-size="PAGE_SIZE" @update:page="changePage" />
    <PatientEditor v-if="edited" v-model:open="editing" :patient="edited" @saved="load" />
  </main>
</template>
