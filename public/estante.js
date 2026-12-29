// Uma unidade no plano frontal corresponde a um pixel CSS.
import * as T from './vendor/three/three.min.js'

const TEMAS = {
  claro: { madeira: '#d8b98c', veio: '#a9814d', fundo: '#f4ecdf', luz: 1 },
  sepia: { madeira: '#b98a56', veio: '#7d5329', fundo: '#d9bf98', luz: .98 },
  escuro: { madeira: '#5b4433', veio: '#2f2119', fundo: '#3a2f28', luz: .8 },
}
const FUNDO = 170, OLHO = 1250, BORDA = 40

let gl, cena, camera, luzes, movel, larguraGL = 0, alturaGL = 0
const texturas = new Map()

export function disponivel() {
  if (gl !== undefined) return !!gl
  try {
    gl = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFShadowMap
    cena = new T.Scene()
    camera = new T.PerspectiveCamera()
    camera.matrixAutoUpdate = true
    cena.add(new T.HemisphereLight(0xfffaf2, 0xf3e2c8, 2))
    luzes = Array.from({ length: 6 }, () => {
      const l = new T.DirectionalLight(0xfff6e8, 1.8 / 6)
      l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.radius = 11; l.shadow.bias = -.0006; l.shadow.normalBias = 1.2
      cena.add(l, l.target)
      return l
    })
  } catch (e) { console.warn('Sem 3D:', e); gl = null }
  return !!gl
}

const tela = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) })
function textura(c) {
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8
  return t
}
// A mesma semente preserva o desenho da madeira entre renderizações.
const sorteio = s => () => (s = (s * 16807) % 2147483647) / 2147483647

