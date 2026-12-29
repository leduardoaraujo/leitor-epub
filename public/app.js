import * as dados from './dados.js'
import { $, el, aviso, porcento, perguntar, textoDe } from './ui.js'
import { abrirLeitor, fecharLeitor, exportarNotas } from './leitor.js'

const mostrar = tela => { document.body.dataset.tela = tela }
const hexDe = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')

const urls = new Map()
async function desenhar() {
  const [livros, progresso, locais] = await Promise.all([dados.todos('livros'), dados.todos('progresso'), dados.chaves('arquivos')])
  const prog = new Map(progresso.map(p => [p.livro_id, p]))
  const busca = $('#filtro').value.trim().toLocaleLowerCase('pt-BR')
  const vivos = livros.filter(l => !l.apagado)
  const quando = l => Math.max(prog.get(l.id)?.atualizado_em ?? 0, l.criado_em)
  const lista = vivos.filter(l => `${l.titulo} ${l.autor}`.toLocaleLowerCase('pt-BR').includes(busca)).sort((a, b) => quando(b) - quando(a))
  const recente = vivos.filter(l => prog.has(l.id)).sort((a, b) => quando(b) - quando(a))[0]
  $('#continuar').hidden = !recente
  if (recente) { $('#continuar').href = `#/ler/${recente.id}`; $('#continuar').title = recente.titulo }
  $('#vazio').hidden = lista.length > 0
  $('#vazio h2').textContent = vivos.length ? 'Nenhum livro encontrado' : 'Sua estante está vazia'
  $('#vazio p').textContent = vivos.length ? 'Tente outra parte do título ou do autor.' : 'Adicione um EPUB ou arraste o arquivo para cá. Ele aparece nos seus outros aparelhos.'
  $('#adicionar-vazio').hidden = vivos.length > 0
  for (const l of lista) if (!urls.has(l.id)) {
    const c = await dados.ler('capas', l.id)
    if (c) urls.set(l.id, URL.createObjectURL(new Blob([c], { type: 'image/jpeg' })))
  }
  itens = lista.map(l => ({ l, f: prog.get(l.id)?.fracao, baixado: locais.includes(l.id) }))
  await montarEstante()
}

let itens = [], filas = [], vigia, montagem = 0, estante3d, larguraAntes, esperaTamanho
async function montarEstante() {
  const minha = ++montagem, ul = $('#livros')
  if (document.body.dataset.tela !== 'biblioteca') return
  estante3d ??= await import('./estante.js').catch(() => null)
  if (minha !== montagem) return
  const tresD = !!estante3d?.disponivel(), largura = ul.clientWidth
  ul.classList.toggle('plana', !tresD)
  const cartoes = itens.map(({ l, f, baixado }) => el('li', {},
    el('a', { className: 'livro', href: `#/ler/${l.id}`, title: [l.titulo, l.autor].filter(Boolean).join('\n'),
      ariaLabel: [l.titulo, l.autor].filter(Boolean).join(', ') },
      tresD ? null : urls.has(l.id) ? el('img', { src: urls.get(l.id), alt: '' }) : el('span', { className: 'semcapa' }, l.titulo)),
    el('div', { className: 'etiqueta' }, el('span', { className: 'titulo' }, l.titulo),
      el('span', { className: 'estado' }, f == null ? 'novo' : porcento(f)),
      el('button', { className: 'mais', ariaLabel: `Opções de ${l.titulo}`, onclick: () => opcoes(l, baixado) }, '⋯'))))
  const quadro = el('li', { className: 'quadro' }, el('h1', { className: 'marca' }, 'Marginália'))
  if (!tresD) return ul.replaceChildren(quadro, ...cartoes)

  const m = estante3d.medir(largura, itens.length, innerHeight - parseFloat(getComputedStyle(ul).paddingTop)), n = m.filas
  quadro.style.gridColumn = `span ${m.quadro}`
  const tema = document.documentElement.dataset.tema || 'claro', novas = []
  const vaga = i => i + m.quadro, noLugar = itens.map((x, i) => ({ l: x.l, fila: Math.floor(vaga(i) / m.cols), col: vaga(i) % m.cols }))
  const quadros = Array.from({ length: n }, (_, i) => {
    const c = el('canvas', { className: 'fila' })
    c.style.top = `${i * m.alt}px`; c.style.height = `${m.alt}px`
    c.fila = new estante3d.Fila(c, noLugar.filter(x => x.fila === i), m, tema, urls, i === 0)
    novas.push(c.fila)
    return c
  })
  const rodape = el('canvas', { className: 'fila' })
  rodape.style.top = `${n * m.alt}px`; rodape.style.height = `${m.rodape}px`
  cartoes.forEach((li, i) => {
    const a = li.firstChild, fila = novas[noLugar[i].fila], k = fila.livros.indexOf(noLugar[i])
    a.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const r = a.getBoundingClientRect(); fila.apontar(k, (e.clientX - r.left) / r.width * 2 - 1) } })
    a.addEventListener('pointerleave', () => fila.apontar(-1))
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) fila.apontar(k) })
    a.addEventListener('blur', () => fila.apontar(-1))
  })
  // Renderiza as filas visíveis antes da troca para evitar uma tela vazia.
  await Promise.all(quadros.filter((_, i) => i * m.alt < scrollY + innerHeight).map(c => { c.pronta = true; return c.fila.preparar() }))
  if (minha !== montagem) return novas.forEach(f => f.soltar())
  estante3d.desenharRodape(rodape, m, tema)
  for (const [k, v] of Object.entries({ '--cols': m.cols, '--lado': `${m.margem}px`, '--fila': `${m.alt}px`, '--borda': `${m.borda}px` })) ul.style.setProperty(k, v)
  ul.style.height = `${n * m.alt + m.rodape}px`
  ul.replaceChildren(el('li', { className: 'movel', ariaHidden: 'true' }, ...quadros, rodape), quadro, ...cartoes)
  filas.forEach(f => f.soltar()); filas = novas
  vigia?.disconnect()
  vigia = new IntersectionObserver(es => { for (const { isIntersecting, target: c } of es) if (isIntersecting && !c.pronta) { c.pronta = true; c.fila.preparar() } }, { rootMargin: '600px' })
  quadros.forEach(c => vigia.observe(c))
}
new ResizeObserver(([{ contentRect: { width } }]) => {
  if (!width || Math.abs(width - larguraAntes) < 1) return
  larguraAntes = width; clearTimeout(esperaTamanho); esperaTamanho = setTimeout(montarEstante, 120)
}).observe($('#livros'))
// Ignora pequenas variações de altura causadas pela barra do navegador.
let alturaAntes = innerHeight
addEventListener('resize', () => {
  if (Math.abs(innerHeight - alturaAntes) < 130) return
  alturaAntes = innerHeight; clearTimeout(esperaTamanho); esperaTamanho = setTimeout(montarEstante, 120)
})

