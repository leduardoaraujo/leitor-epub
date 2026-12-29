import { readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs'
import { basename } from 'node:path'

const endpoint = new URL(process.argv[2])
if (endpoint.protocol !== 'https:' || endpoint.href !== endpoint.origin + '/' ||
    !/^[a-z0-9.-]+$/.test(endpoint.host)) {
  throw new Error('Use somente a origem HTTPS do Worker, sem porta, caminho ou credenciais.')
}
mkdirSync('dist/android/gen', {recursive:true})
writeFileSync('dist/android/gen/WorkerConfig.java',
  `package br.com.leduardoaraujo.marginalia;
final class WorkerConfig { static final String HOST = "${endpoint.host}"; }
`)

const out = 'dist/assets'
mkdirSync(out, {recursive:true})
cpSync('public', out, {
  recursive:true,
  filter: path => !['_headers','sw.js','sw-lista.js'].includes(basename(path))
})
cpSync('android/android.js', out + '/android.js')
cpSync('android/indicador.css', out + '/indicador.css')
const html = readFileSync('public/index.html','utf8')
writeFileSync(out + '/index.html', html.replace('</head>', '<link rel="stylesheet" href="/indicador.css">\n<script src="/android.js"></script>\n</head>')
  .replace('</body>', `<div id="indicador" hidden>
    <time></time><span class="carga"><span class="nivel"></span>
      <svg viewBox="0 0 24 12" width="22" height="11" fill="currentColor" aria-hidden="true">
        <rect x=".75" y=".75" width="20" height="10.5" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <rect class="celula" x="2.5" y="2.5" width="16.5" height="7" rx="1"/>
        <path d="M22 4h1q1 0 1 1v2q0 1-1 1h-1z"/>
      </svg>
    </span>
  </div></body>`))
const headers = Object.fromEntries(readFileSync('public/_headers','utf8')
  .split(/\r?\n/).filter(line => line.includes(':')).map(line => {
    const i = line.indexOf(':')
    return [line.slice(0,i).trim(),line.slice(i+1).trim()]
  }))
if (!headers['Content-Security-Policy']) throw new Error('Faltou a política de segurança dos EPUBs')
writeFileSync(out + '/headers.json', JSON.stringify(headers))
