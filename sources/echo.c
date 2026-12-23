/* Enlève l'écho de la pièce et le bruit de fond, à 48 kHz.
   1. piece() : retire la résonance (WPE : ce qu'on peut deviner du son d'avant n'est pas la voix, c'est la pièce)
   2. voix()  : petit réseau GTCRN (Xiaobin Rong, licence MIT), 23 665 nombres, réécrit ici en C */
typedef unsigned int u32; typedef unsigned long usize; typedef float f32; typedef double f64;
#define EXP __attribute__((visibility("default")))
#define N_(a) (int)(sizeof(a)/sizeof(a[0]))
extern f64 cosinus(f64); extern f64 sinus(f64);
extern unsigned char __heap_base;
static usize haut;
EXP void *reserver(usize n){
  if(!haut)haut=(usize)&__heap_base; haut=(haut+15)&~(usize)15; void*p=(void*)haut; haut+=n;
  usize m=__builtin_wasm_memory_size(0)<<16; if(haut>m)if(__builtin_wasm_memory_grow(0,((haut-m)>>16)+1)==(usize)-1)__builtin_trap();
  return p;
}
EXP usize marque(void){return haut;}
EXP void rendre(usize m){haut=m;}
void *memset(void*d,int c,usize n){unsigned char*p=d;while(n--)*p++=(unsigned char)c;return d;}
void *memcpy(void*d,const void*s,usize n){unsigned char*p=d;const unsigned char*q=s;while(n--)*p++=*q++;return d;}
static inline f32 racine(f32 x){return __builtin_sqrtf(x);}
static inline f32 exponentielle(f32 x){          /* e^x, à 1e-6 près */
  x*=1.44269504f; if(x<-126.f)return 0.f; if(x>126.f)x=126.f;
  f32 e=__builtin_floorf(x),f=x-e;
  f32 p=1.f+f*(0.693147182f+f*(0.240226462f+f*(0.0555038713f+f*(0.00961812911f+f*(0.00133335581f+f*0.000154035304f)))));
  union{u32 i;f32 f;}u; u.i=(u32)((int)e+127)<<23; return u.f*p;
}
static inline f32 sigmoide(f32 x){return 1.f/(1.f+exponentielle(-x));}
static inline f32 tangente(f32 x){f32 a=x<0?-x:x; if(a>9.f)return x<0?-1.f:1.f; if(a<.05f){f32 y=x*x;return x*(1.f-y*(1.f/3.f-y*2.f/15.f));} f32 e=exponentielle(2.f*x);return (e-1.f)/(e+1.f);}

