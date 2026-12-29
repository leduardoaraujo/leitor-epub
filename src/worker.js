const DIA = 86400_000
const VALIDADE = 180 * DIA
const MAX_ARQUIVO = 95 * 1024 * 1024
const MAX_CAPA = 1024 * 1024
const MAX_LINHAS = 500
const enc = new TextEncoder()

class Erro extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status }
}
const json = (dados, status = 200, headers = {}) =>
  Response.json(dados, { status, headers: { 'cache-control': 'no-store', ...headers } })

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const deHex = s => new Uint8Array((s.match(/../g) ?? []).map(x => parseInt(x, 16)))

// Alterar a senha invalida todas as sessões.
const chaveSessao = env => crypto.subtle.importKey('raw',
  enc.encode(`${env.SEGREDO_SESSAO}\n${env.SENHA}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

async function criarSessao(env) {
  const expira = String(Date.now() + VALIDADE)
  return `${expira}.${hex(await crypto.subtle.sign('HMAC', await chaveSessao(env), enc.encode(expira)))}`
}
async function sessaoValida(req, env) {
  const m = /(?:^|;\s*)sessao=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(req.headers.get('cookie') ?? '')
  if (!m || Number(m[1]) < Date.now()) return false
  return crypto.subtle.verify('HMAC', await chaveSessao(env), deHex(m[2]), enc.encode(m[1]))
}
async function mesmaSenha(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}
const cookie = (req, valor, idade) =>
  `sessao=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${idade}` +
  (new URL(req.url).protocol === 'https:' ? '; Secure' : '')

// Agrupa endereços IPv6 pelo prefixo /64 para limitar tentativas.
const origemDe = req => {
  const ip = req.headers.get('cf-connecting-ip') ?? 'local'
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
}
async function entrar(req, env) {
  const { senha } = await lerJson(req, 2000)
  if (typeof senha !== 'string') throw new Erro(400, 'Digite a senha.')
  const ip = origemDe(req), agora = Date.now()
  const { n } = await env.DB.prepare(`INSERT INTO tentativas VALUES (?1, 1, ?3)
    ON CONFLICT (ip) DO UPDATE SET n = CASE WHEN ate < ?2 THEN 1 ELSE n + 1 END,
      ate = CASE WHEN ate < ?2 THEN ?3 ELSE ate END RETURNING n`)
    .bind(ip, agora, agora + 15 * 60_000).first()
  if (n > 10) throw new Erro(429, 'Muitas tentativas. Espere 15 minutos e tente de novo.')
  if (!await mesmaSenha(senha, env.SENHA)) throw new Erro(401, 'Senha incorreta.')
  await env.DB.prepare('DELETE FROM tentativas WHERE ip = ?1 OR ate < ?2').bind(ip, agora).run()
  return json({ ok: true }, 200, { 'set-cookie': cookie(req, await criarSessao(env), VALIDADE / 1000) })
}

async function lerJson(req, max) {
  const texto = await req.text()
  if (texto.length > max) throw new Erro(413, 'Envio grande demais.')
  try { return JSON.parse(texto) ?? {} } catch { throw new Erro(400, 'Envio inválido.') }
}
const ID_LIVRO = /^[0-9a-f]{64}$/
const ID_NOTA = /^[0-9a-f-]{36}$/
const CORES = ['amarelo', 'verde', 'azul', 'rosa']
const texto = (v, max) => typeof v === 'string' ? v.slice(0, max) : ''
const num = (v, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0
const cfi = v => typeof v === 'string' && v.startsWith('epubcfi(') && v.length <= 4000

export const validar = {
  livros: (x, t) => ID_LIVRO.test(x?.id) && {
    id: x.id, titulo: texto(x.titulo, 500) || 'Sem título', autor: texto(x.autor, 500),
    tamanho: Math.trunc(num(x.tamanho)), criado_em: Math.trunc(num(x.criado_em, t)),
    atualizado_em: Math.trunc(num(x.atualizado_em, t)), apagado: x.apagado ? 1 : 0 },
  progresso: (x, t) => ID_LIVRO.test(x?.livro_id) && cfi(x.cfi) && {
    livro_id: x.livro_id, cfi: x.cfi, fracao: num(x.fracao, 1), atualizado_em: Math.trunc(num(x.atualizado_em, t)) },
  notas: (x, t) => ID_NOTA.test(x?.id) && ID_LIVRO.test(x.livro_id) && cfi(x.cfi) && {
    id: x.id, livro_id: x.livro_id, cfi: x.cfi, trecho: texto(x.trecho, 10000), nota: texto(x.nota, 20000),
    cor: CORES.includes(x.cor) ? x.cor : 'amarelo', capitulo: texto(x.capitulo, 500), fracao: num(x.fracao, 1),
    criado_em: Math.trunc(num(x.criado_em, t)), atualizado_em: Math.trunc(num(x.atualizado_em, t)), apagado: x.apagado ? 1 : 0 },
}
const TABELAS = {
  livros: ['id', 'titulo', 'autor', 'tamanho', 'criado_em', 'atualizado_em', 'apagado'],
  progresso: ['livro_id', 'cfi', 'fracao', 'atualizado_em'],
  notas: ['id', 'livro_id', 'cfi', 'trecho', 'nota', 'cor', 'capitulo', 'fracao', 'criado_em', 'atualizado_em', 'apagado'],
}
// Agrupa as alterações por tabela para reduzir o número de consultas ao D1.
const gravar = Object.fromEntries(Object.entries(TABELAS).map(([tabela, cols]) => [tabela, `
  INSERT INTO ${tabela} (${cols.join(', ')}, seq)
  SELECT ${cols.map(c => `json_extract(value, '$.${c}')`).join(', ')}, (SELECT n FROM contador)
  FROM json_each(?1) WHERE true
  ON CONFLICT (${cols[0]}) DO UPDATE SET ${[...cols.slice(1), 'seq'].map(c => `${c} = excluded.${c}`).join(', ')}
  WHERE excluded.atualizado_em > ${tabela}.atualizado_em`]))

async function sincronizar(req, env) {
  const corpo = await lerJson(req, 4_000_000)
  const desde = Math.trunc(num(corpo.desde)), agora = Date.now()
  const cmds = []
  for (const tabela of Object.keys(TABELAS)) {
    const lista = Array.isArray(corpo[tabela]) ? corpo[tabela] : []
    if (lista.length > MAX_LINHAS) throw new Erro(413, 'Envio grande demais.')
    const linhas = lista.map(x => validar[tabela](x, agora)).filter(Boolean)
    if (linhas.length) cmds.push(env.DB.prepare(gravar[tabela]).bind(JSON.stringify(linhas)))
  }
  if (cmds.length) cmds.unshift(env.DB.prepare('UPDATE contador SET n = n + 1'))
  const nomes = Object.keys(TABELAS)
  // A leitura e a gravação do cursor precisam compartilhar a mesma transação.
  const r = (await env.DB.batch([...cmds,
    env.DB.prepare('SELECT n FROM contador'),
    ...nomes.map(t => env.DB.prepare(`SELECT * FROM ${t} WHERE seq > ?1`).bind(desde)),
  ])).slice(cmds.length)
  const saida = { cursor: r[0].results[0].n }
  nomes.forEach((t, i) => { saida[t] = r[i + 1].results })

  // Confirma a remoção antes de apagar o arquivo que outro aparelho pode ter reenviado.
  const pedidos = new Set((Array.isArray(corpo.livros) ? corpo.livros : []).filter(l => l?.apagado).map(l => l.id))
  const sumir = saida.livros.filter(l => l.apagado && l.tem_arquivo + l.tem_capa > 0 && pedidos.has(l.id)).map(l => l.id)
  if (sumir.length) {
    await env.ARQUIVOS.delete(sumir.flatMap(id => [`livros/${id}`, `capas/${id}`]))
    await env.DB.prepare(`UPDATE livros SET tem_arquivo = 0, tem_capa = 0
      WHERE apagado = 1 AND id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(sumir)).run()
  }
  return json(saida)
}

