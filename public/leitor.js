import './vendor/foliate/view.js'
import { Overlayer } from './vendor/foliate/overlayer.js'
import { abrirLivro, marcarParagrafos, marcarCapitulos, recortarEnfeites } from './livro.js'
import * as dados from './dados.js'
import { $, el, aviso, porcento } from './ui.js'

const CORES = { amarelo: '#ffd43b', verde: '#5fd38d', azul: '#6cb8ff', rosa: '#ff8fb3' }
const TEMAS = { claro: ['#fdfcf9', '#1b2422', '#1f6b5c'], sepia: ['#f4ecd9', '#43372a', '#8a4b1f'], escuro: ['#161b1a', '#cdd5d2', '#7cc7b5'] }
const FONTES = { livro: '', serifa: '"Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif', simples: 'system-ui, sans-serif' }
const prefs = { tema: matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro',
  tamanho: 110, linha: 1.6, fonte: 'livro', modo: 'paginated', paragrafo: 'corrido', ...JSON.parse(localStorage.prefs ?? '{}') }

let view, livro, notas = new Map(), pos, mexeu, sessao = 0, clicouNota, timerPos, busca = 0

const css = () => {
  const [, tinta, link] = TEMAS[prefs.tema]
  return `html { color-scheme: ${prefs.tema === 'escuro' ? 'dark' : 'light'} !important; background: transparent !important; font-family: ${FONTES.serifa}; color: ${tinta} !important; font-size: ${prefs.tamanho}% !important; -webkit-text-size-adjust: none; }
  body { background: transparent !important; color: inherit !important; }
  ${prefs.tema === 'claro' ? '' : 'body *:not(a, a *) { color: inherit !important; background-color: transparent !important; border-color: currentColor !important; }'}
  a:any-link { color: ${link} !important; }
  ${FONTES[prefs.fonte] ? `body, body :not(pre, code, pre *) { font-family: ${FONTES[prefs.fonte]} !important; }` : ''}
  p, li, blockquote, dd { line-height: ${prefs.linha} !important; hyphens: auto; -webkit-hyphens: auto; widows: 2; orphans: 2; }
  ${prefs.paragrafo === 'corrido' ? `p.mg-corrido { text-align: justify !important; text-indent: 1.5em !important; margin-top: 0 !important; margin-bottom: 1em !important; }
  p.mg-verso { margin: 0 0 1em 1.5em !important; text-indent: 0 !important; text-align: start !important; hyphens: none !important; }
  p.mg-segue { margin-bottom: 0 !important; } p.mg-primeiro { text-indent: 0 !important; }
  .mg-titulo { font-size: 1.9em !important; font-weight: 500 !important; font-style: normal !important; line-height: 1.2 !important; text-align: center !important; text-indent: 0 !important; text-wrap: balance; hyphens: none !important; margin: 2.2em 0 .7em !important; break-after: avoid; }
  .mg-titulo * { font-size: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
  .mg-pagina-nova { break-before: column; }
  .mg-subtitulo { text-align: center !important; text-indent: 0 !important; opacity: .75; margin: 0 0 .5em !important; break-after: avoid; }
  p.mg-abre { text-indent: 0 !important; margin-top: 2.4em !important; }
  p.mg-capitular::first-letter { float: left; font-size: 3.5em; line-height: .8; padding: .06em .08em 0 0; color: ${link}; }` : ''}
  img.mg-enfeite { ${prefs.tema === 'escuro' ? 'filter: invert(.85);' : 'opacity: .85;'} background: none !important; }
  p[hidden] { display: none !important; }
  pre { white-space: pre-wrap !important; }
  @media (pointer: coarse) { body { cursor: pointer; -webkit-tap-highlight-color: transparent; } }
  ::selection { background: ${CORES.amarelo}88; }`
}
function aplicar() {
  localStorage.prefs = JSON.stringify(prefs)
  document.documentElement.dataset.tema = prefs.tema
  for (const c of document.querySelectorAll('[data-pref]'))
    if (c.type === 'range') c.value = prefs[c.dataset.pref]
    else c.setAttribute('aria-pressed', prefs[c.dataset.pref] === c.value)
  if (!view?.renderer) return
  view.renderer.setAttribute('flow', prefs.modo)
  view.renderer.setAttribute('margin', '44px')
  view.renderer.setAttribute('gap', '6%')
  view.renderer.setAttribute('max-inline-size', '680px')
  $('#leitor').dataset.modo = view.isFixedLayout ? 'fixo' : prefs.modo
  view.renderer.setStyles?.(css())
}

export async function abrirLeitor(l) {
  const minha = ++sessao
  livro = l
  document.title = l.titulo
  $('#titulo-livro').textContent = l.titulo
  contagem = new Map()
  $('#carregando').hidden = false
  await Promise.race([dados.sincronizar().catch(() => {}), new Promise(r => setTimeout(r, 2500))])
  const buf = await dados.arquivoDo(l)
  if (minha !== sessao) return
  mexeu = false
  view = document.createElement('foliate-view')
  $('#pagina').replaceChildren(view)
  await view.open(await abrirLivro(new Blob([buf])))
  if (minha !== sessao) return
  view.addEventListener('load', e => aoCarregar(e.detail))
  view.addEventListener('create-overlay', ({ detail }) => { for (const n of notas.values()) if (indice(n) === detail.index) view.addAnnotation(n).catch(console.warn) })
  view.addEventListener('draw-annotation', ({ detail: { draw, annotation } }) => draw(Overlayer.highlight, { color: CORES[annotation.cor] }))
  view.addEventListener('show-annotation', ({ detail }) => {
    clicouNota = true
    const n = [...notas.values()].find(n => n.value === detail.value)
    if (n) editar(n)
  })
  view.addEventListener('relocate', e => mostrarPosicao(e.detail))
  view.renderer.addEventListener('relocate', ({ detail: { reason } }) => {
    numerar()
    if (['page', 'snap', 'scroll'].includes(reason)) mexeu = true
    // Abrir o livro ou girar a tela não deve alterar a posição salva.
    if (!mexeu || reason === 'anchor') return
    clearTimeout(timerPos); timerPos = setTimeout(salvarPosicao, 800)
  })
  aplicar()
  await carregarNotas()
  montarSumario()
  const p = await dados.ler('progresso', l.id)
  await view.init({ lastLocation: p?.cfi, showTextStart: false })
  if (!view.lastLocation) await view.goToFraction(p?.fracao ?? 0)
  mexeu = false
  if (minha !== sessao) return
  $('#carregando').hidden = true
  barras(true)
}
export async function fecharLeitor() {
  sessao++
  if (!view) return
  clearTimeout(timerPos)
  if (mexeu) await salvarPosicao()
  modoAnotar(false)
  const v = view; view = null; pos = null; notas.clear()
  $('#editor').close(); fecharPainel(); $('#selecao').hidden = true
  try { v.close() } catch (e) { console.warn(e) }
  v.remove()
}

// Capítulos ainda não visitados usam estimativas de páginas pelo tamanho do texto.
let contagem = new Map(), medida
function numerar() {
  const r = view?.renderer
  if (!r?.feet || !pos) return
  const cols = r.feet.length, i = r.getContents()[0]?.index, cortes = view.getSectionFractions()
  $('#leitor').dataset.cols = cols
  const chave = [r.clientWidth, r.clientHeight, cols, prefs.tamanho, prefs.linha, prefs.fonte, prefs.paragrafo].join()
  if (chave !== medida) { medida = chave; contagem = new Map() }
  contagem.set(i, Math.max(1, r.pages - 2) * cols)
  const peso = k => (cortes[k + 1] ?? 1) - (cortes[k] ?? 1)
  let vistas = 0, pesoVisto = 0
  for (const [k, n] of contagem) if (peso(k) > .02) { vistas += n; pesoVisto += peso(k) }
  const paginas = k => contagem.get(k) ?? Math.max(1, Math.round(peso(k) * (pesoVisto ? vistas / pesoVisto : 250) / cols)) * cols
  let antes = 0
  for (let k = 0; k < i; k++) antes += paginas(k)
  const primeira = antes + (Math.max(1, r.page) - 1) * cols + 1
  r.feet.forEach((e, k) => { e.textContent = primeira + (view.book.dir === 'rtl' ? cols - 1 - k : k) })
  const range = pos.range, achado = range && [...r.getContents()[0].doc.querySelectorAll('.mg-titulo')].filter(t => range.comparePoint(t, 0) <= 0).at(-1)
  const cap = (achado?.textContent.replace(/\s+/g, ' ') ?? pos.tocItem?.label ?? '').trim()
  r.heads.forEach((e, k) => { e.textContent = cols > 1 && k === 0 ? livro.titulo : cap })
}
function mostrarPosicao(d) {
  pos = d
  $('#barra').value = d.fraction ?? 0
  $('#percentual').textContent = porcento(d.fraction)
  $('#capitulo').textContent = d.tocItem?.label?.trim() ?? ''
  for (const a of document.querySelectorAll('#sumario a')) a.toggleAttribute('aria-current', a.dataset.href === d.tocItem?.href)
}
async function salvarPosicao() {
  if (!pos?.cfi || !livro) return
  await dados.alterar('progresso', livro.id, { cfi: pos.cfi, fracao: pos.fraction ?? 0 })
}
document.addEventListener('visibilitychange', () => { if (document.hidden && view && mexeu) { clearTimeout(timerPos); salvarPosicao() } }, true)

const irPara = alvo => { mexeu = true; return view.goTo(alvo) }
const andar = dir => { mexeu = true; $('#selecao').hidden = true; return dir < 0 ? view.goLeft() : view.goRight() }

dados.eventos.addEventListener('mudou', async ({ detail }) => {
  if (!view) return
  if (detail.livros?.some(l => l.id === livro.id && l.apagado)) { location.hash = '#/'; return aviso('Este livro foi removido em outro aparelho.') }
  if (detail.notas?.some(n => n.livro_id === livro.id)) await carregarNotas()
  const p = detail.progresso?.find(p => p.livro_id === livro.id)
  if (p && pos && p.cfi !== pos.cfi) aviso(`Outro aparelho está em ${porcento(p.fracao)}.`, { nome: 'Ir para lá', fazer: () => irPara(p.cfi) })
})

function aoCarregar({ doc, index }) {
  marcarParagrafos(doc)
  const nomes = [livro.titulo], juntar = itens => itens?.forEach(i => { nomes.push(i.label); const alvo = view.resolveNavigation(i.href)?.index; if (alvo === index || alvo === index - 1 && view.book.sections[alvo].size < 1200) doSumario = true; juntar(i.subitems) })
  let doSumario = false
  juntar(view.book.toc)
  marcarCapitulos(doc, nomes, doSumario)
  recortarEnfeites(doc)
  const janela = doc.defaultView
  const temSelecao = () => { const s = doc.getSelection(); return s && !s.isCollapsed && s.toString().trim() }
  // A seleção de texto tem prioridade sobre o gesto de virar página.
  for (const t of ['touchmove', 'touchend']) janela.addEventListener(t, e => { if (temSelecao()) e.stopImmediatePropagation() }, { capture: true, passive: true })
  janela.addEventListener('click', e => {
    if (!anotando) return
    e.preventDefault(); e.stopImmediatePropagation()
    const range = temSelecao() ? doc.getSelection().getRangeAt(0) : fraseEm(doc, e)
    if (range) anotarTrecho(doc, range)
  }, true)
  // Alguns navegadores omitem o clique quando a seleção termina fora do texto.
  janela.addEventListener('pointerup', e => {
    if (anotando && e.pointerType === 'mouse') setTimeout(() => { if (anotando && temSelecao()) anotarTrecho(doc, doc.getSelection().getRangeAt(0)) }, 50)
  })
  let espera
  doc.addEventListener('selectionchange', () => {
    clearTimeout(espera)
    espera = setTimeout(() => temSelecao() && !(anotando && !matchMedia('(pointer: coarse)').matches) ? mostrarSelecao(doc) : $('#selecao').hidden = true, 250)
  })
  let tinhaSelecao
  doc.addEventListener('pointerdown', () => { tinhaSelecao = !$('#selecao').hidden || temSelecao() })
  doc.addEventListener('click', e => {
    if (e.target.closest?.('a[href]') || tinhaSelecao || temSelecao()) return
    clicouNota = false
    const x = e.clientX + janela.frameElement.getBoundingClientRect().left
    setTimeout(() => {
      if (clicouNota || !view) return
      if (painelAberto()) return fecharPainel()
      if (prefs.modo === 'paginated' && x < innerWidth * .25) andar(-1)
      else if (prefs.modo === 'paginated' && x > innerWidth * .75) andar(1)
      else barras()
    })
  })
  doc.addEventListener('keydown', teclas)
}
function teclas(e) {
  if (!view || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || $('#editor').open) return
  const rolando = prefs.modo === 'scrolled'
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') andar(-1)
  else if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !rolando && e.target.tagName !== 'BUTTON')) andar(1)
  else if (e.key === 'Escape' && anotando) modoAnotar(false)
  else if (e.key === 'Escape') painelAberto() ? fecharPainel() : barras()
  else return
  e.preventDefault()
}
document.addEventListener('keydown', teclas)
const barras = v => document.body.classList.toggle('barras', v)
$('#anterior').addEventListener('click', () => andar(-1))
$('#proxima').addEventListener('click', () => andar(1))
$('#barra').addEventListener('change', e => { mexeu = true; view.goToFraction(Number(e.target.value)) })
$('#barra').addEventListener('input', e => { $('#percentual').textContent = porcento(e.target.value) })

