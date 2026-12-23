/* 演示数据。姓名沿用 mock/index.js，都是编造的 */
var ICONS = {
  cases: '<rect x="3.5" y="3.500" width="17" height="17" rx="4"/><path d="M8 9v6M12 7v10M16 10v4"/>', upload: '<path d="M12 15.500V4.500M7.500 9 12 4.500 16.500 9M4.500 15v2.500a2.500 2.500 0 0 0 2.500 2.500h10a2.500 2.500 0 0 0 2.500-2.500V15"/>',
  model: '<path d="M4 5v7a8 8 0 0 0 16 0V5M4 9h5M15 9h5M9 5v4M15 5v4"/>', doctor: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.7-4 3.700-6.200 7.500-6.200s6.800 2.200 7.500 6.200"/>',
  guide: '<path d="M12 6.500C10.500 5 8 4.500 4 4.500v13.500c4 0 6.500.5 8 2 1.500-1.500 4-2 8-2V4.500c-4 0-6.500.5-8 2ZM12 6.500V20"/>', bell: '<path d="M6 10a6 6 0 1 1 12 0c0 4.800 2 6.500 2 6.500H4S6 14.800 6 10ZM10 20a2.300 2.300 0 0 0 4 0"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>', down: '<path d="m6.500 9.500 5.500 5.500 5.500-5.500"/>', left: '<path d="M14.500 6 8.500 12l6 6"/>', right: '<path d="m9.500 6 6 6-6 6"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  download: '<path d="M12 4.500v11M7.500 11l4.500 4.500 4.500-4.500M4.500 19.500h15"/>', full: '<path d="M9 4H6a2 2 0 0 0-2 2v3M15 4h3a2 2 0 0 1 2 2v3M9 20H6a2 2 0 0 1-2-2v-3M15 20h3a2 2 0 0 0 2-2v-3"/>', more: '<path d="M5.500 12h.01M12 12h.01M18.500 12h.01" stroke-width="2.600"/>',
  edit: '<path d="M4.500 19.500 5.500 15 15.500 5a2 2 0 0 1 2.900 0l.6.6a2 2 0 0 1 0 2.900L9 18.500Z"/>', trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.500 11v5M13.500 11v5"/>', folder: '<path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>', warn: '<path d="M12 4 21 19.500H3ZM12 10v4.500M12 17v.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.800v2M12 19.200v2M2.800 12h2M19.200 12h2M5.500 5.500l1.400 1.400M17.100 17.100l1.400 1.400M18.500 5.500l-1.400 1.400M6.900 17.100l-1.400 1.400"/>', moon: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500Z"/>', out: '<path d="M14 4.500H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7M10.500 12h10M17 8.500l3.500 3.500-3.500 3.500"/>', panel: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', reset: '<path d="M4.500 12a7.500 7.500 0 1 0 2.500-5.600M4.500 4.500v4h4"/>', eyeoff: '<path d="M3.500 4.500l17 15M9.600 6c.8-.3 1.600-.5 2.400-.5 6 0 9.500 6.500 9.500 6.500s-.9 1.700-2.600 3.300M6.200 7.600C3.800 9.300 2.500 12 2.500 12S6 18.500 12 18.500c1.600 0 3-.4 4.200-1.100M10.200 10a2.800 2.800 0 0 0 3.800 3.900"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="2.800"/>'
}
var REGIONS = [{ k: 'edema', name: '水肿', c: 'var(--ede)' }, { k: 'core', name: '增强和非增强肿瘤', c: 'var(--core)' }, { k: 'necrosis', name: '坏死', c: 'var(--nec)' }]
var MODELS = [{ id: '1', name: 'U-Net模型', path: '/opt/brainu/models/unet.pth', about: '四个模态作为四个通道一起输入的基础 U-Net。' }, { id: '2', name: 'Multi-modal U-Net模型', path: '/opt/brainu/models/best_epoch.pth', about: '四个模态各自编码、逐层交叉连接。' }]
var DOCTORS = [['周明远', 100001, '影像科', '138 0000 0001', 'zhou@example.com', 1], ['林知夏', 100002, '影像科', '138 0000 0002', 'lin@example.com', 1], ['陈立', 100003, '神经外科', '138 0000 0003', 'chen@example.com', 0]].map(([name, id, office, phone, mail, on]) => ({ name, id, office, phone, mail, on }))
var HEIGHT = { edema: [31, 30], core: [23, 24], necrosis: [13, 15] }
var maskOf = img => img.startsWith('p') ? img.slice(0, 2) : ['sag', 'cor'].includes(img) ? img : 'axial'
var falloff = (y, [up, dn], k) => Math.max(0, 1 - Math.pow(Math.abs(y) / ((y > 0 ? up : dn) * k), 2.2))
var brainAt = y => y >= 0 ? 1 - Math.pow(y / 47, 2.25) : 1 - Math.pow(Math.abs(y) / 56, 2.8)
/* 每层面积。真实数据由后端数每层的体素得到 */
function layersOf(c, plane) {
  const n = plane === 'ax' ? 155 : 240, mid = plane === 'ax' ? c.mid : plane === 'sag' ? 100 : 90, wide = plane === 'ax' ? 1 : 1.15, out = {}
  REGIONS.forEach(({ k }, r) => {
    const total = c.vol[r] && c.vol.slice(r).reduce((a, b) => a + b, 0)
    const raw = Array.from({ length: n }, (_, i) => { const f = falloff(i + 1 - mid, HEIGHT[k], c.size * wide); return f * f * (1 + .1 * Math.sin(i * .53 + c.id * 2 + r) + .07 * Math.sin(i * 1.31 + c.id + r)) })
    const sum = raw.reduce((a, b) => a + b, 0) || 1; out[k] = raw.map(v => v / sum * (total || 0))
  })
  out.n = n; out.brain = Array.from({ length: n }, (_, i) => plane === 'ax' ? brainAt(i + 1 - 96) > .04 : i > 42 && i < 205); return out
}
function makeCase([name, sex, age, day, doctor, img, flip, vol, mid], id) {
  const c = { id, no: String(1870000000000004000n + BigInt(id) * 1000n), name, sex, age, phone: '139 0000 ' + (1004 + id), card: '110101' + (2025 - age) + '0101' + (1004 + id), created: '2026-12-' + String(day - 1).padStart(2, '0') + ' 15:54', updated: '2026-12-' + String(day).padStart(2, '0') + ' 18:18', doctor, img, flip, vol, mid, size: 1, done: !!vol }
  if (vol) { c.size = Math.cbrt((vol[0] + vol[1] + vol[2]) / 140.3); c.layers = { ax: layersOf(c, 'ax'), sag: layersOf(c, 'sag'), cor: layersOf(c, 'cor') } }
  return c
}
var DONE = [['苏婉清', '女', 52, 19, '林知夏', 'flair', 0, [86, 47.4, 6.9], 96], ['韩冬', '男', 41, 19, '陈立', 'p0flair', 0, [31.2, 14.8, 0], 88], ['叶文静', '女', 66, 18, '周明远', 'p1flair', 0, [58.6, 9.7, 0], 104], ['邵振华', '男', 59, 17, '林知夏', 'p1t2', 1, [71.4, 12.3, 0], 101], ['梁思远', '男', 29, 17, '陈立', 'p0t2', 1, [24.5, 11.6, 0], 84], ['冯玉兰', '女', 71, 16, '周明远', 't2', 1, [79.8, 40.1, 9.4], 93], ['曹磊', '男', 44, 16, '林知夏', 'p0t1c', 0, [18.3, 8.9, 0], 90], ['秦雪', '女', 38, 15, '陈立', 'p1t1c', 0, [44, 7.2, 0], 107], ['段海涛', '男', 55, 14, '周明远', 't1c', 0, [68.2, 38.8, 5.1], 98], ['孟晓彤', '女', 33, 14, '林知夏', 'p0flair', 1, [27.7, 13, 0], 86], ['潘卫东', '男', 62, 13, '陈立', 'p1flair', 1, [63.9, 10.4, 0], 103], ['姚丽华', '女', 49, 12, '周明远', 't1', 1, [81.5, 43.6, 7.7], 95]]
var TODO = [['沈佳宁', '女', 47, 21], ['罗建国', '男', 63, 20], ['唐雨欣', '女', 35, 20], ['何志强', '男', 58, 19]]
var FILES = [['Flair', 'flair'], ['T1', 't1'], ['T1c', 't1c'], ['T2', 't2'], ['标注 OT', 'ot']].map(([name, k]) => ({ name, k, hint: k === 'ot' ? '可选，文件名包含 OT.' : '文件名包含 ' + name, file: k === 'ot' ? 'Case014_OT.mha' : 'Case014_' + name + '.mha' }))

