import sys;sys.path.insert(0,__import__('os').path.dirname(__file__))
from cnn import *;from save import save
X=np.fromfile('x.bin',np.uint8).reshape(3000,16,48,48,1)
def norm(x): x=x.astype(np.float32);m=x.mean((-3,-2),keepdims=True);return (x-m)/(x.std((-3,-2),keepdims=True)+8)
T=2700;xt=norm(X[T:]);k=jax.random.PRNGKey(3)
P=init(k,[1,12,24,48],6*6*48,128);C=jax.random.normal(k,(T,128))*.1
emb=lambda P,x:(lambda e:e/jnp.linalg.norm(e,axis=1,keepdims=True))(f(P,x))
def L(Q,x,y,m):
    P,C=Q;e=emb(P,x);c=C/jnp.linalg.norm(C,axis=1,keepdims=True);cos=jnp.clip(e@c.T,-.9999,.9999);h=jax.nn.one_hot(y,T);th=jnp.arccos(cos);return optax.softmax_cross_entropy(24*(jnp.cos(th+m*h)),h).mean()
B=256;N=T*16;E=int(sys.argv[1]);opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,2e-3,200,E*(N//B)),weight_decay=5e-3);Q=(P,C);S=opt.init(Q)
@jax.jit
def step(Q,S,x,y,m): l,g=jax.value_and_grad(L)(Q,x,y,m);u,S=opt.update(g,S,Q);return optax.apply_updates(Q,u),S,l
r=np.random.default_rng(0);t=time.time()
def test():
    e=np.array(emb(Q[0],xt.reshape(-1,48,48,1))).reshape(300,16,128);a=e.reshape(-1,128)@e.reshape(-1,128).T;i=np.repeat(np.arange(300),16);s=i[:,None]==i[None];iu=np.triu_indices(4800,1);g=a[iu][s[iu]];im=np.sort(a[iu][~s[iu]])
    # enrolled = mean of 5 pictures
    c=e[:,:5].mean(1);c/=np.linalg.norm(c,axis=1,keepdims=True);b=e[:,5:].reshape(-1,128)@c.T;y=np.repeat(np.arange(300),11);G=b[np.arange(len(b)),y];M=np.sort(b[y[:,None]!=np.arange(300)[None]])
    return [(q,'one-one',round(float((g>im[-int(len(im)*q)]).mean()),3),'list',round(float((G>M[-int(len(M)*q)]).mean()),3),'line',round(float(M[-int(len(M)*q)]),3)) for q in(1e-2,1e-3,1e-4)]
for ep in range(E):
    p=r.permutation(N);m=min(.35,.05*ep)
    for i in range(0,N-B,B):
        j=p[i:i+B];x=norm(X[j//16,j%16]);fl=0
        Q,S,l=step(Q,S,x,j//16,m)
    if ep%3==2 or ep==E-1: print(ep,round(float(l),2),test(),round(time.time()-t),flush=True)
    save('face.bin',[(f'{a}{i}',v) for i,(W,b) in enumerate(Q[0]) for a,v in(('w',W),('b',b))])