const painelAberto = () => $('#painel').dataset.aba
function fecharPainel() { delete $('#painel').dataset.aba; for (const b of document.querySelectorAll('[data-abre]')) b.setAttribute('aria-expanded', 'false') }
for (const b of document.querySelectorAll('[data-abre]')) b.addEventListener('click', () => {
  const aba = b.dataset.abre, igual = painelAberto() === aba
  fecharPainel()
  if (igual) return
  $('#painel').dataset.aba = aba; b.setAttribute('aria-expanded', 'true')
  if (aba === 'busca') $('#termo').focus()
})
$('#fechar-painel').addEventListener('click', fecharPainel)
const irEFechar = async alvo => { if (innerWidth < 900) fecharPainel(); await irPara(alvo) }

function montarSumario() {
  const lista = itens => el('ul', {}, ...itens.map(i => el('li', {},
    i.href ? el('a', { href: '#', 'data-href': i.href, onclick: e => { e.preventDefault(); irEFechar(i.href) } }, i.label?.trim() || 'Sem título')
      : el('span', {}, i.label?.trim() ?? ''),
    i.subitems?.length ? lista(i.subitems) : null)))
  $('#sumario').replaceChildren(view.book.toc?.length ? lista(view.book.toc) : el('p', { className: 'fraco' }, 'Este livro não tem sumário.'))
}

