const { chromium } = require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('http://127.0.0.1:8787/sentinel/js/faces.js');await p.goto('http://127.0.0.1:8787/privacy/');
const N=+process.argv[2]||3000,S=16;
const fh=fs.openSync('x.bin','w');
for(let a=0;a<N;a+=100){const r=await p.evaluate(async([a,S])=>{const F=await import('/sentinel/js/faces.js'),{rng}=await import('/sentinel/js/ensemble.js');
 const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d',{willReadFrequently:true});const out=new Uint8Array(100*S*48*48);
 for(let i=0;i<100;i++){const r=rng(9e5+a+i),sh=F.shapeOf(1000+a+i);for(let k=0;k<S;k++){
  g.setTransform(1,0,0,1,0,0);const bg=20+r()*90|0;g.fillStyle=`rgb(${bg},${bg},${bg})`;g.fillRect(0,0,48,48);
  const R=17.5+r()*3,an=(r()-.5)*.35;g.translate(24+(r()-.5)*4,24+(r()-.5)*4);g.rotate(an);
  F.drawFace(g,sh,0,1.5,R,{turn:(r()-.5)*.7,tone:120+r()*110});g.setTransform(1,0,0,1,0,0);
  const d=g.getImageData(0,0,48,48).data,o=(i*S+k)*2304,n=r()*28;const lx=(r()-.5)*1.1,ly=(r()-.5)*.8;for(let q=0;q<2304;q++){const x=(q%48)/48-.5,y=(q/48|0)/48-.5,u=Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r());out[o+q]=Math.max(0,Math.min(255,d[q*4]*(1+lx*x+ly*y)+u*n))}
 }}let s='';for(let i=0;i<out.length;i+=32768)s+=String.fromCharCode(...out.subarray(i,i+32768));return btoa(s)},[a,S]);fs.writeSync(fh,Buffer.from(r,'base64'))}
console.log('done',N);await b.close()})();
