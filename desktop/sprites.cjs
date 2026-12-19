// Original 48 × 60 pixel sprite artwork. Build once, no runtime drawing loop.
const fs=require('node:fs'),z=require('node:zlib')
const dir=process.argv[2]||'out/sprites'
fs.mkdirSync(dir,{recursive:true})
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b}
function block(tag,bytes){
 const body=Buffer.concat([Buffer.from(tag),bytes])
 return Buffer.concat([word(bytes.length),body,word(z.crc32(body))])
}
for(const [name,palette] of Object.entries({
 Nova:'46192a 952533 d33c23 ff7223 ffa52e ffea74 fff8c9 ffd794 f6945e',
 Orbit:'161939 2a2779 554ace 877bff 82dbff 94ffff efffff b2e9f9 67aacc',
 Pip:'442043 8e2b60 d64b89 ff87ac ffa7bc ffe887 fff5ea ffdfc6 f79f9b'
})){
 const colors=('000000 '+palette+' 28182a ff8870 ffffff').split(' ').map(x=>parseInt(x+'ff',16))
 for(let frame=0;frame<10;frame++){
  const buf=Buffer.alloc(193*60)
  function dot(x,y,c){if(x>=0&&y>=0&&x<48&&y<60)buf.writeUInt32BE(colors[c],y*193+1+4*x)}
  function box(x,y,w,h,c,r=0){
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let a=Math.max(0,r-Math.min(i,w-1-i)),b=Math.max(0,r-Math.min(j,h-1-j))
    if(a*a+b*b<=r*r+r)dot(x+i,y+j,c)
   }
  }
  function star(x,y,c){box(x-2,y,5,1,c);box(x,y-2,1,5,c)}
  const wave=frame>=6,up=wave?[2,5,4,1][frame-6]:0,bob=(frame%4===1?1:0)-up
  const foot=56-up
  for(let x of [15,27]){
   box(x,foot-5,7,7,1,2);box(x+1,foot-4,5,5,4,1);box(x+2,foot-4,4,3,8,1)
  }
  const y=41+bob
  box(9,y+1,30,11,1,5);box(10,y+2,28,9,9,4)
  box(13,y-1,22,15,1,5);box(14,y,20,13,9,4);box(16,y,16,12,8,4)
  box(17,y+4,6,6,7,2)
  box(20,y+3,9,8,1,3);box(21,y+4,7,6,3,2)
  for(let i=0;i<3;i++)box(22+2*i,y+6-(i===1?1:0),1,i===1?4:3,6)
  for(let j=0;j<2;j++){
   let x=j?33:8,ay=y+(j&&wave?-4:3)
   box(x,ay,7,9,1,3);box(x+1,ay+1,5,7,9,2);box(x+1,ay+1,4,5,8,2)
  }
  // Banded helmet and inset face
  box(4,19+bob,40,25,1,8);box(5,20+bob,38,23,2,7)
  box(7,20+bob,36,22,3,7);box(8,20+bob,34,21,4,7)
  box(10,21+bob,31,20,2,6);box(11,22+bob,29,18,9,5)
  box(12,22+bob,27,17,8,5);box(14,23+bob,21,2,7,1)
  box(6,26+bob,2,10,4,1);box(9,25+bob,1,10,5)
  for(const x of [16,31]){
   if(frame===4)box(x,32+bob,4,1,10)
   else{box(x,28+bob,4,6,10,1);dot(x+2,29+bob,12)}
   box(x+(x===16?-2:1),34+bob,5,3,11,1)
  }
  box(23,35+bob,5,1,2)
  if(wave){box(24,36+bob,3,1,3);star(43,18+bob,6)}
  if(name==='Pip'){
   for(let x of [11,28]){box(x,5+bob,9,17,1,4);box(x+1,6+bob,7,15,4,3);box(x+3,9+bob,3,11,8,1)}
   star(25,15+bob,6)
  }else if(name==='Orbit'){
   box(22,10+bob,3,10,3);box(19,6+bob,9,9,1,4);box(20,7+bob,7,7,5,3);box(21,8+bob,3,3,7,1)
   star(12,14+bob,6);star(34,10+bob,5)
  }else{
   // Independent tongues of flame change silhouette and colour.
   for(let i=0;i<17;i++){
    const w=[1,1,2,3,3,4,5,5,6,6,7,8,9,11,12,13,12][i]
    const x=24+Math.round((16-i)*.21*Math.sin(i*.41+frame*1.1)),fy=4+i+bob
    if(i<frame%3)continue
    box(x-w,fy,w*2,1,3);box(x-w+1,fy,w*2-2,1,4)
    if(i>=4){let k=Math.ceil((i-3)*.67);box(x-k,fy,k*2,1,5)}
    if(i>=9){let k=Math.ceil((i-8)*.7);box(24-k,fy,2*k,1,6)}
   }
   for(let j=0;j<8;j++){
    const h=[1,2,3,4,5,6,6,5][j],left=10+Math.abs(5-j)
    box(left,13+j+bob,h,1,4);box(48-left-h,13+j+bob,h,1,4)
    if(j>2){box(left+1,13+j+bob,h-2,1,5);box(49-left-h,13+j+bob,h-2,1,5)}
   }
   box(12,21+bob,24,1,2)
   box(14+frame%3,8+bob,2,2,5);dot(32,5+frame%4+bob,6)
  }
  let png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',Buffer.concat([word(48),word(60),Buffer.from([8,6,0,0,0])])),block('IDAT',z.deflateSync(buf)),block('IEND',Buffer.alloc(0))])
  fs.writeFileSync(dir+'/'+name+frame+'.png',png)
 }
}
