#include <wasm_simd128.h>
typedef v128_t V; typedef float f32; typedef double f64; typedef int i32;
__attribute__((import_module("m"),import_name("log"))) f64 jlog(f64);
__attribute__((import_module("m"),import_name("log2"))) f64 jlog2(f64);
#define EX __attribute__((visibility("default")))
#define A wasm_f32x4_add
#define S wasm_f32x4_sub
#define M wasm_f32x4_mul
#define K(x) wasm_f32x4_splat(x)
/* 4 frames at once: every v128 holds one value of each frame. Radix-4 Stockham. */
static V* cfft(V*x,V*y,i32 n,const f32*tw,i32 step){ i32 s=1;
  while(n>=4){ i32 q4=n/4;
    for(i32 p=0;p<q4;p++){ const f32*w=tw+2*p*s*step; V r1=K(w[0]),i1=K(w[1]); w=tw+4*p*s*step; V r2=K(w[0]),i2=K(w[1]);
      V r3=S(M(r1,r2),M(i1,i2)), i3=A(M(r1,i2),M(i1,r2));
      V*a=x+2*s*p,*b=a+2*s*q4,*c=b+2*s*q4,*d=c+2*s*q4,*o=y+8*s*p;
      for(i32 q=0;q<2*s;q+=2){
        V ar=A(a[q],c[q]),ai=A(a[q+1],c[q+1]),br=S(a[q],c[q]),bi=S(a[q+1],c[q+1]);
        V cr=A(b[q],d[q]),ci=A(b[q+1],d[q+1]),dr=S(b[q],d[q]),di=S(b[q+1],d[q+1]);
        o[q]=A(ar,cr);o[q+1]=A(ai,ci);
        V tr=A(br,di),ti=S(bi,dr); o[q+2*s]=S(M(tr,r1),M(ti,i1));o[q+2*s+1]=A(M(tr,i1),M(ti,r1));
        tr=S(ar,cr);ti=S(ai,ci); o[q+4*s]=S(M(tr,r2),M(ti,i2));o[q+4*s+1]=A(M(tr,i2),M(ti,r2));
        tr=S(br,di);ti=A(bi,dr); o[q+6*s]=S(M(tr,r3),M(ti,i3));o[q+6*s+1]=A(M(tr,i3),M(ti,r3)); } }
    n/=4;s*=4; V*t=x;x=y;y=t; }
  if(n==2){ for(i32 q=0;q<2*s;q++){ V a=x[q],b=x[q+2*s]; y[q]=A(a,b);y[q+2*s]=S(a,b);} return y; }
  return x; }
/* x: N real v128 (as N/2 complex). out: N/2+1 values: power, or real part */
static void rfft(V*x,V*tmp,V*out,i32 N,const f32*tw,i32 realpart,i32 upto){
  i32 m=N/2; V*z=cfft(x,tmp,m,tw,2); V h=K(.5f);
  for(i32 k=0;k<=upto;k++){ i32 a=k==m?0:k,b=k?m-k:0;
    V zr=z[2*a],zi=z[2*a+1],yr=z[2*b],yi=z[2*b+1];
    V er=M(h,A(zr,yr)),ei=M(h,S(zi,yi)),or=M(h,A(zi,yi)),oi=M(h,S(yr,zr));
    V wr=K(k==m?-1.f:tw[2*k]),wi=K(k==m?0.f:tw[2*k+1]);
    V xr=A(er,S(M(or,wr),M(oi,wi))); if(realpart){out[k]=xr;continue;}
    V xi=A(ei,A(M(or,wi),M(oi,wr))); out[k]=A(M(xr,xr),M(xi,xi)); } }
static inline void tr4(V*a,V*b,V*c,V*d){ V p=wasm_i32x4_shuffle(*a,*b,0,4,1,5),q=wasm_i32x4_shuffle(*c,*d,0,4,1,5),r=wasm_i32x4_shuffle(*a,*b,2,6,3,7),s=wasm_i32x4_shuffle(*c,*d,2,6,3,7);
  *a=wasm_i64x2_shuffle(p,q,0,2);*b=wasm_i64x2_shuffle(p,q,1,3);*c=wasm_i64x2_shuffle(r,s,0,2);*d=wasm_i64x2_shuffle(r,s,1,3);}
