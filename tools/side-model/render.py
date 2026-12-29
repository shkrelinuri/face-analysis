import numpy as np,ctypes,cv2
L=ctypes.CDLL('./raster.so');P=ctypes.c_void_p
def raster(T,v,a,W,H):
    v=np.ascontiguousarray(v,np.float32);a=np.ascontiguousarray(a,np.float32);z=np.empty(W*H,np.float32);o=np.zeros((W*H,a.shape[1]),np.float32)
    L.raster(len(T),T.ctypes.data_as(P),v.ctypes.data_as(P),a.ctypes.data_as(P),a.shape[1],W,H,z.ctypes.data_as(P),o.ctypes.data_as(P))
    return z.reshape(H,W),o.reshape(H,W,-1)
def normals(V,T):
    n=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]);N=np.zeros_like(V)
    for k in range(3):
        for c in range(3):N[:,c]+=np.bincount(T[:,k],n[:,c],len(V))
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
