import sys;sys.path.insert(0,__import__('os').path.dirname(__file__))
import glob
from cnn import *;from save import save
def clues(x): # x: N,3(t,t-5,t-15),2,15,15 uint16
    x=x.astype(np.float32)/50;h,w,h5,h15,w15=x[:,0,0],x[:,0,1],x[:,1,0],x[:,2,0],x[:,2,1]
    m=lambda a:a.mean((1,2),keepdims=True)
    o=np.stack([(h-m(h))/8,(w-m(w))/8,(h-w)/10,(h-h5)/4,(h-h15)/4,(w-w15)/4],-1);return np.clip(o,-12,12)
def good(x): return (x>0).all((1,2,3,4))
def ev(files):
    S=[];M=[]
    for f in files:
        z=np.load(f);S.append(z['seq']);M.append(np.c_[z['meta'],np.full(len(z['meta']),int(f[2:6]))])
    return np.concatenate(S),np.concatenate(M)
def frames(S,k): return np.stack([S[:,k],S[:,k-1],S[:,k-3]],1)
def fw(P,x):
    s=15
    for w,b in P[:3]:
        x=jax.nn.relu(conv(x,w,b))
        if s>3:x=pool(x);s//=2
    w,b=P[3];return (x.reshape(len(x),-1)@w+b)[:,0]
if __name__=='__main__':
    tr=sorted(glob.glob('p_2024*.npz')+glob.glob('p_2025*.npz'));E=int(sys.argv[1])
    S,M=ev(tr);S=S[M[:,3]==1];print('train fires',len(S))
    pos=[];wt=[]
    for k,w in((12,.5),(13,1),(14,1),(15,1),(16,1),(17,1)):
        x=frames(S,k);g=good(x);pos.append(clues(x[g]));wt+= [w]*g.sum()
    pos=np.concatenate(pos);wt=np.array(wt,np.float32)
    neg=[]
    for f in tr:
        n=np.load(f)['neg']
        if len(n): n=n[good(n)];neg.append(clues(n))
    neg=np.concatenate(neg);print(len(pos),len(neg))
    k=jax.random.PRNGKey(5);P=[]
    for a,b in((6,16),(16,24),(24,32)): k,q=jax.random.split(k);P.append((jax.random.normal(q,(3,3,a,b))*np.sqrt(2/(9*a)),jnp.zeros(b)))
    P.append((jnp.zeros((9*32,1)),jnp.zeros(1)))
    B=256;N=len(neg)//(B//2)*1;st=E*N;opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,2e-3,200,st),weight_decay=3e-3);O=opt.init(P)
    L=lambda P,x,y,w:(optax.sigmoid_binary_cross_entropy(fw(P,x),y)*w).mean()
    @jax.jit
    def step(P,O,x,y,w): l,g=jax.value_and_grad(L)(P,x,y,w);u,O=opt.update(g,O,P);return optax.apply_updates(P,u),O,l
    r=np.random.default_rng(1);t=time.time();y=np.r_[np.ones(B//2),np.zeros(B//2)].astype(np.float32);hard=np.arange(len(neg))
    for e in range(E):
        p=r.permutation(hard);l0=0
        for i in range(N):
            j=r.integers(0,len(pos),B//2);n=p[(i*(B//2)+np.arange(B//2))%len(p)];x=np.concatenate([pos[j],neg[n]])
            for ax in(1,2):
                if r.random()<.5:x=np.flip(x,ax)
            if r.random()<.5:x=x.transpose(0,2,1,3)
            P,O,l=step(P,O,x.copy(),y,np.r_[wt[j],np.ones(B//2)*2].astype(np.float32));l0+=float(l)
        # hard examples count more in the next round
        s=np.concatenate([np.array(fw(P,neg[i:i+4096])) for i in range(0,len(neg),4096)]);top=np.argsort(-s)[:len(neg)//50];hard=np.r_[np.arange(len(neg)),np.repeat(top,10)]
        print(e,round(l0/N,4),'worst 1/1000 of land',round(float(np.sort(s)[-len(s)//1000]),2),round(time.time()-t),flush=True)
    save('sky.bin',[(f'{a}{i}',v) for i,(W,b) in enumerate(P) for a,v in(('w',W),('b',b))]);import pickle;pickle.dump(jax.tree.map(np.array,P),open('sky.pkl','wb'))