static void load(V*x,const f32*y,i32 hop,i32 n,const f32*win){
  for(i32 i=0;i<n;i+=4){ V a=wasm_v128_load(y+i),b=wasm_v128_load(y+i+hop),c=wasm_v128_load(y+i+2*hop),d=wasm_v128_load(y+i+3*hop);
    if(win){V w=wasm_v128_load(win+i);a=M(a,w);b=M(b,w);c=M(c,w);d=M(d,w);} tr4(&a,&b,&c,&d); x[i]=a;x[i+1]=b;x[i+2]=c;x[i+3]=d;} }
/* power spectrum of 4 frames, interleaved */
EX void spec4(const f32*y,i32 hop,i32 N,const f32*win,const f32*tw,V*x,V*tmp,V*out){ load(x,y,hop,N,win); rfft(x,tmp,out,N,tw,0,N/2); }
/* sparse (mel) or dense (chroma) bands. out: bands x 4 */
EX void bands(const V*P,const f32*w,const i32*st,const i32*len,i32 nb,V*out){
  for(i32 b=0;b<nb;b++){ V s0=K(0),s1=s0; const V*p=P+st[b]; i32 n=len[b],i=0; for(;i+1<n;i+=2){s0=A(s0,M(p[i],K(w[i])));s1=A(s1,M(p[i+1],K(w[i+1])));} if(i<n)s0=A(s0,M(p[i],K(w[i]))); w+=n; out[b]=A(s0,s1);} }
static inline V vlog(V x){ /* natural log, normal positive input */
  V e=wasm_i32x4_shr(wasm_i32x4_sub(x,wasm_i32x4_splat(0x3f3504f3)),23);
  V m=S(wasm_i32x4_sub(x,wasm_i32x4_shl(e,23)),K(1)),z=M(m,m),f=wasm_f32x4_convert_i32x4(e);
  static const f32 c[]={7.0376836292E-2f,-1.1514610310E-1f,1.1676998740E-1f,-1.2420140846E-1f,1.4249322787E-1f,-1.6668057665E-1f,2.0000714765E-1f,-2.4999993993E-1f,3.3333331174E-1f};
  V p=K(c[0]); for(i32 i=1;i<9;i++)p=A(M(p,m),K(c[i]));
  V r=M(M(p,m),z); r=A(r,M(f,K(-2.12194440e-4f))); r=S(r,M(z,K(.5f))); return A(A(m,r),M(f,K(0.693359375f))); }
EX f32 todb(f32*x,i32 n,f32 amin){ V mx=K(-1e9f); for(i32 i=0;i<n;i+=4){ V v=M(vlog(wasm_f32x4_max(wasm_v128_load(x+i),K(amin))),K(4.342944819f)); wasm_v128_store(x+i,v); mx=wasm_f32x4_max(mx,v);} f32 r=-1e9f,t[4]; wasm_v128_store(t,mx); for(i32 i=0;i<4;i++)if(t[i]>r)r=t[i]; return r; }
/* DCT: in bands x4 (dB), out nm x4 */
EX void dct4(const V*in,const f32*D,i32 nm,i32 nb,f32 floor,V*out){ V fl=K(floor); for(i32 c=0;c<nm;c++){V s=K(0);for(i32 b=0;b<nb;b++)s=A(s,M(wasm_f32x4_max(in[b],fl),K(D[c*nb+b])));out[c]=s;} }
static f32 sel(f32*a,i32 n,i32 k){ i32 l=0,r=n-1; while(l<r){ f32 p=a[(l+r)>>1]; i32 i=l,j=r; while(i<=j){while(a[i]<p)i++;while(a[j]>p)j--;if(i<=j){f32 t=a[i];a[i]=a[j];a[j]=t;i++;j--;}} if(k<=j)r=j;else if(k>=i)l=i;else break;} return a[k]; }
EX f32 median(f32*a,i32 n){ f32 h=sel(a,n,n/2); if(n&1)return h; f32 m=-1e30f; for(i32 i=0;i<n/2;i++)if(a[i]>m)m=a[i]; return (m+h)*.5f; }
/* dB mel, frame after frame; out[t]=median of the rise */
EX void flux(const f32*db,i32 nb,i32 stride,i32 T,f32 floor,f32*tmp,f32*out){ V fl=K(floor),z=K(0); for(i32 t=1;t<T;t++){const f32*b=db+t*stride,*a=b-stride; for(i32 i=0;i<nb;i+=4)wasm_v128_store(tmp+i,wasm_f32x4_max(z,S(wasm_f32x4_max(wasm_v128_load(b+i),fl),wasm_f32x4_max(wasm_v128_load(a+i),fl)))); out[t]=median(tmp,nb);} }
/* tempo: adds each frame's power spectrum / its energy */
/* rise of the dB mel in 4 groups of bands, compared with 2 frames before. db: 128 x T */
EX void rise(const f32*db,i32 T,f32*o,i32 cap){ static const i32 g[5]={0,12,40,80,128}; V z=K(0);
  for(i32 t=2;t<T;t++){ const f32*b=db+t*128,*a=b-256; for(i32 q=0;q<4;q++){ V s=z; for(i32 i=g[q];i<g[q+1];i+=4)s=A(s,wasm_f32x4_max(z,S(wasm_v128_load(b+i),wasm_v128_load(a+i))));
    f32 v[4]; wasm_v128_store(v,s); o[q*cap+t]=(v[0]+v[1]+v[2]+v[3])/(g[q+1]-g[q]); } } }
