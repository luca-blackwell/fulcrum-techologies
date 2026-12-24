import sys;sys.path.insert(0,__import__('os').path.dirname(__file__))
from cnn import *;from save import save
X=np.concatenate([np.fromfile(f'x{i}.bin',np.float32).reshape(-1,32,32,1) for i in(1,2,3)]);Y=np.concatenate([np.fromfile(f'y{i}.bin',np.float32).reshape(-1,2) for i in(1,2,3)])
n=60000;xt,yt=X[n:],Y[n:];X,Y=X[:n],Y[:n]
P=init(jax.random.PRNGKey(1),[1,8,16,24],384,3);E=14;B=256;opt=optax.adamw(optax.cosine_decay_schedule(3e-3,E*(n//B)),weight_decay=1e-3);S=opt.init(P)
L=lambda P,x,y:optax.softmax_cross_entropy_with_integer_labels(f(P,x),y).mean()
@jax.jit
def step(P,S,x,y): l,g=jax.value_and_grad(L)(P,x,y);u,S=opt.update(g,S,P);return optax.apply_updates(P,u),S,l
r=np.random.default_rng(0);t=time.time()
for e in range(E):
    p=r.permutation(n)
    for i in range(0,n-B,B):
        j=p[i:i+B];x=X[j];P,S,l=step(P,S,x,Y[j,0].astype(int))
o=np.array(f(P,xt));print(float(l),time.time()-t)
# simple rule: how wide the spread of loud speeds is
S1=xt[...,0];loud=(S1>2).mean((1,2));Str=X[:,:,:,0]
def feats(a): a=a[...,0];m=np.sort(a.mean(2),1)[:,::-1];return np.c_[m[:,0],m[:,1]-m[:,-1],(a>1.5).mean((1,2)),(a.max(2)>1.5).mean(1),a.max(2).std(1)]
from numpy.linalg import lstsq
A=feats(X);T=np.eye(3)[Y[:,0].astype(int)];mu,sd=A.mean(0),A.std(0);A=np.c_[(A-mu)/sd,np.ones(n)];W=lstsq(np.c_[A,A[:,:5]**2],T,rcond=None)[0];At=np.c_[(feats(xt)-mu)/sd,np.ones(len(xt))];ru=(np.c_[At,At[:,:5]**2]@W).argmax(1)
y=yt[:,0];pr=o.argmax(1)
for a,b in((-20,-15),(-15,-10),(-10,-5),(-5,0),(0,10)):
    k=(yt[:,1]>=a)&(yt[:,1]<b);print(a,b,'network',(pr==y)[k].mean().round(3),'rule',(ru==y)[k].mean().round(3))
k=yt[:,1]>=-10;print('all',(pr==y)[k].mean(),'conf',[[int(((y==i)&(pr==j)&k).sum()) for j in range(3)] for i in range(3)])
save('radar.bin',[(f'{a}{i}',v) for i,(W,b) in enumerate(P) for a,v in(('w',W),('b',b))])
