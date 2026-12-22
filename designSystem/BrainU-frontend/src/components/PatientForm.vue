<template>
  <el-form ref="form" class="patient-form" :class="{ 'patient-form--wide': wide }" :model="value" :rules="rules" label-position="top" @submit.native.prevent>
    <el-form-item label="姓名" prop="patientName" class="is-name"><el-input v-model.trim="value.patientName" maxlength="50" /></el-form-item>
    <el-form-item label="年龄" prop="patientAge"><el-input v-model.number="value.patientAge" inputmode="numeric" /></el-form-item>
    <el-form-item label="性别" prop="patientGender">
      <el-select v-model="value.patientGender" placeholder="请选择">
        <el-option label="女" :value="0" />
        <el-option label="男" :value="1" />
      </el-select>
    </el-form-item>
    <el-form-item label="电话" prop="patientPhone" class="is-full"><el-input v-model.trim="value.patientPhone" inputmode="tel" maxlength="20" /></el-form-item>
    <el-form-item label="身份证号" prop="patientIdcard" class="is-full"><el-input v-model.trim="value.patientIdcard" maxlength="18" /></el-form-item>
  </el-form>
</template>

<script>
const optional = (test, message) => ({
  validator: (rule, value, done) => done(value === undefined || value === null || value === '' || test(value) ? undefined : new Error(message)),
  trigger: 'blur'
})

export default {
  name: 'PatientForm',
  props: {
    value: { type: Object, required: true },
    wide: { type: Boolean, default: false } // 页面里横向铺开，弹窗里用两列
  },
  data() {
    return {
      rules: {
        patientName: [{ required: true, message: '请输入患者姓名', trigger: 'blur' }],
        patientAge: [optional(v => Number.isInteger(v) && v >= 0 && v <= 130, '年龄应为 0 到 130 的整数')],
        patientPhone: [optional(v => /^[\d\-+ ]{5,20}$/.test(v), '电话只能包含数字、空格、+ 和 -')],
        patientIdcard: [optional(v => /^\d{17}[\dXx]$/.test(v), '身份证号应为 18 位')]
      }
    }
  },
  methods: {
    validate() { return this.$refs.form.validate().catch(() => false) },
    clear() { this.$refs.form.clearValidate() }
  }
}
</script>

<style lang="scss" scoped>
.patient-form {
  display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px;
  .el-form-item { margin-bottom: 20px; }
  .el-select { width: 100%; }
  .is-name, .is-full { grid-column: 1 / -1; }
}
@media (min-width: 721px) {
  .patient-form--wide { grid-template-columns: repeat(4, 1fr); .is-name, .is-full { grid-column: span 2; } }
}
</style>
