from train import *
import pickle
D='/home/user/fulcrum-techologies/public/sentinel/data/'
P=pickle.load(open('sort.pkl','rb'));save(D+'sky.bin',[(f'{a}{i}',v) for i,(W,b) in enumerate(P) for a,v in(('w',W),('b',b))])
S,M=ev(sorted(glob.glob('p_2026*.npz')));I=[564,872]
T=S[I,10:18].astype(np.float32)/50-280
save(D+'skyfire.bin',[('hot',T[:,:,0]),('warm',T[:,:,1])])
from PIL import Image
im=np.concatenate([np.concatenate(list(np.clip((t[:,0]-np.median(t[3,0])+8)/40,0,1)),1) for t in T]);Image.fromarray((im*255).astype('uint8')).resize((960,240),0).save('/tmp/c.png')
print(np.array(fw(jax.tree.map(jnp.asarray,P),clues(frames(S[I],13)))))
