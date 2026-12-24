from train import *
import json,pickle
def get(files,ks,c): 
    S,M=ev(files);S=S[M[:,3]==c];return S
tr=sorted(glob.glob('p_2024*.npz')+glob.glob('p_2025*.npz'));te=sorted(glob.glob('p_2026*.npz'))
A={(n,c):get(f,0,c) for n,f in(('tr',tr),('te',te)) for c in(0,1)};print({k:len(v) for k,v in A.items()})
E=json.load(open('events.json'));print('all 2026 events',sum(e['b'].startswith('2026') for e in E),'confirmed',sum(e['b'].startswith('2026') and e['conf'] for e in E),'one-off',sum(e['b'].startswith('2026') and (not e['conf']) and e['n']==1 for e in E))
def data(n,c,ks): 
    o=[]
    for k in ks: x=frames(A[n,c],k);o.append(clues(x[good(x)]))
    return np.concatenate(o)
def net(k):
    P=[]
    for a,b in((6,16),(16,24),(24,32)): k,q=jax.random.split(k);P.append((jax.random.normal(q,(3,3,a,b))*np.sqrt(2/(9*a)),jnp.zeros(b)))
    P.append((jnp.zeros((288,1)),jnp.zeros(1)));return P
pos=data('tr',1,(13,14));neg=data('tr',0,(13,))
land=np.concatenate([ (lambda n:clues(n[good(n)][::8]))(np.load(f)['neg']) for f in tr if len(np.load(f)['neg'])]);print(len(pos),len(neg),len(land))
pt,nt=data('te',1,(13,)),data('te',0,(13,))
Ep=int(sys.argv[1]);B=256;N=(len(pos)+len(neg)+len(land))//B;st=Ep*N;opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,2e-3,100,st),weight_decay=2e-2)
P=net(jax.random.PRNGKey(2));O=opt.init(P);y=np.r_[np.ones(112),np.zeros(144)].astype(np.float32)
L=lambda P,x,y:optax.sigmoid_binary_cross_entropy(fw(P,x),y).mean()
@jax.jit
def step(P,O,x,y): l,g=jax.value_and_grad(L)(P,x,y);u,O=opt.update(g,O,P);return optax.apply_updates(P,u),O,l
r=np.random.default_rng(1)
def auc(a,b): s=np.r_[a,b];o=s.argsort().argsort()+1;return (o[:len(a)].sum()-len(a)*(len(a)+1)/2)/len(a)/len(b)
for e in range(Ep):
    for i in range(N):
        x=np.concatenate([pos[r.integers(0,len(pos),112)],neg[r.integers(0,len(neg),112)],land[r.integers(0,len(land),32)]])
        for ax in(1,2):
            if r.random()<.5:x=np.flip(x,ax)
        if r.random()<.5:x=x.transpose(0,2,1,3)
        P,O,l=step(P,O,x.copy(),y)
    if e%5==4 or e==Ep-1:
        a,b=np.array(fw(P,pt)),np.array(fw(P,nt));q=[np.quantile(a,v) for v in(.05,.1,.2,.3)]
        rule=[ (lambda s:s)((x[:,7,7,2]-np.median(x[...,2],(1,2)))) for x in(pt,nt)]
        print(e,round(float(l),3),'AUC',auc(a,b).round(3),'simple rule AUC',auc(*rule).round(3),'keep 95/90/80/70% of fires -> flashes thrown away',[(b<t).mean().round(3) for t in q],'rule',[(rule[1]<np.quantile(rule[0],v)).mean().round(3) for v in(.05,.1,.2,.3)],flush=True)
        pickle.dump(jax.tree.map(np.array,P),open('sort.pkl','wb'))
