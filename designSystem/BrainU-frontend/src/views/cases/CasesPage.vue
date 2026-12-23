<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AccountMenu from '@/components/AccountMenu.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPager from '@/components/ui/AppPager.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import CasePanel from './CasePanel.vue'
import CaseRow from './CaseRow.vue'
import PatientEditor from './PatientEditor.vue'
import { listModel } from '@/api/modelInfo'
import { listPatientIsHeadle, listPatientNotHeadle } from '@/api/patient'
import { doctors } from '@/util/doctors'
import { toast } from '@/util/feedback'
import { segmentJob } from '@/util/segmentJob'

const LISTS = { pending: listPatientNotHeadle, done: listPatientIsHeadle }
const PAGE_SIZE = 10
const narrow = window.matchMedia('(max-width: 720px)')
const phone = ref(narrow.matches)
const fit = () => { phone.value = narrow.matches }
narrow.addEventListener('change', fit)
onBeforeUnmount(() => narrow.removeEventListener('change', fit))

const route = useRoute()
const router = useRouter()
// 当前的标签和病例都写在地址里，刷新、后退和从通知进来时都能对上
const tab = computed(() => (route.query.tab === 'done' ? 'done' : 'pending'))
const caseId = computed(() => (route.query.id ? String(route.query.id) : ''))

const rows = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const error = ref('')
const counts = reactive({ pending: '', done: '' })
const query = reactive({ patientName: '', handleBy: null })
const filtered = computed(() => Boolean(query.patientName.trim() || query.handleBy))
const models = ref([])
const modelsError = ref('')
const editing = ref(false)
const kept = ref(null) // 翻页或查找后，正在看的病例不在列表里时仍然保留

const selected = computed(() => {
  // 手机上没点开病例时只看得到列表，留着上一个病例，返回时滑出的才是刚才那一页
  if (!caseId.value) return phone.value ? kept.value : rows.value[0] || null
  return rows.value.find(row => row.id === caseId.value) || (kept.value?.id === caseId.value ? kept.value : null)
})
watch(selected, value => { if (value) kept.value = value })

const doctorOptions = computed(() => doctors.value.map(doctor => ({ value: String(doctor.doctorId), label: doctor.doctorName })))
const emptyTitle = computed(() => {
  if (query.patientName.trim()) return `没有叫“${query.patientName.trim()}”的病例`
  if (query.handleBy) return `${doctorOptions.value.find(option => option.value === query.handleBy)?.label || '这位医生'}还没有分割过病例`
  return tab.value === 'done' ? '还没有分割过的病例' : '没有等待分割的病例'
})

const fetchPage = number => LISTS[tab.value](number, PAGE_SIZE, { patientName: query.patientName.trim(), handleBy: tab.value === 'done' ? query.handleBy || '' : '' })