for (const c of document.querySelectorAll('[data-pref]')) c.addEventListener(c.type === 'range' ? 'input' : 'click', () => {
  prefs[c.dataset.pref] = c.type === 'range' ? Number(c.value) : c.value
  aplicar()
})

$('#form-busca').addEventListener('submit', async e => {
  e.preventDefault()
  const termo = $('#termo').value.trim(), minha = ++busca, v = view, saida = $('#resultados')
  v.clearSearch(); saida.replaceChildren()
  if (!termo) return
  const contagem = el('p', { className: 'fraco' }, 'Buscando…'); saida.append(contagem)
  let n = 0
  for await (const r of v.search({ query: termo })) {
    if (minha !== busca || v !== view) return
    if (!r.subitems) continue
    if (r.label) saida.append(el('h3', {}, r.label))
    for (const s of r.subitems) {
      if (++n > 300) break
      saida.append(el('button', { className: 'resultado', onclick: () => irEFechar(s.cfi) }, s.excerpt.pre, el('mark', {}, s.excerpt.match), s.excerpt.post))
    }
    if (n > 300) break
  }
  contagem.textContent = n > 300 ? 'Primeiros 300 resultados' : n ? `${n} resultado${n > 1 ? 's' : ''}` : 'Nada encontrado.'
})

