<script setup>
import { nextTick, reactive, ref, watch } from 'vue'
import AppInput from './ui/AppInput.vue'
import AppSelect from './ui/AppSelect.vue'

const patient = defineModel({ type: Object, required: true })
const errors = reactive({})
const root = ref(null)
const GENDERS = [{ value: 0, label: '女' }, { value: 1, label: '男' }]

const blank = value => value === undefined || value === null || String(value).trim() === ''
const RULES = {
  patientName: value => blank(value) && '请填写姓名',
  patientAge: value => !blank(value) && !(/^\d+$/.test(String(value).trim()) && Number(value) <= 130) && '0 到 130 的整数',
  patientPhone: value => {
    if (blank(value)) return ''
    if (/[^\d\-+ ]/.test(value.trim())) return '电话格式不对'
    return value.replace(/\D/g, '').length < 5 && '电话至少 5 位数字'
  },
  patientIdcard: value => !blank(value) && !/^\d{17}[\dXx]$/.test(value.trim()) && '应为 18 位'
}

function check(field) {
  errors[field] = RULES[field](patient.value[field]) || ''
  return !errors[field]
}

// 已经改对的，或者从影像里填进来的，不再显示原来的错误
watch(patient, () => Object.keys(errors).filter(field => errors[field]).forEach(check), { deep: true })

defineExpose({
  // 全部通过时返回整理好的内容，否则返回 null
  validate() {
    const passed = Object.keys(RULES).map(check).every(Boolean)
    if (!passed) {
      nextTick(() => root.value?.querySelector('[aria-invalid]')?.focus())
      return null
    }
    const { patientName, patientAge, patientPhone, patientIdcard, ...rest } = patient.value
    const text = value => (value === undefined || value === null ? value : String(value).trim())
    return { ...rest, patientName: text(patientName), patientAge: blank(patientAge) ? '' : Number(patientAge), patientPhone: text(patientPhone), patientIdcard: text(patientIdcard) }
  }
})
</script>

<template>
  <div ref="root" class="form">
    <AppInput v-model="patient.patientName" class="w" label="姓名" required maxlength="50" :error="errors.patientName" @blur="check('patientName')" />
    <AppInput v-model="patient.patientAge" label="年龄" inputmode="numeric" maxlength="3" :error="errors.patientAge" @blur="check('patientAge')" />
    <AppSelect v-model="patient.patientGender" label="性别" :options="GENDERS" />
    <AppInput v-model="patient.patientPhone" class="w" label="电话" inputmode="tel" maxlength="20" :error="errors.patientPhone" @blur="check('patientPhone')" />
    <AppInput v-model="patient.patientIdcard" class="w" label="身份证号" maxlength="18" :error="errors.patientIdcard" @blur="check('patientIdcard')" />
  </div>
</template>
