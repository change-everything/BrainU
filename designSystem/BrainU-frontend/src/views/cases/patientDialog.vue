<template>
  <el-dialog title="修改患者信息" :visible="visible" width="480px" @update:visible="$emit('update:visible', $event)" @open="reset">
    <patient-form ref="form" :value="draft" />
    <template #footer>
      <el-button @click="$emit('update:visible', false)">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存修改</el-button>
    </template>
  </el-dialog>
</template>

<script>
import { savePatient } from '@/api/patient'
import PatientForm from '@/components/PatientForm'

export default {
  name: 'PatientDialog',
  components: { PatientForm },
  props: { visible: Boolean, patient: { type: Object, default: () => ({}) } },
  data() { return { draft: {}, saving: false } },
  methods: {
    reset() {
      this.draft = { ...this.patient }
      this.$nextTick(() => this.$refs.form.clear())
    },
    async save() {
      if (!await this.$refs.form.validate()) return
      this.saving = true
      try {
        await savePatient(this.draft)
        this.$message.success('修改已保存')
        this.$emit('update:visible', false)
        this.$emit('saved')
      } catch (error) {
        this.$message.error('没有保存：' + error.message)
      } finally {
        this.saving = false
      }
    }
  }
}
</script>
