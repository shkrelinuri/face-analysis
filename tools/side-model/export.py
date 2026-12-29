import pickle,json,struct,numpy as np,sys
P,st=pickle.load(open(sys.argv[1],'rb'));L=[];B=b''
for n,p in P.items():
    w=np.array(p['w'],np.float64);k,_,i,o=w.shape
    if 'g' in p:s=np.array(p['g'])/np.sqrt(np.array(st[n]['v'])+1e-5);b=np.array(p['b'])-np.array(st[n]['m'])*s;w=w*s
    else:b=np.array(p['b'])
    w=w.transpose(3,0,1,2).reshape(o,-1);sc=np.maximum(abs(w).max(1),1e-9)/127;q=np.round(w/sc[:,None]).astype(np.int8)
    L.append(dict(name=n,reach=k,**{'from':i,'to':o},at=len(B)));B+=sc.astype('<f4').tobytes()+b.astype('<f4').tobytes()+q.tobytes();B+=b'\0'*(-len(B)%4)
h=json.dumps(L).encode();h+=b' '*(-(len(h)+4)%4)
open(sys.argv[2],'wb').write(struct.pack('<I',len(h))+h+B);print(len(h)+len(B))
