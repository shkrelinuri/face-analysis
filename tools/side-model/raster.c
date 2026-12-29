#include <math.h>
#include <stdlib.h>
// attribute rasteriser: v = n*3 screen (x,y,depth smaller=nearer), a = n*k attributes
void raster(int nt,const int*t,const float*v,const float*a,int k,int W,int H,float*z,float*out){
 for(int i=0;i<W*H;i++)z[i]=1e9;
 for(int q=0;q<nt;q++){const float*A=v+3*t[3*q],*B=v+3*t[3*q+1],*C=v+3*t[3*q+2];
  float d=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);if(fabsf(d)<1e-9)continue;
  int x0=(int)floorf(fminf(A[0],fminf(B[0],C[0]))),x1=(int)ceilf(fmaxf(A[0],fmaxf(B[0],C[0]))),y0=(int)floorf(fminf(A[1],fminf(B[1],C[1]))),y1=(int)ceilf(fmaxf(A[1],fmaxf(B[1],C[1])));
  if(x0<0)x0=0;if(y0<0)y0=0;if(x1>=W)x1=W-1;if(y1>=H)y1=H-1;
  for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
   float w1=((x-A[0])*(C[1]-A[1])-(y-A[1])*(C[0]-A[0]))/d,w2=((B[0]-A[0])*(y-A[1])-(B[1]-A[1])*(x-A[0]))/d,w0=1-w1-w2;
   if(w0<-1e-5||w1<-1e-5||w2<-1e-5)continue;float D=w0*A[2]+w1*B[2]+w2*C[2];int p=y*W+x;
   if(D<z[p]){z[p]=D;for(int c=0;c<k;c++)out[p*k+c]=w0*a[k*t[3*q]+c]+w1*a[k*t[3*q+1]+c]+w2*a[k*t[3*q+2]+c];}}}}
