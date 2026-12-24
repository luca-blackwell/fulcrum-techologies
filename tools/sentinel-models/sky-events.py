import numpy as np,json,datetime as D
from scipy.ndimage import label
from concurrent.futures import ProcessPoolExecutor as P
FIRE=np.zeros(256,bool);FIRE[[10,11,12,13,14,15,30,31,32,33,34,35]]=1;HI=np.zeros(256,bool);HI[[10,11,13,30,31,33]]=1
BL=[(2024,190,5),(2024,205,5),(2024,249,5),(2025,7,5),(2025,180,5),(2025,222,5),(2025,243,4),(2026,190,5),(2026,221,5)]
T=lambda s:D.datetime.strptime(s[:13],'%Y%j%H%M%S')
def go(a):
    y,d,n=a;pts=[];ts=[];land=np.zeros((900,1200),bool)
    for i in range(n):
        z=np.load(f'm_{y}_{d+i:03d}.npz');M=z['m'];land|=(M[::12]==100).any(0)
        for m,s in zip(M,z['s']): r,c=np.where(FIRE[m]);pts.append((r,c,m[r,c]));ts.append(T(s))
    mins=np.array([(t-ts[0]).total_seconds()/60 for t in ts]);last=np.full((900,1200),-1e9);E=[];ev=one=0
    for k,(r,c,v) in enumerate(pts):
        new=mins[k]-last[r,c]>360
        if new.any() and mins[k]>360:
            R,C,V=r[new],c[new],v[new];used=np.zeros(len(R),bool);k2=np.searchsorted(mins,mins[k]+90)
            for q in range(len(R)):
                if used[q]: continue
                g=(abs(R-R[q])<=2)&(abs(C-C[q])<=2);used|=g;r0,c0=int(round(R[g].mean())),int(round(C[g].mean()))
                if not(12<r0<888 and 12<c0<1188): continue
                cnt=hc=0
                for a_,b_,w in pts[k:k2]:
                    h=(abs(a_-r0)<=2)&(abs(b_-c0)<=2)
                    if h.any(): cnt+=1;hc+=HI[w[h]].any()
                conf=bool(cnt>=4 and hc>=1);E.append(dict(b=f'{y}_{d}',s=str(ts[k]),r=r0,c=c0,n=cnt,h=int(hc),conf=conf,code=int(V[q])));ev+=conf;one+=cnt==1
        for i in range(-2,3):
            for j in range(-2,3): last[np.clip(r+i,0,899),np.clip(c+j,0,1199)]=mins[k]
    print(y,d,len(pts),'confirmed',ev,'one-off',one,flush=True);return E,land
if __name__=='__main__':
    with P(3) as p: O=list(p.map(go,BL))
    json.dump(sum((o[0] for o in O),[]),open('events.json','w'));np.save('land.npy',np.any([o[1] for o in O],0));print('ok')
