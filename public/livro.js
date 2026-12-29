// A normalização deve ser idêntica em todos os aparelhos para manter as âncoras das notas.
import { configure, ZipReader, BlobReader, TextWriter, BlobWriter } from './vendor/foliate/vendor/zip.js'
import { EPUB } from './vendor/foliate/epub.js'

const MARCA = '\\[\\s*P[áa]g(?:ina|\\.)?\\s*\\d+\\s*\\]'
const PREFIXO = /(?:^|[^\p{L}])(?:semi|pr[ée]|p[óo]s|pr[óo]|ex|rec[ée]m|vice|al[ée]m|aqu[ée]m|bem|n[ãa]o)$/iu
const PRONOME = /^(?:me|te|se|lhes?|nos|vos|l?[oa]s?|n[oa]s?)(?![\p{L}])/iu
const limpo = s => s.replace(/\s+/g, ' ').trim()
// Recompõe quebras como “demons-traram” e preserva “pré-natais” e “deixá-la”.
const emenda = (a, b) => a.replace(/-\s*$/, '').match(PREFIXO) || PRONOME.test(b) ? '-' : ''

const COMPOSTO = /^(?:auto|semi|sobre|contra|anti|sul|norte|sub|super|ultra|infra|inter|micro|mini|macro|multi|neo|extra|vice|ex|co|pr[ée]|p[óo]s|pr[óo]|rec[ée]m|al[ée]m|aqu[ée]m|n[ãa]o|quase|bem|mal|meia|meio|anglo|franco|afro|luso|greco|sino|s[óo]cio|guarda|porta|para|saca|quebra|arranha|segundas?|ter[çc]as?|quartas?|quintas?|sextas?|couve|erva|p[ée]|m[ãa]o|cor|gr[ãa]o?)$/iu
function sobra(a, b, soltas, todas) {
  if (COMPOSTO.test(a) || PRONOME.test(b)) return false
  return todas.has((a + b).toLowerCase()) || /^(?:mente|mentos?)$/.test(b) || /^(?:des|in|im|ir|com|con)$/i.test(a) || !soltas.has(b) || a.length < 3 && !soltas.has(a.toLowerCase())
}