function createStore(screen, frozen) {
  const s = Vue.observable({
    screen, frozen, page: 'cases', theme: 'light', tab: 'done', sel: 0, open: false, layer: 96, x: 100, y: 90, view: 'slice', show: { edema: true, core: true, necrosis: true }, outline: true,
    done: DONE.map(makeCase), todo: TODO.map((t, i) => makeCase(t, 100 + i)), models: MODELS.slice(), model: '2', query: '', doctor: '', job: null, failed: null, viewer: false, main: 'ax', bright: 110, contrast: 105, brain: 45, cut: true, panel: false,
    files: false, upload: 0, draft: { name: '', age: '', sex: '', phone: '', card: '' }, tried: false, dialog: null, pop: '', toasts: [], login: false
  })
  const init = {
    login() { s.login = true }, 'login-error'() { s.login = true }, 'm-login'() { s.login = true }, 'dark-login'() { s.login = true; s.theme = 'dark' }, done() {}, 'case-3d'() { s.view = '3d'; s.layer = 102 }, todo() { s.tab = 'todo'; s.sel = 100 }, running() { s.tab = 'todo'; s.sel = 100; s.job = { id: 100, name: '沈佳宁', layer: 87, sec: 41 } },
    failed() { s.tab = 'todo'; s.sel = 101; s.failed = { id: 101, text: 'T1c 文件读不出来，可能已损坏' } }, empty() { s.query = '王'; }, notice() { s.pop = 'notice' }, edit() { s.dialog = { type: 'patient' } }, remove() { s.dialog = { type: 'remove' } },
    viewer() { s.viewer = true }, 'viewer-3d'() { s.viewer = true; s.main = 'vol'; s.layer = 100 }, import() { s.page = 'import' }, 'import-ready'() { s.page = 'import'; s.files = true; Object.assign(s.draft, { name: '贺明', age: 57, sex: '男', phone: '139 0000 1020' }) },
    models() { s.page = 'models' }, 'model-add'() { s.page = 'models'; s.dialog = { type: 'model', draft: { name: '', path: '', about: '' } } }, doctors() { s.page = 'doctors' }, guide() { s.page = 'guide' },
    dark() { s.theme = 'dark' }, 'dark-import'() { s.theme = 'dark'; init['import-ready']() }, 'dark-models'() { s.theme = 'dark'; s.page = 'models' }, 'm-list'() {}, 'm-detail'() { s.open = true }, 'm-viewer'() { s.viewer = true }, 'm-import'() { init['import-ready']() }
  }
  ;(init[screen] || init.done)()
  const act = {
    toast(text, bad) { const t = { id: Math.random(), text, bad }; s.toasts.push(t); setTimeout(() => { s.toasts = s.toasts.filter(x => x !== t && x.id !== t.id) }, 2800) },
    pick(id) { s.sel = id; s.open = true; const c = act.current(); if (c && c.done) s.layer = c.mid }, list() { return (s.tab === 'done' ? s.done : s.todo).filter(c => c.name.includes(s.query.trim()) && (s.tab === 'todo' || !s.doctor || c.doctor === s.doctor)) },
    current() { const l = act.list(); return l.find(c => c.id === s.sel) || l[0] || null }, tab(t) { s.tab = t; s.query = ''; s.doctor = ''; const l = act.list(); if (l[0]) { s.sel = l[0].id; if (l[0].done) s.layer = l[0].mid } },
    go(p) { s.page = p; s.pop = ''; s.open = false }, move(l) { s.layer = Math.max(1, Math.min(155, Math.round(l))) },
    start() {
      const c = act.current(); s.failed = null; s.job = { id: c.id, name: c.name, layer: 0, sec: 0 }; const t0 = Date.now()
      const timer = setInterval(() => {
        s.job.sec = Math.floor((Date.now() - t0) / 1000) + 1; s.job.layer = Math.min(155, s.job.layer + 1)
        if (c.name === '罗建国' && s.job.layer > 38) { clearInterval(timer); s.job = null; s.failed = { id: c.id, text: 'T1c 文件读不出来，可能已损坏' }; act.toast(c.name + '的影像分割没有完成', true); return }
        if (s.job.layer < 155) return
        clearInterval(timer); const follow = s.page === 'cases' && s.tab === 'todo' && (act.current() || {}).id === c.id; s.job = null; s.todo = s.todo.filter(x => x.id !== c.id)
        const made = makeCase([c.name, c.sex, c.age, 22, '周明远', 'flair', 1, [52.6, 28.3, 4.2], 94], c.id); made.phone = c.phone; made.card = c.card; s.done.unshift(made); act.toast(c.name + '的影像已分割完成'); if (follow) { act.tab('done'); act.pick(c.id) }
      }, 55)
    },
    submit() {
      s.tried = true; if (!s.draft.name.trim()) return; s.upload = 1
      const timer = setInterval(() => { s.upload = Math.min(100, s.upload + 4); if (s.upload < 100) return; clearInterval(timer); const d = s.draft, id = Date.now(); s.todo.unshift(makeCase([d.name, d.sex, d.age, 22], id)); s.files = false; s.upload = 0; s.tried = false; s.draft = { name: '', age: '', sex: '', phone: '', card: '' }; act.go('cases'); act.tab('todo'); act.pick(id); act.toast('病例已导入') }, 60)
    }
  }
  return { s, act }
}
