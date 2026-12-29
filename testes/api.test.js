import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const U = 'http://127.0.0.1:8799', SENHA = 'senha-so-de-teste'
const pasta = mkdtempSync(join(tmpdir(), 'leitor-'))
const cli = fileURLToPath(import.meta.resolve('wrangler'))
let srv, cookie = ''
const req = (c, o = {}) => fetch(U + c, { ...o, headers: { origin: U, cookie, ...o.headers } })
const post = (c, b, h) => req(c, { method: 'POST', body: JSON.stringify(b), headers: h })
const sync = async b => { const r = await post('/api/sync', b); assert.equal(r.status, 200); return r.json() }
const arq = Buffer.from('conteudo de teste'), id = createHash('sha256').update(arq).digest('hex')
const livro = x => ({ id, titulo: 'T', autor: 'A', tamanho: 17, criado_em: 1, atualizado_em: 100, apagado: 0, ...x })

before(async () => {
  execFileSync(process.execPath, [cli, 'd1', 'migrations', 'apply', 'leitor-epub', '--local', '--persist-to', pasta])
  srv = spawn(process.execPath, [cli, 'dev', '--local', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', pasta, '--var', `SENHA:${SENHA}`, '--var', 'SEGREDO_SESSAO:segredo-de-teste'], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { try { await fetch(U); return } catch { await new Promise(r => setTimeout(r, 500)) } }
  throw new Error('servidor não subiu')
})
after(async () => {
  if (srv && srv.exitCode === null && srv.signalCode === null) {
    const fim = once(srv, 'exit')
    srv.kill()
    await fim
  }
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5 })
})

test('sem login nada abre', async () => {
  assert.equal((await post('/api/sync', {})).status, 401)
  assert.equal((await req(`/api/livros/${id}/arquivo`)).status, 401)
  assert.equal((await post('/api/entrar', { senha: 'errada' })).status, 401)
  assert.equal((await req('/api/sync', { method: 'POST', body: '{}', headers: { cookie: `sessao=${Date.now() + 1e9}.${'0'.repeat(64)}` } })).status, 401)
})
test('login e origem', async () => {
  assert.equal((await post('/api/entrar', { senha: SENHA }, { origin: 'https://outro.site' })).status, 403)
  const r = await post('/api/entrar', { senha: SENHA })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  cookie = r.headers.get('set-cookie').split(';')[0]
})
test('vence a alteração mais recente', async () => {
  const p = x => ({ livro_id: id, cfi: 'epubcfi(/6/2)', fracao: .1, atualizado_em: 100, ...x })
  await sync({ desde: 0, livros: [livro()], progresso: [p({ fracao: .5, atualizado_em: 200 })] })
  const r = await sync({ desde: 0, progresso: [p({ fracao: .2, atualizado_em: 150 })] })
  assert.equal(r.progresso[0].fracao, .5)
  assert.equal((await sync({ desde: r.cursor })).progresso.length, 0)
})
test('notas inválidas são ignoradas e apagadas chegam aos outros', async () => {
  const n = { id: randomUUID(), livro_id: id, cfi: 'epubcfi(/6/2)', trecho: "d'água <b>", nota: 'ç', cor: 'azul', criado_em: 1, atualizado_em: 10 }
  let r = await sync({ desde: 0, notas: [n, { id: 'x' }, null] })
  assert.equal(r.notas.length, 1); assert.equal(r.notas[0].trecho, "d'água <b>")
  const c = r.cursor
  r = await sync({ desde: c, notas: [{ ...n, apagado: 1, atualizado_em: 20 }] })
  assert.equal(r.notas[0].apagado, 1)
})
test('relógio adiantado não trava o registro', async () => {
  const r = await sync({ desde: 0, livros: [livro({ titulo: 'Futuro', atualizado_em: Date.now() + 1e10 })] })
  assert.ok(r.livros[0].atualizado_em <= Date.now())
})
test('arquivo: integridade, ida e volta, remoção', async () => {
  const put = body => req(`/api/livros/${id}/arquivo`, { method: 'PUT', body })
  assert.notEqual((await put('corrompido')).status, 200)
  assert.equal((await put(arq)).status, 200)
  assert.deepEqual(Buffer.from(await (await req(`/api/livros/${id}/arquivo`)).arrayBuffer()), arq)
  await new Promise(r => setTimeout(r, 5))
  await sync({ desde: 0, livros: [livro({ apagado: 1, atualizado_em: Date.now() })] })
  assert.equal((await req(`/api/livros/${id}/arquivo`)).status, 404)
  assert.equal((await put(arq)).status, 404)
})
test('bloqueia força bruta', async () => {
  let s; for (let i = 0; i < 12; i++) s = (await post('/api/entrar', { senha: 'x' })).status
  assert.equal(s, 429)
})