EX void tempo4(const f32*env,i32 hop,const f32*win,i32 wl,i32 N,const f32*tw,V*x,V*tmp,V*P,V*acc){
  load(x,env,hop,wl,win); for(i32 i=wl;i<N;i++)x[i]=K(0); V e=K(0); for(i32 i=0;i<wl;i++)e=A(e,M(x[i],x[i]));
  V inv=wasm_v128_and(wasm_f32x4_div(K(1),e),wasm_f32x4_gt(e,K(1.2e-38f))); rfft(x,tmp,P,N,tw,0,N/2); for(i32 k=0;k<=N/2;k++)acc[k]=A(acc[k],M(P[k],inv)); }
/* peaks for tuning, from the 4-frame power spectrum. returns count */
EX i32 peaks(const V*P,i32 lo,i32 hi,i32 nb,f32*pos,f32*mag){ i32 n=0; const f32*p=(const f32*)P;
  V mxv=K(0); for(i32 k=0;k<nb;k++)mxv=wasm_f32x4_max(mxv,P[k]); f32 mx[4]; wasm_v128_store(mx,mxv);
  for(i32 f=0;f<4;f++){ f32 r=.1f*mx[f]; for(i32 k=lo;k<hi;k++){ f32 c=p[4*k+f]; if(!(c>r))continue; f32 a=p[4*k-4+f],b=p[4*k+4+f]; if(c>(a>r?a:0)&&c>=(b>r?b:0)){ f32 q=a+b-2*c,g=(b-a)*.5f,s=(__builtin_fabsf(g)>=__builtin_fabsf(q))?0:-g/q; pos[n]=k+s; mag[n]=c+.5f*g*s; n++; } } } return n; }
