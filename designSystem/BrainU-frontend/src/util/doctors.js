import { computed, ref } from 'vue'
import { listDoctor } from '@/api/doctor'
import { getDoctorId } from '@/util/auth'

// 医生名单在几个页面都要用，读取一次后共用
export const doctors = ref([])
export const doctorId = ref(getDoctorId())
export const myName = computed(() => doctors.value.find(doctor => String(doctor.doctorId) === doctorId.value)?.doctorName || '')

let loading = null

export function loadDoctors() {
    doctorId.value = getDoctorId()
    if (!loading) {
        loading = listDoctor().then(list => { doctors.value = list || [] }).catch(() => { loading = null })
    }
    return loading
}
