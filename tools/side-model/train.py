import numpy as np,cv2,pickle,glob,time,sys,os,threading,queue
import jax,jax.numpy as jnp,optax
cv2.setNumThreads(1)
S=128;H=64;K=26;NA,ME=1,11
def aug(r,item):
    im=cv2.imdecode(item[0],1).astype(np.float32);m=cv2.imdecode(item[1],0).astype(np.float32)/255;p=item[2]
    if r.random()<.5:
        n,q=p[NA],p[ME];L=np.hypot(*(q-n));n=n+r.normal(0,.035,2)*L;q=q+r.normal(0,.045,2)*L
        M=frame(n,q,S)
    else:
        c=p[[1,5,11,13,14,18]].mean(0)+r.normal(0,14,2);z=S/r.uniform(150,300);t=r.normal(0,.12);co,si=np.cos(t)*z,np.sin(t)*z;R=np.array([[co,-si],[si,co]]);M=np.c_[R,np.array([S/2,S/2])-R@c].astype(np.float32)
    a=cv2.warpAffine(im,M,(S,S),flags=cv2.INTER_LINEAR if np.hypot(M[0,0],M[1,0])>.7 else cv2.INTER_AREA,borderMode=cv2.BORDER_REFLECT)
    if r.random()<.5:
        k=int(r.integers(0,4));mm=m if k==0 else cv2.erode(m,np.ones((k,k))) if r.random()<.5 else cv2.dilate(m,np.ones((k,k)));mm=cv2.GaussianBlur(mm,(0,0),r.uniform(.4,3));mm=cv2.warpAffine(mm,M,(S,S));a=a*mm[...,None]+128*(1-mm[...,None])
    q=p@M[:,:2].T+M[:,2]
    a=(a-128)*r.uniform(.6,1.3)+128+r.normal(0,14)+r.normal(0,8,3)
    if r.random()<.25:a=np.repeat(a.mean(2,keepdims=True),3,2)
    if r.random()<.4:a=cv2.GaussianBlur(a,(0,0),r.uniform(.3,1.4))
    a=np.clip(a+r.normal(0,r.uniform(0,7),a.shape),0,255)
    if r.random()<.25:
        x,y=r.integers(0,S,2);w,h=r.integers(6,34,2);a[y:y+h,x:x+w]=r.uniform(0,255,3)
    w=((q>1)&(q<S-2)).all(1).astype(np.float32)
    if r.random()<.2:a=a[:,::-1].copy();w[:]=-1   # facing the other way: nothing to find
    return a[...,::-1]/127.5-1,q,w
def frame(n,m,W):
    a=np.array([.90,.18])*W;b=np.array([.875,.80])*W
    p,q=complex(*(m-n)),complex(*(b-a));k=q/p;t=complex(*a)-k*complex(*n);return np.array([[k.real,-k.imag,t.real],[k.imag,k.real,t.imag]],np.float32)
CH=[(3,16,2),(16,16,1),(16,32,2),(32,32,1),(32,64,2),(64,64,1),(64,96,2),(96,96,1),(96,96,1)]
DEC=[(96,64),(64,32),(32,24)];LAT=[(64,64),(32,32),(16,24)]
def init(key):
    P={};st={};ks=iter(jax.random.split(key,60))
    def c(n,k,i,o,bn=True):
        P[n]={'w':jax.random.normal(next(ks),(k,k,i,o))*np.sqrt(2/(k*k*i))}
        if bn:P[n].update(g=jnp.ones(o),b=jnp.zeros(o));st[n]={'m':jnp.zeros(o),'v':jnp.ones(o)}
        else:P[n]['b']=jnp.full(o,-4.)
    for j,(i,o,s) in enumerate(CH):c(f'e{j}',3,i,o)
    for j,((i,o),(li,lo)) in enumerate(zip(DEC,LAT)):c(f'u{j}',1,i,o);c(f'l{j}',1,li,lo);c(f'd{j}',3,o,o)
    c('out',1,24,K,False);return P,st
def apply(P,st,x,tr):
    ns={}
    def conv(n,x,s=1,act=True):
        w=P[n]['w'];k=w.shape[0]//2;x=jax.lax.conv_general_dilated(x,w,(s,s),[(k,k)]*2,dimension_numbers=('NHWC','HWIO','NHWC'))
        if n=='out':return x+P[n]['b']
        if tr:m,v=x.mean((0,1,2)),x.var((0,1,2));ns[n]={'m':.95*st[n]['m']+.05*m,'v':.95*st[n]['v']+.05*v}
        else:m,v=st[n]['m'],st[n]['v']
        x=(x-m)/jnp.sqrt(v+1e-5)*P[n]['g']+P[n]['b'];return jax.nn.relu(x) if act else x
    f=[]
    for j,(i,o,s) in enumerate(CH):
        x=conv(f'e{j}',x,s)
        if j in(1,3,5):f.append(x)
    for j in range(3):
        x=conv(f'u{j}',x,1,False);x=x.repeat(2,1).repeat(2,2);x=jax.nn.relu(x+conv(f'l{j}',f[2-j],1,False));x=conv(f'd{j}',x)
    return conv('out',x),ns
