import numpy as np,jax,jax.numpy as jnp,optax,time
def conv(x,w,b): return jax.lax.conv_general_dilated(x,w,(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+b
def pool(x): return jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
def init(k,ch,flat,out):
    P=[]
    for a,b in zip(ch[:-1],ch[1:]): k,q=jax.random.split(k);P.append((jax.random.normal(q,(3,3,a,b))*np.sqrt(2/(9*a)),jnp.zeros(b)))
    k,q=jax.random.split(k);P.append((jax.random.normal(q,(flat,out))*np.sqrt(1/flat),jnp.zeros(out)));return P
def f(P,x):
    for w,b in P[:-1]: x=pool(jax.nn.relu(conv(x,w,b)))
    return x.reshape(len(x),-1)@P[-1][0]+P[-1][1]