function opcoes(l, baixado) {
  const d = $('#opcoes')
  const item = (nome, fazer, classe) => el('button', { className: classe ?? '', onclick: async () => {
    d.close(); try { await fazer() } catch (e) { aviso(e.message) } } }, nome)
  d.replaceChildren(el('h2', {}, l.titulo),
    item('Exportar notas (Markdown)', () => exportarNotas(l)),
    !baixado ? item('Baixar para ler offline', async () => { aviso('Baixando…'); await dados.arquivoDo(l); aviso('Pronto para ler offline.'); desenhar() })
      : l.tem_arquivo ? item('Tirar deste aparelho', async () => { await dados.remover('arquivos', l.id); desenhar() }) : '',
    item('Remover de todos os aparelhos', async () => {
      if (!await perguntar('Remover o livro?', `"${l.titulo}" sai de todos os aparelhos. Se você adicionar o mesmo arquivo de novo, as notas e a posição voltam.`, 'Remover')) return
      await dados.alterar('livros', l.id, { apagado: 1 })
      await dados.remover('arquivos', l.id); await dados.remover('capas', l.id)
      urls.delete(l.id); desenhar()
    }, 'perigo'),
    el('button', { onclick: () => d.close() }, 'Fechar'))
  d.showModal()
}

async function miniatura(blob) {
  try {
    const img = await createImageBitmap(blob)
    const escala = Math.min(1, 400 / img.width)
    const c = el('canvas', { width: Math.round(img.width * escala), height: Math.round(img.height * escala) })
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    const jpg = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .82))
    return await jpg.arrayBuffer()
  } catch { return null }
}

async function adicionar(files) {
  const { makeBook } = await import('./vendor/foliate/view.js')
  let ok = 0
  for (const f of files) {
    try {
      if (!/\.epub$/i.test(f.name)) throw new Error('não é um arquivo EPUB')
      aviso(`Adicionando ${f.name}…`, null, 60000)
      const buf = await f.arrayBuffer()
      const id = hexDe(await crypto.subtle.digest('SHA-256', buf))
      const antes = await dados.ler('livros', id)
      const livro = await makeBook(new File([buf], 'livro.epub'))
      if (!livro.sections?.length) throw new Error('o arquivo está vazio ou danificado')
      const blob = await livro.getCover?.()
      const capa = blob && await miniatura(blob)
      await dados.guardar('arquivos', buf, id)
      if (capa) { await dados.guardar('capas', capa, id); urls.delete(id) }
      if (!antes || antes.apagado) await dados.alterar('livros', id, {
        titulo: textoDe(livro.metadata?.title) || f.name.replace(/\.epub$/i, ''), autor: textoDe(livro.metadata?.author),
        tamanho: buf.byteLength, criado_em: Date.now(), apagado: 0, tem_arquivo: 0, tem_capa: 0 })
      livro.destroy?.()
      ok++
    } catch (e) { console.error(e); aviso(`${f.name}: ${e.message}`); await new Promise(r => setTimeout(r, 1500)) }
  }
  if (ok) { aviso(ok === 1 ? 'Livro adicionado.' : `${ok} livros adicionados.`); navigator.storage?.persist?.() }
  await desenhar()
}