gy,gx=jnp.meshgrid(jnp.arange(H)+.5,jnp.arange(H)+.5,indexing='ij')
def loss(P,st,x,q,w):
    o,ns=apply(P,st,x,True);g=q/2
    t=jnp.exp(-((gx[None,...,None]-g[:,None,None,:,0]-.25)**2+(gy[None,...,None]-g[:,None,None,:,1]-.25)**2)/(2*1.3**2))
    t=t*(w>0)[:,None,None,:]
    l=optax.sigmoid_binary_cross_entropy(o,t)-optax.sigmoid_binary_cross_entropy(jnp.where(t>0,jnp.log(jnp.clip(t,1e-6,1-1e-6)/(1-jnp.clip(t,1e-6,1-1e-6))),-14.),t)
    l=l.sum((1,2))*jnp.where(w==0,0.,1.);imp=jnp.ones(K).at[jnp.array([17,18])].set(2.);return (l*imp).mean(),ns
def decode(o):
    o=1/(1+np.exp(-o));B=o.shape[0];R=np.zeros((B,K,3))
    for b in range(B):
        for k in range(K):
            a=o[b,...,k];i=a.argmax();y,x=divmod(i,H);y0,y1,x0,x1=max(0,y-2),min(H,y+3),max(0,x-2),min(H,x+3);c=a[y0:y1,x0:x1];Y,X=np.mgrid[y0:y1,x0:x1];s=c.sum()+1e-9
            R[b,k]=((X*c).sum()/s+.25)*2,((Y*c).sum()/s+.25)*2,a[y,x]
    return R
if __name__=='__main__':
    T=float(sys.argv[1])*60;out=sys.argv[2];start=sys.argv[3] if len(sys.argv)>3 else None;bs=32
    P,st=init(jax.random.PRNGKey(0))
    if start:P,st=pickle.load(open(start,'rb'))
    N=int(sys.argv[4]) if len(sys.argv)>4 else 8000
    lr=optax.warmup_cosine_decay_schedule(1e-4,3e-3 if not start else 1.2e-3,300,N,2e-5);opt=optax.chain(optax.clip_by_global_norm(20.),optax.adamw(lr,weight_decay=1e-3));os_=opt.init(P)
    @jax.jit
    def step(P,st,os_,x,q,w):
        (l,ns),g=jax.value_and_grad(loss,has_aux=True)(P,st,x,q,w);u,os_=opt.update(g,os_,P);return optax.apply_updates(P,u),ns,os_,l
    data=[];files=set()
    def more():
        for f in sorted(glob.glob('d*.pkl')):
            if f not in files:
                try:data.extend(pickle.load(open(f,'rb')));files.add(f)
                except Exception:pass
    more();val=data[:200];del data[:200];r=np.random.default_rng(int(time.time()))
    Q=queue.Queue(6)
    def feed():
        while True:
            b=[aug(r,data[r.integers(len(data))]) for _ in range(bs)];Q.put([np.stack(z).astype(np.float32) for z in zip(*b)])
    threading.Thread(target=feed,daemon=True).start()
    rv=np.random.default_rng(1);VB=[aug(rv,v) for v in val];VX=np.stack([v[0] for v in VB]).astype(np.float32)
    ev=jax.jit(lambda P,st,x:apply(P,st,x,False)[0]);t0=time.time();ls=[]
    for i in range(N):
        x,q,w=Q.get();P,st,os_,l=step(P,st,os_,x,q,w);ls.append(float(l))
        if i%250==249:
            more();R=decode(np.array(ev(P,st,VX)));E=[np.hypot(*(R[b,:,:2]-VB[b][1]).T) for b in range(200) if VB[b][2][18]>0];W=[VB[b][2]>0 for b in range(200) if VB[b][2][18]>0];E=np.array(E);W=np.array(W)
            print(i+1,round(time.time()-t0),'loss %.2f'%np.mean(ls[-250:]),'med px ear %.2f jaw %.2f chin %.2f nasion %.2f'%tuple(np.median(E[W[:,k],k]) for k in(18,17,11,1)),'new '+' '.join('%.2f'%np.median(E[W[:,k],k]) for k in range(19,26)),'p90 ear %.2f jaw %.2f'%tuple(np.percentile(E[W[:,k],k],90) for k in(18,17)),'data',len(data),'wrong-way conf %.2f'%np.mean([R[b,:,2].mean() for b in range(200) if VB[b][2][18]<0]),flush=True)
            pickle.dump((jax.tree.map(np.array,P),jax.tree.map(np.array,st)),open(out,'wb'))
            if time.time()-t0>T:break