function madeira(tema, semente, w = 1024, h = 128) {
  const { madeira: base, veio } = TEMAS[tema], c = tela(w, h), x = c.getContext('2d'), r = sorteio(semente)
  x.fillStyle = base; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 90; i++) {
    const y = r() * h, a = 2 + r() * 5, f = 1 + r() * 2, p = r() * 7
    x.strokeStyle = veio; x.globalAlpha = .03 + r() * .08; x.lineWidth = .5 + r() * 1.8
    x.beginPath()
    for (let k = 0; k <= w; k += 32) x.lineTo(k, y + Math.sin(k / w * 6.28 * f + p) * a)
    x.stroke()
  }
  return textura(c)
}
function penumbra(w, h, dir) {
  const c = tela(64, 64), x = c.getContext('2d')
  const g = dir === 'x' ? x.createLinearGradient(0, 0, 64, 0) : x.createLinearGradient(0, 0, 0, 64)
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(70,42,16,${.17 * (1 - i / 8) ** 2.2})`)
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: textura(c), transparent: true, depthWrite: false }))
}

function montarMovel(m, tema) {
  if (movel) {
    cena.remove(movel)
    movel.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose() } })
  }
  movel = new T.Group()
  const { larg: W, alt: H, lado } = m, dentro = W - 2 * lado
  const mat = (s, clara = 1) => new T.MeshLambertMaterial({ map: madeira(tema, s), color: new T.Color(clara, clara, clara) })
  const caixa = (w, h, d, x, y, z, material) => {
    const b = new T.Mesh(new T.BoxGeometry(w, h, d), material)
    b.position.set(x, y, z); b.castShadow = b.receiveShadow = true
    movel.add(b); return b
  }
  caixa(W + 200, BORDA, FUNDO, 0, BORDA / 2, -FUNDO / 2, mat(11))
  caixa(W + 200, BORDA, FUNDO, 0, H + BORDA / 2, -FUNDO / 2, mat(23))
  const fio = new T.Mesh(new T.PlaneGeometry(dentro, 1.6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .4 * TEMAS[tema].luz ** 3 }))
  fio.position.set(0, BORDA - .8, .6); movel.add(fio)
  const lateral = mat(37); lateral.map.rotation = Math.PI / 2
  for (const s of [-1, 1]) caixa(lado, H, FUNDO, s * (W - lado) / 2, H / 2, -FUNDO / 2 + .5, lateral)
  const parede = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ color: TEMAS[tema].fundo }))
  parede.position.set(0, H / 2, -FUNDO); parede.receiveShadow = true; movel.add(parede)
  const poe = (p, x, y, z, rx = 0, ry = 0, rz = 0) => { p.position.set(x, y, z); p.rotation.set(rx, ry, rz); movel.add(p) }
  const vao = H - BORDA
  poe(penumbra(dentro, vao * .55, 'y'), 0, H - vao * .275, -FUNDO + .6)
  poe(penumbra(dentro, vao * .2, 'y'), 0, BORDA + vao * .1, -FUNDO + .7, 0, 0, Math.PI)
  poe(penumbra(90, vao, 'x'), -dentro / 2 + 45, BORDA + vao / 2, -FUNDO + .8)
  poe(penumbra(90, vao, 'x'), dentro / 2 - 45, BORDA + vao / 2, -FUNDO + .8, 0, 0, Math.PI)
  poe(penumbra(dentro, FUNDO * .6, 'y'), 0, BORDA + .4, -FUNDO * .7, -Math.PI / 2)
  cena.add(movel)

  camera.position.set(0, BORDA + vao * .62, OLHO); camera.rotation.set(0, 0, 0)
  luzes.forEach((l, i) => {
    l.target.position.set(0, H / 2, -FUNDO / 2)
    l.intensity = 1.8 / 6 * TEMAS[tema].luz
    const c = l.shadow.camera
    Object.assign(c, { left: -W / 2 - 80, right: W / 2 + 80, top: H, bottom: -H, near: 200, far: 2400 }); c.updateProjectionMatrix()
  })
}
// Amostras diferentes por passada suavizam as sombras.
function posicionarLuzes(H, passada) {
  luzes.forEach((l, i) => {
    const k = passada * luzes.length + i, a = k * 2.39996, r = 330 * Math.sqrt((i + (passada * .618) % 1) / luzes.length)
    l.position.set(-420 + Math.cos(a) * r, H + 290 + Math.sin(a) * r * .6, 1000)
  })
}
const PASSADAS = 12
function enquadrar(m) {
  // A projeção alinha o plano frontal aos links da página.
  const n = 100, k = n / OLHO, y = camera.position.y
  camera.projectionMatrix.makePerspective(-m.larg / 2 * k, m.larg / 2 * k, (m.alt - y) * k, -y * k, n, 4000, camera.coordinateSystem)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

const PANOS = [['#23464a', '#e9d9b0'], ['#7d2f2b', '#f1dcc0'], ['#2e3a5e', '#e6d6ae'], ['#c9a24b', '#3a2a14'], ['#4b5a3c', '#efe3c4'], ['#d8cdb8', '#4a3527']]
function quebrar(x, texto, max) {
  const linhas = []; let l = ''
  for (const p of texto.split(/\s+/)) { const t = l ? `${l} ${p}` : p; if (l && x.measureText(t).width > max) { linhas.push(l); l = p } else l = t }
  return [...linhas, l]
}
function capaDePano(l) {
  const c = tela(400, 600), x = c.getContext('2d'), [pano, tinta] = PANOS[parseInt(l.id.slice(0, 4), 16) % PANOS.length], r = sorteio(77)
  x.fillStyle = pano; x.fillRect(0, 0, 400, 600)
  for (let i = 0; i < 5000; i++) { x.fillStyle = r() > .5 ? '#ffffff0c' : '#0000000e'; const h = r() > .5; x.fillRect(r() * 400, r() * 600, h ? 7 : 1, h ? 1 : 7) }
  x.strokeStyle = x.fillStyle = tinta; x.lineWidth = 2; x.strokeRect(38, 30, 334, 540); x.lineWidth = 1; x.strokeRect(45, 37, 320, 526)
  x.textAlign = 'center'
  let t = 50, linhas
  do { t -= 2; x.font = `600 ${t}px "Iowan Old Style", Palatino, Georgia, serif`; linhas = quebrar(x, l.titulo, 270) }
  while (t > 20 && (linhas.length > 6 || linhas.some(s => x.measureText(s).width > 280)))
  linhas = linhas.slice(0, 9)
  linhas.forEach((s, i) => x.fillText(s, 205, 235 + (i - (linhas.length - 1) / 2) * t * 1.18))
  x.fillRect(180, 415, 50, 2)
  x.font = 'italic 25px "Iowan Old Style", Palatino, Georgia, serif'
  quebrar(x, l.autor ?? '', 280).slice(0, 2).forEach((s, i) => x.fillText(s, 205, 470 + i * 30, 290))
  return c
}
async function capaDe(l, url) {
  const chave = `${l.id}|${url ?? ''}`
  if (texturas.has(chave)) return texturas.get(chave)
  let fonte
  if (url) try { fonte = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url }) } catch { /* cai na capa de pano */ }
  fonte ??= capaDePano(l)
  const w = 512, h = Math.round(w * Math.min(1.75, Math.max(.75, fonte.height / fonte.width))), c = tela(w, h), x = c.getContext('2d', { willReadFrequently: true })
  x.drawImage(fonte, 0, 0, w, h)
  const d = x.getImageData(0, 0, 14, h).data, m = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k]
  const cor = new T.Color(...m.map(v => v / (d.length / 4) / 255)).convertSRGBToLinear()
  const g = x.createLinearGradient(0, 0, 44, 0)
  for (const [p, q] of [[0, '#ffffff30'], [.12, '#ffffff00'], [.5, '#00000000'], [.66, '#00000048'], [.78, '#00000020'], [.86, '#ffffff2e'], [1, '#ffffff00']]) g.addColorStop(p, q)
  x.fillStyle = g; x.fillRect(0, 0, 44, h)
  const b = x.createLinearGradient(0, 0, w, h * .8)
  for (const [p, q] of [[0, '#ffffff16'], [.45, '#ffffff05'], [.5, '#ffffff00'], [1, '#00000012']]) b.addColorStop(p, q)
  x.fillStyle = b; x.fillRect(0, 0, w, h)
  const r = { mapa: textura(c), cor, prop: h / w }
  texturas.set(chave, r)
  return r
}
let folhas
function papel() {
  if (folhas) return folhas
  const c = tela(64, 64), x = c.getContext('2d'), r = sorteio(5)
  x.fillStyle = '#f3ead6'; x.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 64; i += 2) { x.fillStyle = `rgba(120,95,60,${.08 + r() * .22})`; x.fillRect(i, 0, 1, 64) }
  return folhas = new T.MeshLambertMaterial({ map: textura(c) })
}
function criarLivro(l, capa, m) {
  const g = new T.Group()
  let w = m.capaL, h = w * capa.prop
  if (h > m.capaA) { h = m.capaA; w = h / capa.prop }
  const d = Math.min(38, Math.max(17, 17 + 6 * Math.log2((l.tamanho || 1) / 400_000))), e = 2.6
  const lisa = new T.MeshLambertMaterial({ color: capa.cor }), frente = new T.MeshLambertMaterial({ map: capa.mapa })
  const poe = (a, b, c, x, y, z, mats) => { const q = new T.Mesh(new T.BoxGeometry(a, b, c), mats); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q) }
  poe(w, h, e, 0, h / 2, d / 2 - e / 2, [lisa, lisa, lisa, lisa, frente, lisa])
  poe(w, h, e, 0, h / 2, -d / 2 + e / 2, lisa)
  poe(e, h, d - 2 * e, -w / 2 + e / 2, h / 2, 0, lisa)
  poe(w - 7, h - 7, d - 2 * e, -1.5, h / 2, 0, papel())
  return g
}

const MOLDURAS = { claro: ['#2f3a36', '#c9a45c'], sepia: ['#3b2413', '#d0a65a'], escuro: ['#a9834a', '#e6c98c'] }
function arteDoNome(prop) {
  const w = 1200, h = Math.round(w * prop), c = tela(w, h), x = c.getContext('2d'), r = sorteio(41)
  x.fillStyle = '#f7f0e1'; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 9000; i++) { x.fillStyle = r() > .5 ? '#ffffff30' : '#7a5a2a0d'; x.fillRect(r() * w, r() * h, 1 + r() * 5, 1) }
  let t = 260
  do { t -= 4; x.font = `600 ${t}px "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif` } while (x.measureText('Marginália').width > w * (prop > .9 ? .82 : .74))
  const l = x.measureText('Marginália').width, ex = w * (prop > .9 ? .545 : .56) - l / 2, y = h / 2 + t * .3
  x.fillStyle = '#c4553f'; x.globalAlpha = .75; x.fillRect(w * (prop > .9 ? .07 : .095), 0, prop > .9 ? 7 : 3.5, h); x.globalAlpha = 1
  x.fillStyle = '#ffd43b'; x.beginPath(); x.moveTo(ex - 26, y - t * .3); x.lineTo(ex + l + 20, y - t * .34); x.lineTo(ex + l + 30, y + t * .1); x.lineTo(ex - 18, y + t * .14); x.fill()
  x.fillStyle = '#17211f'; x.fillText('Marginália', ex, y)
  return c
}
function criarQuadro(m, tema) {
  const g = new T.Group(), [cor, filete] = MOLDURAS[tema]
  const vao = m.alt - BORDA, w = Math.min(m.celula * m.quadro * .8, m.quadro > 1 ? 400 : 260), h = Math.min(vao * .74, w * (m.quadro > 1 ? .66 : 1.12)), b = Math.max(9, w * .042)
  const madeira = new T.MeshLambertMaterial({ color: cor }), ouro = new T.MeshLambertMaterial({ color: filete })
  const poe = (a, c, d, x, y, z, mat) => { const q = new T.Mesh(new T.BoxGeometry(a, c, d), mat); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q) }
  for (const [e, d, mat] of [[0, 15, madeira], [b, 9, ouro]]) {
    const L = w - 2 * e, A = h - 2 * e, k = e ? 2.4 : b
    poe(L, k, d, 0, e + k / 2, 0, mat); poe(L, k, d, 0, h - e - k / 2, 0, mat)
    poe(k, A, d, -w / 2 + e + k / 2, h / 2, 0, mat); poe(k, A, d, w / 2 - e - k / 2, h / 2, 0, mat)
  }
  const li = w - 2 * b, ai = h - 2 * b
  poe(li, ai, 3, 0, h / 2, -3, new T.MeshLambertMaterial({ map: textura(arteDoNome(ai / li)) }))
  return g
}

