'use strict'
const $ = s => document.querySelector(s)
const views = {
  home: ['kstudio chat with project folders and Nova, a pixel companion','Start a chat with Gemma running on your Mac.'],
  workspace: ['A sample Python code review with the file open alongside the chat','Read a code review alongside the original file.'],
  apps: ['Apps and tools including GitHub, Figma and Canva','Choose an app and check access before using it.'],
  settings: ['General preferences for light mode, text size and chat history','Choose your theme, text size and chat history preferences.']
}
const screenButton = $('.screen'), shot = $('.screen img'), viewer = $('dialog')
for(const button of document.querySelectorAll('[data-view]')){
  button.onclick = () => {
    const name = button.dataset.view
    $('.switch [aria-pressed=true]').setAttribute('aria-pressed','false')
    button.setAttribute('aria-pressed','true')
    screenButton.dataset.view = name
    shot.src = 'screenshots/'+name+'.png'
    shot.alt = views[name][0]
    $('#caption').textContent = views[name][1]
  }
}
screenButton.onclick = () => {
  $('dialog img').src = shot.src
  $('dialog img').alt = shot.alt
  viewer.showModal()
}
viewer.onclick = e => { if(e.target !== $('dialog img'))viewer.close() }
const pets = ['Nova','Orbit','Pip']
let index = 0, wave
$('#pet').onclick = () => {
  index = (index+1)%pets.length
  const name = pets[index]
  $('#pet').setAttribute('aria-label',name+'. Switch companion')
  clearTimeout(wave)
  $('#pet img').src = 'pets/'+name+'7.png'
  wave = setTimeout(()=>$('#pet img').src='pets/'+name+'0.png',550)
}

// Draw the valley once per size change on a low-resolution pixel grid.
function landscape(){
  const canvas = $('canvas')
  const w = canvas.width = Math.round(canvas.clientWidth/3)
  const h = canvas.height = Math.round(canvas.clientHeight/3)
  const c = canvas.getContext('2d')
  let seed = 83
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  function box(x,y,a,b,color){
    c.fillStyle=color
    c.fillRect(Math.round(x),Math.round(y),Math.round(a),Math.round(b))
  }
  const mobile=innerWidth<=760
  const sunX = w*(mobile ? .9 : .85), sunY=h*.29, r=mobile ? 7 : Math.min(16,w*.045)
  for(let y=-r;y<=r;y++){
    const dx=Math.round(Math.sqrt(r*r-y*y))
    box(sunX-dx,sunY+y,dx*2,1,y<0?'#ffcf73':'#ffbf60')
  }
  function cloud(x,y,n){
    for(let a=0;a<6;a++){
      const height=Math.round(n*(.3+random())*.18)
      box(x+a*n/7,y-height,n*.35,height,'#fffef7')
    }
    box(x-4,y,n*1.35,1,'#fffef7')
  }
  cloud(w*.035,h*.26,mobile?12:32)
  cloud(sunX-4,sunY+5,mobile?13:28)
  if(!mobile){
    cloud(w*.12,h*.12,18)
    for(const [x,y] of [[.14,.31],[.17,.27],[.19,.33],[.75,.42],[.77,.37]]){
      for(let i=-2;i<=2;i++)box(w*x+i,h*y-Math.abs(i)*.6,1,1,'#45645e')
    }
  }
  function pine(x,y,size,color){
    box(x,y-size,1,size+3,color)
    for(let i=1;i<size;i++){
      const half=Math.floor(i*.22*(.65+(i%5)*.13))
      box(x-half,y-size+i,half*2+1,1,color)
    }
  }
  const layers=[
    ['#ccdfce',.43,.23,0],['#9ec8b9',.53,.25,0],
    ['#6cae9d',.64,.19,6],['#40887a',.74,.22,12],
    ['#216459',.84,.16,21],['#103f39',.94,.13,33]
  ]
  layers.forEach(([color,base,depth,size],i)=>{
    let noise=0
    for(let x=0;x<w;x++){
      const k=x/w,d=1-Math.abs(k*2-1)
      noise=noise*.96+random()*2-1
      const y=Math.round(h*(base+depth*Math.sin(d*1.9)+.044*Math.sin(k*28+i*4)+.022*Math.cos(k*55+i))+noise)
      box(x,y,1,h-y,color)
      if(size && random()<.35)pine(x,y,size*(.22+random()*.78)*(mobile ? .56 : 1),color)
    }
  })
  for(const k of [.014,.056,.94,.986])pine(w*k,h-2,(mobile?26:52)*(1-Math.min(k,1-k)*6),'#103f39')
}
new ResizeObserver(landscape).observe($('.land'))
