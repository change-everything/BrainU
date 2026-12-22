import Vue from 'vue'
import VueRouter from 'vue-router'
import { getToken } from '@/util/auth'

Vue.use(VueRouter)

const Index = () => import(/* webpackChunkName: "layout" */ '../views/index')
const Login = () => import(/* webpackChunkName: "auth" */ '../views/login')
const Cases = () => import(/* webpackChunkName: "cases" */ '../views/cases/index')
const ImportCase = () => import(/* webpackChunkName: "import" */ '../views/import/index')
const Models = () => import(/* webpackChunkName: "management" */ '../views/model/index')
const Doctors = () => import(/* webpackChunkName: "management" */ '../views/doctor/index')
const Guide = () => import(/* webpackChunkName: "guide" */ '../views/guide/index')

const router = new VueRouter({
    mode: 'history',
    scrollBehavior: () => ({ y: 0 }),
    routes: [
        { path: '/login', component: Login, meta: { title: '登录' } },
        {
            path: '/',
            component: Index,
            redirect: '/cases',
            meta: { requiresAuth: true },
            children: [
                { path: '/cases', component: Cases, meta: { title: '病例' } },
                { path: '/import', component: ImportCase, meta: { title: '导入影像' } },
                { path: '/models', component: Models, meta: { title: '模型' } },
                { path: '/doctors', component: Doctors, meta: { title: '医生' } },
                { path: '/guide', component: Guide, meta: { title: '使用说明' } }
            ]
        },
        // 旧地址
        { path: '/newPatients', redirect: '/cases' },
        { path: '/workSpace', redirect: { path: '/cases', query: { tab: 'done' } } },
        { path: '/segment', redirect: '/import' },
        { path: '/modelManage', redirect: '/models' },
        { path: '/doctorManage', redirect: '/doctors' },
        { path: '/getStart', redirect: '/guide' },
        { path: '*', redirect: '/cases' }
    ]
})

router.beforeEach((to, from, next) => {
    document.title = to.meta.title ? to.meta.title + ' - BrainU' : 'BrainU'
    if (!to.matched.some(record => record.meta.requiresAuth) || getToken()) {
        next()
        return
    }
    next({ path: '/login', query: { redirect: to.fullPath } })
})

export default router
