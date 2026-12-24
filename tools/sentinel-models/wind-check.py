import json,numpy as np
D=451;X=np.concatenate([np.fromfile(f'x{i}.bin',np.float32).reshape(-1,D)[-8000 if i==3 else 0:] if i==3 else np.zeros((0,D),np.float32) for i in(1,2,3)]);Y=np.fromfile('y3.bin',np.float32).reshape(-1,4)[-8000:]
print('train',sum(__import__('os').path.getsize(f'x{i}.bin') for i in(1,2,3))//(D*4)-8000)
b=open('wind.bin','rb').read();e=b.index(b'\n');o=e+1;x=X
W={}
for k,s in json.loads(b[:e]): n=int(np.prod(s));W[k]=np.frombuffer(b,np.float16,n,o).reshape(s).astype(np.float32);o+=n*2
for i in range(4): x=x@W[f'w{i}']+W[f'b{i}'];x=np.maximum(x,0) if i<3 else x
z=np.hypot(*(x[:,:2]-Y[:,:2]).T)/np.exp(x[:,2]);q=np.quantile(z[:4000],.9);print('q',q,'factor',q/2.146,'check',(z[4000:]<q).mean())
m=np.hypot(*Y[:,:2].T)*20;sp=np.abs(np.hypot(x[:,0],x[:,1])*20-m);print(np.median(sp),'mean vec err',20*np.hypot(*(x[:,:2]-Y[:,:2]).T).mean())
print((z[4000:]<1.12*2.146).mean(),(z<1.12*2.146).mean())