/* ---- Transformée de Fourier : 2^a x 3^b, par étages ---- */
typedef struct{int n,ne,f[16];f32*tw;}Plan;
static void preparer(Plan*p,int n){
  p->n=n;p->ne=0;int m=n;while(m%3==0){p->f[p->ne++]=3;m/=3;}while(m%4==0){p->f[p->ne++]=4;m/=4;}while(m%2==0){p->f[p->ne++]=2;m/=2;}
  p->tw=reserver(sizeof(f32)*2*n);for(int i=0;i<n;i++){f64 a=-6.283185307179586*i/n;p->tw[2*i]=(f32)cosinus(a);p->tw[2*i+1]=(f32)sinus(a);}
}
/* x et t : n complexes entrelacés. Résultat dans x. Le retour (sens inverse) se fait en échangeant réel et imaginaire. */
static void fourier(const Plan*p,f32*restrict x,f32*restrict t){
  int n=p->n,s=1,l=n;f32*a=x,*b=t;
  for(int e=0;e<p->ne;e++){
    int r=p->f[e],m=l/r;
    for(int j=0;j<m;j++){
      const f32*w=p->tw;int k=j*s;
      f32 w1r=w[2*k],w1i=w[2*k+1],w2r=w[4*k],w2i=w[4*k+1],w3r=0,w3i=0;if(r==4){w3r=w[6*k];w3i=w[6*k+1];}
      f32*restrict i0=a+2*s*j,*restrict i1=a+2*s*(j+m),*restrict i2=a+2*s*(j+2*m),*restrict i3=a+2*s*(j+3*m),*restrict o=b+2*s*r*j;
      if(r==4)for(int q=0;q<s;q++){
        f32 ar=i0[2*q],ai=i0[2*q+1],br=i1[2*q],bi=i1[2*q+1],cr=i2[2*q],ci=i2[2*q+1],dr=i3[2*q],di=i3[2*q+1];
        f32 pr=ar+cr,pi=ai+ci,mr=ar-cr,mi=ai-ci,qr=br+dr,qi=bi+di,nr=bi-di,ni=dr-br;
        o[2*q]=pr+qr;o[2*q+1]=pi+qi;
        f32 xr=mr+nr,xi=mi+ni,yr=pr-qr,yi=pi-qi,zr=mr-nr,zi=mi-ni;
        o[2*(q+s)]=xr*w1r-xi*w1i;o[2*(q+s)+1]=xr*w1i+xi*w1r;
        o[2*(q+2*s)]=yr*w2r-yi*w2i;o[2*(q+2*s)+1]=yr*w2i+yi*w2r;
        o[2*(q+3*s)]=zr*w3r-zi*w3i;o[2*(q+3*s)+1]=zr*w3i+zi*w3r;
      }else if(r==2)for(int q=0;q<s;q++){
        f32 ar=i0[2*q],ai=i0[2*q+1],br=i1[2*q],bi=i1[2*q+1];
        o[2*q]=ar+br;o[2*q+1]=ai+bi;f32 xr=ar-br,xi=ai-bi;
        o[2*(q+s)]=xr*w1r-xi*w1i;o[2*(q+s)+1]=xr*w1i+xi*w1r;
      }else for(int q=0;q<s;q++){
        f32 ar=i0[2*q],ai=i0[2*q+1],br=i1[2*q],bi=i1[2*q+1],cr=i2[2*q],ci=i2[2*q+1];
        f32 sr=br+cr,si=bi+ci,hr=ar-.5f*sr,hi=ai-.5f*si,vr=.866025404f*(bi-ci),vi=.866025404f*(cr-br);
        o[2*q]=ar+sr;o[2*q+1]=ai+si;f32 xr=hr+vr,xi=hi+vi,yr=hr-vr,yi=hi-vi;
        o[2*(q+s)]=xr*w1r-xi*w1i;o[2*(q+s)+1]=xr*w1i+xi*w1r;
        o[2*(q+2*s)]=yr*w2r-yi*w2i;o[2*(q+2*s)+1]=yr*w2i+yi*w2r;
      }
    }
    f32*c=a;a=b;b=c;s*=r;l=m;
  }
  if(a!=x)memcpy(x,a,sizeof(f32)*2*n);
}
/* Deux trames réelles d'un coup : aller puis retour */
static void aller2(const Plan*p,const f32*u,const f32*v,const f32*w,f32*z,f32*t,f32*ur,f32*ui,f32*vr,f32*vi){
  int n=p->n;for(int i=0;i<n;i++){z[2*i]=u[i]*w[i];z[2*i+1]=v[i]*w[i];}fourier(p,z,t);
  for(int k=0;k<=n/2;k++){int m=(n-k)%n;f32 a=z[2*k],b=z[2*k+1],c=z[2*m],d=z[2*m+1];ur[k]=.5f*(a+c);ui[k]=.5f*(b-d);vr[k]=.5f*(b+d);vi[k]=.5f*(c-a);}
}
static void retour2(const Plan*p,const f32*ur,const f32*ui,const f32*vr,const f32*vi,f32*z,f32*t){   /* z = échange(u + i v) : résultat u dans z[2i+1], v dans z[2i], à diviser par n */
  int n=p->n;for(int k=0;k<=n/2;k++){f32 a=ur[k]-vi[k],b=ui[k]+vr[k],c=ur[k]+vi[k],d=vr[k]-ui[k];z[2*k]=b;z[2*k+1]=a;if(k&&k<n/2){z[2*(n-k)]=d;z[2*(n-k)+1]=c;}}
  fourier(p,z,t);
}

