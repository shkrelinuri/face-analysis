import numpy as np,cv2,glob
def load(f,faces=False):
    V=[];F=[]
    for l in open(f):
        if l.startswith('v '):V.append([float(x) for x in l.split()[1:4]])
        elif faces and l.startswith('f '):F.append([int(x.split('/')[0])-1 for x in l.split()[1:]])
    return (np.array(V,np.float32),F) if faces else np.array(V,np.float32)
D='./ICT-FaceKit/FaceXModel/'
V,F=load(D+'generic_neutral_mesh.obj',True)
T=[]
for i,f in enumerate(F):
    for k in range(1,len(f)-1):T.append([f[0],f[k],f[k+1],i])
I=np.stack([load(f)-V for f in sorted(glob.glob(D+'identity*.obj'))])
E={n:load(D+n+'.obj')-V for n in ['jawOpen','mouthSmile_L','mouthSmile_R','jawForward','eyeBlink_L','eyeBlink_R','mouthPress_L','mouthPress_R']}
np.savez('./model.npz',V=V,T=np.array(T),I=I,**E)
print(V.shape,len(T),I.shape,V.min(0),V.max(0),V[:11248].min(0),V[:11248].max(0))