export function desenharRodape(canvas, m, tema) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = m.larg * dpr, H = m.rodape * dpr, x = canvas.getContext('2d')
  canvas.width = W; canvas.height = H
  const t = madeira(tema, 53, 1024, 256)
  x.drawImage(t.image, 0, 0, W, H); t.dispose()
  const g = x.createLinearGradient(0, 0, 0, H)
  for (const [p, a] of [[0, .62], [.05, .34], [.3, .16], [1, .3]]) g.addColorStop(p, `rgba(40,22,8,${a})`)
  x.fillStyle = g; x.fillRect(0, 0, W, H)
}

export class Fila {
  alvo = -1; px = 0; animando = false
  constructor(canvas, livros, medidas, tema, urls, temQuadro) { Object.assign(this, { canvas, livros, m: medidas, tema, urls, temQuadro }) }
  async preparar() {
    const capas = await Promise.all(this.livros.map(({ l }) => capaDe(l, this.urls.get(l.id))))
    const { m } = this
    const centro = (vagas, z) => (-m.larg / 2 + m.margem + m.celula * vagas) * (OLHO - z) / OLHO
    this.itens = this.livros.map(({ l, col }, i) => {
      const g = criarLivro(l, capas[i], m), z = -FUNDO * .5
      const x = centro(col + .5, z)
      g.position.set(x, BORDA, z); g.rotation.x = -.045
      return { g, x, z, f: 0, ry: 0, rx: -.045 }
    })
    if (this.temQuadro) {
      this.quadro = criarQuadro(m, this.tema)
      const z = -FUNDO * .6
      this.quadro.position.set(centro(m.quadro / 2, z), BORDA, z); this.quadro.rotation.set(-.07, 0, 0)
    }
    this.desenhar()
  }
  get grupos() { return [...this.itens.map(i => i.g), ...(this.quadro ? [this.quadro] : [])] }
  desenhar(passadas = PASSADAS) {
    if (!this.itens || this.fim) return
    const { m, canvas } = this, dpr = Math.min(2, devicePixelRatio || 1)
    const chave = [m.larg, m.alt, m.lado, this.tema].join()
    if (chave !== Fila.movel) { montarMovel(m, this.tema); Fila.movel = chave }
    if (larguraGL !== m.larg * dpr || alturaGL !== m.alt * dpr) { gl.setPixelRatio(dpr); gl.setSize(m.larg, m.alt, false); larguraGL = m.larg * dpr; alturaGL = m.alt * dpr }
    enquadrar(m)
    for (const g of this.grupos) cena.add(g)
    if (canvas.width !== gl.domElement.width || canvas.height !== gl.domElement.height) { canvas.width = gl.domElement.width; canvas.height = gl.domElement.height }
    const x = canvas.getContext('2d')
    for (let p = 0; p < passadas; p++) {
      posicionarLuzes(m.alt, p)
      gl.render(cena, camera)
      x.globalAlpha = 1 / (p + 1)
      x.drawImage(gl.domElement, 0, 0)
    }
    x.globalAlpha = 1
    for (const g of this.grupos) cena.remove(g)
  }
  // i = -1 desativa o destaque. A posição horizontal vai de -1 a 1.
  apontar(i, px = 0) {
    this.alvo = i; this.px = px
    if (this.animando || !this.itens) return
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.animando = true
    const passo = () => {
      let mexe = false
      this.itens.forEach((b, k) => {
        const f = k === this.alvo ? 1 : 0, ry = f * this.px * .3, v = parado ? 1 : .2
        b.f += (f - b.f) * v; b.ry += (ry - b.ry) * v
        if (Math.abs(f - b.f) + Math.abs(ry - b.ry) > .004) mexe = true
        else { b.f = f; b.ry = ry }
        b.g.position.set(b.x, BORDA + b.f * 7, b.z + b.f * 62); b.g.rotation.set(-.045 * (1 - b.f), b.ry, 0)
      })
      const segue = mexe && !this.fim
      this.desenhar(segue ? 2 : PASSADAS)
      if (segue) requestAnimationFrame(passo); else this.animando = false
    }
    requestAnimationFrame(passo)
  }
  soltar() {
    this.fim = true
    for (const g of this.itens ? this.grupos : []) g.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== folhas) [o.material].flat().forEach(x => x.dispose()) })
  }
}

export function medir(largura, quantos, altura) {
  const estreito = largura < 640, lado = estreito ? 10 : 22, margem = lado + Math.round((largura - 2 * lado) * .04), dentro = largura - 2 * margem, rodape = estreito ? 92 : 96
  const ideal = estreito ? 165 : quantos <= 6 ? 250 : quantos <= 14 ? 222 : 194
  const cols = Math.max(2, Math.floor(dentro / ideal)), celula = dentro / cols, quadro = cols > 3 ? 2 : 1
  const folga = estreito ? 38 : 56
  let capaL = Math.min(celula * .76, 196), alt = Math.round(capaL * 1.52 + folga + BORDA), filas = Math.ceil((quantos + quadro) / cols)
  const cabem = Math.max(1, Math.round((altura - rodape) / alt))
  if (filas <= cabem) {
    filas = cabem; alt = Math.ceil((altura - rodape) / filas)
    capaL = Math.min(celula * .78, capaL * 1.25, (alt - folga - BORDA) / 1.52)
  }
  return { larg: largura, lado, margem, cols, celula, quadro, filas, rodape, capaL, capaA: capaL * 1.52, alt, borda: BORDA }
}
