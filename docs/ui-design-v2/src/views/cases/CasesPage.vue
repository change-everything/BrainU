<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { useRoute, useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPager from '@/components/ui/AppPager.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import PatientEditor from './PatientEditor.vue'
import { cases, doctors, genders, STAGES, start } from '@/proto/db'
import { confirm, toast } from '@/util/feedback'
import { formatDate } from '@/util/format'
import { formatVolume } from '@/util/regions'

const PAGE_SIZE = 10
const route = useRoute()
const router = useRouter()
const tab = computed(() => (route.query.tab === 'pending' ? 'pending' : 'done'))
const page = ref(1)
const query = reactive({ name: '', doctor: null })
const lists = computed(() => ({
  done: cases.filter(one => one.done).sort((a, b) => b.updated - a.updated),
  pending: cases.filter(one => !one.done).sort((a, b) => b.created - a.created)
}))
const found = computed(() => lists.value[tab.value].filter(one => one.name.includes(query.name.trim()) && (tab.value === 'pending' || !query.doctor || one.doctor === query.doctor)))
const rows = computed(() => found.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))
watch([tab, query], () => { page.value = 1 })
const busy = computed(() => cases.some(one => one.state === 'running'))
const editing = ref(null)

function open(one) {
  if (one.real) router.push('/cases/' + one.id)
  else toast('原型里只有第一个病例带影像')
}
async function remove(one) {
  if (!await confirm({ title: '删除病例？', text: `${one.name}的影像和分割结果都会删除，不能恢复。`, action: '删除', danger: true })) return
  cases.splice(cases.indexOf(one), 1)
  toast('已删除')
}
</script>

<template>
  <main class="page">
    <header class="page__head">
      <h1 class="t1">病例</h1>
      <AppInput v-model="query.name" class="search" type="search" icon="search" placeholder="姓名" aria-label="按姓名查找" />
      <AppSelect v-if="tab === 'done'" v-model="query.doctor" class="pickone" placeholder="全部医生" clearable :options="doctors.map(({ name }) => ({ value: name, label: name }))" />
      <AppButton kind="primary" icon="upload" @click="router.push('/import')">导入影像</AppButton>
    </header>
    <div class="tabs-row">
      <AppSegment class="tabs" :model-value="tab" label="病例状态" :options="[{ value: 'done', label: '已分割', count: lists.done.length }, { value: 'pending', label: '待分割', count: lists.pending.length }]"
        @update:model-value="router.replace({ query: $event === 'pending' ? { tab: 'pending' } : {} })" />
    </div>

    <table v-if="rows.length && tab === 'done'" class="tbl done">
      <thead><tr><th>患者</th><th class="mid-col">性别</th><th>年龄</th><th class="n">强化肿瘤 (ml)</th><th class="n mid-col">整个病灶 (ml)</th><th class="opt-col">分割日期</th><th class="mid-col">医生</th><th class="end"></th></tr></thead>
      <tbody>
        <tr v-for="one in rows" :key="one.id" class="go" @click="open(one)">
          <td><a :href="'#/cases/' + one.id" @click.prevent.stop="open(one)"><b>{{ one.name }}</b></a></td>
          <td class="mid-col">{{ genders[one.gender] }}</td>
          <td>{{ one.age }}</td>
          <td class="n">{{ formatVolume(one.core) }}</td>
          <td class="n mid-col">{{ formatVolume(one.whole) }}</td>
          <td class="opt-col">{{ formatDate(one.updated) }}</td>
          <td class="mid-col">{{ one.doctor }}</td>
          <td class="end" @click.stop>
            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger as-child><AppButton kind="ghost" size="s" icon="more" :aria-label="one.name + '的更多操作'" /></DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="pop" align="end" :side-offset="4" :collision-padding="12">
                  <DropdownMenuItem class="opt" @select="editing = one"><AppIcon name="edit" />修改信息</DropdownMenuItem>
                  <DropdownMenuItem class="opt danger" @select="remove(one)"><AppIcon name="trash" />删除病例</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </td>
        </tr>
      </tbody>
    </table>

    <table v-else-if="rows.length" class="tbl pending">
      <thead><tr><th>患者</th><th class="mid-col">性别</th><th class="mid-col">年龄</th><th class="opt-col">导入日期</th><th></th><th class="end"></th></tr></thead>
      <tbody>
        <tr v-for="one in rows" :key="one.id">
          <td><b>{{ one.name }}</b></td>
          <td class="mid-col">{{ genders[one.gender] }}</td>
          <td class="mid-col">{{ one.age }}</td>
          <td class="opt-col">{{ formatDate(one.created) }}</td>
          <td>
            <span v-if="one.state === 'running'" class="stage" role="status">
              <span class="stage__bar" aria-hidden="true"><i v-for="(name, i) in STAGES" :key="name" :class="{ done: i < one.stage, now: i === one.stage }"></i></span>{{ STAGES[one.stage] }}
            </span>
            <span v-else-if="one.state === 'failed'" class="bad">{{ one.error }}</span>
          </td>
          <td class="end"><AppButton v-if="one.state !== 'running'" size="s" :disabled="busy" @click="start(one)">{{ one.state === 'failed' ? '重试' : '开始分割' }}</AppButton></td>
        </tr>
      </tbody>
    </table>

    <div v-else class="empty">
      <template v-if="query.name.trim() || query.doctor">没有符合条件的病例<AppButton @click="Object.assign(query, { name: '', doctor: null })">清除条件</AppButton></template>
      <template v-else>{{ tab === 'done' ? '还没有分割过的病例' : '没有待分割的病例' }}</template>
    </div>
    <AppPager v-model:page="page" :total="found.length" :page-size="PAGE_SIZE" />
    <PatientEditor :patient="editing" @close="editing = null" />
  </main>
</template>
