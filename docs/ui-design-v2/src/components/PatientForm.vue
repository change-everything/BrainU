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
  name: value => blank(value) && '请填写姓名',
  age: value => !blank(value) && !(/^\d+$/.test(String(value).trim()) && Number(value) <= 130) && '0 到 130 的整数',
  phone: value => !blank(value) && !/^[\d\-+ ]{5,}$/.test(String(value).trim()) && '电话格式不对',
  idcard: value => !blank(value) && !/^\d{17}[\dXx]$/.test(String(value).trim()) && '应为 18 位'
}
function check(field) {
  errors[field] = RULES[field](patient.value[field]) || ''
  return !errors[field]
}
watch(patient, () => Object.keys(errors).filter(field => errors[field]).forEach(check), { deep: true })
defineExpose({
  validate() {
    if (Object.keys(RULES).map(check).every(Boolean)) return { ...patient.value, age: blank(patient.value.age) ? '' : Number(patient.value.age) }
    nextTick(() => root.value?.querySelector('[aria-invalid]')?.focus())
    return null
  }
})
</script>

<template>
  <div ref="root" class="form">
    <AppInput v-model="patient.name" class="w" label="姓名" required maxlength="50" :error="errors.name" @blur="check('name')" />
    <AppInput v-model="patient.age" label="年龄" inputmode="numeric" maxlength="3" :error="errors.age" @blur="check('age')" />
    <AppSelect v-model="patient.gender" label="性别" :options="GENDERS" />
    <AppInput v-model="patient.phone" class="w" label="电话" inputmode="tel" maxlength="20" :error="errors.phone" @blur="check('phone')" />
    <AppInput v-model="patient.idcard" class="w" label="身份证号" maxlength="18" :error="errors.idcard" @blur="check('idcard')" />
  </div>
</template>