let version = 0
// find 是一定要找到的病例，不在当前页时逐页去找
async function load({ find = '' } = {}) {
  const mine = ++version
  loading.value = true
  error.value = ''
  try {
    const has = result => result.records.some(row => row.id === find)
    let number = page.value
    let result = await fetchPage(number)
    if (find && !has(result)) {
      for (let next = 1; next <= Math.ceil(result.total / PAGE_SIZE); next++) {
        if (next === number || mine !== version) continue
        const other = await fetchPage(next)
        if (!has(other)) continue
        ;[number, result] = [next, other]
        break
      }
    }
    if (mine !== version) return
    rows.value = result.records
    total.value = result.total
    page.value = number > Math.ceil(result.total / PAGE_SIZE) ? 1 : number // 删掉最后一页仅有的一条后，后端返回第一页
    if (!filtered.value) counts[tab.value] = result.total
    if (find && !has(result) && kept.value?.id !== find) {
      toast('没有找到这个病例，可能已经分割或删除', true)
      router.replace({ query: { tab: tab.value } })
    }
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

let typing = 0
let quiet = false // 程序清空条件时，不再触发查找
function clearQuery() {
  if (!filtered.value) return
  quiet = true
  Object.assign(query, { patientName: '', handleBy: null })
}
watch(query, () => {
  clearTimeout(typing)
  if (quiet) {
    quiet = false
    return
  }
  typing = setTimeout(() => {
    page.value = 1
    load()
  }, 250)
})

function changePage(number) {
  page.value = number
  load()
}
function resetQuery() {
  clearQuery()
  page.value = 1
  load()
}

watch([tab, caseId], ([nextTab, id], [lastTab]) => {
  if (route.path !== '/cases') return
  if (nextTab !== lastTab) {
    rows.value = []
    clearQuery()
    page.value = 1
    load({ find: id })
  } else if (id && !selected.value) {
    clearQuery()
    load({ find: id })
  }
})

let pushed = false
function pick(row) {
  const target = { query: { tab: tab.value, id: row.id } }
  // 手机上详情盖住列表，后退应当回到列表
  if (phone.value && !caseId.value) {
    pushed = true
    router.push(target)
  } else {
    router.replace(target)
  }
}
function back() {
  if (pushed) router.back()
  else router.replace({ query: { tab: tab.value } })
  pushed = false
}
function removed() {
  kept.value = null
  pushed = false
  router.replace({ query: { tab: tab.value } })
  load()
  loadCounts()
}

watch(() => segmentJob.finished, () => {
  // 分割完成的病例会移到“已分割”，正停在它上面时跟过去看结果
  if (tab.value === 'pending' && (caseId.value || !phone.value) && selected.value?.id === segmentJob.patientId) router.replace({ query: { tab: 'done', id: segmentJob.patientId } })
  else load()
  loadCounts()
})

onMounted(() => {
  load({ find: caseId.value })
  loadCounts()
  listModel().then(list => { models.value = list || [] }).catch(reason => { modelsError.value = reason.message })
})
</script>

<template>
  <div class="cases" :class="{ open: caseId }">
    <section class="list on-canvas" aria-label="病例列表">
      <header>
        <h1 class="h1">病例</h1>
        <AppButton size="s" kind="ghost" icon="plus" @click="router.push('/import')">导入</AppButton>
        <span class="only-phone"><AccountMenu side="bottom" align="end" /></span>
      </header>
      <AppSegment :model-value="tab" label="病例状态" :options="[{ value: 'pending', label: '待分割', count: counts.pending }, { value: 'done', label: '已分割', count: counts.done }]"
        @update:model-value="router.replace({ query: { tab: $event } })" />
      <div class="filt" role="search">
        <AppInput v-model="query.patientName" type="search" icon="search" placeholder="按姓名查找" aria-label="按姓名查找" />
        <AppSelect v-if="tab === 'done'" v-model="query.handleBy" placeholder="全部医生" clearable :options="doctorOptions" />
      </div>
      <div class="rows" :aria-busy="loading">
        <CaseRow v-for="row in rows" :key="row.id" :patient="row" :aria-current="selected?.id === row.id ? 'true' : null" @click="pick(row)" />
        <div v-if="error" class="empty"><b>病例没有读取出来</b>{{ error }}<AppButton size="s" @click="load()">重新读取</AppButton></div>
        <div v-else-if="loading && !rows.length" class="empty" role="status"><i class="spin"></i>正在读取</div>
        <div v-else-if="!rows.length" class="empty">
          <b>{{ emptyTitle }}</b>
          <template v-if="filtered">换个条件，或清除条件看全部<AppButton size="s" @click="resetQuery">清除条件</AppButton></template>
          <template v-else-if="tab === 'pending'">导入影像后会出现在这里<AppButton size="s" @click="router.push('/import')">导入影像</AppButton></template>
          <template v-else>在“待分割”里选一个病例开始</template>
        </div>
      </div>
      <AppPager :page="page" :total="total" :page-size="PAGE_SIZE" @update:page="changePage" />
    </section>

    <main class="sheet">
      <CasePanel v-if="selected" :key="selected.id + (selected.slices || '')" :patient="selected" :models="models" :models-error="modelsError" @back="back" @edit="editing = true" @deleted="removed" />
      <div v-else class="empty fill"><div class="sp"><LayerSpectrum :progress="0" /></div><b>没有选中病例</b><template v-if="rows.length">在左边选一个病例查看影像</template></div>
    </main>
    <PatientEditor v-if="selected" v-model:open="editing" :patient="selected" @saved="load({ find: selected.id })" />
  </div>
</template>