export function limpar(html) {
  if (!new RegExp(MARCA).test(html)) return html
  const doc = new DOMParser().parseFromString(html.replace(/&nbsp;/g, '&#160;'), 'application/xhtml+xml')
  if (doc.querySelector('parsererror') || !doc.body) return html
  const comeco = new RegExp(`^\\s*(?:${MARCA}\\s*)?(?:[—–]\\s*)?\\p{Ll}`, 'u'), marcaNoComeco = new RegExp(`^\\s*${MARCA}`), ps = [...doc.body.querySelectorAll('p')]

  // Oculta o parágrafo unido ao anterior para preservar os índices usados pelas notas.
  let antes = null, vazios = []
  for (const p of ps) {
    const t = limpo(p.textContent)
    if (!t) { if (!p.querySelector('img, svg')) vazios.push(p); else antes = null; continue }
    const fim = antes && limpo(antes.textContent), hifen = /\p{L}-$/u.test(fim ?? '')
    const segue = antes && antes.parentNode === p.parentNode && comeco.test(t) && (hifen || fim.length > 40 && !/[.!?:…]["”’»)]*$/.test(fim))
    if (segue && (!vazios.length || marcaNoComeco.test(t)) && !entre(antes, p)) {
      if (!hifen) antes.append(' ')
      while (p.firstChild) antes.append(p.firstChild)
      for (const v of [p, ...vazios]) v.setAttribute('hidden', '')
    } else antes = p
    vazios = []
  }
  const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT), nos = []
  while (w.nextNode()) nos.push(w.currentNode)
  const cortada = new RegExp(`(\\p{L}+)-\\s*${MARCA}\\s*(?=(\\p{Ll}+))`, 'gu')
  const tudo = doc.body.textContent.toLowerCase(), todas = new Set(tudo.match(/\p{L}+/gu)), soltas = new Set(tudo.match(/(?<![\p{L}-])\p{L}+(?![\p{L}-])/gu))
  nos.forEach((n, i) => {
    let t = n.data
    t = t.replace(cortada, (_, a, b) => a + emenda(a, b))
    // A palavra pode atravessar nós de texto, por exemplo ao mudar para itálico.
    const prox = nos[i + 1], m = prox && /(\p{L}+)-\s*$/u.exec(t), c = m && new RegExp(`^\\s*(?:${MARCA}\\s*)?(\\p{Ll}+)`, 'u').exec(prox.data)
    if (c && n.parentNode.closest('p') && n.parentNode.closest('p') === prox.parentNode.closest('p')) {
      t = t.replace(/-\s*$/, emenda(m[1], c[1])); prox.data = prox.data.replace(new RegExp(`^\\s*(?:${MARCA}\\s*)?`), '')
    }
    t = t.replace(new RegExp(`\\s*${MARCA}\\s*`, 'g'), ' ').replace(/<\/?(?:p|br|div|i|b)\s*\/?>/gi, '')
    if (prox && /<\s*$/.test(t) && /^\s*\/?(?:p|br|div)\s*\/?>/i.test(prox.data)) { t = t.replace(/<\s*$/, ''); prox.data = prox.data.replace(/^\s*\/?\w+\s*\/?>/, '') }
    t = t.replace(/(?<![\p{L}-])(\p{L}{2,})-(\p{Ll}{3,})/gu, (x, a, b) => sobra(a, b, soltas, todas) ? a + b : x)
    if (t !== n.data) n.data = t
  })
  return new XMLSerializer().serializeToString(doc)
}
function entre(a, b) {
  for (let n = a.nextElementSibling; n && n !== b; n = n.nextElementSibling) if (limpo(n.textContent) || n.querySelector('img, svg') || /^(img|svg|hr)$/i.test(n.localName)) return true
  return false
}

export async function abrirLivro(arquivo) {
  configure({ useWebWorkers: false })
  const entradas = new Map((await new ZipReader(new BlobReader(arquivo)).getEntries()).map(e => [e.filename, e]))
  const textos = new Map()
  let limpou = false
  const loadText = nome => {
    if (!entradas.has(nome)) return null
    if (!/\.x?html?$/i.test(nome)) return entradas.get(nome).getData(new TextWriter())
    if (!textos.has(nome)) textos.set(nome, entradas.get(nome).getData(new TextWriter()).then(t => { const l = limpar(t); limpou ||= l !== t; return l }))
    return textos.get(nome)
  }
  const livro = await new EPUB({ loadText, entries: [...entradas.values()],
    loadBlob: (nome, tipo) => entradas.has(nome) ? entradas.get(nome).getData(new BlobWriter(tipo)) : null,
    getSize: nome => entradas.get(nome)?.uncompressedSize ?? 0 }).init()
  Object.defineProperty(livro, 'foiLimpo', { get: () => limpou })
  return livro
}

export function marcarParagrafos(doc) {
  // Três linhas curtas consecutivas podem indicar versos ou uma lista.
  let linhas = []
  const fechar = () => {
    if (linhas.length > 2 && linhas.some(p => !/[.!?…]["”’»)]*$/.test(limpo(p.textContent)))) linhas.forEach((p, i) => p.classList.add('mg-verso', ...(i < linhas.length - 1 ? ['mg-segue'] : [])))
    linhas = []
  }
  for (const p of doc.querySelectorAll('p:not([hidden])')) {
    const t = limpo(p.textContent)
    if (t && t.length < 60 && !/^[—–\-[]/.test(t) && (linhas.length || !/:$/.test(t))) {
      if (linhas.length && p.parentNode !== linhas[0].parentNode) fechar()
      linhas.push(p)
    } else fechar()
  }
  fechar()
  let antes = null
  for (const p of doc.querySelectorAll('p:not([hidden])')) {
    const t = limpo(p.textContent), est = doc.defaultView.getComputedStyle(p)
    const corrido = t && !p.classList.contains('mg-verso') && !p.closest('li, td, th, figure') && !['center', 'right', 'end', '-webkit-center'].includes(est?.textAlign) &&
      (t.length >= 80 || /^[—–-]\s?\S/.test(t) || /[.!?…:;]["”’»)]*$/.test(t))
    if (corrido) {
      p.classList.add('mg-corrido')
      let v = p.previousElementSibling; while (v?.hidden || v?.hasAttribute('hidden')) v = v.previousElementSibling
      if (antes && v === antes) antes.classList.add('mg-segue'); else p.classList.add('mg-primeiro')
    }
    antes = corrido ? p : null
  }
}

const ABERTURA = /^(?:(?:cap[íi]tulo|chapter|parte|part|livro|book)\s+[\p{L}\d]+(?:\s*[-–—:.]\s*.{1,80})?|pr[óo]logo|prologue|pref[áa]cio|preface|introdu[çc][ãa]o|introduction|ep[íi]logo|epilogue|posf[áa]cio|apresenta[çc][ãa]o|pre[âa]mbulo|conclus[ãa]o|agradecimentos|[IVXL]{1,7}\.?|\d{1,3}\.?)$/iu
const chave = s => limpo(s).toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim()

export function marcarCapitulos(doc, nomes = [], comecaCapitulo = false) {
  const conhecidos = new Set(nomes.filter(Boolean).map(chave))
  const blocos = [...doc.querySelectorAll('h1, h2, h3, p')].filter(b => !b.hasAttribute('hidden') && limpo(b.textContent) && !b.closest('li, td, th, figure, blockquote, nav, aside'))
  let primeiro = true
  if (comecaCapitulo && blocos[0]?.classList.contains('mg-corrido') && limpo(blocos[0].textContent).length >= 80 && doc.querySelectorAll('.mg-corrido').length > 5) {
    blocos[0].classList.add('mg-abre')
    if (/^\p{L}/u.test(limpo(blocos[0].textContent))) blocos[0].classList.add('mg-capitular')
  }
  for (let i = 0; i < blocos.length; i++) {
    const b = blocos[i], t = limpo(b.textContent), h = /^h[1-3]$/i.test(b.localName)
    if (!h && !(t.length <= 90 && (ABERTURA.test(t) || conhecidos.has(chave(t))))) { primeiro = false; continue }
    // Aceita até três linhas de subtítulo, autoria ou epígrafe.
    let j = i + 1
    while (j < blocos.length && j <= i + 4 && (/^[*†]/.test(limpo(blocos[j].textContent)) || !blocos[j].classList.contains('mg-corrido') && limpo(blocos[j].textContent).length < 90)) j++
    const texto = blocos[j]
    if (!texto?.classList.contains('mg-corrido') || limpo(texto.textContent).length < 80 || j > i + 4) { primeiro = false; continue }
    b.classList.add('mg-titulo')
    if (!primeiro) b.classList.add('mg-pagina-nova')
    for (let k = i + 1; k < j; k++) blocos[k].classList.add('mg-subtitulo')
    texto.classList.add('mg-abre')
    if (/^\p{L}/u.test(limpo(texto.textContent))) texto.classList.add('mg-capitular')
    primeiro = false; i = j
  }
}

export function recortarEnfeites(doc) {
  for (const img of doc.querySelectorAll('img')) img.decode().then(() => {
    const { naturalWidth: w, naturalHeight: h } = img, { width, height } = img.getBoundingClientRect()
    if (!w || !h || w * h > 250000 || height > 110 || width > 420) return
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const x = c.getContext('2d'); x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, w, h), p = d.data
    for (const k of [0, w - 1, w * (h - 1), w * h - 1]) if (p[k * 4 + 3] < 250 || Math.min(p[k * 4], p[k * 4 + 1], p[k * 4 + 2]) < 225) return
    for (let i = 0; i < p.length; i += 4) {
      if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) > 40) return
      p[i + 3] = Math.max(0, 255 - (p[i] + p[i + 1] + p[i + 2]) / 3 * 1.04); p[i] = p[i + 1] = p[i + 2] = 0
    }
    x.putImageData(d, 0, 0)
    img.style.width = `${width}px`; img.style.height = `${height}px`
    img.classList.add('mg-enfeite')
    c.toBlob(b => { const u = URL.createObjectURL(b); img.addEventListener('load', () => URL.revokeObjectURL(u), { once: true }); img.src = u })
  }).catch(() => {})
}
