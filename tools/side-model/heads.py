"""Draws random heads from the side, with the 26 points known exactly.
python3 heads.py show      a sheet of examples
python3 heads.py 100 2000  2000 heads with seed 100, saved to d100.pkl"""
import numpy as np,cv2,sys
from render import *
m=np.load('./model.npz');V0=m['V'].astype(np.float32);T=m['T'];keep=(T[:,3]<11144)|((T[:,3]>=21496)&(T[:,3]<24692));T=np.ascontiguousarray(T[keep][:,:3].astype(np.int32))
I=m['I'];NV=24591;V0=V0[:NV];I=I[:,:NV];X={k:m[k][:NV] for k in ['jawOpen','mouthSmile_L','mouthSmile_R','jawForward','eyeBlink_L','eyeBlink_R','mouthPress_L','mouthPress_R']}
mean2=np.stack([V0[:,2]*40+500,-V0[:,1]*40+600],1)   # picture coordinates of the average head, used to draw hair and beard on every head
def dirs(n):
    i=np.arange(n)+.5;p=np.arccos(1-2*i/n);t=np.pi*(1+5**.5)*i;return np.stack([np.cos(t)*np.sin(p),np.sin(t)*np.sin(p),np.cos(p)],1).astype(np.float32)
D=dirs(96);N0=normals(V0,T)
def vis():
    O=np.zeros((len(D),NV),np.float32)
    for k,d in enumerate(D):
        u=np.cross(d,[0,1,.01]);u/=np.linalg.norm(u);w=np.cross(u,d);c=V0.mean(0);p=V0+N0*.05
        s=np.stack([(V0-c)@u*18+350,(V0-c)@w*18+350,-(V0-c)@d],1);z,_=raster(T,s,np.zeros((NV,1)),700,700)
        q=np.stack([(p-c)@u*18+350,(p-c)@w*18+350,-(p-c)@d],1);x=np.clip(q[:,0].round().astype(int),0,699);y=np.clip(q[:,1].round().astype(int),0,699)
        O[k]=q[:,2]<z[y,x]+.12
    return O
try:VI=np.load('./vis.npy')
except Exception:VI=vis();np.save('./vis.npy',VI)
AO=(VI*np.maximum(D@N0.T,0)).sum(0)/np.maximum(np.maximum(D@N0.T,0).sum(0),1e-6)
def noise(r,h,w,f):
    a=r.normal(size=(max(2,int(h/f)),max(2,int(w/f)))).astype(np.float32);return cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC)
def poly(P,j,r):return (np.array(P,np.float32)+r.normal(0,j,(len(P),2))).astype(np.float32)
def inside(P,mx,my,soft):
    # soft mask of a shape given in average-head coordinates, looked up for every pixel
    a=np.zeros((130,130),np.uint8);cv2.fillPoly(a,[np.round(P/10).astype(np.int32)],255);a=cv2.GaussianBlur(a.astype(np.float32)/255,(0,0),max(.1,soft))
    return cv2.remap(a,(mx/10).astype(np.float32),(my/10).astype(np.float32),cv2.INTER_LINEAR)

NAMES=['glabella','nasion','dorsum','noseTip','columella','noseBase','lipUpper','stomion','lipLower','chinFold','pogonion','menton','throat','crown','occiput','nape','alar','gonion','tragus','eyeFront','eyeOuter','lowerLid','mouthCorner','earTop','earBack','earLow']
MIDL=[(931,372),(926,432),(975,508),(1023,592),(1000,628),(963,642),(974,703),(938,738),(966,765),(939,800),(942,852),(905,907),(745,940),(500,20),(153,375),(272,815)]
allmid=np.where((abs(V0[:,0])<.05)&(np.arange(NV)<11248))[0]
PV=[[allmid[np.argmin(((mean2[allmid]-p)**2).sum(1))]] for p in MIDL]
sidev=np.where((N0[:,0]<-.1)&(np.arange(NV)<9409))[0]
PV+=[[sidev[np.argmin(((mean2[sidev]-(921,618))**2).sum(1))]],[8858,822],[7820]]
ear=np.array([i for i in range(7420,8150) if V0[i,0]<0 and 425<mean2[i,0]<590 and 450<mean2[i,1]<695])
ball=np.array([i for i in range(21451,NV) if V0[i,0]<0])
PV+=[[ball[np.argmax(V0[ball,2])]],[556,2244],[572,578],[145],[ear[np.argmin(mean2[ear,1])]],[ear[np.argmin(mean2[ear,0])]],[ear[np.argmin(((mean2[ear]-(547,680))**2).sum(1))]]]
def clutter(r,W):
    b=np.ones((W,W,3),np.float32)*r.uniform(0,1,3).astype(np.float32)*r.uniform(.3,1)
    if r.random()<.35:return b*(1+.15*noise(r,W,W,W/2)[...,None])
    b=b+r.uniform(.05,.35)*np.stack([noise(r,W,W,W/r.uniform(2,8)) for _ in range(3)],2)*r.uniform(.2,1,3)
    for _ in range(r.integers(0,9)):
        c=[float(x) for x in np.clip(b.mean((0,1))+r.normal(0,.3,3),0,1)];p=r.uniform(-.2,1.2,2)*W
        if r.random()<.5:cv2.rectangle(b,tuple(int(x) for x in p),tuple(int(x) for x in p+r.uniform(.05,.6,2)*W),c,-1)
        else:cv2.ellipse(b,tuple(int(x) for x in p),tuple(int(x) for x in r.uniform(.03,.4,2)*W),r.uniform(0,180),0,360,c,-1)
    b+=r.uniform(0,.12)*noise(r,W,W,3)[...,None]
    if r.random()<.6:b=cv2.GaussianBlur(b,(0,0),r.uniform(.5,10))
    return np.clip(b,0,1).astype(np.float32)
