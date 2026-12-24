import { createRouter, createWebHistory } from 'vue-router'
import { getToken } from '@/util/auth'

// 旧版的地址：/cases?tab=done&id=病例号
const oldCase = ({ query }) => (query.tab === 'done' && query.id ? `/cases/${query.id}` : true)

const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/login', component: () => import('@/views/LoginPage.vue'), meta: { title: '登录' } },
        { path: '/cases/:id', component: () => import('@/views/viewer/ViewerPage.vue'), props: true, meta: { title: '阅片', requiresAuth: true } },
        {
            path: '/',
            component: () => import('@/views/AppShell.vue'),
            redirect: '/cases',
            meta: { requiresAuth: true },
            children: [
                { path: '/cases', component: () => import('@/views/cases/CasesPage.vue'), beforeEnter: oldCase, meta: { title: '病例' } },
                { path: '/import', component: () => import('@/views/ImportPage.vue'), meta: { title: '导入影像' } },
                { path: '/doctors', component: () => import('@/views/DoctorsPage.vue'), meta: { title: '医生' } }
            ]
        },
        // 旧地址
        { path: '/newPatients', redirect: { path: '/cases', query: { tab: 'pending' } } },
        { path: '/workSpace', redirect: '/cases' },
        { path: '/segment', redirect: '/import' },
        { path: '/doctorManage', redirect: '/doctors' },
        { path: '/:rest(.*)*', redirect: '/cases' }
    ]
})

router.beforeEach(to => {
    document.title = to.meta.title ? to.meta.title + ' - BrainU' : 'BrainU'
    if (to.matched.some(record => record.meta.requiresAuth) && !getToken()) return { path: '/login', query: { redirect: to.fullPath } }
})

// 发布新版本后，旧页面里的分块文件已经不存在，重新打开目标页面即可
router.onError((error, to) => {
    if (/dynamically imported module|Importing a module script failed/i.test(error.message)) window.location.assign(to.fullPath)
})

export default router
