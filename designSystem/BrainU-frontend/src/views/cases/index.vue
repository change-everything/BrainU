<template>
  <div class="cases">
    <section class="cases__list" aria-label="病例列表">
      <div class="cases__tabs" role="tablist">
        <button v-for="item in tabs" :key="item.key" type="button" role="tab" :aria-selected="tab === item.key ? 'true' : 'false'"
          @click="switchTab(item.key)">{{ item.name }}<span>{{ counts[item.key] }}</span></button>
      </div>

      <form class="cases__filter" @submit.prevent="search">
        <el-input v-model.trim="query.patientName" placeholder="按姓名查找" clearable aria-label="按姓名查找" @clear="search" />
        <el-select v-if="tab === 'done'" v-model="query.handleBy" placeholder="全部医生" clearable aria-label="处理医生" @change="search">
          <el-option v-for="doctor in doctors" :key="doctor.doctorId" :label="doctor.doctorName" :value="String(doctor.doctorId)" />
        </el-select>
        <el-button native-type="submit">查找</el-button>
      </form>

      <div v-loading="loading" class="cases__rows">
        <div v-if="error" class="state">
          <strong>病例没有读取出来</strong>{{ error }}<br><el-button @click="load">重新读取</el-button>
        </div>
        <div v-else-if="!loading && !rows.length" class="state">
          <template v-if="filtered"><strong>没有符合条件的病例</strong><el-button @click="resetFilter">清除条件</el-button></template>
          <template v-else-if="tab === 'pending'">
            <strong>没有待分割的病例</strong>导入一组 MRI 文件后会出现在这里<br>
            <el-button type="primary" @click="$router.push('/import')">导入影像</el-button>
          </template>
          <template v-else><strong>还没有分割结果</strong>在“待分割”里选一个病例开始</template>
        </div>
        <ul v-else>
          <li v-for="row in rows" :key="row.id">
            <button type="button" class="case-row" :aria-current="selected && selected.id === row.id ? 'true' : null" @click="selectedId = row.id">
              <span class="case-row__film" :class="{ 'is-blank': !row.slices }"><img v-if="row.slices" :key="row.slices" :src="preview(row)" alt="" loading="lazy" @error="$event.target.hidden = true"></span>
              <span class="case-row__text">
                <strong>{{ row.patientName }}</strong>
                <span>{{ gender(row.patientGender) }}，{{ age(row.patientAge) }}</span>
              </span>
              <span class="case-row__side">
                <template v-if="isRunning(row)">分割中</template>
                <template v-else-if="tab === 'done'">{{ row.handleByName }}<br>{{ date(row.updateTime) }}</template>
                <template v-else>{{ date(row.createTime) }}<br>导入</template>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <el-pagination v-if="total > pageSize" small layout="prev, pager, next" :pager-count="5" :current-page.sync="pageNum"
        :page-size="pageSize" :total="total" @current-change="load" />
    </section>

    <case-detail v-if="selected" :key="selected.id" class="cases__detail" :patient="selected" :models="models" :models-error="modelsError"
      @view="$refs.station.open(selected)" @edit="editing = true" @deleted="load" />
    <div v-else class="cases__detail cases__detail--empty">选择一个病例查看影像</div>

    <patient-dialog v-if="selected" :visible.sync="editing" :patient="selected" @saved="load" />
    <station ref="station" />
  </div>
</template>

<script>
import { listPatientIsHeadle, listPatientNotHeadle } from '@/api/patient'
import { listDoctor } from '@/api/doctor'
import { listModel } from '@/api/modelInfo'
import { sliceUrl } from '@/api/segment'
import { segmentJob } from '@/util/segmentJob'
import { formatAge, formatDate, formatGender } from '@/util/format'
import CaseDetail from './caseDetail'
import PatientDialog from './patientDialog'
const Station = () => import(/* webpackChunkName: "medical-viewer" */ './station/index')

const LISTS = { pending: listPatientNotHeadle, done: listPatientIsHeadle }

