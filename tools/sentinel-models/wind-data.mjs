import fs from 'fs';const J=new URL('../../public/sentinel/js/',import.meta.url).href;
globalThis.fetch=async u=>({arrayBuffer:async()=>{const b=fs.readFileSync(new URL(u));return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)}});
const T=await import(J+'terrain.js');await T.loadTerrain();const F=await import(J+'fire.js'),{rng}=await import(J+'ensemble.js');
const id=+process.argv[2],n=+process.argv[3],r=rng(id*7919+1),R=7,W=15;const g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r());
const X=new Float32Array(n*(W*W*2+1)),Y=new Float32Array(n*4);let k=0,t=Date.now();
while(k<n){const x=-6+r()*16,y=-9+r()*18;const [ci,cj]=T.toCell(x,y);if(ci<9||cj<9||ci>246||cj>246)continue;let ok=1;for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++)if(T.GH[(cj+j)*256+ci+i]<3)ok=0;if(!ok)continue;
 const from=r()*360,mph=3+r()*32,dead=.04*Math.exp(g()*.22),at=4+r()*8;const {arr}=F.arrivalMap({from,mph},[x,y],dead,at+1);
 const o=k*(W*W*2+1),h=T.GH[cj*256+ci];for(let j=0;j<W;j++)for(let i=0;i<W;i++){const c=(cj+j-R)*256+ci+i-R,a=arr[c]+g()*.25;X[o+j*W+i]=a>=at?0:1-Math.max(0,a)/at;X[o+W*W+j*W+i]=(T.GH[c]-h)/150}X[o+W*W*2]=(at-8)/4;
 const q=from*Math.PI/180;Y.set([mph*Math.sin(q)/20,mph*Math.cos(q)/20,Math.log(dead/.04),at],k*4);k++}
fs.writeFileSync(`x${id}.bin`,Buffer.from(X.buffer));fs.writeFileSync(`y${id}.bin`,Buffer.from(Y.buffer));console.log(id,n,(Date.now()-t)/n,'ms each');