async function rota() {
  await fecharLeitor()
  if (!await dados.ler('meta', 'logado')) return mostrar('login')
  const id = /^#\/ler\/([0-9a-f]{64})$/.exec(location.hash)?.[1]
  const livro = id && await dados.ler('livros', id)
  if (livro && !livro.apagado) {
    mostrar('leitor')
    try { return await abrirLeitor(livro) } catch (e) {
      console.error(e); await fecharLeitor(); history.replaceState(null, '', '#/')
      aviso(e instanceof dados.ErroRede ? 'Este livro ainda não foi baixado. Conecte-se para abrir.' : `Não consegui abrir: ${e.message}`)
    }
  }
  document.title = 'Marginália'
  mostrar('biblioteca')
  await desenhar()
}

$('#form-login').addEventListener('submit', async e => {
  e.preventDefault()
  const b = $('#form-login button'); b.disabled = true; $('#erro-login').textContent = ''
  try {
    await dados.entrar($('#senha').value)
    $('#senha').value = ''
    await rota(); dados.sincronizar().catch(() => {})
  } catch (err) { $('#erro-login').textContent = err.message } finally { b.disabled = false }
})
$('#adicionar').addEventListener('click', () => $('#arquivo').click())
$('#adicionar-vazio').addEventListener('click', () => $('#arquivo').click())
$('#arquivo').addEventListener('change', async e => { const f = [...e.target.files]; e.target.value = ''; await adicionar(f) })
$('#filtro').addEventListener('input', () => { scrollTo(0, 0); desenhar() })
function buscar(abre) {
  $('#busca-estante').hidden = !abre; $('.atalhos').hidden = abre
  if (abre) return $('#filtro').focus()
  if ($('#filtro').value) { $('#filtro').value = ''; desenhar() }
  $('#abrir-busca').focus({ focusVisible: false })
}
$('#abrir-busca').addEventListener('click', () => buscar(true))
$('#fechar-busca').addEventListener('click', () => buscar(false))
$('#busca-estante').addEventListener('submit', e => { e.preventDefault(); $('#filtro').blur() })
addEventListener('keydown', e => {
  if (document.body.dataset.tela !== 'biblioteca' || document.querySelector('dialog[open]')) return
  if (e.key === 'Escape' && !$('#busca-estante').hidden) { e.preventDefault(); buscar(false) }
  else if (e.key === '/' && !e.target.closest('input')) { e.preventDefault(); buscar(true) }
})
$('#abrir-ajustes').addEventListener('click', () => $('#ajustes').showModal())
$('#fechar-ajustes').addEventListener('click', () => $('#ajustes').close())
$('#ajustes').addEventListener('click', e => { if (e.target === $('#ajustes')) $('#ajustes').close() })
for (const b of document.querySelectorAll('#ajustes [data-pref=tema]')) b.addEventListener('click', () => montarEstante())
$('#sair').addEventListener('click', async () => {
  const n = await dados.pendencias()
  if (!await perguntar('Sair deste aparelho?', n ? `Há ${n} alteração(ões) que ainda não foram enviadas e serão perdidas.` : 'Os livros baixados saem daqui. Tudo continua salvo na nuvem.', 'Sair')) return
  try { await dados.sair(); location.hash = ''; location.reload() } catch (e) { aviso(e.message) }
})
$('#situacao').addEventListener('click', () => dados.sincronizar().catch(e => aviso(e.message)))
addEventListener('dragover', e => { if (document.body.dataset.tela === 'biblioteca') { e.preventDefault(); document.body.classList.add('soltando') } })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('soltando') })
addEventListener('drop', e => {
  if (document.body.dataset.tela !== 'biblioteca') return
  e.preventDefault(); document.body.classList.remove('soltando'); adicionar([...e.dataTransfer.files])
})
addEventListener('hashchange', rota)

dados.eventos.addEventListener('situacao', ({ detail }) => {
  const b = $('#situacao')
  b.textContent = { ok: 'Sincronizado', enviando: 'Sincronizando…', offline: 'Offline', erro: 'Falha ao sincronizar', login: 'Entre de novo' }[detail]
  b.dataset.s = detail
  $('#abrir-ajustes').dataset.s = detail
  $('#abrir-ajustes').title = b.textContent ?? ''
})
dados.eventos.addEventListener('mudou', () => { if (document.body.dataset.tela === 'biblioteca') desenhar() })
dados.eventos.addEventListener('aviso', e => aviso(e.detail))
dados.eventos.addEventListener('login', async () => { await fecharLeitor(); mostrar('login') })

if (!window.marginaliaAndroid && 'serviceWorker' in navigator && (location.hostname !== 'localhost' || localStorage.sw)) navigator.serviceWorker.register('/sw.js')
dados.ligarSincronizacao()
await rota()
if (await dados.ler('meta', 'logado')) dados.sincronizar().catch(() => {})
