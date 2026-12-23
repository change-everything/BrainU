import { createRouter, createWebHistory } from 'vue-router'
import { getToken } from '@/util/auth'

const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/login', component: () => import('@/views/LoginPage.vue'), meta: { title: '登录' } },
        {
            path: '/',
            component: () => import('@/views/AppShell.vue'),
            redirect: '/cases',
            meta: { requiresAuth: true },
            children: [
                { path: '/cases', component: () => import('@/views/cases/CasesPage.vue'), meta: { title: '病例' } },
                { path: '/import', component: () => import('@/views/ImportPage.vue'), meta: { title: '导入影像' } },
                { path: '/models', component: () => import('@/views/ModelsPage.vue'), meta: { title: '模型' } },
                { path: '/doctors', component: () => import('@/views/DoctorsPage.vue'), meta: { title: '医生' } },
                { path: '/guide', component: () => import('@/views/GuidePage.vue'), meta: { title: '使用说明' } }
            ]
        },
        // 旧地址
        { path: '/newPatients', redirect: '/cases' },
        { path: '/workSpace', redirect: { path: '/cases', query: { tab: 'done' } } },
        { path: '/segment', redirect: '/import' },
        { path: '/modelManage', redirect: '/models' },
        { path: '/doctorManage', redirect: '/doctors' },
        { path: '/getStart', redirect: '/guide' },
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
