const abrir = new Promise((ok, falha) => {
  const r = indexedDB.open('marginalia', 1)
  r.onupgradeneeded = () => {
    const db = r.result
    db.createObjectStore('livros', { keyPath: 'id' })
    db.createObjectStore('progresso', { keyPath: 'livro_id' })
    db.createObjectStore('notas', { keyPath: 'id' }).createIndex('livro_id', 'livro_id')
    db.createObjectStore('arquivos')
    db.createObjectStore('capas')
    db.createObjectStore('meta')
  }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => falha(r.error)
})
const pedido = r => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error) })
async function transacao(lojas, modo, fn) {
  const t = (await abrir).transaction(lojas, modo)
  const fim = new Promise((ok, falha) => { t.oncomplete = ok; t.onerror = t.onabort = () => falha(t.error) })
  const v = await fn(n => t.objectStore(n))
  await fim
  return v
}
export const ler = (loja, k) => transacao([loja], 'readonly', s => pedido(s(loja).get(k)))
export const todos = loja => transacao([loja], 'readonly', s => pedido(s(loja).getAll()))
export const chaves = loja => transacao([loja], 'readonly', s => pedido(s(loja).getAllKeys()))
export const guardar = (loja, v, k) => transacao([loja], 'readwrite', s => pedido(s(loja).put(v, k)))
export const remover = (loja, k) => transacao([loja], 'readwrite', s => pedido(s(loja).delete(k)))
export const notasDo = async id => (await transacao(['notas'], 'readonly',
  s => pedido(s('notas').index('livro_id').getAll(id)))).filter(n => !n.apagado).sort((a, b) => a.fracao - b.fracao)

const TABELAS = { livros: 'id', progresso: 'livro_id', notas: 'id' }
export const eventos = new EventTarget()
const avisar = (nome, detail) => eventos.dispatchEvent(new CustomEvent(nome, { detail }))

export async function alterar(tabela, id, mudancas) {
  const linha = await transacao([tabela], 'readwrite', async s => {
    const antes = await pedido(s(tabela).get(id))
    const nova = { ...antes, [TABELAS[tabela]]: id, ...mudancas, pendente: 1,
      // Mantém a ordem das edições mesmo se o relógio local atrasar.
      atualizado_em: Math.max(Date.now(), (antes?.atualizado_em ?? 0) + 1) }
    await pedido(s(tabela).put(nova))
    return nova
  })
  agendar()
  return linha
}

export class ErroRede extends Error {}
export async function chamar(caminho, opts = {}) {
  let r
  try { r = await fetch(caminho, opts) } catch { throw new ErroRede('Sem conexão.') }
  if (r.ok) return r
  const { erro } = await r.json().catch(() => ({}))
  if (r.status === 401 && caminho !== '/api/entrar') { situacao('login'); avisar('login') }
  throw Object.assign(new Error(erro ?? 'Erro no servidor.'), { status: r.status })
}
const post = (caminho, corpo, extra) => chamar(caminho,
  { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), ...extra })

export async function entrar(senha) { await post('/api/entrar', { senha }); await guardar('meta', true, 'logado') }
export async function sair() {
  await post('/api/sair', {})
  await transacao(['livros', 'progresso', 'notas', 'arquivos', 'capas', 'meta'], 'readwrite', async s => {
    for (const l of ['livros', 'progresso', 'notas', 'arquivos', 'capas', 'meta']) s(l).clear()
  })
}
export const pendencias = async () => {
  const [l, p, n, arqs] = await Promise.all([todos('livros'), todos('progresso'), todos('notas'), chaves('arquivos')])
  return [...l, ...p, ...n].filter(x => x.pendente).length +
    l.filter(x => !x.apagado && !x.tem_arquivo && arqs.includes(x.id)).length
}

let estado = 'ok'
export const situacaoAtual = () => estado
function situacao(s) { estado = s; avisar('situacao', s) }

let timer, rodando, denovo
export function agendar(ms = 1500) { clearTimeout(timer); timer = setTimeout(() => sincronizar().catch(() => {}), ms) }

