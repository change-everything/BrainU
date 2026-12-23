<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPager from '@/components/ui/AppPager.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { listDoctorPage } from '@/api/doctor'
import { doctors } from '@/util/doctors'

const PAGE_SIZE = 10
const rows = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(true)
const error = ref('')
const query = reactive({ text: '', office: null })
const offices = computed(() => [...new Set(doctors.value.map(doctor => doctor.doctorOffice).filter(Boolean))].map(name => ({ value: name, label: name })))

let version = 0
async function load() {
  const mine = ++version
  loading.value = true
  error.value = ''
  const text = query.text.trim()
  const isId = /^\d+$/.test(text) // 全是数字时按工号查，其他按姓名查
  try {
    const result = await listDoctorPage(page.value, PAGE_SIZE, { doctorName: isId ? '' : text, doctorId: isId ? text : null, doctorOffice: query.office || '' })
    if (mine !== version) return
    rows.value = result.records
    total.value = result.total
  } catch (reason) {
    if (mine === version) error.value = reason.message
  } finally {
    if (mine === version) loading.value = false
  }
}
onMounted(load)

let typing = 0
watch(query, () => {
  clearTimeout(typing)
  typing = setTimeout(() => {
    page.value = 1
    load()
  }, 250)
})
</script>

<template>
  <main class="sheet solo doc">
    <header class="bar">
      <div class="who"><h1 class="h1">医生</h1><span class="sub">共 {{ total }} 人</span></div>
      <AppInput v-model="query.text" class="w200" type="search" icon="search" placeholder="姓名或完整工号" aria-label="按姓名或工号查找" />
      <AppSelect v-model="query.office" class="w140" placeholder="全部科室" clearable :options="offices" />
    </header>
    <div v-if="error" class="empty fill"><b>医生名单没有读取出来</b>{{ error }}<AppButton size="s" @click="load">重新读取</AppButton></div>
    <div v-else-if="loading && !rows.length" class="empty fill" role="status"><i class="spin"></i>正在读取</div>
    <div v-else-if="!rows.length" class="empty fill"><b>没有符合条件的医生</b>换个姓名、工号或科室</div>
    <div v-else class="tb" role="table" aria-label="医生名单" :aria-busy="loading">
      <div class="tr th" role="row"><span v-for="title in ['姓名', '工号', '科室', '电话', '邮箱', '状态']" :key="title" role="columnheader">{{ title }}</span></div>
      <div v-for="doctor in rows" :key="doctor.id" class="tr" role="row">
        <span class="nm" role="cell"><i class="ava" aria-hidden="true">{{ doctor.doctorName[0] }}</i><b>{{ doctor.doctorName }}</b></span>
        <span role="cell">{{ doctor.doctorId }}</span>
        <span role="cell">{{ doctor.doctorOffice || '未填' }}</span>
        <span role="cell">{{ doctor.doctorPhone || '未填' }}</span>
        <span role="cell" class="truncate">{{ doctor.doctorEmail || '未填' }}</span>
        <span role="cell"><span class="tag"><i class="dot" :style="{ '--c': doctor.status === 1 ? 'var(--ok)' : 'var(--tick)' }"></i>{{ doctor.status === 1 ? '在岗' : '休息' }}</span></span>
      </div>
    </div>
    <AppPager v-model:page="page" class="pb-6" :total="total" :page-size="PAGE_SIZE" @update:page="load" />
  </main>
</template>
