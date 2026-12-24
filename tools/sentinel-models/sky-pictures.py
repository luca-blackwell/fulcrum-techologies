import requests,re,io,h5py,numpy as np,sys,os,time,json,datetime as D,random
from concurrent.futures import ProcessPoolExecutor as P, ThreadPoolExecutor as TP
from collections import defaultdict
B='https://noaa-goes18.s3.amazonaws.com/';R=(slice(100,1000),slice(1300,2500));H=10
def T(s): return D.datetime.strptime(s[:13],'%Y%j%H%M%S')
def ls(p):
    for _ in range(5):
        try: return re.findall(r'<Key>([^<]*)</Key>',requests.get(B+'?list-type=2&prefix='+p,timeout=20).text)
        except Exception: time.sleep(1)
    return []
def bt(k):
    for _ in range(5):
        try:
            b=requests.get(B+k,timeout=40);assert b.ok
            f=h5py.File(io.BytesIO(b.content));v=f['Rad'];r=v[R].astype(np.float32);bad=(r<0)|(r>=v.attrs['_FillValue'][0]);r=r*v.attrs['scale_factor'][0]+v.attrs['add_offset'][0]
            c=[float(f['planck_'+q][()]) for q in('fk1','fk2','bc1','bc2')]
            t=(c[1]/np.log(c[0]/np.maximum(r,1e-3)+1)-c[2])/c[3];t[bad]=0;return (t*50).astype(np.uint16)
        except Exception as e: time.sleep(1)
    return None
def day(a):
    blk,y,d,first,test=a;o=f'p_{y}_{d:03d}.npz'
    if os.path.exists(o): return a,'old'
    rng=np.random.default_rng(y*1000+d);land=np.load('land.npy');lr,lc=np.where(land);ok=(lr>H)&(lr<900-H)&(lc>H)&(lc<1200-H);lr,lc=lr[ok],lc[ok]
    ev=[e for e in json.load(open('events.json')) if e['b']==blk]
    z=np.load(f'm_{y}_{d:03d}.npz');ts=[T(s) for s in z['s']];M=z['m'];FIRE=[10,11,12,13,14,15,30,31,32,33,34,35]
    K=defaultdict(dict)
    with TP(12) as p:
        for h,L in zip(range(24),p.map(lambda h:[ls(f'ABI-L1b-RadC/{y}/{d:03d}/{h:02d}/OR_ABI-L1b-RadC-M6C{b}') for b in('07','14')],range(24))):
            for b,l in zip('ab',L):
                for k in l: K[T(re.search(r'_s(\d+)',k)[1])][b]=k
    tk=sorted(k for k in K if len(K[k])==2);idx={}
    need=[]
    for e in ev:
        if not(e['conf'] or e['n']==1): continue
        if not e['conf'] and rng.random()>.35: continue
        t0=D.datetime.fromisoformat(e['s'])
        if t0.timetuple().tm_yday!=d or t0.year!=y: continue
        need.append((e['r'],e['c'],t0,int(e['conf']),e['n']))
    seq=[[None]*18 for _ in need];neg=[];nl=[];dense=[];ring=[]
    def grab(k): return bt(K[k]['a']),bt(K[k]['b'])
    with TP(6) as p:
        fut=[];import itertools
        it=iter(tk);q=[]
        for k in itertools.islice(it,8): q.append((k,p.submit(grab,k)))
        while q:
            k,f=q.pop(0);A=f.result()
            nx=next(it,None)
            if nx is not None:q.append((nx,p.submit(grab,nx)))
            if A[0] is None or A[1] is None: continue
            A=np.stack(A);ring=(ring+[(k,A)])[-4:]
            for i,(r,c,t0,cf,n) in enumerate(need):
                s=round((k-t0).total_seconds()/300)+13
                if 0<=s<18: seq[i][s]=A[:,r-7:r+8,c-7:c+8]
            if len(ring)==4 and (k-ring[0][0]).total_seconds()<1100:
                m=int(np.argmin([abs((t-k).total_seconds()) for t in ts]));fm=np.isin(M[m],FIRE)
                j=rng.integers(0,len(lr),24)
                for r,c in zip(lr[j],lc[j]):
                    if fm[r-4:r+5,c-4:c+5].any(): continue
                    neg.append(np.stack([ring[q][1][:,r-7:r+8,c-7:c+8] for q in(3,2,0)]));nl.append((r,c,k.hour*60+k.minute))
                if test and k.minute<5 and k.hour%2==0: dense.append((str(k),np.stack([ring[q][1] for q in(3,2,0)]),M[m]))
    zero=np.zeros((2,15,15),np.uint16)
    np.savez(o,seq=np.array([[x if x is not None else zero for x in s] for s in seq],np.uint16).reshape(-1,18,2,15,15),meta=np.array([(r,c,t0.hour*60+t0.minute,cf,n,d) for r,c,t0,cf,n in need],int).reshape(-1,6),neg=np.array(neg,np.uint16),nl=np.array(nl))
    if dense: np.savez(f'd_{y}_{d:03d}.npz',t=[x[0] for x in dense],x=np.array([x[1] for x in dense]),m=np.array([x[2] for x in dense]))
    return a,len(need),len(neg),len(dense)
if __name__=='__main__':
    BL=[(2024,190,5),(2024,205,5),(2024,249,5),(2025,7,5),(2025,180,5),(2025,222,5),(2025,243,4),(2026,190,5),(2026,221,5)]
    A=[(f'{y}_{d}',y,d+i,i==0,y==2026) for y,d,n in BL for i in range(n)]
    if len(sys.argv)>1: A=A[:1]
    with P(3) as p:
        for r in p.map(day,A): print(r,flush=True)
