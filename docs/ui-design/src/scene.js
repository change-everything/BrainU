/* 设计稿用的 3D 场景。脑的外形是演示数据，切面贴的是仓库里的真实 Flair 影像 */
(function () {
  const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer }
  const cache = {}
  const geometry = name => {
    if (cache[name]) return cache[name]
    const m = window.BU_MESH[name], g = new THREE.BufferGeometry()
    const p = Float32Array.from(new Int16Array(bytes(m.p)), v => v / 100)
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(m.n)), 3, true))
    g.setAttribute('occ', new THREE.BufferAttribute(new Uint8Array(bytes(m.o)), 1, true))
    g.setIndex(new THREE.BufferAttribute(m.w ? new Uint32Array(bytes(m.i)) : new Uint16Array(bytes(m.i)), 1))
    return cache[name] = g
  }
  const rgb = hex => { const c = parseInt(hex.slice(1), 16); return new THREE.Vector3((c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255) }

  const VERT = `attribute float occ; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    uniform float lift; uniform float above;
    void main(){ vec3 q = position; vP = q; q.y += lift; vec4 p = modelViewMatrix * vec4(q,1.); vN = normalMatrix*normal; vV = -p.xyz; vO = occ; gl_Position = projectionMatrix*p; }`
  const SOLID = `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    uniform vec3 light, shade, rim; uniform float cut, above, alpha, gloss;
    void main(){
      if ((vP.y - cut) * above < 0.) discard;
      vec3 n = normalize(vN), v = normalize(vV);
      bool inside = dot(n, v) < -.05; if (inside) n = -n;
      float k = dot(n, normalize(vec3(-.35,.8,.55)))*.5+.5;
      float f = dot(n, normalize(vec3(.8,.1,.4)))*.5+.5;
      float t = clamp(k*.78 + f*.22, 0., 1.);
      t *= 1. - .78*vO;
      vec3 c = mix(shade, light, smoothstep(.12,.92,t));
      float r = pow(1.-max(dot(n,v),0.),2.5);
      c = mix(c, rim, r*.45);
      float s = pow(max(dot(n, normalize(normalize(vec3(-.35,.8,.55))+v)),0.), 60.)*gloss*(1.-vO);
      if (inside) c = shade*.92;
      gl_FragColor = vec4(c + s, alpha);
    }`
  const GLASS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    uniform vec3 light, shade, rim; uniform float cut, above, alpha, gloss;
    void main(){
      if ((vP.y - cut) * above < 0.) discard;
      vec3 n = normalize(vN), v = normalize(vV);
      float r = pow(1.-abs(dot(n,v)),1.6);
      float a = (r*.75 + vO*.30 + .05)*alpha;
      gl_FragColor = vec4(mix(light, shade, clamp(r+vO*.5,0.,1.)), a);
    }`
  const RINGS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    uniform vec3 light, shade, rim; uniform float cut, above, alpha, gloss;
    void main(){
      if ((vP.y - cut) * above < 0.) discard;
      float y = vP.y/4.; float w = fwidth(y);
      float d = abs(fract(y)-.5); float l = 1.-smoothstep(w*.6, w*1.6, .5-d);
      if (l < .02) discard;
      float r = 1.-abs(dot(normalize(vN),normalize(vV)));
      gl_FragColor = vec4(mix(light, shade, r), l*alpha*(.35+.65*r));
    }`
  const material = (frag, o) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, transparent: !!o.transparent, side: o.side || THREE.FrontSide, depthWrite: o.depthWrite !== false,
    extensions: { derivatives: true },
    uniforms: { light: { value: rgb(o.light) }, shade: { value: rgb(o.shade) }, rim: { value: rgb(o.rim || o.light) }, cut: { value: o.cut || 0 }, above: { value: o.above || -1 }, alpha: { value: o.alpha == null ? 1 : o.alpha }, gloss: { value: o.gloss || 0 }, lift: { value: 0 } }
  })

  const scaleAt = y => y >= 0 ? Math.sqrt(Math.max(.05, 1 - (y / 47) ** 2.25)) : Math.sqrt(Math.max(.05, 1 - Math.abs(y / 56) ** 2.8))
  const SHAPE = { edema: [204, 181, 31, 30], core: [200, 169, 23, 24], necrosis: [209, 191, 13, 15] }
  /* 切面：真实影像 + 分区 */
  function sliceTexture(o, state) {
    const c = document.createElement('canvas'); c.width = c.height = 1440
    const x = c.getContext('2d'), P = window.BU.paths.axial, tex = new THREE.CanvasTexture(c)
    tex.anisotropy = 8
    const images = {}
    const draw = () => {
      const im = images[state.modal]
      if (!im) { const i = new Image(); i.onload = () => { images[state.modal] = i; draw(); state.render() }; i.src = window.BU.img[state.modal]; return }
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, 1440, 1440); x.setTransform(3, 0, 0, 3, 0, 0)
      x.save(); x.clip(new Path2D(P.brain)); x.filter = o.filter || 'none'; x.drawImage(im, 0, 0, 480, 480); x.filter = 'none'
      for (const k of ['edema', 'core', 'necrosis']) {
        if (!state.show[k]) continue
        const [ix, iy, up, dn] = SHAPE[k], y = state.cut, q = Math.max(0, 1 - Math.pow(Math.abs(y) / (y > 0 ? up : dn), 2.2)) / scaleAt(y)
        if (q <= .04) continue
        const bx = 235, by = 244, s0 = scaleAt(y), px = bx + (ix - bx) / s0, py = by + (iy - by) / s0
        const p = new Path2D(); p.addPath(new Path2D(P[k]), new DOMMatrix([q, 0, 0, q, px - ix * q, py - iy * q])); x.globalAlpha = o.fill == null ? .3 : o.fill; x.fillStyle = o.colors[k]; x.fill(p, 'evenodd')
        x.globalAlpha = 1; x.strokeStyle = o.colors[k]; x.lineWidth = 1.6; x.lineJoin = 'round'; x.stroke(p)
      }
      x.restore(); tex.needsUpdate = true
    }
    return { tex, draw }
  }

  window.BU_GEO = geometry; window.BU_RGB = rgb
  window.createBrain = function (el, o) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearAlpha(0); el.appendChild(renderer.domElement)
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none'
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(o.fov || 22, 1, 10, 4000), group = new THREE.Group(); scene.add(group)
    const state = { yaw: o.yaw || 0, pitch: o.pitch || 0, distance: o.distance || 560, cut: o.cut == null ? 0 : o.cut, modal: 'flair', show: { edema: true, core: true, necrosis: true }, render }
    const parts = {}
    const add = (name, geo, mat, order) => { const m = new THREE.Mesh(geometry(geo), mat); m.renderOrder = order; group.add(m); return parts[name] = m }
    if (o.lower) add('lower', 'brain', material(o.lower.rings ? RINGS : SOLID, { ...o.lower, above: -1, side: THREE.DoubleSide }), 1)
    if (o.upper) {
      const depth = add('upperDepth', 'brain', material(SOLID, { light: '#ffffff', shade: '#ffffff', above: 1, transparent: true }), 20); depth.material.colorWrite = false
      add('upper', 'brain', material(o.upper.rings ? RINGS : GLASS, { ...o.upper, above: 1, transparent: true, depthWrite: false }), 21)
    }
    if (o.tumor) for (const k of ['necrosis', 'core', 'edema']) {
      const t = o.tumor[k]; if (!t) continue
      add(k, k, material(t.glass ? GLASS : SOLID, { ...t, above: o.tumor.whole ? 1 : 1, transparent: t.alpha < 1 || t.glass, depthWrite: !(t.alpha < 1 || t.glass) }), { necrosis: 5, core: 6, edema: 7 }[k])
      if (o.tumor.whole) parts[k].material.uniforms.cut.value = -999
    }
    let slice
    if (o.slice) {
      slice = sliceTexture(o.slice, state)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshBasicMaterial({ map: slice.tex, transparent: true, side: THREE.DoubleSide, toneMapped: false, alphaTest: .02 }))
      m.rotation.x = Math.PI / 2; m.renderOrder = 3; group.add(m); parts.slice = m
    }
    const CENTER = { x: -2.5, z: -2 }
    function place() {
      const y = state.glass ? -999 : state.cut
      for (const k of ['lower', 'upper', 'upperDepth']) if (parts[k]) parts[k].material.uniforms.cut.value = y
      if (!(o.tumor && o.tumor.whole)) for (const k of ['necrosis', 'core', 'edema']) if (parts[k]) parts[k].material.uniforms.cut.value = y
      for (const k of ['necrosis', 'core', 'edema']) if (parts[k]) parts[k].visible = state.show[k]
      if (parts.lower) parts.lower.visible = !state.glass
      if (parts.slice) parts.slice.visible = !state.glass
      if (parts.upper && state.ghost != null) parts.upper.material.uniforms.alpha.value = state.ghost
      if (parts.slice && !state.glass) {
        const s = scaleAt(y)
        parts.slice.scale.set(s, s, 1); parts.slice.position.set(CENTER.x * (1 - s), y + .15, CENTER.z * (1 - s))
      }
    }
    let frame
    function render() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0; place()
        const { yaw, pitch, distance } = state, c = o.center || [0, 0, 0]
        camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance + c[0], Math.sin(pitch) * distance + c[1], Math.cos(yaw) * Math.cos(pitch) * distance + c[2])
        camera.lookAt(c[0], c[1], c[2]); renderer.render(scene, camera); if (o.onRender) o.onRender(api)
      })
    }
    const size = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; if (o.shift) camera.setViewOffset(w, h, o.shift[0] * w, o.shift[1] * h, w, h); camera.updateProjectionMatrix(); render() }
    const watch = new ResizeObserver(size); watch.observe(el)
    let last
    const d = renderer.domElement
    d.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; d.setPointerCapture(e.pointerId); d.style.cursor = 'grabbing' })
    d.addEventListener('pointermove', e => { if (!last) return; state.yaw -= (e.clientX - last[0]) * .007; state.pitch = Math.max(-.6, Math.min(1.5, state.pitch + (e.clientY - last[1]) * .006)); last = [e.clientX, e.clientY]; render() })
    d.addEventListener('pointerup', () => { last = null; d.style.cursor = 'grab' })
    d.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); state.distance = Math.max(300, Math.min(1100, state.distance * (1 + e.deltaY * .001))); render() }, { passive: false })
    const api = {
      state, render, dispose() { watch.disconnect(); cancelAnimationFrame(frame); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove() },
      set(change) { Object.assign(state, change); if (slice && ('modal' in change || 'show' in change || 'cut' in change)) slice.draw(); render() },
      project(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * el.clientWidth, (1 - v.y) / 2 * el.clientHeight] }
    }
    if (slice) slice.draw()
    size()
    return api
  }
})()