/* ---- 1. La pièce ---- */
#define KM 24
static void resoudre(int K,f64*R,f64*r,f64*g){          /* R hermitienne K x K (complexes entrelacés) : Cholesky */
  for(int j=0;j<K;j++){
    f64 d=R[2*(j*K+j)];for(int k=0;k<j;k++){f64 a=R[2*(j*K+k)],b=R[2*(j*K+k)+1];d-=a*a+b*b;}
    d=d>1e-30?__builtin_sqrt(d):1e-15;R[2*(j*K+j)]=d;R[2*(j*K+j)+1]=0;
    for(int i=j+1;i<K;i++){f64 a=R[2*(i*K+j)],b=R[2*(i*K+j)+1];
      for(int k=0;k<j;k++){f64 c=R[2*(i*K+k)],e=R[2*(i*K+k)+1],p=R[2*(j*K+k)],q=R[2*(j*K+k)+1];a-=c*p+e*q;b-=e*p-c*q;}
      R[2*(i*K+j)]=a/d;R[2*(i*K+j)+1]=b/d;}
  }
  for(int i=0;i<K;i++){f64 a=r[2*i],b=r[2*i+1];for(int k=0;k<i;k++){f64 p=R[2*(i*K+k)],q=R[2*(i*K+k)+1];a-=p*g[2*k]-q*g[2*k+1];b-=p*g[2*k+1]+q*g[2*k];}f64 d=R[2*(i*K+i)];g[2*i]=a/d;g[2*i+1]=b/d;}
  for(int i=K-1;i>=0;i--){f64 a=g[2*i],b=g[2*i+1];for(int k=i+1;k<K;k++){f64 p=R[2*(k*K+i)],q=-R[2*(k*K+i)+1];a-=p*g[2*k]-q*g[2*k+1];b-=p*g[2*k+1]+q*g[2*k];}f64 d=R[2*(i*K+i)];g[2*i]=a/d;g[2*i+1]=b/d;}
}
static Plan P2;static f32*F2;
#define NP 2048
#define HP 512
EXP void piece(f32*x,int n,int K0,int D,int tours){
  usize m0=marque();int T=(n+NP)/HP+1,B=NP/2+1;T+=T&1;
  f32*xr=reserver((usize)4*T*B),*xi=reserver((usize)4*T*B),*u=reserver(4*NP),*v=reserver(4*NP),*z=reserver(8*NP),*t=reserver(8*NP),*ur=reserver(4*B),*ui=reserver(4*B),*vr=reserver(4*B),*vi=reserver(4*B);
  for(int a=0;a<T;a+=2){
    for(int i=0;i<NP;i++){int p=a*HP-NP+HP+i,q=p+HP;u[i]=p>=0&&p<n?x[p]:0;v[i]=q>=0&&q<n?x[q]:0;}
    aller2(&P2,u,v,F2,z,t,ur,ui,vr,vi);
    for(int k=0;k<B;k++){xr[k*T+a]=ur[k];xi[k*T+a]=ui[k];xr[k*T+a+1]=vr[k];xi[k*T+a+1]=vi[k];}      /* rangé par fréquence */
  }
  f32*yr=reserver(4*T),*yi=reserver(4*T),*po=reserver(4*T),*in=reserver(4*T);
  static f64 R[2*KM*KM],r[2*KM],g[2*KM];
  for(int k=1;k<B-1;k++){
    int K=k<342?K0:k<683?(K0+1)/2:4;if(K>KM)K=KM;
    f32*Xr=xr+k*T,*Xi=xi+k*T;
    for(int a=0;a<T;a++){yr[a]=Xr[a];yi[a]=Xi[a];}
    for(int e=0;e<tours;e++){
      f32 mx=0;for(int a=0;a<T;a++){po[a]=yr[a]*yr[a]+yi[a]*yi[a];if(po[a]>mx)mx=po[a];}
      if(mx<1e-14f)break;
      f32 bas=mx*1e-6f+1e-14f;for(int a=0;a<T;a++){f32 s=(po[a?a-1:0]+po[a]+po[a<T-1?a+1:a])*(1.f/3.f);in[a]=1.f/(s>bas?s:bas);}
      for(int i=0;i<2*K*K;i++)R[i]=0;for(int i=0;i<2*K;i++)r[i]=0;
      for(int b0=D+K-1;b0<T;b0+=64){int b1=b0+64<T?b0+64:T;           /* par paquets : précis même en simple précision */
        for(int i=0;i<K;i++){
          const f32*ar=Xr-D-i,*ai=Xi-D-i;f32 wr[64],wi[64];
          for(int a=b0;a<b1;a++){wr[a-b0]=ar[a]*in[a];wi[a-b0]=ai[a]*in[a];}
          for(int j=0;j<=i;j++){const f32*cr=Xr-D-j,*ci=Xi-D-j;f32 sr=0,si=0;
            for(int a=b0;a<b1;a++){f32 p=wr[a-b0],q=wi[a-b0];sr+=p*cr[a]+q*ci[a];si+=q*cr[a]-p*ci[a];}
            R[2*(i*K+j)]+=sr;R[2*(i*K+j)+1]+=si;}
          f32 sr=0,si=0;for(int a=b0;a<b1;a++){f32 p=wr[a-b0],q=wi[a-b0];sr+=p*Xr[a]+q*Xi[a];si+=q*Xr[a]-p*Xi[a];}
          r[2*i]+=sr;r[2*i+1]+=si;
        }}
      f64 tr=0;for(int i=0;i<K;i++)tr+=R[2*(i*K+i)];if(tr<=0)break;for(int i=0;i<K;i++)R[2*(i*K+i)]+=1e-5*tr/K;
      resoudre(K,R,r,g);
      for(int a=0;a<T;a++){yr[a]=Xr[a];yi[a]=Xi[a];}
      for(int i=0;i<K;i++){f32 p=(f32)g[2*i],q=(f32)g[2*i+1];const f32*ar=Xr-D-i,*ai=Xi-D-i;for(int a=D+i;a<T;a++){yr[a]-=p*ar[a]+q*ai[a];yi[a]-=p*ai[a]-q*ar[a];}}
    }
    for(int a=0;a<T;a++){Xr[a]=yr[a];Xi[a]=yi[a];}
  }
  for(int i=0;i<n;i++)x[i]=0;
  f32 k1=1.f/(1.5f*NP);                                 /* Hann au carré, recouvrement 4 : somme 1,5 */
  for(int a=0;a<T;a+=2){
    for(int k=0;k<B;k++){ur[k]=xr[k*T+a];ui[k]=xi[k*T+a];vr[k]=xr[k*T+a+1];vi[k]=xi[k*T+a+1];}
    retour2(&P2,ur,ui,vr,vi,z,t);
    for(int i=0;i<NP;i++){int p=a*HP-NP+HP+i,q=p+HP;f32 w=F2[i]*k1;if(p>=0&&p<n)x[p]+=z[2*i+1]*w;if(q>=0&&q<n)x[q]+=z[2*i]*w;}
  }
  rendre(m0);
}

