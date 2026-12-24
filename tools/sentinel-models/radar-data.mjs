import fs from 'fs';import{stare,picture,KINDS}from'../../public/sentinel/js/flicker.js';import{rng}from'../../public/sentinel/js/ensemble.js';
const id=+process.argv[2],n=+process.argv[3],r=rng(id*31+5),X=new Float32Array(n*1024),Y=new Float32Array(n*2);const t=Date.now();
for(let k=0;k<n;k++){const c=k%3,l=-20+r()*30;X.set(picture(stare(KINDS[c],l,id*1e6+k)),k*1024);Y[k*2]=c;Y[k*2+1]=l}
fs.writeFileSync(`x${id}.bin`,Buffer.from(X.buffer));fs.writeFileSync(`y${id}.bin`,Buffer.from(Y.buffer));console.log((Date.now()-t)/n);
