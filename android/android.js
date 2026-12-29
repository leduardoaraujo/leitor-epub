let canal
window.addEventListener('message', e => {
  if (e.data !== 'marginalia:android' || e.ports.length !== 1 || canal) return
  canal = e.ports[0]
  canal.onmessage = ({data}) => {
    const [hora, nivel, carregando, topo, canto] = JSON.parse(data)
    const indicador = document.querySelector('#indicador')
    document.documentElement.style.setProperty('--recorte', topo + 'px')
    document.documentElement.style.setProperty('--canto', canto + 'px')
    indicador.querySelector('time').textContent = hora
    const carga = indicador.querySelector('.carga')
    carga.hidden = nivel < 0
    carga.classList.toggle('carregando', carregando)
    carga.querySelector('.nivel').textContent = nivel + '%'
    carga.querySelector('.celula').setAttribute('width', 16.5 * Math.max(0, nivel) / 100)
    carga.setAttribute('aria-label', 'Bateria ' + nivel + '%' + (carregando ? ', carregando' : ''))
    indicador.hidden = false
  }
})
window.marginaliaAndroid = {
  exportar(titulo, texto) {
    if (!canal) return false
    canal.postMessage(JSON.stringify({ titulo, texto }))
    return true
  },
  voltar() {
    const aberto = [...document.querySelectorAll('dialog[open]')].at(-1)
    if (aberto) aberto.close()
    else if (document.querySelector('#painel[data-aba]')) document.querySelector('#fechar-painel').click()
    else if (document.querySelector('#modo-anotar[aria-pressed=true]')) document.querySelector('#modo-anotar').click()
    else if (document.body.dataset.tela === 'leitor') location.hash = '#/'
    else if (!document.querySelector('#busca-estante').hidden) document.querySelector('#fechar-busca').click()
    else return false
    return true
  }
}