const indice = n => view.resolveNavigation(n.value)?.index
// Após a limpeza do texto, o trecho salvo pode estar deslocado em relação ao CFI.
async function ancorar(v, n, docs) {
  try {
    const { index, anchor } = v.resolveNavigation(n.cfi), secao = v.book.sections[index]
    if (!docs.has(index)) docs.set(index, await secao.createDocument())
    if (!v.book.foiLimpo) return n.cfi
    const doc = docs.get(index), so = s => s.replace(/\[\s*P[áa]g(?:ina|\.)?\s*\d+\s*\]/g, '').replace(/[\s-]+/g, '')
    const alvo = so(n.trecho)
    try { if (so(anchor(doc).toString()) === alvo) return n.cfi } catch { /* procura abaixo */ }
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT), mapa = []
    let texto = ''
    while (w.nextNode()) for (let i = 0; i < w.currentNode.data.length; i++) if (!/[\s-]/.test(w.currentNode.data[i])) { texto += w.currentNode.data[i]; mapa.push([w.currentNode, i]) }
    let melhor = -1, esperado = texto.length * .5
    try { const a = anchor(doc); esperado = mapa.findIndex(([no]) => a.startContainer === no || a.startContainer.contains?.(no)) } catch { /* sem pista */ }
    for (let k = texto.indexOf(alvo); alvo && k >= 0; k = texto.indexOf(alvo, k + 1)) if (melhor < 0 || Math.abs(k - esperado) < Math.abs(melhor - esperado)) melhor = k
    if (melhor < 0) return n.cfi
    const range = doc.createRange(), [a, da] = mapa[melhor], [b, db] = mapa[melhor + alvo.length - 1]
    range.setStart(a, da); range.setEnd(b, db + 1)
    return v.getCFI(index, range)
  } catch (e) { console.warn(e); return n.cfi }
}
async function carregarNotas() {
  const v = view, novas = await dados.notasDo(livro.id)
  if (v !== view) return
  const docs = new Map(), valores = await Promise.all(novas.map(n => ancorar(v, n, docs)))
  if (v !== view) return
  for (const n of notas.values()) await v.deleteAnnotation(n).catch(() => {})
  notas = new Map(novas.map((n, i) => [n.id, { ...n, value: valores[i] }]))
  for (const n of notas.values()) await v.addAnnotation(n).catch(console.warn)
  listarNotas()
}
function listarNotas() {
  const l = [...notas.values()]
  $('#exportar').hidden = !l.length
  $('#lista-notas').replaceChildren(...l.length ? l.map(n => el('li', { className: `nota ${n.cor}` },
    el('button', { className: 'ir', onclick: () => irEFechar(n.value) },
      el('small', {}, [n.capitulo, porcento(n.fracao)].filter(Boolean).join(' · ')),
      el('q', {}, n.trecho), n.nota ? el('span', { className: 'texto' }, n.nota) : null),
    el('button', { className: 'editar', onclick: () => editar(n) }, 'Editar')))
    : [el('li', { className: 'fraco' }, 'Toque em Anotar e escolha um trecho do livro.')])
}

