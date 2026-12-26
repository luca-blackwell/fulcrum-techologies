import json,struct,numpy as np
D={5126:np.float32,5123:np.uint16,5121:np.uint8,5125:np.uint32,5122:np.int16,5120:np.int8}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class GLB:
    def __init__(s,p):
        b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.b=b[28+n:]
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; t=np.dtype(D[a['componentType']]); c=C[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',t.itemsize*c)
        r=np.ndarray((a['count'],c),t,s.b,o,(st,t.itemsize)).copy()
        return r/np.iinfo(t).max if a.get('normalized') else r
    def img(s,i): v=s.j['bufferViews'][s.j['images'][i]['bufferView']]; return s.b[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