/* ---- 2. La voix ---- */
static const f32*W;static int iw;
static const f32*pr(int n){const f32*p=W+iw;iw+=n;return p;}
typedef struct{const f32*w,*b;f32 p;}Conv;
typedef struct{const f32*W,*R,*wb,*rb;int e,h;}Gru;
typedef struct{Conv p1,d,p2;Gru g;const f32*fw,*fb;}Bloc;
typedef struct{Gru i1[2],i2[2];const f32*aw,*ab,*l1w,*l1b;Gru t1,t2;const f32*bw,*bb,*l2w,*l2b;}Double;
static Conv cv(int nw,int nb,int prelu){Conv c;c.w=pr(nw);c.b=pr(nb);c.p=prelu?*pr(1):1.f;return c;}
static Gru gr(int e,int h){Gru g;g.W=pr(3*h*e);g.R=pr(3*h*h);g.wb=pr(3*h);g.rb=pr(3*h);g.e=e;g.h=h;return g;}
static void gru(const Gru*g,const f32*x,f32*s){
  int h=g->h,e=g->e;f32 z[16],r[16],c[16];
  for(int i=0;i<h;i++){f32 a=g->wb[i]+g->rb[i],b=g->wb[h+i]+g->rb[h+i],d=0,k=g->rb[2*h+i];
    for(int j=0;j<e;j++){a+=g->W[i*e+j]*x[j];b+=g->W[(h+i)*e+j]*x[j];d+=g->W[(2*h+i)*e+j]*x[j];}
    for(int j=0;j<h;j++){a+=g->R[i*h+j]*s[j];b+=g->R[(h+i)*h+j]*s[j];k+=g->R[(2*h+i)*h+j]*s[j];}
    z[i]=sigmoide(a);r[i]=sigmoide(b);c[i]=tangente(d+g->wb[2*h+i]+r[i]*k);}
  for(int i=0;i<h;i++)s[i]=(1.f-z[i])*c[i]+z[i]*s[i];
}
static inline f32 pente(f32 v,f32 p){return v<0?v*p:v;}
#define NF 33
/* un bloc : 16 voies x 33 bandes ; memoire = 2*dil trames de 16 x 33 ; envers = convolution transposée */
static void bloc(const Bloc*b,f32 x[16][NF],f32*mem,int dil,f32*etat,int envers,int tour){
  f32 e[24][NF],a[16][NF],o[16][NF],y[8][NF];
  for(int c=0;c<8;c++)for(int f=0;f<NF;f++){e[3*c][f]=f?x[c][f-1]:0;e[3*c+1][f]=x[c][f];e[3*c+2][f]=f<NF-1?x[c][f+1]:0;}
  for(int c=0;c<16;c++){for(int f=0;f<NF;f++)a[c][f]=b->p1.b[c];
    for(int i=0;i<24;i++){f32 w=envers?b->p1.w[i*16+c]:b->p1.w[c*24+i];for(int f=0;f<NF;f++)a[c][f]+=w*e[i][f];}
    for(int f=0;f<NF;f++)a[c][f]=pente(a[c][f],b->p1.p);}
  int L=2*dil;const f32*m2=mem+(usize)(tour%L)*16*NF,*m1=mem+(usize)((tour+dil)%L)*16*NF;       /* t-2d et t-d */
  for(int c=0;c<16;c++){const f32*w=b->d.w+9*c;const f32*v0=m2+c*NF,*v1=m1+c*NF,*v2=a[c];
    if(envers){const f32*q=v0;v0=v2;v2=q;}
    for(int f=0;f<NF;f++){f32 s=b->d.b[c];int g=envers?2:0,d=envers?0:2;                        /* transposée : noyau retourné */
      if(f)s+=w[g]*v0[f-1]+w[3+g]*v1[f-1]+w[6+g]*v2[f-1];
      s+=w[1]*v0[f]+w[4]*v1[f]+w[7]*v2[f];
      if(f<NF-1)s+=w[d]*v0[f+1]+w[3+d]*v1[f+1]+w[6+d]*v2[f+1];
      o[c][f]=pente(s,b->d.p);}}
  memcpy(mem+(usize)(tour%L)*16*NF,a,sizeof a);
  f32 zt[8];
  for(int c=0;c<8;c++){for(int f=0;f<NF;f++)y[c][f]=b->p2.b[c];
    for(int i=0;i<16;i++){f32 w=envers?b->p2.w[i*8+c]:b->p2.w[c*16+i];for(int f=0;f<NF;f++)y[c][f]+=w*o[i][f];}
    f32 s=0;for(int f=0;f<NF;f++)s+=y[c][f]*y[c][f];zt[c]=s/NF;}
  gru(&b->g,zt,etat);
  f32 h2[8][NF];memcpy(h2,x[8],sizeof h2);
  for(int c=0;c<8;c++){f32 s=b->fb[c];for(int i=0;i<16;i++)s+=etat[i]*b->fw[i*8+c];s=sigmoide(s);
    for(int f=0;f<NF;f++){x[2*c][f]=y[c][f]*s;}}
  for(int c=0;c<8;c++)for(int f=0;f<NF;f++)x[2*c+1][f]=h2[c][f];
}
static void lineaire(const f32*w,const f32*b,f32 v[NF][16]){for(int f=0;f<NF;f++){f32 o[16];for(int c=0;c<16;c++)o[c]=b[c];for(int i=0;i<16;i++)for(int c=0;c<16;c++)o[c]+=v[f][i]*w[i*16+c];memcpy(v[f],o,sizeof o);}}
static void normer(const f32*w,const f32*b,f32 v[NF][16]){f32 m=0,s=0;for(int i=0;i<NF*16;i++)m+=v[0][i];m/=NF*16;for(int i=0;i<NF*16;i++){v[0][i]-=m;s+=v[0][i]*v[0][i];}s=1.f/racine(s/(NF*16)+1e-8f);for(int i=0;i<NF*16;i++)v[0][i]=v[0][i]*s*w[i]+b[i];}
static void deux(const Double*d,f32 x[NF][16],f32 etat[NF][16]){
  f32 v[NF][16];
  for(int g=0;g<2;g++){const Gru*q=g?d->i2:d->i1;f32 s[4]={0},t[4]={0};
    for(int f=0;f<NF;f++){gru(q,x[f]+8*g,s);for(int i=0;i<4;i++)v[f][8*g+i]=s[i];}
    for(int f=NF-1;f>=0;f--){gru(q+1,x[f]+8*g,t);for(int i=0;i<4;i++)v[f][8*g+4+i]=t[i];}}
  lineaire(d->aw,d->ab,v);normer(d->l1w,d->l1b,v);for(int i=0;i<NF*16;i++)x[0][i]+=v[0][i];
  for(int f=0;f<NF;f++){gru(&d->t1,x[f],etat[f]);gru(&d->t2,x[f]+8,etat[f]+8);memcpy(v[f],etat[f],64);}
  lineaire(d->bw,d->bb,v);normer(d->l2w,d->l2b,v);for(int i=0;i<NF*16;i++)x[0][i]+=v[0][i];
}
#define NV 1536
#define HV 768
static Plan P3;static f32*F3;
static const f32*eb,*e0_,*e1_;static Conv c0,c1,s0,s1;static Bloc G[3],H[3];static Double Q[2];
EXP void poids(const f32*p){
  W=p;iw=0;eb=pr(192);e0_=pr(192);e1_=pr(192);c0=cv(16*9*5,16,1);c1=cv(16*8*5,16,1);
  for(int i=0;i<3;i++){G[i].p1=cv(16*24,16,1);G[i].d=cv(16*9,16,1);G[i].p2=cv(8*16,8,0);G[i].g=gr(8,16);G[i].fw=pr(128);G[i].fb=pr(8);}
  for(int i=0;i<2;i++){for(int k=0;k<2;k++)Q[i].i1[k]=gr(8,4);for(int k=0;k<2;k++)Q[i].i2[k]=gr(8,4);Q[i].aw=pr(256);Q[i].ab=pr(16);Q[i].l1w=pr(NF*16);Q[i].l1b=pr(NF*16);Q[i].t1=gr(8,8);Q[i].t2=gr(8,8);Q[i].bw=pr(256);Q[i].bb=pr(16);Q[i].l2w=pr(NF*16);Q[i].l2b=pr(NF*16);}
  for(int i=0;i<3;i++){H[i].p1=cv(24*16,16,1);H[i].d=cv(16*9,16,1);H[i].p2=cv(16*8,8,0);H[i].g=gr(8,16);H[i].fw=pr(128);H[i].fb=pr(8);}
  s0=cv(16*8*5,16,1);s1=cv(16*2*5,2,0);
  preparer(&P2,NP);F2=reserver(NP*4);for(int i=0;i<NP;i++)F2[i]=(f32)(.5-.5*cosinus(6.283185307179586*i/NP));
  preparer(&P3,NV);F3=reserver(4*NV);for(int i=0;i<NV;i++)F3[i]=racine((f32)(.5-.5*cosinus(6.283185307179586*i/NV)));
}
EXP int nbpoids(void){return iw;}
typedef struct{f32 enc[3][10*16*NF],dec[3][10*16*NF],te[3][16],td[3][16],inter[2][NF][16];int tour;}Etat;
static const int DIL[3]={1,2,5};
/* une trame : 257 raies en entrée, le masque complexe en sortie */
static void trame(Etat*E,const f32*re,const f32*im,f32*mr,f32*mi){
  f32 b[3][129],s[9][129],a[16][65],x[16][NF],s1x[16][65],sk[4][16][NF];
  for(int c=0;c<3;c++){f32 h[64]={0};
    for(int k=0;k<257;k++){f32 v=c==0?racine(re[k]*re[k]+im[k]*im[k]+1e-12f):c==1?re[k]:im[k];
      if(k<65)b[c][k]=v;else{int j=(int)eb[k-65];h[j]+=v*e0_[k-65];h[j+1]+=v*e1_[k-65];}}
    memcpy(b[c]+65,h,sizeof h);}
  for(int c=0;c<3;c++)for(int f=0;f<129;f++){s[3*c][f]=f?b[c][f-1]:0;s[3*c+1][f]=b[c][f];s[3*c+2][f]=f<128?b[c][f+1]:0;}
  for(int c=0;c<16;c++)for(int f=0;f<65;f++){f32 v=c0.b[c];for(int i=0;i<9;i++)for(int k=0;k<5;k++){int q=2*f-2+k;if(q>=0&&q<129)v+=c0.w[(c*9+i)*5+k]*s[i][q];}a[c][f]=pente(v,c0.p);}
  for(int c=0;c<16;c++){int g=c<8?0:8;for(int f=0;f<NF;f++){f32 v=c1.b[c];for(int i=0;i<8;i++)for(int k=0;k<5;k++){int q=2*f-2+k;if(q>=0&&q<65)v+=c1.w[(c*8+i)*5+k]*a[g+i][q];}x[c][f]=pente(v,c1.p);}}
  memcpy(sk[0],x,sizeof x);
  for(int i=0;i<3;i++){bloc(&G[i],x,E->enc[i],DIL[i],E->te[i],0,E->tour);memcpy(sk[i+1],x,sizeof x);}
  f32 t[NF][16];for(int f=0;f<NF;f++)for(int c=0;c<16;c++)t[f][c]=x[c][f];
  for(int i=0;i<2;i++)deux(&Q[i],t,E->inter[i]);
  for(int f=0;f<NF;f++)for(int c=0;c<16;c++)x[c][f]=t[f][c];
  for(int i=0;i<3;i++){for(int j=0;j<16*NF;j++)x[0][j]+=sk[3-i][0][j];bloc(&H[i],x,E->dec[i],DIL[2-i],E->td[i],1,E->tour);}
  for(int j=0;j<16*NF;j++)x[0][j]+=sk[0][0][j];
  for(int c=0;c<16;c++){int g=c<8?0:8,o=c-g;for(int f=0;f<65;f++)s1x[c][f]=s0.b[c];
    for(int i=0;i<8;i++)for(int f=0;f<NF;f++)for(int k=0;k<5;k++){int q=2*f-2+k;if(q>=0&&q<65)s1x[c][q]+=s0.w[((g+i)*8+o)*5+k]*x[g+i][f];}
    for(int f=0;f<65;f++)s1x[c][f]=pente(s1x[c][f],s0.p)+a[c][f];}
  f32 m[2][129];
  for(int c=0;c<2;c++){for(int f=0;f<129;f++)m[c][f]=s1.b[c];
    for(int i=0;i<16;i++)for(int f=0;f<65;f++)for(int k=0;k<5;k++){int q=2*f-2+k;if(q>=0&&q<129)m[c][q]+=s1.w[(i*2+c)*5+k]*s1x[i][f];}
    for(int f=0;f<129;f++)m[c][f]=tangente(m[c][f]);}
  for(int k=0;k<257;k++){if(k<65){mr[k]=m[0][k];mi[k]=m[1][k];}else{int j=65+(int)eb[k-65];f32 p=e0_[k-65],q=e1_[k-65];mr[k]=m[0][j]*p+m[0][j+1]*q;mi[k]=m[1][j]*p+m[1][j+1]*q;}}
  E->tour++;
}
EXP void voix(f32*x,int n,f32 reste){                    /* reste : part du son d'origine laissée, pour rester naturel */
  usize m0=marque();int T=(n+NV)/HV+1,B=NV/2+1;T+=T&1;
  f32*y=reserver((usize)4*n),*u=reserver(4*NV),*v=reserver(4*NV),*z=reserver(8*NV),*t=reserver(8*NV),*sr[2],*si[2];for(int i=0;i<2;i++){sr[i]=reserver(4*B);si[i]=reserver(4*B);}
  Etat*E=reserver(sizeof(Etat));memset(E,0,sizeof(Etat));for(int i=0;i<n;i++)y[i]=0;
  f32 re[257],im[257],mr[257],mi[257],aigu=0;
  for(int a=0;a<T;a+=2){
    for(int i=0;i<NV;i++){int p=a*HV-HV+i,q=p+HV;u[i]=p>=0&&p<n?x[p]:0;v[i]=q>=0&&q<n?x[q]:0;}
    aller2(&P3,u,v,F3,z,t,sr[0],si[0],sr[1],si[1]);
    for(int j=0;j<2;j++){f32*r=sr[j],*q=si[j];
      for(int k=0;k<257;k++){re[k]=r[k]*(1.f/3.f);im[k]=q[k]*(1.f/3.f);}
      trame(E,re,im,mr,mi);
      f32 g=0,e=1e-12f;for(int k=190;k<257;k++){f32 p=r[k]*r[k]+q[k]*q[k];e+=p;g+=p*(mr[k]*mr[k]+mi[k]*mi[k]);}
      g=racine(g/e);if(g>1)g=1;aigu+=(g-aigu)*(g>aigu?.9f:.6f);
      for(int k=0;k<B;k++){f32 A=k<257?mr[k]:aigu,C=k<257?mi[k]:0;A=A*(1.f-reste)+reste;C*=1.f-reste;f32 p=r[k],o=q[k];r[k]=p*A-o*C;q[k]=p*C+o*A;}
    }
    retour2(&P3,sr[0],si[0],sr[1],si[1],z,t);
    for(int i=0;i<NV;i++){int p=a*HV-HV+i,q=p+HV;f32 w=F3[i]*(1.f/NV);if(p>=0&&p<n)y[p]+=z[2*i+1]*w;if(q>=0&&q<n)y[q]+=z[2*i]*w;}
  }
  memcpy(x,y,(usize)4*n);rendre(m0);
}