const lerTrecho = (doc, range) => ({ doc, cfi: view.getCFI(view.renderer.getContents()[0].index, range),
  trecho: range.toString().replace(/\s+/g, ' ').trim() })

let anotando = false
function modoAnotar(v) {
  anotando = v
  const b = $('#modo-anotar')
  b.setAttribute('aria-pressed', v); b.textContent = v ? 'Cancelar' : 'Anotar'
  $('#dica').hidden = !v
  if (v) { fecharPainel(); barras(true) }
}
$('#modo-anotar').addEventListener('click', () => {
  const s = view?.renderer.getContents()[0]?.doc.getSelection()
  if (!anotando && s?.toString().trim()) return anotarTrecho(s.getRangeAt(0).startContainer.ownerDocument, s.getRangeAt(0))
  modoAnotar(!anotando)
})
function fraseEm(doc, { clientX: x, clientY: y, target }) {
  const bloco = target.closest?.('p, li, blockquote, dd, dt, td, figcaption, h1, h2, h3, h4, h5, h6, div')
  const p = doc.caretPositionFromPoint?.(x, y), r = p ? null : doc.caretRangeFromPoint?.(x, y)
  const no = p?.offsetNode ?? r?.startContainer, desvio = p?.offset ?? r?.startOffset
  if (!bloco || no?.nodeType !== 3 || !bloco.contains(no)) return null
  const nos = [], w = doc.createTreeWalker(bloco, NodeFilter.SHOW_TEXT)
  let texto = '', alvo = 0
  while (w.nextNode()) { if (w.currentNode === no) alvo = texto.length + desvio; nos.push([w.currentNode, texto.length]); texto += w.currentNode.data }
  if (!texto.trim()) return null
  let ini = 0, fim = texto.length
  if (Intl.Segmenter) {
    const f = new Intl.Segmenter(view.language?.canonical ?? 'pt-BR', { granularity: 'sentence' }).segment(texto).containing(Math.min(alvo, texto.length - 1))
    ini = f.index; fim = f.index + f.segment.length
  }
  while (/\s/.test(texto[ini])) ini++
  while (fim > ini && /\s/.test(texto[fim - 1])) fim--
  if (fim <= ini) return null
  const [a, da] = nos.findLast(([, d]) => d <= ini), [b, db] = nos.findLast(([, d]) => d < fim)
  const range = doc.createRange()
  range.setStart(a, ini - da); range.setEnd(b, fim - db)
  return range
}
function anotarTrecho(doc, range) {
  const t = lerTrecho(doc, range)
  modoAnotar(false); trecho = null; $('#selecao').hidden = true
  doc.getSelection()?.removeAllRanges()
  editar([...notas.values()].find(n => n.value === t.cfi) ?? { ...novaNota(t), nota: '', cor: 'amarelo' })
}
const novaNota = t => ({ livro_id: livro.id, cfi: t.cfi, trecho: t.trecho, capitulo: pos?.tocItem?.label?.trim() ?? '',
  fracao: pos?.fraction ?? 0, criado_em: Date.now(), apagado: 0 })