export default {
  name: 'Cases',
  components: { CaseDetail, PatientDialog, Station },
  data() {
    return {
      tabs: [{ key: 'pending', name: '待分割' }, { key: 'done', name: '已分割' }],
      tab: this.$route.query.tab === 'done' ? 'done' : 'pending',
      counts: { pending: '', done: '' },
      query: { patientName: '', handleBy: '' },
      filtered: false,
      rows: [],
      total: 0,
      pageNum: 1,
      pageSize: 10,
      selectedId: this.$route.query.id || null,
      loading: false,
      error: '',
      doctors: [],
      models: [],
      modelsError: '',
      editing: false,
      job: segmentJob
    }
  },
  computed: {
    selected() { return this.rows.find(row => row.id === this.selectedId) || this.rows[0] || null }
  },
  watch: {
    '$route.query'(query) {
      const tab = query.tab === 'done' ? 'done' : 'pending'
      if (query.id) this.selectedId = query.id
      if (tab === this.tab) return
      this.tab = tab
      this.resetFilter()
    },
    'job.finished'() {
      // 分割完成的病例会移到“已分割”，正停在它上面时跟过去看结果
      const following = this.tab === 'pending' && this.selected && this.selected.id === this.job.patientId
      if (following) {
        this.$router.replace({ query: { tab: 'done', id: this.job.patientId } }).catch(() => {})
      } else {
        this.load()
      }
      this.loadCounts()
    }
  },
  created() {
    this.load()
    this.loadCounts()
    listDoctor().then(list => { this.doctors = list || [] }).catch(() => {})
    listModel().then(list => { this.models = list || [] }).catch(error => { this.modelsError = error.message })
  },
  methods: {
    gender: formatGender,
    preview: row => sliceUrl(row.slices, 'se', 80),
    age: formatAge,
    date: value => formatDate(value),
    isRunning(row) { return this.job.status === 'running' && this.job.patientId === row.id },
    async load() {
      const version = this.version = (this.version || 0) + 1
      this.loading = true
      this.error = ''
      try {
        const page = await LISTS[this.tab](this.pageNum, this.pageSize, this.query)
        if (version !== this.version) return
        this.rows = page.records
        this.total = page.total
        if (!this.filtered) this.counts[this.tab] = page.total
      } catch (error) {
        if (version !== this.version) return
        this.rows = []
        this.total = 0
        this.error = error.message
      } finally {
        if (version === this.version) this.loading = false
      }
    },
    loadCounts() {
      Object.keys(LISTS).forEach(key => {
        LISTS[key](1, 1, {}).then(page => { this.counts[key] = page.total }).catch(() => {})
      })
    },
    switchTab(tab) {
      if (tab !== this.tab) this.$router.replace({ query: { tab } }).catch(() => {})
    },
    search() {
      this.filtered = Boolean(this.query.patientName || this.query.handleBy)
      this.pageNum = 1
      this.load()
    },
    resetFilter() {
      this.query = { patientName: '', handleBy: '' }
      this.rows = []
      this.search()
    }
  }
}
</script>

<style lang="scss" scoped>
.cases { height: calc(100vh - 56px); display: grid; grid-template-columns: 340px minmax(0, 1fr); }
.cases__list { min-height: 0; display: flex; flex-direction: column; background: var(--sheet); border-right: 1px solid var(--line); }
.cases__tabs {
  display: grid; grid-template-columns: 1fr 1fr; padding: 16px 16px 0;
  button { height: 38px; color: var(--ink-soft); background: var(--sheet); border: 1px solid var(--line); cursor: pointer; }
  button:first-child { border-radius: 4px 0 0 4px; border-right: 0; }
  button:last-child { border-radius: 0 4px 4px 0; }
  button[aria-selected=true] { color: #fff; background: var(--ink); border-color: var(--ink); }
  span { margin-left: 8px; }
}
.cases__filter { display: flex; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); .el-select { flex: 0 0 112px; } .el-button { padding: 0 14px; } }
.cases__rows { flex: 1; min-height: 120px; overflow-y: auto; }
.cases__list .el-pagination { padding: 8px; text-align: center; border-top: 1px solid var(--line); }
.cases__detail--empty { display: grid; place-items: center; color: var(--ink-soft); }

.case-row {
  width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 16px; color: var(--ink); background: none; border: 0; border-bottom: 1px solid #e3ebf2; text-align: left; cursor: pointer;
  &:hover { background: #f3f7fb; }
  &[aria-current] { background: var(--action-wash); box-shadow: inset 3px 0 var(--action); }
  &:focus-visible { outline-offset: -2px; }
}
.case-row__film { flex: 0 0 52px; height: 52px; overflow: hidden; background: #000; border-radius: 5px; img { display: block; width: 100%; height: 100%; } img[hidden] { display: none; } &.is-blank { background: var(--blank-film); box-shadow: inset 0 0 0 1px var(--blank-film-line); } }
.case-row__text { flex: 1; min-width: 0; strong { display: block; overflow: hidden; font-size: 15px; text-overflow: ellipsis; white-space: nowrap; } span { color: var(--ink-soft); font-size: 13px; } }
.case-row__side { color: var(--ink-soft); font-size: 13px; text-align: right; white-space: nowrap; }

@media (max-width: 860px) {
  .cases { height: auto; display: block; }
  .cases__list { border-right: 0; border-bottom: 1px solid var(--line); }
  .cases__rows { max-height: 340px; }
}
</style>
