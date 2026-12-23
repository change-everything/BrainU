/* 登录页的等高线大脑：每条线是一层扫描，线的粗细表示明暗。只在有变化时渲染 */
(function () {
  const VERT = `attribute float occ; varying vec3 vN; varying vec3 vP; varying vec3 vV; varying float vO;
    void main(){ vP = position; vO = occ; vN = normalMatrix*normal; vec4 p = modelViewMatrix*vec4(position,1.); vV = -p.xyz; gl_Position = projectionMatrix*p; }`
  const FRAG = `varying vec3 vN; varying vec3 vP; varying vec3 vV; varying float vO;
    uniform vec3 ink, paper, tip; uniform float gap, scan, thin, thick, invert, veil, dpr, fade;
    void main(){
      vec3 n = normalize(vN), e = normalize(vV);
      float lit = clamp(dot(n, normalize(vec3(-.45,.75,.6)))*.5+.5, 0., 1.);
      float dark = clamp((1.-lit)*.95 + vO*.62 - .10, 0., 1.);
      float tone = mix(dark, 1.-dark, invert); tone = tone*tone*(3.-2.*tone); tone = mix(tone, tone*tone, invert);
      float v = vP.y/gap, f = max(fwidth(v), 1e-4), near = .5-abs(fract(v)-.5);
      float half_ = mix(thin, thick, tone)*dpr*.5;
      half_ = min(half_, .36/f);
      float line = 1.-smoothstep(half_-.55, half_+.55, near/f);
      line *= min(1., half_*2.);
      line = mix(line, min(.9, 2.*half_*f), smoothstep(.22,.42,f));
      float below = smoothstep(0., gap*1.5, scan-vP.y);
      float lead = below*(1.-smoothstep(0., gap*9., scan-vP.y));
      line *= below*fade;
      vec3 c = mix(ink, tip, lead);
      float a = max(line, veil*below*fade);
      gl_FragColor = vec4(mix(paper, c, veil > 0. ? line/max(a,.001) : 1.)*a, a);
    }`
  const MASS = `varying vec3 vN; varying vec3 vP; varying vec3 vV; varying float vO; uniform vec3 hi, lo; uniform float scan, soft, gap;
    void main(){ if (vP.y > scan) discard; vec3 n = normalize(vN), e = normalize(vV);
      float k = clamp(dot(n, normalize(vec3(-.45,.75,.6)))*.5+.5 - vO*.35, 0., 1.), r = pow(1.-max(dot(n,e),0.), 2.);
      vec3 c = mix(lo, hi, smoothstep(.1,.95,k)); float a = soft > 0. ? soft*(.25+r*.9) : 1.; gl_FragColor = vec4(c*a, a); }`
  window.createEngraving = function (el, o) {
    const T = THREE, renderer = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
    const ratio = Math.min(devicePixelRatio || 1, 2)
    renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setPixelRatio(ratio); renderer.setClearAlpha(0); renderer.autoClear = false
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; el.appendChild(renderer.domElement)
    const camera = new T.PerspectiveCamera(20, 1, 10, 6000), brain = new T.Scene(), inner = new T.Scene(), all = []
    const mat = (c, x) => { const m = new T.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: FRAG, extensions: { derivatives: true }, uniforms: { ink: { value: null }, paper: { value: null }, tip: { value: null }, gap: { value: o.gap || .84 }, scan: { value: 999 }, thin: { value: .5 }, thick: { value: 2.2 }, invert: { value: 0 }, veil: { value: 0 }, dpr: { value: ratio }, fade: { value: 1 } } }, x)); m.key = c; all.push(m); return m }
    const over = { transparent: true, premultipliedAlpha: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }
    /* 肿瘤只写模板：线穿过水肿和肿瘤的轮廓时换成另一种墨色 */
    const st_ = (ref, func) => ({ stencilWrite: true, stencilRef: ref, stencilFunc: func, stencilZPass: T.KeepStencilOp })
    ;['edema', 'core'].forEach((k, i) => { const m = mat('mask', { colorWrite: false, depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: i + 1, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp }), x = new T.Mesh(BU_GEO(k), m); x.renderOrder = i; inner.add(x) })
    const pre = new T.Mesh(BU_GEO('brain'), mat('ink', { colorWrite: false })); pre.renderOrder = 0; brain.add(pre)
    ;['ink', 'edema', 'core'].forEach((k, i) => { const x = new T.Mesh(BU_GEO('brain'), mat(k, { ...over, depthFunc: T.LessEqualDepth, ...st_(i, T.EqualStencilFunc) })); x.renderOrder = 1 + i; brain.add(x) })
    const st = { yaw: o.yaw, pitch: o.pitch, toYaw: o.yaw, toPitch: o.pitch, scan: o.still ? 999 : -84, fade: 1, t0: 0 }
    const paint = c => all.forEach(m => { const u = m.uniforms; u.ink.value = BU_RGB(c[m.key] || c.ink); u.paper.value = BU_RGB(c.paper); u.tip.value = BU_RGB(c.tip); u.invert.value = c.dark ? 1 : 0; m.weight = (c.weight || {})[m.key] || [.3, 1.9] })
    let W = 1, H = 1, frame = 0
    const draw = () => {
      const box = o.place(W, H), D = H / (2 * Math.tan(Math.PI / 18) * box.unit), c = [-1, -16, -5]
      camera.aspect = W / H; camera.setViewOffset(W, H, W / 2 - box.x, H / 2 - box.y, W, H); camera.updateProjectionMatrix()
      camera.position.set(Math.sin(st.yaw) * Math.cos(st.pitch) * D + c[0], Math.sin(st.pitch) * D + c[1], Math.cos(st.yaw) * Math.cos(st.pitch) * D + c[2]); camera.lookAt(...c)
      const gap = Math.max(o.gap || .84, 3.1 / box.unit), k = Math.min(1, gap * box.unit / 4.3)
      all.forEach(m => { const u = m.uniforms; u.scan.value = st.scan; u.gap.value = gap; u.thin.value = m.weight[0] * k; u.thick.value = m.weight[1] * k })
      renderer.clear(); renderer.render(inner, camera); renderer.clearDepth(); renderer.render(brain, camera)
    }
    const tick = now => {
      frame = 0; let more = false
      if (st.scan < 60) { st.t0 = st.t0 || now; const p = Math.min(1, (now - st.t0) / 2600), q = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; st.scan = -84 + q * 150; more = true }
      const dy = st.toYaw - st.yaw, dp = st.toPitch - st.pitch
      if (Math.abs(dy) + Math.abs(dp) > .0004) { const q = 1 - Math.exp(-Math.min(.1, (now - (st.last || now - 16)) / 1000) * 4); st.yaw += dy * q; st.pitch += dp * q; more = true }
      st.last = more ? now : 0
      draw(); if (more) go()
    }
    const go = () => { if (!frame) frame = requestAnimationFrame(tick) }
    const size = () => { W = el.clientWidth || 1; H = el.clientHeight || 1; renderer.setSize(W, H, false); draw(); go() }
    paint(o.colors); const watch = new ResizeObserver(size); watch.observe(el); size()
    return { canvas: renderer.domElement, state: st, all, go, draw, paint(c) { paint(c); go() }, look(x, y) { st.toYaw = o.yaw + x; st.toPitch = o.pitch + y; go() }, dispose() { watch.disconnect(); cancelAnimationFrame(frame); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove() } }
  }
})()
