<script setup>
import { computed, reactive } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { doctors } from '@/proto/db'

const query = reactive({ text: '', office: null })
const offices = [...new Set(doctors.map(({ office }) => office))].map(name => ({ value: name, label: name }))
const rows = computed(() => doctors.filter(one => (one.name + one.id).includes(query.text.trim()) && (!query.office || one.office === query.office)))
</script>

<template>
  <main class="page">
    <header class="page__head">
      <h1 class="t1">医生</h1>
      <AppInput v-model="query.text" class="search" type="search" icon="search" placeholder="姓名或工号" aria-label="按姓名或工号查找" />
      <AppSelect v-model="query.office" class="pickone" placeholder="全部科室" clearable :options="offices" />
    </header>
    <table v-if="rows.length" class="tbl">
      <thead><tr><th>姓名</th><th>工号</th><th>科室</th><th class="mid-col">电话</th><th class="opt-col">邮箱</th><th class="mid-col">状态</th></tr></thead>
      <tbody>
        <tr v-for="one in rows" :key="one.id">
          <td><b>{{ one.name }}</b></td><td>{{ one.id }}</td><td>{{ one.office }}</td><td class="mid-col">{{ one.phone }}</td><td class="opt-col">{{ one.email }}</td>
          <td class="mid-col"><span class="state" :class="{ on: one.on }"><i></i>{{ one.on ? '在岗' : '休息' }}</span></td>
        </tr>
      </tbody>
    </table>
    <div v-else class="empty">没有符合条件的医生<AppButton @click="Object.assign(query, { text: '', office: null })">清除条件</AppButton></div>
  </main>
</template>