EX f64 energy(const f32*y,i32 n){ V s=wasm_f64x2_splat(0); i32 i=0; for(;i+3<n;i+=4){V v=wasm_v128_load(y+i);V a=wasm_f64x2_promote_low_f32x4(v),b=wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v,v,2,3,2,3)); s=wasm_f64x2_add(s,wasm_f64x2_add(wasm_f64x2_mul(a,a),wasm_f64x2_mul(b,b)));} f64 r=wasm_f64x2_extract_lane(s,0)+wasm_f64x2_extract_lane(s,1); for(;i<n;i++)r+=(f64)y[i]*y[i]; return r; }
/* pYIN observations for 4 frames. N=2*fl. obs: 4 x nbin doubles (probability), vp: 4 */
EX void yin4(const f32*y,i32 hop,i32 fl,const f32*tw,V*x,V*tmp,V*P,i32 pmin,i32 pmax,f64 sr,f64 fmin,i32 nbin,const f64*beta,const f64*bz,f64*d,f64*obs,f64*vp){
  i32 N=2*fl; load(x,y,hop,fl,0); for(i32 i=fl;i<N;i++)x[i]=K(0); rfft(x,tmp,P,N,tw,0,fl);
  for(i32 k=0;k<=fl;k++)x[k]=P[k]; for(i32 k=1;k<fl;k++)x[N-k]=P[k]; rfft(x,tmp,P,N,tw,1,pmax);
  const f32*r=(const f32*)P; i32 L=pmax-pmin+1;
  for(i32 f=0;f<4;f++){ const f32*s=y+f*hop; f64*o=obs+f*nbin; for(i32 i=0;i<nbin;i++)o[i]=0;
    f64 e=0,cum=0,inv=1./N,r0=r[f]*inv; for(i32 k=1;k<=pmax;k++){ e+=(f64)s[k-1]*s[k-1]; f64 v=2*(r0-r[4*k+f]*inv)-e; cum+=v; if(k>=pmin)d[k-pmin]=v/(cum/k+1.1754943508222875e-38); }
    static i32 idx[8192]; static f64 pr[8192]; i32 nt=0; if(d[0]<d[1])idx[nt++]=0; for(i32 i=1;i<L-1;i++)if(d[i]<d[i-1]&&d[i]<=d[i+1])idx[nt++]=i; if(d[L-1]<d[L-2])idx[nt++]=L-1;
    if(!nt){vp[f]=0;continue;} i32 g=0; for(i32 j=0;j<nt;j++){pr[j]=0;if(d[idx[j]]<d[idx[g]])g=j;} f64 below=0;
    /* bz[n*? ]: exp(-2k)(1-e^-2), then /(1-e^-2n) */
    for(i32 m=0;m<100;m++){ f64 th=(m+1)/100.; if(!(d[idx[g]]<th)){below+=beta[m];continue;} i32 n=0; for(i32 j=0;j<nt;j++)n+=d[idx[j]]<th; f64 c=beta[m]*bz[1024+(n>1000?1000:n)]; i32 q=0; for(i32 j=0;j<nt&&q<20;j++)if(d[idx[j]]<th)pr[j]+=c*bz[q++]; }
    pr[g]+=.01*below; f64 sum=0;
    for(i32 j=0;j<nt;j++){ f32 pp=pr[j]; if(pp==0)continue; i32 i=idx[j]; f64 sh=0; if(i>0&&i<L-1){f64 a=d[i+1]+d[i-1]-2*d[i],b=(d[i+1]-d[i-1])*.5; if(__builtin_fabs(b)<__builtin_fabs(a))sh=-b/a;}
      f64 bi=__builtin_nearbyint(120*jlog2(sr/(pmin+i+sh)/fmin)); i32 b=bi<0?0:bi>nbin?nbin:(i32)bi; if(b<nbin)o[b]=pp; }
    for(i32 i=0;i<nbin;i++)sum+=o[i]; vp[f]=sum>1?1:sum; } }
#define LT -708.3964185322641
/* one Viterbi step. prev,cur: 2 x nbin. lsum[j]=log(row sum), tri[d]=log triangle, half width h. */
EX void vit(const f64*prev,f64*cur,const f64*obs,f64 vp,i32 n,const f64*lsum,const f64*tri,i32 h,f64*pad,f64 lstay,f64 lsw){
  f64*m[2]; for(i32 v=0;v<2;v++){ f64*q=pad+v*(2*n+2*h+8)+h,*o=q+n+h+4; m[v]=o; f64 mx=-1e300; for(i32 i=-h;i<0;i++)q[i]=q[n-1-i]=-1e300;
      for(i32 i=0;i<n;i++){f64 a=prev[v*n+i];if(a>mx)mx=a;q[i]=a-lsum[i];} (void)mx;
      for(i32 i=0;i<n;i+=8){ V a=wasm_f64x2_splat(-1e300),b=a,c=a,e=a; for(i32 d=-h;d<=h;d++){V t=wasm_f64x2_splat(tri[d<0?-d:d]);const f64*z=q+i+d;
          a=wasm_f64x2_pmax(a,wasm_f64x2_add(wasm_v128_load(z),t));b=wasm_f64x2_pmax(b,wasm_f64x2_add(wasm_v128_load(z+2),t));c=wasm_f64x2_pmax(c,wasm_f64x2_add(wasm_v128_load(z+4),t));e=wasm_f64x2_pmax(e,wasm_f64x2_add(wasm_v128_load(z+6),t));}
        f64 t[8];wasm_v128_store(t,a);wasm_v128_store(t+2,b);wasm_v128_store(t+4,c);wasm_v128_store(t+6,e); for(i32 j=0;j<8&&i+j<n;j++)o[i+j]=t[j]; } }
  f64 M0=-1e300; for(i32 i=0;i<2*n;i++)if(prev[i]>M0)M0=prev[i]; M0+=LT;
  f64 un=(1-vp)/n,lu=un>0?jlog(un):LT;
  for(i32 i=0;i<n;i++){ f64 a=m[0][i],b=m[1][i],v=a+lstay>b+lsw?a+lstay:b+lsw,u=a+lsw>b+lstay?a+lsw:b+lstay; if(M0>v)v=M0;if(M0>u)u=M0; cur[i]=v+(obs[i]>0?jlog(obs[i]):LT); cur[n+i]=u+lu; } }
