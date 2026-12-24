// Draws the 17 pictures the demo uses, the same way as the training pictures.
const { chromium } = require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('http://127.0.0.1:8787/privacy/');
const s=await p.evaluate(async()=>{const F=await import('/sentinel/js/faces.js'),{rng}=await import('/sentinel/js/ensemble.js');
const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d',{willReadFrequently:true});const jobs=[];F.PEOPLE.forEach((q,i)=>{for(let k=0;k<5;k++)jobs.push([q.shape,100+i*10+k,.6,false])});jobs.push([F.STRANGER,7,.7,false],[F.PEOPLE[2].shape,8,.5,true]);
const out=[];for(const [sh,seed,amp,flat] of jobs){const r=rng(seed);g.setTransform(1,0,0,1,0,0);const bg=20+r()*90|0;g.fillStyle=`rgb(${bg},${bg},${bg})`;g.fillRect(0,0,48,48);
g.translate(24+(r()-.5)*4*amp,24+(r()-.5)*4*amp);g.rotate((r()-.5)*.35*amp);F.drawFace(g,sh,0,1.5,17.5+r()*3,{turn:flat?0:(r()-.5)*.7*amp,flat,tone:130+r()*90});g.setTransform(1,0,0,1,0,0);
const d=g.getImageData(0,0,48,48).data,n=6+r()*10*amp,lx=(r()-.5)*1.1*amp,ly=(r()-.5)*.8*amp;for(let q=0;q<2304;q++){const x=(q%48)/48-.5,y=(q/48|0)/48-.5,u=Math.sqrt(-2*Math.log(1-r()))*Math.cos(6.283*r());out.push(Math.max(0,Math.min(255,Math.round(d[q*4]*(1+lx*x+ly*y)+u*n))))}}return out});
fs.writeFileSync(__dirname+'/../../public/sentinel/data/faces.bin',Buffer.from(s));console.log(s.length/2304);await b.close()})();
