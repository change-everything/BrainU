import { createRouter, createWebHashHistory } from 'vue-router'
import AppShell from '@/views/AppShell.vue'
import CasesPage from '@/views/cases/CasesPage.vue'
import DoctorsPage from '@/views/DoctorsPage.vue'
import ImportPage from '@/views/ImportPage.vue'
import LoginPage from '@/views/LoginPage.vue'
import ViewerPage from '@/views/viewer/ViewerPage.vue'

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: '/login', component: LoginPage, meta: { title: '登录' } },
        { path: '/cases/:id', component: ViewerPage, props: true, meta: { title: '阅片' } },
        {
            path: '/', component: AppShell, redirect: '/cases', children: [
                { path: '/cases', component: CasesPage, meta: { title: '病例' } },
                { path: '/import', component: ImportPage, meta: { title: '导入影像' } },
                { path: '/doctors', component: DoctorsPage, meta: { title: '医生' } }
            ]
        },
        { path: '/:rest(.*)*', redirect: '/cases' }
    ]
})
router.beforeEach(to => { document.title = (to.meta.title ? to.meta.title + ' - ' : '') + 'BrainU' })
export default router