export function sincronizar() {
  if (rodando) { denovo = true; return rodando }
  clearTimeout(timer)
  rodando = (async () => {
    if (!await ler('meta', 'logado')) { rodando = null; return }
    situacao('enviando')
    try {
      do { denovo = false; while (await rodada()); } while (denovo)
      await arquivosPendentes()
      situacao('ok')
    } catch (e) {
      puxou = false
      if (estado !== 'login') situacao(e instanceof ErroRede ? 'offline' : 'erro')
      throw e
    } finally { rodando = null }
  })()
  return rodando
}

const LOTE = 200
let puxou = false
async function rodada() {
  const corpo = { desde: await ler('meta', 'cursor') ?? 0 }
  let mais = false
  for (const t of Object.keys(TABELAS)) {
    // Na reconexão, busca a posição remota antes de enviar as alterações locais.
    const p = puxou ? (await todos(t)).filter(x => x.pendente) : []
    corpo[t] = p.slice(0, LOTE)
    mais ||= p.length > LOTE
  }
  const r = await (await post('/api/sync', corpo)).json()
  const mudou = {}
  await transacao([...Object.keys(TABELAS), 'arquivos', 'capas', 'meta'], 'readwrite', async s => {
    for (const [t, k] of Object.entries(TABELAS)) {
      const enviados = new Map(corpo[t].map(x => [x[k], x.atualizado_em]))
      for (const [id, quando] of enviados) {
        const x = await pedido(s(t).get(id))
        if (x?.atualizado_em === quando) { x.pendente = 0; s(t).put(x) }
      }
      for (const x of r[t]) {
        const local = await pedido(s(t).get(x[k]))
        if (local?.pendente) {
          // Preserva edições feitas durante a requisição.
          if (t === 'progresso' && x.cfi !== local.cfi) (mudou[t] ??= []).push(x)
          if (t === 'livros') s(t).put({ ...local, tem_arquivo: x.tem_arquivo, tem_capa: x.tem_capa })
          continue
        }
        s(t).put({ ...x, pendente: 0 })
        if (t === 'livros' && x.apagado) { s('arquivos').delete(x.id); s('capas').delete(x.id) }
        if (local?.atualizado_em !== x.atualizado_em || t === 'livros') (mudou[t] ??= []).push(x)
      }
    }
    s('meta').put(r.cursor, 'cursor')
  })
  if (Object.keys(mudou).length) avisar('mudou', mudou)
  if (!puxou) return puxou = true
  return mais
}

const recusados = new Set()
async function arquivosPendentes() {
  const locais = new Set(await chaves('arquivos'))
  let enviou = false
  for (const l of await todos('livros')) {
    if (l.apagado || l.pendente) continue
    const capa = await ler('capas', l.id)
    if (!l.tem_arquivo && locais.has(l.id) && !recusados.has(l.id)) {
      try {
        await chamar(`/api/livros/${l.id}/arquivo`, { method: 'PUT', body: await ler('arquivos', l.id) })
        enviou = true
      } catch (e) {
        if (e instanceof ErroRede || e.status === 401) throw e
        recusados.add(l.id)
        avisar('aviso', `"${l.titulo}" ficou só neste aparelho: ${e.message}`)
      }
    }
    if (!l.tem_capa && capa) { await chamar(`/api/livros/${l.id}/capa`, { method: 'PUT', body: capa }); enviou = true }
    if (l.tem_capa && !capa) {
      const b = await (await chamar(`/api/livros/${l.id}/capa`)).arrayBuffer()
      await guardar('capas', b, l.id)
      avisar('mudou', { livros: [l] })
    }
  }
  if (enviou) await rodada()
}

async function despedida() {
  const corpo = { desde: Number.MAX_SAFE_INTEGER, livros: [] }
  for (const t of ['progresso', 'notas']) corpo[t] = (await todos(t)).filter(x => x.pendente).slice(0, 20)
  if (corpo.progresso.length + corpo.notas.length && JSON.stringify(corpo).length < 30000)
    post('/api/sync', corpo, { keepalive: true }).catch(() => {})
}
export function ligarSincronizacao() {
  document.addEventListener('visibilitychange', () => document.hidden ? despedida() : agendar(0))
  addEventListener('online', () => agendar(0))
  setInterval(() => { if (!document.hidden) agendar(0) }, 60_000)
}

export async function arquivoDo(livro) {
  const local = await ler('arquivos', livro.id)
  if (local) return local
  const buf = await (await chamar(`/api/livros/${livro.id}/arquivo`)).arrayBuffer()
  await guardar('arquivos', buf, livro.id)
  return buf
}