def make(r,size=256,ss=1.5):
    c=r.normal(0,1,100)*r.uniform(.6,1.2);v=V0+np.tensordot(c.astype(np.float32),I,1)
    v=v+X['jawOpen']*max(0,r.normal(0,.08))+(X['mouthSmile_L']+X['mouthSmile_R'])*max(0,r.normal(0,.35))+X['jawForward']*r.normal(0,.3)+(X['eyeBlink_L']+X['eyeBlink_R'])*(r.random()<.1)
    e=np.exp(-(((mean2-[505,570])/[95,130])**2).sum(1)**2)*(V0[:,0]<-5);ce=v[7820];k=r.normal(1,.09);a=r.normal(0,.13)
    d=v-ce;d2=d.copy();d2[:,1]=k*r.normal(1,.05)*(d[:,1]*np.cos(a)-d[:,2]*np.sin(a));d2[:,2]=k*(d[:,1]*np.sin(a)+d[:,2]*np.cos(a));v=v+(d2-d)*e[:,None]
    v=v.astype(np.float32);N=normals(v,T)
    yaw,pit,rol=np.radians(r.normal(0,10)),np.radians(r.normal(0,4)),np.radians(r.normal(0,11))
    cy,sy=np.cos(yaw),np.sin(yaw);R=np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]);cp,sp=np.cos(pit),np.sin(pit);R=np.array([[cp,-sp,0],[sp,cp,0],[0,0,1]])@R
    cr,sr=np.cos(rol),np.sin(rol);R=np.array([[1,0,0],[0,cr,-sr],[0,sr,cr]])@R
    q=(v-v[:9409].mean(0))@R.T.astype(np.float32);dist=r.uniform(60,200);f=dist/(dist+q[:,0]);p=np.stack([q[:,2]*f,-q[:,1]*f],1)
    W=int(size*ss);k=W/1400*40;P=p*k;P=P-P[:9409].mean(0)+np.array([.60,.50])*W
    A=np.linalg.lstsq(np.c_[mean2[:11248],np.ones(11248)],P[:11248],rcond=None)[0].T   # average-head picture coordinates to this picture
    at=lambda pts:(np.array(pts,np.float32)@A[:,:2].T+A[:,2])
    s=np.concatenate([P,q[:,:1]],1)
    sky=np.clip(.55+.45*(D@unit(r.normal(size=3)+[0,1.2,0])),0,None);amb=(VI*np.maximum(D@N.T,0)*sky[:,None]).sum(0);amb/=np.maximum((np.maximum(D@N.T,0)).sum(0),1e-6)
    li=amb*r.uniform(.35,1)
    for _ in range(r.integers(0,3)):
        d0=unit(r.normal(size=3)*[1,.8,1]+[-.8,.5,.3]);wt=np.exp((D@d0-1)*r.uniform(8,60));wt/=wt.sum();li=li+r.uniform(.2,1)*(VI*np.maximum(D@N.T,0)*wt[:,None]).sum(0)
    li=li/np.percentile(li[:9409][N[:9409,0]<-.3],80)
    z,o=raster(T,s,np.concatenate([li[:,None],mean2,(np.arange(NV)[:,None]>21450)],1),W,W)
    body=(z<1e8);L,mx,my,eye=o[...,0].copy(),o[...,1],o[...,2],o[...,3]>.5
    tone=np.array(random_skin(r),np.float32);im=np.ones((W,W,3),np.float32)*tone
    im*=1+.05*r.random()*noise(r,W,W,W/r.uniform(8,26))[...,None]+.05*r.random()*r.normal(size=(W,W,1))
    red=np.exp(-(((mx-r.uniform(480,560))/70)**2+((my-570)/110)**2)*1.5)*r.uniform(0,.3);im*=1-red[...,None]*np.array([.7,.6,0],np.float32)
    lips=np.exp(-(((mx-960)/28)**2+((my-738)/32)**2))*r.uniform(0,.4);im*=1-lips[...,None]*np.array([.6,.6,.1],np.float32)
    im[eye]=[.85,.85,.85];ir=eye&(np.hypot(mx-885,my-462)<13);im[ir]=.12
    hc=np.array(random_hair(r),np.float32)
    ang=r.uniform(0,np.pi);str_=noise(r,W,W,r.uniform(1.3,4));kk=np.zeros((15,15),np.float32);cv2.line(kk,(int(7-7*np.cos(ang)),int(7-7*np.sin(ang))),(int(7+7*np.cos(ang)),int(7+7*np.sin(ang))),1);
    if r.random()<.7:str_=cv2.filter2D(str_,-1,kk/kk.sum())*2
    hair3=hc*(1+r.uniform(.1,.6)*str_[...,None]).clip(.2,2.5)
    brow=inside(poly([(865,395),(905,385),(925,392),(915,408),(870,412),(835,425),(830,412)],3,r),mx,my,.5)*body*r.uniform(.2,1);im=im*(1-brow[...,None])+hair3*brow[...,None]
    beard=0
    if r.random()<.5:
        B=poly([(600,560),(640,560),(690,700),(800,720),(890,660),(980,660),(990,960),(880,960),(760,r.uniform(890,960)),(650,r.uniform(810,900)),(585,r.uniform(700,790)),(575,640)],14,r)
        beard=r.uniform(.1,1)**.8;b=inside(B,mx,my,r.uniform(1,4))*body*beard;gr=.6+.4*np.clip(noise(r,W,W,1.5),-1,1)*r.random();b=np.clip(b*gr*(1.5 if beard>.7 else 1),0,1);im=im*(1-b[...,None])+hair3*b[...,None]*1.1;L=L*(1-.4*b)+.35*b
        if beard>.75 and r.random()<.6:   # a full beard also hides the chin outline
            g=int(r.uniform(2,11));dl=cv2.dilate((b>.4).astype(np.uint8),cv2.getStructuringElement(2,(g,g)))*(~body);im=np.where(dl[...,None]>0,hair3*1.1,im);L=np.where(dl>0,.7,L);body=body|(dl>0);mx=np.where(dl>0,-999,mx)
    u=r.random();side=r.uniform(560,690)
    if u<.86:
        sb=r.uniform(585,625);longh=False
        if u<.6:H=[(100,-100),(900,-100),(905,r.uniform(90,260)),(r.uniform(790,860),r.uniform(260,300)),(r.uniform(700,790),r.uniform(290,400)),(r.uniform(640,690),r.uniform(400,440)),(sb+30,470),(sb+22,side),(sb-22,side),(565,500),(545,455),(490,440),(430,470),(415,540),(440,640),(r.uniform(390,470),r.uniform(660,760)),(r.uniform(320,420),r.uniform(700,860)),(200,r.uniform(700,860)),(100,700)]
        else:
            longh=True;cov=r.random();H=[(100,-100),(900,-100),(905,r.uniform(90,260)),(r.uniform(760,860),300),(r.uniform(620,740),420),(r.uniform(560,680) if cov<.6 else 540,r.uniform(520,600)),(r.uniform(540,660) if cov<.6 else 480,r.uniform(680,760)),(r.uniform(480,640),r.uniform(800,1150)),(100,1200)]
        h=inside(poly(H,9,r),mx,my,r.uniform(.6,3));fade=np.clip((700-my)/r.uniform(60,500),0,1) if r.random()<.35 and not longh else 1;h=np.clip(h*fade*r.uniform(.5,1.6),0,1)*body;im=im*(1-h[...,None])+hair3*h[...,None];L=L*(1-.5*h)+.5*h
        hm=(h>.5).astype(np.uint8);g=int(r.uniform(0,16)*ss)
        if g>1:
            dl=cv2.dilate(hm,cv2.getStructuringElement(2,(g,g)))
            if r.random()<.6:   # a quiff, curls: uneven height
                nn=noise(r,W,W,W/r.uniform(6,40));big=cv2.dilate(hm,cv2.getStructuringElement(2,(g*2+3,g*2+3)));dl=np.where(nn>r.uniform(-.5,.8),big,dl)
            dl=dl*(~body);im=np.where(dl[...,None]>0,hair3,im);L=np.where(dl>0,.75,L);body=body|(dl>0)
        if longh and r.random()<.8:
            fall=np.zeros((W,W),np.uint8);cv2.fillPoly(fall,[at(poly([(300,60),(r.uniform(80,180),200),(r.uniform(60,170),700),(r.uniform(60,260),r.uniform(900,1300)),(r.uniform(300,560),r.uniform(900,1300)),(420,700),(400,300)],15,r)).astype(np.int32)],1)
            f2=(fall>0)&((mx<430)|(~body));im=np.where(f2[...,None],hair3,im);L=np.where(f2,.7,L);body=body|f2
    if r.random()<.25:
        g0=at([(905+r.normal(0,10),452+r.normal(0,12)),(535+r.normal(0,12),470+r.normal(0,18))]);col=[float(r.uniform(0,.4))]*3;t=int(r.integers(1,5))
        im=np.ascontiguousarray(im);cv2.line(im,tuple(int(x) for x in g0[0]),tuple(int(x) for x in g0[1]),col,t);ln=np.zeros((W,W),np.uint8);cv2.line(ln,tuple(int(x) for x in g0[0]),tuple(int(x) for x in g0[1]),1,t)
        fr=at([(905+r.normal(0,8),425),(r.uniform(925,950),430),(r.uniform(920,945),r.uniform(500,540)),(890,r.uniform(500,540))]).astype(np.int32);cv2.polylines(im,[fr],True,col,t);cv2.polylines(ln,[fr],True,1,t);L=np.where(ln>0,1,L);body=body|(ln>0)
    im=im*np.clip(L,0,3)[...,None]
    y0=r.uniform(930,1130);sh=np.zeros((W,W),np.uint8);nf=r.uniform(640,800)
    S1=[(r.uniform(120,300),y0-r.uniform(-60,90)),(420,y0+r.uniform(-20,40)),(nf,y0+r.uniform(60,190)),(nf+r.uniform(40,220),y0+r.uniform(200,330)),(nf+r.uniform(100,320),2200),(-400,2200),(r.uniform(-300,60),y0+r.uniform(60,260))]
    cv2.fillPoly(sh,[at(S1).astype(np.int32)],1);cc=np.array(r.uniform(0,1,3)*r.uniform(.05,1),np.float32) if r.random()<.85 else tone
    cl=cc*(1+r.uniform(0,.2)*noise(r,W,W,r.uniform(5,40))[...,None]);im=np.where(sh[...,None]>0,cl,im);body=body|(sh>0)
    a=cv2.GaussianBlur(body.astype(np.float32),(0,0),r.uniform(.4,1.2))
    bg=clutter(r,W)
    light=r.uniform(.45,1.25);im=np.clip(im,0,3)*light*a[...,None]+bg*(1-a[...,None])
    g=r.uniform(.55,1.5);im=np.clip(im,0,1)**g;im*=np.exp(r.normal(0,.07,3)).astype(np.float32)
    im=(np.clip(cv2.resize(im.astype(np.float32),(size,size),interpolation=cv2.INTER_AREA),0,1)*255).astype(np.uint8)
    m=(cv2.resize(a,(size,size),interpolation=cv2.INTER_AREA)*255).astype(np.uint8)
    pts=np.array([P[i].mean(0) for i in PV],np.float32)/ss
    return im,m,pts
