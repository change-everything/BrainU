<script setup>
import { computed, ref, watch } from 'vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import PatientForm from '@/components/PatientForm.vue'
import { toast } from '@/util/feedback'

const props = defineProps({ patient: { type: Object, default: null } })
const emit = defineEmits(['close'])
const open = computed({ get: () => Boolean(props.patient), set: value => value || emit('close') })
const draft = ref({})
const form = ref(null)
watch(() => props.patient, value => { if (value) draft.value = { name: value.name, age: value.age, gender: value.gender, phone: value.phone, idcard: value.idcard } })
function save() {
  const values = form.value.validate()
  if (!values) return
  Object.assign(props.patient, values)
  toast('已保存')
  emit('close')
}
</script>

<template>
  <AppDialog v-model:open="open" title="患者信息" action="保存" @submit="save"><PatientForm ref="form" v-model="draft" /></AppDialog>
</template>