async function arquivo(req, env, id, tipo) {
  const capa = tipo === 'capa'
  const chave = `${capa ? 'capas' : 'livros'}/${id}`
  if (req.method === 'GET') {
    const obj = await env.ARQUIVOS.get(chave)
    if (!obj) throw new Erro(404, 'Arquivo não encontrado.')
    return new Response(obj.body, { headers: {
      'content-type': capa ? 'image/jpeg' : 'application/epub+zip',
      'content-length': String(obj.size),
      'content-disposition': capa ? 'inline' : 'attachment',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store' } })
  }
  if (req.method !== 'PUT') throw new Erro(405, 'Método não permitido.')
  const tamanho = Number(req.headers.get('content-length'))
  if (!tamanho || !req.body) throw new Erro(411, 'Arquivo vazio.')
  if (tamanho > (capa ? MAX_CAPA : MAX_ARQUIVO)) throw new Erro(413, 'O arquivo passa do limite de 95 MB.')
  const existe = await env.DB.prepare('SELECT 1 FROM livros WHERE id = ?1 AND apagado = 0').bind(id).first()
  if (!existe) throw new Erro(404, 'Livro não encontrado.')
  await env.ARQUIVOS.put(chave, req.body, capa ? {} : { sha256: id })
  await env.DB.batch([
    env.DB.prepare('UPDATE contador SET n = n + 1'),
    env.DB.prepare(`UPDATE livros SET ${capa ? 'tem_capa' : 'tem_arquivo'} = 1, seq = (SELECT n FROM contador)
      WHERE id = ?1`).bind(id),
  ])
  return json({ ok: true })
}

async function api(req, env) {
  const { pathname, origin } = new URL(req.url)
  if (!env.SENHA || env.SENHA.length < 10 || !env.SEGREDO_SESSAO)
    throw new Erro(500, 'Servidor sem senha configurada (mínimo de 10 caracteres).')
  if (req.method !== 'GET' && req.headers.get('origin') !== origin) throw new Erro(403, 'Origem não permitida.')
  const rota = `${req.method} ${pathname}`
  if (rota === 'POST /api/entrar') return entrar(req, env)
  if (rota === 'POST /api/sair') return json({ ok: true }, 200, { 'set-cookie': cookie(req, '', 0) })
  if (!await sessaoValida(req, env)) throw new Erro(401, 'Entre com sua senha.')
  if (rota === 'POST /api/sync') return sincronizar(req, env)
  const m = /^\/api\/livros\/([0-9a-f]{64})\/(arquivo|capa)$/.exec(pathname)
  if (m) return arquivo(req, env, m[1], m[2])
  throw new Erro(404, 'Não encontrado.')
}

export default {
  async fetch(req, env) {
    try { return await api(req, env) } catch (e) {
      if (e instanceof Erro) return json({ erro: e.message }, e.status)
      console.error(e)
      return json({ erro: 'Erro no servidor.' }, 500)
    }
  },
}
