#!/usr/bin/env python3
"""Makes the ground of Sentinel's 3D map from what fetch.py downloaded.

    python3 tools/sentinel-ground/build.py <work folder> [output folder]     (needs pillow, numpy, scipy)

far, near   the photos. Around the made-up power plant the real houses are painted
            over with grass and a new road.
moon, sky   moonlight with the shadows of hills and trees, and how much sky each place sees
lamps, glow a street lamp wherever the photo shows streets and roofs, their glow, and the open sea
"""
import pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.interpolate import splprep, splev

WORK = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).parents[2] / 'public/sentinel/data/ground'
S, EX = 23.3, 1.6   # km across, and how much taller the hills are drawn (EX in map.js)

e=np.zeros((3072,3072),'f4')
for i in range(12):
  for j in range(12):
    a=np.asarray(Image.open(WORK/f'height/{i}_{j}.png').convert('RGB')).astype('f4'); e[j*256:j*256+256,i*256:i*256+256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
H=np.maximum(np.asarray(Image.fromarray(e).resize((2048,2048),Image.BILINEAR)),0)
photo=Image.open(WORK/'photo.png'); P=np.asarray(photo.resize((2048,2048),Image.LANCZOS)).astype('f4')/255
lum=P@np.array([.3,.6,.1],'f4'); sat=(P.max(2)-P.min(2))/(P.max(2)+1e-3)
green=(P[...,1]>P[...,0]*1.02)&(P[...,1]>P[...,2]*1.1)
canopy=nd.gaussian_filter((green&(lum<.27)).astype('f4'),1.0)
Z=(H+canopy*11)*EX; px=S*1000/2048
Z=Z.astype('f4')
gy,gx=np.gradient(nd.gaussian_filter(Z,.7),px); nx,ny,nz=-gx,gy,np.ones_like(gx); l=np.sqrt(nx**2+ny**2+1); nx/=l;ny/=l;nz/=l   # x east, y north
az=np.array([-.62,.42]);az/=np.linalg.norm(az); el=np.radians(33)
L=np.array([az[0]*np.cos(el),az[1]*np.cos(el),np.sin(el)])
nl=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
def sh(Z,dx,dy): # value at p+(dx east px, dy north px)
  i,j=int(round(dx)),int(round(-dy)); r=np.zeros_like(Z)-1e3
  h,w=Z.shape; y0,y1=max(0,-j),min(h,h-j); x0,x1=max(0,-i),min(w,w-i)
  r[y0:y1,x0:x1]=Z[y0+j:y1+j,x0+i:x1+i]; return r
sun=np.ones_like(Z); k=1.
while k<190:
  d=k*px; over=(sh(Z,az[0]*k,az[1]*k)-Z-d*np.tan(el))/(d*.07+3); sun=np.minimum(sun,np.clip(1-over*.5-.5+.5,0,1)); k=k*1.05+.6
sky=np.zeros_like(Z)
for a in np.arange(16)/16*2*np.pi:
  m=np.zeros_like(Z)
  for k in (1.5,3,6,11,20,36,64): m=np.maximum(m,(sh(Z,np.cos(a)*k,np.sin(a)*k)-Z)/(k*px))
  sky+=1-m/np.sqrt(1+m*m)
sky/=16
D=nl*sun
Image.fromarray((np.clip(D,0,1)*255).astype('u1')).save(OUT/'moon.webp',quality=78,method=6)
Image.fromarray((np.clip(sky**1.6,0,1)*255).astype('u1')).resize((1024,1024),Image.LANCZOS).save(OUT/'sky.webp',quality=75,method=6)
def ground(im,mask,name,q):
  a=np.asarray(im).astype('f4'); hole=a.sum(2)<12; m=np.maximum(mask,nd.gaussian_filter(hole.astype('f4'),1))[...,None]; a=a*(1-m)+np.array([24,58,66],'f4')*m; Image.fromarray(a.astype('u1')).save(OUT/name,quality=q,method=6)
# only open water: keep the surf that the photo already has
deep=nd.gaussian_filter((nd.distance_transform_edt(np.asarray(Image.fromarray(e).resize((1024,1024)))<.8)>4).astype('f4'),2)
big=lambda n:np.asarray(Image.fromarray(deep).resize((n,n),Image.BILINEAR))
ground(photo.resize((4096,4096),Image.LANCZOS),big(4096),'far.webp',66); ground(photo.resize((2048,2048),Image.LANCZOS),big(2048),'far-s.webp',68)

# ---------- the coast, the lamps, the glow ----------
rs=np.random.default_rng(4)
X0,Y1,W=-6.7958333,0.4854167,3.8833333; N=2048
px=lambda x,y:((x-X0)/W*N,(Y1-y)/W*N)
im=Image.open(WORK/'coast.png'); a=np.asarray(im).astype('f4')
def fbm(n,o,seed):
  r=np.random.default_rng(seed); t=np.zeros((n,n),'f4')
  for k in o: t+=np.asarray(Image.fromarray(r.random((k,k)).astype('f4')).resize((n,n),Image.BICUBIC))/len(o)
  return (t-t.mean())/t.std()
f=fbm(N,(16,40,90),1); g=fbm(N,(400,900,2048),2)
grass=np.stack([98+f*9+g*8,104+f*8+g*8,62+f*6+g*5],2)
dirt=np.stack([128+g*8,116+g*7,92+g*6],2); m=np.clip(f*.8-.6,0,1)[...,None]; grass=grass*(1-m)+dirt*m
M=Image.new('L',(N,N)); d=ImageDraw.Draw(M); d.polygon([px(*p) for p in [(-4.98,-1.0),(-3.62,-1.0),(-3.60,-2.24),(-4.98,-2.24)]],fill=255); mask=np.asarray(M.filter(ImageFilter.GaussianBlur(7))).astype('f4')[...,None]/255
wob=np.clip(mask+ (mask*(1-mask))*g[...,None]*.6,0,1); a=a*(1-wob)+grass*wob
im=Image.fromarray(np.clip(a,0,255).astype('u1'))
# highway through the filled part
dd=ImageDraw.Draw(im); top=(-4.11,-.93); bot=(-3.905,-2.3)
tck,_=splprep(np.array([top,(-4.0,-1.12),(-3.86,-1.4),(-3.80,-1.6),(-3.79,-1.85),(-3.83,-2.08),bot]).T,s=0); c=[px(*p) for p in zip(*splev(np.linspace(0,1,120),tck))]
dd.line(c,fill=(112,108,98),width=15,joint='curve'); dd.line(c,fill=(84,86,88),width=10,joint='curve'); dd.line(c,fill=(150,140,90),width=1)
dd.line([px(-3.8,-1.6),px(-4.0,-1.6)],fill=(84,86,88),width=8)
low=np.fromfile(pathlib.Path(__file__).parents[2]/'public/sentinel/data/elev.bin','<i2').reshape(512,512)/10
im.save(OUT/'near.webp',quality=70,method=6); im.resize((1024,1024),Image.LANCZOS).save(OUT/'near-s.webp',quality=70,method=6)
# lamps
P=np.asarray(photo.resize((2048,2048),Image.LANCZOS)).astype('f4')/255; lum=P@np.array([.3,.6,.1],'f4'); sat=(P.max(2)-P.min(2))/(P.max(2)+1e-3)
sea=np.asarray(Image.fromarray((low<1.2).astype('f4')).resize((2048,2048),Image.BILINEAR)); nearsea=nd.gaussian_filter(sea,9)
grey=((sat<.17)&(lum>.36)).astype('f4'); var=np.sqrt(np.maximum(nd.gaussian_filter(lum**2,3)-nd.gaussian_filter(lum,3)**2,0))
den=nd.gaussian_filter(grey*(var>.055),9)*(nearsea<.12)
k=lambda x,y:(int((x/S+.5)*2048),int((.5-y/S)*2048)); i0,j0=k(-5.0,-.98);i1,j1=k(-3.6,-2.26); den[j0:j1,i0:i1]=0
urb=np.clip((den-.10)/.16,0,1)
pts=[]; st=4
for j in range(0,2048,st):
  for i in range(0,2048,st):
    u=urb[j:j+st,i:i+st].mean()
    if u>.12 and rs.random()<u*.62: 
      # best (brightest grey) pixel in the cell: a street or a roof
      c=lum[j:j+st,i:i+st]; q=np.unravel_index(c.argmax(),c.shape); pts.append((i+q[1]+rs.random(),j+q[0]+rs.random(),rs.random()))
# Pine Hollow has no houses in the photo: a small village in the clearing, and farms in the hills
for cx,cy,n,s in ((2.0,-2.8,150,.26),(5.6,.8,120,.3),(-8.45,3.5,60,.13)):
  for _ in range(n): x,y=rs.normal(cx,s),rs.normal(cy,s*.7); pts.append(((x/S+.5)*2048,(.5-y/S)*2048,rs.random()))
A=np.array(pts); q=np.empty((len(A),3),'<u2'); q[:,0]=np.clip(A[:,0]*32,0,65535); q[:,1]=np.clip(A[:,1]*32,0,65535); q[:,2]=A[:,2]*65535; q.tofile(OUT/'lamps.bin')
G=np.zeros((2048,2048),'f4'); np.add.at(G,(np.clip(A[:,1].astype(int),0,2047),np.clip(A[:,0].astype(int),0,2047)),1)
g1=nd.gaussian_filter(G,3.2)*16+nd.gaussian_filter(G,14)*30; town=np.asarray(Image.fromarray((np.clip(g1/2.2,0,1)**.7*255).astype('u1')).resize((1024,1024),Image.LANCZOS))
# open sea: low water that belongs to one large piece, with a soft edge
low=np.asarray(Image.fromarray(e).resize((1024,1024)))<.8; part,n=nd.label(low); water=nd.gaussian_filter(np.isin(part,1+np.where(nd.sum(low,part,range(1,n+1))>5000)[0]).astype('f4'),3)
Image.fromarray(np.stack([town,(water*255).astype('u1'),np.zeros_like(town)],2)).save(OUT/'glow.webp',quality=80,method=6)
