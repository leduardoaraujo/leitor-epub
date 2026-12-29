export const $ = s => document.querySelector(s)
export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e && k !== 'list') e[k] = v
    else e.setAttribute(k, v)
  }
  e.append(...filhos.filter(f => f != null))
  return e
}
let some
export function aviso(texto, acao, ms = 5000) {
  clearTimeout(some)
  const a = $('#aviso')
  const fechar = () => a.replaceChildren()
  a.replaceChildren(el('div', { className: 'aviso' }, el('span', {}, texto),
    acao && el('button', { onclick: () => { fechar(); acao.fazer() } }, acao.nome)))
  some = setTimeout(fechar, acao ? 12000 : ms)
}
export const porcento = f => `${Math.round((f ?? 0) * 100)}%`
export const textoDe = x => !x ? '' : typeof x === 'string' ? x
  : Array.isArray(x) ? x.map(textoDe).filter(Boolean).join(', ')
  : x.name ? textoDe(x.name) : textoDe(Object.values(x)[0])
export function perguntar(titulo, texto, sim) {
  return new Promise(ok => {
    const d = el('dialog', { className: 'pergunta', onclose: () => { d.remove(); ok(d.returnValue === 'sim') } },
      el('form', { method: 'dialog' }, el('h2', {}, titulo), el('p', {}, texto),
        el('div', { className: 'acoes' }, el('button', { value: '' }, 'Cancelar'),
          el('button', { value: 'sim', className: 'principal' }, sim))))
    document.body.append(d); d.showModal()
  })
}
