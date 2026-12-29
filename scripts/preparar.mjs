import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative, sep } from 'node:path'

const raiz = new URL('../public/', import.meta.url)
const fora = /^(_headers|sw\.js|sw-lista\.js)$|\.txt$|\.DS_Store$/
const arquivos = readdirSync(raiz, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile())
  .map(f => relative(fileURLToPath(raiz), join(f.parentPath, f.name)).split(sep).join('/'))
  .filter(f => !fora.test(f)).sort()
const hash = createHash('sha256')
for (const f of [...arquivos, '_headers']) hash.update(f).update(readFileSync(new URL(f, raiz)))
const lista = arquivos.map(f => f === 'index.html' ? '/' : `/${f}`)
writeFileSync(new URL('sw-lista.js', raiz),
  `self.VERSAO = ${JSON.stringify(hash.digest('hex').slice(0, 12))}\nself.LISTA = ${JSON.stringify(lista)}\n`)

const vars = new URL('../.dev.vars', import.meta.url)
if (!existsSync(vars)) writeFileSync(vars,
  `SENHA=${randomBytes(12).toString('hex')}\nSEGREDO_SESSAO=${randomBytes(32).toString('hex')}\n`, { mode: 0o600 })
