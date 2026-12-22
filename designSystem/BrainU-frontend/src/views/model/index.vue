<template>
  <div class="page">
    <header class="page__head">
      <div><h1>模型</h1><p>开始分割时可选的模型。这里登记权重文件在推理服务器上的位置，不上传文件。</p></div>
      <el-button type="primary" @click="edit({})">添加模型</el-button>
    </header>

    <div v-loading="loading" class="sheet">
      <div v-if="error" class="state"><strong>模型没有读取出来</strong>{{ error }}<br><el-button @click="load">重新读取</el-button></div>
      <div v-else-if="!loading && !rows.length" class="state"><strong>还没有模型</strong>添加一个模型后才能开始分割</div>
      <ul v-else class="models">
        <li v-for="row in rows" :key="row.id">
          <div><h2>{{ row.modelName }}</h2><p>{{ row.modelDescribe || '没有填写说明' }}</p><code>{{ row.modelPath }}</code></div>
          <div class="models__actions">
            <el-button type="text" @click="edit(row)">修改</el-button>
            <el-button type="text" class="is-danger" @click="remove(row)">删除</el-button>
          </div>
        </li>
      </ul>
    </div>
    <el-pagination v-if="total > pageSize" small layout="prev, pager, next" :current-page.sync="pageNum" :page-size="pageSize" :total="total" @current-change="load" />

    <el-dialog :title="draft.id ? '修改模型' : '添加模型'" :visible.sync="editing" width="520px" @closed="$refs.form.clearValidate()">
      <el-form ref="form" :model="draft" :rules="rules" label-position="top" @submit.native.prevent>
        <el-form-item label="名称" prop="modelName">
          <el-input v-model.trim="draft.modelName" maxlength="100" />
          <p class="models__hint">名称决定网络结构：正好是“U-Net模型”时按普通 U-Net 加载，其他名称都按多模态 U-Net 加载。</p>
        </el-form-item>
        <el-form-item label="权重文件路径" prop="modelPath"><el-input v-model.trim="draft.modelPath" placeholder="/opt/brainu/models/best_epoch.pth" /></el-form-item>
        <el-form-item label="说明" prop="modelDescribe"><el-input v-model="draft.modelDescribe" type="textarea" :rows="3" maxlength="1000" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editing = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ draft.id ? '保存修改' : '添加模型' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script>
import { deleteModel, listModelPage, saveModel } from '@/api/modelInfo'

export default {
  name: 'Models',
  data() {
    return {
      rows: [],
      total: 0,
      pageNum: 1,
      pageSize: 10,
      loading: false,
      error: '',
      editing: false,
      saving: false,
      draft: {},
      rules: {
        modelName: [{ required: true, message: '请输入模型名称', trigger: 'blur' }],
        modelPath: [
          { required: true, message: '请输入权重文件路径', trigger: 'blur' },
          { pattern: /^(\/|[A-Za-z]:[\\/])/, message: '请填写推理服务器上的绝对路径', trigger: 'blur' }
        ]
      }
    }
  },
  created() { this.load() },
  methods: {
    async load() {
      this.loading = true
      this.error = ''
      try {
        const page = await listModelPage(this.pageNum, this.pageSize)
        this.rows = page.records
        this.total = page.total
      } catch (error) {
        this.error = error.message
      } finally {
        this.loading = false
      }
    },
    edit(row) {
      this.draft = { modelName: '', modelPath: '', modelDescribe: '', ...row }
      this.editing = true
    },
    async save() {
      if (!await this.$refs.form.validate().catch(() => false)) return
      this.saving = true
      try {
        await saveModel(this.draft)
        this.$message.success(this.draft.id ? '修改已保存' : '模型已添加')
        this.editing = false
        this.load()
      } catch (error) {
        this.$message.error('没有保存：' + error.message)
      } finally {
        this.saving = false
      }
    },
    async remove(row) {
      try {
        await this.$confirm(`“${row.modelName}”将不再出现在分割选项里，服务器上的权重文件不受影响。`, '删除模型？', {
          confirmButtonText: '删除模型', cancelButtonText: '取消', confirmButtonClass: 'is-danger'
        })
      } catch (cancelled) {
        return
      }
      try {
        await deleteModel(row.id)
        this.$message.success('模型已删除')
        this.load()
      } catch (error) {
        this.$message.error('没有删除：' + error.message)
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.sheet { min-height: 120px; }
.models li {
  display: flex; justify-content: space-between; gap: 24px; padding: 18px 24px; & + li { border-top: 1px solid var(--line); }
  h2 { font-size: 16px; } p { max-width: 70ch; color: var(--ink-soft); }
  code { display: block; margin-top: 6px; color: var(--ink-soft); font-family: inherit; font-size: 13px; overflow-wrap: anywhere; }
}
.models__actions { flex: none; }
.models__hint { margin-top: 6px; color: var(--ink-soft); font-size: 13px; line-height: 1.6; }
</style>