/* ---- 3. Le timbre : spectre moyen de la voix, puis correction douce ---- */
EXP void spectre(const f32*x,int n,f32*s){
  usize m0=marque();int B=NP/2+1,T=n/HV;f32*u=reserver(4*NP),*v=reserver(4*NP),*z=reserver(8*NP),*t=reserver(8*NP),*r=reserver(4*B),*q=reserver(4*B),*a=reserver(4*B),*b=reserver(4*B),*e=reserver(4*T+4);
  f64*c=reserver(8*B);for(int k=0;k<B;k++)c[k]=0;f32 h=0;
  for(int i=0;i<T;i++){f32 p=0;for(int j=i*HV;j<(i+1)*HV;j++)p+=x[j]*x[j];e[i]=p;if(p>h)h=p;}
  int nb=0;for(int i=0;i+3<T;i+=2){if(e[i]+e[i+1]<h*.01f)continue;                     /* seulement quand ça parle */
    for(int j=0;j<NP;j++){u[j]=x[i*HV+j<n?i*HV+j:n-1];v[j]=0;}aller2(&P2,u,v,F2,z,t,r,q,a,b);
    f32 p=1e-20f;for(int k=4;k<B;k++)p+=r[k]*r[k]+q[k]*q[k];for(int k=0;k<B;k++)c[k]+=(r[k]*r[k]+q[k]*q[k])/p;nb++;}
  for(int k=0;k<B;k++)s[k]=nb?(f32)(c[k]/nb):0;
  rendre(m0);
}
EXP void teinte(f32*x,int n,const f32*g){
  usize m0=marque();int B=NP/2+1,H=NP/2,T=n/H+2;T+=T&1;f32*y=reserver((usize)4*n),*u=reserver(4*NP),*v=reserver(4*NP),*z=reserver(8*NP),*t=reserver(8*NP),*r=reserver(4*B),*q=reserver(4*B),*a=reserver(4*B),*b=reserver(4*B),*w=reserver(4*NP);
  for(int i=0;i<n;i++)y[i]=0;for(int i=0;i<NP;i++)w[i]=racine(F2[i]);
  for(int i=0;i<T;i+=2){
    for(int j=0;j<NP;j++){int p=(i-1)*H+j,o=p+H;u[j]=p>=0&&p<n?x[p]:0;v[j]=o>=0&&o<n?x[o]:0;}
    aller2(&P2,u,v,w,z,t,r,q,a,b);for(int k=0;k<B;k++){r[k]*=g[k];q[k]*=g[k];a[k]*=g[k];b[k]*=g[k];}retour2(&P2,r,q,a,b,z,t);
    for(int j=0;j<NP;j++){int p=(i-1)*H+j,o=p+H;f32 k=w[j]*(1.f/NP);if(p>=0&&p<n)y[p]+=z[2*j+1]*k;if(o>=0&&o<n)y[o]+=z[2*j]*k;}
  }
  memcpy(x,y,(usize)4*n);rendre(m0);
}
