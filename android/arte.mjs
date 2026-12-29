// O plano de 108 dp tem uma região central visível de cerca de 72 dp.
export function desenhar() {
  const c = document.createElement('canvas')
  c.width = c.height = 864
  const g = c.getContext('2d')
  const png = () => c.toDataURL().split(',')[1]
  let seed = 175
  const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
  function rect(fill,x,y,w,h,r=0){
    g.fillStyle=fill; g.beginPath();g.roundRect(x,y,w,h,r);g.fill()
  }
  function grad(x,y,u,v,...colors){
    const b=g.createLinearGradient(x,y,u,v)
    colors.forEach((color,i)=>b.addColorStop(i/(colors.length-1),color))
    return b
  }
  function grain(w,h) {
    for(let i=0;i<750;i++){
      const y=rnd()*h,a=rnd()*h*.04,k=rnd()*6,f=rnd()*8
      g.strokeStyle=rnd()>.63?'rgba(255,210,144,.07)':'rgba(62,19,2,.06)'
      g.lineWidth=.1+rnd()*.85
      g.beginPath()
      for(let x=0;x<=w+3;x+=2)g.lineTo(x,y+a*Math.sin(f+k*x/w)+Math.cos(x/w*13+y)*.55)
      g.stroke()
    }
  }
  function noise(strength) {
    const pixels=g.getImageData(0,0,c.width,c.height), d=pixels.data
    for(let i=0;i<d.length;i+=4){
      const v=(rnd()-.5)*strength
      for(let k=0;k<3;k++)d[i+k]+=v
    }
    g.putImageData(pixels,0,0)
  }
  g.scale(8,8)
  rect(grad(0,17,0,80,'#99775b','#d8ba93','#e6cba6','#dab790','#ab7d56'),0,0,108,108)
  g.save();g.globalAlpha=.24;grain(108,108);g.restore()
  rect(grad(0,0,108,0,'#411f0bb0','#67381705','#ffe7ab0a','#56261110','#371805a0'),0,0,108,108)
  rect(grad(0,67,0,77,'#a57650','#d5ad7d','#e8c493','#f5d9ac'),0,67,108,10)
  rect(grad(0,77,0,85,'#f0d1a4','#dbb588','#d1a678','#c89b6a','#b88554'),0,77,108,8)
  g.save();g.translate(0,77);g.globalAlpha=.48;grain(108,8);g.restore()
  rect('#ffebc9',0,77,108,.5)
  rect(grad(0,85,0,95,'#6a432b','#977052','#b69273'),0,85,108,23)
  noise(5)
  const fundo=png()
  g.clearRect(0,0,108,108)
  function shadow(x,y,blur,color) {g.shadowColor=color;g.shadowBlur=blur*8;g.shadowOffsetX=x*8;g.shadowOffsetY=y*8}
  shadow(3,1,5,'#37221280')
  rect('#433326',37,30,34,42,2)
  shadow(0,0,1.5,'#3d2918ca')
  rect('#433326',35.5,71,38,1,1)
  shadow(0,0,0,'transparent')
  rect('#203833',37,28,36.5,43.8,1.2)
  rect(grad(68,0,73,0,'#ac9676','#fff5dc','#d9c9b0'),38,28.9,34.4,42.1,1)
  for(let n=0;n<5;n++)rect('#9a806044',69+n*.69,29,.12,41.8)
  rect(grad(37,27,68,72,'#557f74','#345e54','#234c45','#193c36'),34.5,28,34,44.2,1.5)
  rect(grad(34.5,0,42,0,'#122d28','#598376','#406d62','#305b50','#183f36','#446e62','#446e6200'),34.5,28,7.5,44.2,1.5)
  rect('#ffffff50',36,28,31,.3,.12)
  rect('#071d144a',36,71.7,31,.42,.18)
  for(let i=0;i<12500;i++){
    g.fillStyle=rnd()>.5?'#fffddd0b':'#000b060f'
    g.fillRect(35+rnd()*33,28.4+rnd()*43.2,.14,.32)
  }
  noise(5)

  const livro=png()
  return {fundo,livro}
}