def unit(a):return a/np.linalg.norm(a)
def frame(n,m,W):
    # nose root and chin always land on the same two spots of the square; the rest of the square is the head behind them
    a=np.array([.90,.18])*W;b=np.array([.875,.80])*W
    p,q=complex(*(m-n)),complex(*(b-a));k=q/p;t=complex(*a)-k*complex(*n);return np.array([[k.real,-k.imag,t.real],[k.imag,k.real,t.imag]],np.float32)
def random_skin(r):
    t=r.random();a=np.array([.62,.72,.92])*(1-t)+np.array([.16,.23,.36])*t;return a*np.exp(r.normal(0,.1,3)*[1,.6,.5])*1.05
def random_hair(r):
    u=r.random();return (np.array([.05,.06,.08])*r.uniform(.5,2) if u<.5 else np.array([.12,.2,.32])*r.uniform(.5,1.8) if u<.75 else np.array([.4,.6,.75])*r.uniform(.6,1.1) if u<.87 else np.ones(3)*r.uniform(.4,.85))
if __name__=='__main__':
    if sys.argv[1]=='show':
        import time;r=np.random.default_rng(5);t=time.time();A=[]
        for i in range(21):
            im,m,p=make(r)
            for q in p:cv2.circle(im,tuple(int(x) for x in q),2,(0,0,255),-1)
            A.append(im)
        print((time.time()-t)/21);cv2.imwrite('syn.png',np.vstack([np.hstack(A[i:i+7]) for i in range(0,21,7)]))
    else:
        import pickle
        k,n=int(sys.argv[1]),int(sys.argv[2]);r=np.random.default_rng(1000+k);O=[]
        while len(O)<n:
            try:im,m,p=make(r)
            except cv2.error:continue
            O.append((cv2.imencode('.jpg',im,[1,92])[1],cv2.imencode('.png',m)[1],p))
        pickle.dump(O,open(f'./d{k}.pkl','wb'))
