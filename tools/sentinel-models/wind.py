import sys;sys.path.insert(0,__import__('os').path.dirname(__file__))
import numpy as np,jax,jax.numpy as jnp,optax,time
from save import save
D=451;X=np.concatenate([np.fromfile(f'x{i}.bin',np.float32).reshape(-1,D) for i in(1,2,3)]);Y=np.concatenate([np.fromfile(f'y{i}.bin',np.float32).reshape(-1,4) for i in(1,2,3)])
n=len(X)-8000;xt,yt=X[n:],Y[n:];X,Y=X[:n],Y[:n]
def init(k,s): 
    P=[]
    for a,b in zip(s[:-1],s[1:]): k,q=jax.random.split(k);P.append([jax.random.normal(q,(a,b))*np.sqrt(2/a),jnp.zeros(b)])
    P[-1][0]*=.1
    return P
def f(P,x):
    for W,b in P[:-1]: x=jax.nn.relu(x@W+b)
    return x@P[-1][0]+P[-1][1]
def loss(P,x,y):
    o=f(P,x);m,s=o[:,:2],jnp.clip(o[:,2:3],-6,3)
    return jnp.mean(.5*jnp.sum((y[:,:2]-m)**2,1,keepdims=True)*jnp.exp(-2*s)+2*s)
P=init(jax.random.PRNGKey(0),[D,128,64,32,3]);E=40;B=512;N=E*(n//B)
opt=optax.adamw(optax.cosine_decay_schedule(2e-3,N),weight_decay=1e-3);S=opt.init(P)
@jax.jit
def step(P,S,x,y): l,g=jax.value_and_grad(loss)(P,x,y);u,S=opt.update(g,S,P);return optax.apply_updates(P,u),S,l
t=time.time();r=np.random.default_rng(0)
for e in range(E):
    p=r.permutation(n)
    for i in range(0,n-B,B): j=p[i:i+B];P,S,l=step(P,S,X[j],Y[j])
    if e%8==7 or e==E-1:
        o=np.array(f(P,xt));mph=np.hypot(yt[:,0],yt[:,1])*20;w=mph>8
        ang=np.abs((np.degrees(np.arctan2(o[:,0],o[:,1])-np.arctan2(yt[:,0],yt[:,1]))+180)%360-180);sp=np.abs(np.hypot(o[:,0],o[:,1])*20-mph)
        z=np.hypot(*(o[:,:2]-yt[:,:2]).T)/np.exp(o[:,2]);print(e,float(l),'median dir err',np.median(ang[w]).round(1),'p90',np.percentile(ang[w],90).round(1),'speed err median',np.median(sp).round(2),'inside 90% circle',np.mean(z<2.146).round(3),round(time.time()-t),flush=True)
save('wind.bin',[(f'{a}{i}',v) for i,(W,b) in enumerate(P) for a,v in(('w',W),('b',b))])
q=np.arctan2(0,1)
