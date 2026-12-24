import sys,glob,pickle,json;from train import *
P=pickle.load(open('sky.pkl','rb'));P=jax.tree.map(jnp.asarray,P)
F=jax.jit(lambda x:fw(P,x))
def run(x):
    n=len(x);o=[]
    for i in range(0,n,8192):
        c=clues(x[i:i+8192]);k=len(c)
        if k<8192:c=np.concatenate([c,np.zeros((8192-k,15,15,6),np.float32)])
        o.append(np.array(F(c))[:k])
    return np.concatenate(o) if o else np.zeros(0)
FIRE=[10,11,12,13,14,15,30,31,32,33,34,35]
from scipy.ndimage import maximum_filter
land=np.load('land.npy');r=np.random.default_rng(0)
# false alarms: 1/6 of land in every kept 2026 picture
fa=[];npx=0;nf=0
for f in sorted(glob.glob('d_2026*.npz')):
    z=np.load(f);X=z['x'];M=z['m']
    for k in range(len(X)):
        near=maximum_filter(np.isin(M,FIRE).any(0),9)   # anything the official map called fire that day (2 h steps)
        rr,cc=np.where(land&~near);ok=(rr>10)&(rr<890)&(cc>10)&(cc<1190);rr,cc=rr[ok],cc[ok];j=r.random(len(rr))<1/6;rr,cc=rr[j],cc[j]
        x=X[k];B=np.lib.stride_tricks.sliding_window_view(x,(15,15),axis=(2,3)) # 3,2,H-14,W-14,15,15
        s=[]
        for i in range(0,len(rr),32768):
            p=B[:,:,rr[i:i+32768]-7,cc[i:i+32768]-7].transpose(2,0,1,3,4);g=good(p);s.append(run(p[g]))
        s=np.concatenate(s);fa.append(s);npx+=len(s);nf+=1
fa=np.sort(np.concatenate(fa));full=npx*6/nf;print('land pixels per picture',full,'pictures',nf)
S,M=ev(sorted(glob.glob('p_2026*.npz')));C=M[:,3]==1
# official flashes that vanished: per picture
E=[e for e in json.load(open('events.json')) if e['b'].startswith('2026') and not e['conf'] and e['n']==1];pics=288*10
off=len(E)/pics;print('official one-off flashes per picture',off)
R=np.full((C.sum(),18),-99.)
for k in range(3,18):
    x=frames(S[C],k);g=good(x);R[g,k]=run(x[g])
np.save('R.npy',R);np.save('MC.npy',M[C])
for name,rate in(('same as official',off),('half',off/2),('1/4',off/4)):
    want=rate/full; k=int(round(want*len(fa)));t=fa[-max(1,k)]
    hit=R>t;first=np.where(hit.any(1),hit.argmax(1),99);gain=(13-first)*5
    print(name,'logit',round(float(t),2),'p',round(float(1/(1+np.exp(-t))),4),'n fa',k,'| found by +20min',round((first<=17).mean(),3),'at least 5 min earlier',round((first<13).mean(),3),'>=15',round((first<=10).mean(),3),'median gain',np.median(gain[first<99]),'mean',gain[first<99].mean().round(1),'at first official frame',round(hit[:,13].mean(),3))
