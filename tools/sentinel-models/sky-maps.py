import requests,re,io,h5py,numpy as np,sys,os,time
from concurrent.futures import ProcessPoolExecutor as P, ThreadPoolExecutor as T
B='https://noaa-goes18.s3.amazonaws.com/'
R=(slice(100,1000),slice(1300,2500))
BL=[(2024,190,5),(2024,205,5),(2024,249,5),(2025,7,5),(2025,180,5),(2025,222,5),(2025,243,4),(2026,190,5),(2026,221,5)]
def ls(p):
    for _ in range(4):
        try: return re.findall(r'<Key>([^<]*)</Key>',requests.get(B+'?list-type=2&prefix='+p,timeout=20).text)
        except Exception: time.sleep(1)
    return []
def get(k):
    for _ in range(4):
        try:
            r=requests.get(B+k,timeout=30)
            if r.ok: return r.content
        except Exception: time.sleep(1)
def day(a):
    y,d=a;o=f'm_{y}_{d:03d}.npz'
    if os.path.exists(o): return a,'old'
    with T(12) as p:
        K=sorted(sum(p.map(lambda h:ls(f'ABI-L2-FDCC/{y}/{d:03d}/{h:02d}/'),range(24)),[]))
        D=list(p.map(get,K))
    M=[];S=[]
    for k,b in zip(K,D):
        try: f=h5py.File(io.BytesIO(b));m=f['Mask'][R]
        except Exception: continue
        M.append(m.astype(np.uint8));S.append(re.search(r'_s(\d+)',k)[1])
    if M: np.savez_compressed(o,m=np.array(M),s=np.array(S))
    return a,len(M)
if __name__=='__main__':
    A=[(y,d+i) for y,d,n in BL for i in range(n)]
    with P(4) as p:
        for r in p.map(day,A): print(r,flush=True)
