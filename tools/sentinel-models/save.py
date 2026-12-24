import numpy as np,json,base64
def save(path,arrs):
    """float16 weights, one flat file: header json line + data"""
    head=json.dumps([[k,list(v.shape)] for k,v in arrs]).encode()
    pad=(4-(len(head)+1)%4)%4
    with open(path,'wb') as f:
        f.write(head+b' '*pad+b'\n')
        for k,v in arrs: f.write(np.asarray(v,np.float16).tobytes())