let trecho
function mostrarSelecao(doc) {
  const s = doc.getSelection(), range = s.getRangeAt(0)
  trecho = lerTrecho(doc, range)
  const c = $('#selecao'); c.hidden = false
  if (matchMedia('(pointer: coarse)').matches) { c.style.cssText = ''; return }
  const q = doc.defaultView.frameElement.getBoundingClientRect(), r = [...range.getClientRects()]
    .find(r => r.width && r.left + q.left >= 0 && r.left + q.left < innerWidth) ?? range.getBoundingClientRect()
  const x = Math.min(Math.max(8, q.left + r.left), innerWidth - c.offsetWidth - 8)
  const acima = q.top + r.top - c.offsetHeight - 8
  c.style.cssText = `left:${x}px;top:${acima > 8 ? acima : Math.min(q.top + r.bottom + 8, innerHeight - c.offsetHeight - 8)}px;bottom:auto;transform:none`
}
async function grifar(cor) {
  if (!trecho) return
  const t = trecho; trecho = null
  $('#selecao').hidden = true
  t.doc.getSelection()?.removeAllRanges()
  const igual = [...notas.values()].find(n => n.value === t.cfi)
  igual ? await dados.alterar('notas', igual.id, { cor })
    : await dados.alterar('notas', crypto.randomUUID(), { ...novaNota(t), nota: '', cor })
  await carregarNotas()
}
for (const b of document.querySelectorAll('#selecao [data-cor]')) b.addEventListener('click', () => grifar(b.dataset.cor))
$('#anotar').addEventListener('click', () => { if (trecho) anotarTrecho(trecho.doc, trecho.doc.getSelection().getRangeAt(0)) })
$('#copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(trecho.trecho); aviso('Copiado.') } catch { aviso('Não consegui copiar.') }
  $('#selecao').hidden = true
})
// Preserva a seleção ao tocar no menu.
$('#selecao').addEventListener('pointerdown', e => e.preventDefault())

let editando
function editar(n) {
  editando = n
  $('#editor q').textContent = n.trecho
  $('#texto-nota').value = n.nota
  $(`#editor input[value=${n.cor}]`).checked = true
  $('#apagar-nota').hidden = !n.id
  $('#editor').showModal()
  $('#texto-nota').focus()
}
$('#form-nota').addEventListener('submit', async e => {
  const acao = e.submitter?.value
  if (acao === 'cancelar') return
  const { id, value, ...nova } = editando
  await dados.alterar('notas', id ?? crypto.randomUUID(), acao === 'apagar' ? { apagado: 1 }
    : { ...(id ? {} : nova), nota: $('#texto-nota').value.trim(), cor: $('#editor input:checked').value })
  await carregarNotas()
})

export async function exportarNotas(l) {
  const ns = await dados.notasDo(l.id)
  if (!ns.length) return aviso('Este livro ainda não tem notas.')
  let cap
  const linhas = [`# ${l.titulo}`, l.autor, '']
  for (const n of ns) {
    if (n.capitulo !== cap) { cap = n.capitulo; if (cap) linhas.push(`## ${cap}`, '') }
    linhas.push(`> ${n.trecho}`, '')
    if (n.nota) linhas.push(n.nota, '')
  }
  if (window.marginaliaAndroid) {
    if (!window.marginaliaAndroid.exportar(l.titulo, linhas.join('\n'))) aviso('Não consegui abrir a exportação. Tente novamente.')
    return
  }
  const url = URL.createObjectURL(new Blob([linhas.join('\n')], { type: 'text/markdown' }))
  el('a', { href: url, download: `${l.titulo.replace(/[\\/:*?"<>|]/g, '').slice(0, 80)} - notas.md` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
$('#exportar').addEventListener('click', () => exportarNotas(livro))
aplicar()
