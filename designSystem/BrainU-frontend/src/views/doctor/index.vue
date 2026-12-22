<template>
  <div class="page">
    <header class="page__head">
      <h1>医生</h1>
      <form class="filter" @submit.prevent="search">
        <el-input v-model.trim="query.doctorName" placeholder="姓名" aria-label="姓名" clearable />
        <el-input v-model.trim="query.doctorId" placeholder="工号" aria-label="工号" inputmode="numeric" clearable />
        <el-input v-model.trim="query.doctorOffice" placeholder="科室全称" aria-label="科室" clearable />
        <el-button native-type="submit">查找</el-button>
      </form>
    </header>

    <div v-loading="loading" class="sheet">
      <div v-if="error" class="state"><strong>医生名单没有读取出来</strong>{{ error }}<br><el-button @click="load">重新读取</el-button></div>
      <el-table v-else :data="rows">
        <template #empty>没有符合条件的医生</template>
        <el-table-column prop="doctorName" label="姓名" min-width="110" />
        <el-table-column prop="doctorId" label="工号" min-width="100" />
        <el-table-column prop="doctorOffice" label="科室" min-width="120" />
        <el-table-column prop="doctorPhone" label="电话" min-width="140" />
        <el-table-column prop="doctorEmail" label="邮箱" min-width="200" />
        <el-table-column label="状态" min-width="90"><template #default="{ row }">{{ row.status === 1 ? '在岗' : '休息' }}</template></el-table-column>
      </el-table>
    </div>
    <el-pagination v-if="total > pageSize" small layout="prev, pager, next" :current-page.sync="pageNum" :page-size="pageSize" :total="total" @current-change="load" />
  </div>
</template>

<script>
import { listDoctorPage } from '@/api/doctor'

export default {
  name: 'Doctors',
  data() {
    return { rows: [], total: 0, pageNum: 1, pageSize: 10, loading: false, error: '', query: { doctorName: '', doctorId: '', doctorOffice: '' } }
  },
  created() { this.load() },
  methods: {
    search() {
      if (this.query.doctorId && !/^\d+$/.test(this.query.doctorId)) {
        this.$message.warning('工号只包含数字')
        return
      }
      this.pageNum = 1
      this.load()
    },
    async load() {
      this.loading = true
      this.error = ''
      try {
        const page = await listDoctorPage(this.pageNum, this.pageSize, { ...this.query, doctorId: this.query.doctorId || null })
        this.rows = page.records
        this.total = page.total
      } catch (error) {
        this.error = error.message
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.filter { display: flex; gap: 8px; .el-input { width: 140px; } }
.sheet { min-height: 120px; }
@media (max-width: 720px) { .filter { flex-wrap: wrap; } }
</style>