/* real part of the spectrum of 4 sequences */
EX void real4(V*x,V*tmp,V*out,i32 N,const f32*tw,i32 upto){ rfft(x,tmp,out,N,tw,1,upto<N/2?upto:N/2); }
/* change of the sound colour: mean of the next W frames against the W before, bands 4 to 91 */
EX void change(const f32*db,i32 T,i32 W,f32*o){ V k=K(1.f/W); for(i32 t=W;t<=T-W;t++)o[t]=0;
  for(i32 b=4;b<92;b+=4){ V a=K(0),c=a; for(i32 i=0;i<W;i++){a=A(a,wasm_v128_load(db+i*128+b));c=A(c,wasm_v128_load(db+(i+W)*128+b));}
    for(i32 t=W;t<=T-W;t++){ f32 v[4]; wasm_v128_store(v,wasm_f32x4_abs(M(k,S(c,a)))); o[t]+=v[0]+v[1]+v[2]+v[3]; if(t<T-W){V m=wasm_v128_load(db+t*128+b); a=A(a,S(m,wasm_v128_load(db+(t-W)*128+b))); c=A(c,S(wasm_v128_load(db+(t+W)*128+b),m));} } } }

/* loudness: two channels through two filters (BS.1770), returns nothing, adds the energy of both to e */
EX void kweight(const f32*a,const f32*b,i32 n,const f64*c,V*st,V*e){
#define DA wasm_f64x2_add
#define DM(x,k) wasm_f64x2_mul(x,wasm_f64x2_splat(k))
  V p=st[0],q=st[1],r=st[2],s=st[3],t=*e;
  for(i32 i=0;i<n;i++){ V x=wasm_f64x2_make(a[i],b[i]);
    V y=DA(DM(x,c[0]),p); p=DA(wasm_f64x2_sub(DM(x,c[1]),DM(y,c[3])),q); q=wasm_f64x2_sub(DM(x,c[2]),DM(y,c[4]));
    V z=DA(y,r); r=DA(wasm_f64x2_sub(DM(y,-2),DM(z,c[5])),s); s=wasm_f64x2_sub(y,DM(z,c[6])); t=DA(t,wasm_f64x2_mul(z,z)); }
  st[0]=p;st[1]=q;st[2]=r;st[3]=s;*e=t; f64*d=(f64*)st; for(i32 i=0;i<8;i++)if(__builtin_fabs(d[i])<1e-18)d[i]=0; }
/* highest value between samples. y has room for the taps on both sides. h: np filters of nt */
EX f32 between(const f32*y,i32 n,const f32*h,i32 np,i32 nt,f32 gain,f32 top){
  for(i32 i=0;i<n;i+=256){ i32 m=n-i<256?n-i:256; V k=K(0); for(i32 j=-nt;j<m+nt;j+=4)k=wasm_f32x4_max(k,wasm_f32x4_abs(wasm_v128_load(y+i+j))); f32 v[4]; wasm_v128_store(v,k); f32 q=0; for(i32 j=0;j<4;j++)if(v[j]>q)q=v[j];
    if(q*gain<=top)continue; k=K(0); for(i32 j=0;j<m;j+=4){ const f32*x=y+i+j-nt/2+1; k=wasm_f32x4_max(k,wasm_f32x4_abs(wasm_v128_load(y+i+j))); for(i32 p=0;p<np;p++){ V s=K(0); for(i32 u=0;u<nt;u++)s=A(s,M(wasm_v128_load(x+u),K(h[p*nt+u]))); k=wasm_f32x4_max(k,wasm_f32x4_abs(s)); } }
    wasm_v128_store(v,k); for(i32 j=0;j<4;j++)if(v[j]>top)top=v[j]; } return top; }
