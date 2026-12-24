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
  <main class="page">
    <header class="page__head">
      <h1 class="t1">医生</h1>
      <AppInput v-model="query.text" class="search" type="search" icon="search" placeholder="姓名或工号" aria-label="按姓名或工号查找" />
      <AppSelect v-model="query.office" class="pickone" placeholder="全部科室" clearable :options="offices" />
    </header>
    <div v-if="error" class="empty" role="alert">{{ error }}<AppButton @click="load">重试</AppButton></div>
    <table v-else-if="rows.length" class="tbl" :aria-busy="loading">
      <thead><tr><th>姓名</th><th>工号</th><th>科室</th><th class="mid-col">电话</th><th class="opt-col">邮箱</th><th class="mid-col">状态</th></tr></thead>
      <tbody>
        <tr v-for="doctor in rows" :key="doctor.id">
          <td><b>{{ doctor.doctorName }}</b></td><td>{{ doctor.doctorId }}</td><td>{{ doctor.doctorOffice }}</td>
          <td class="mid-col">{{ doctor.doctorPhone }}</td><td class="opt-col">{{ doctor.doctorEmail }}</td>
          <td class="mid-col"><span class="state" :class="{ on: doctor.status === 1 }"><i></i>{{ doctor.status === 1 ? '在岗' : '休息' }}</span></td>
        </tr>
      </tbody>
    </table>
    <div v-else-if="loading" class="empty" role="status" aria-label="正在读取"><i class="spin"></i></div>
    <div v-else class="empty">没有符合条件的医生<AppButton @click="Object.assign(query, { text: '', office: null })">清除条件</AppButton></div>
    <AppPager v-if="!error" v-model:page="page" :total="total" :page-size="PAGE_SIZE" @update:page="load" />
  </main>
</template>
