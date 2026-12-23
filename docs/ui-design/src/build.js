const fs = require('fs'), path = require('path'), FE = '/Users/peiyp/project/BrainU/designSystem/BrainU-frontend/node_modules/'
const { compile } = require(FE + 'vue-template-compiler'), r = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), out = []
;['base.txt', 'pages.txt', 'board.txt'].forEach(f => r(f).split(/^=== /m).slice(1).forEach(b => {
  const nl = b.indexOf('\n'), name = b.slice(0, nl).trim(), [tpl, script] = b.slice(nl + 1).split(/^---$/m), c = compile(tpl.trim(), { whitespace: 'condense' })
  if (c.errors.length) { console.error(name, c.errors); process.exitCode = 1 }
  out.push(`Vue.component('${name}', Object.assign(${script.trim()}, { name: '${name}', render: function(){${c.render}}, staticRenderFns: [${c.staticRenderFns.map(x => `function(){${x}}`)}] }));`)
}))
const js = s => '<script>' + s.replace(/<\/script/g, '<\\/script') + '</script>\n', css = ['ui.css', 'pages.css', 'board.css'].map(r).join('\n').replace(/(\d\.\d)00\b/g, '$1')
const html = `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BrainU 界面设计</title>\n<style>\n${css}</style></head>\n<body><div id="root"></div>\n` +
  js(r('vue.runtime.min.js')) + js(r('../src/three.min.js')) + js(r('../src/images.js')) + js(r('../src/mesh.js')) + js(r('scene.js')) + js(r('engrave.js')) + js('Vue.config.productionTip = false;\n' + r('model.js') + out.join('\n') + `\nnew Vue({ el: '#root', render: h => h('root') })`) + '</body></html>'
fs.mkdirSync(path.dirname(process.argv[2]), { recursive: true }); fs.writeFileSync(process.argv[2], html); console.log(Math.round(html.length / 1024) + ' KB')
