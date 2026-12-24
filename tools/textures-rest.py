# Fern, grass, bark, moss, litter and soil (tex/mat_*, leaf_fern_*, leaf_grass_*). Run textures-leaves.py first.
import cv2,numpy as np,json,os
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'textures-leaves.py')).read()
exec(src.split("for name,(sid")[0])
meta=json.load(open(O+'leaves.json'))
def pack(name,items,gc,gr):
    col=np.zeros((N,N,3),np.uint8); al=np.zeros((N,N),np.uint8); nor=np.full((N,N,3),128,np.uint8); nor[...,0]=255
    cw,ch=N//gc,N//gr; rects=[]
    for i,(c,o,n) in enumerate(items[:gc*gr]):
        gx,gy=i%gc,i//gc; pad=5
        s=min((cw-2*pad)/c.shape[1],(ch-2*pad)/c.shape[0]); w,h=int(c.shape[1]*s),int(c.shape[0]*s)
        c=dilate(c,o); c,o,n=[cv2.resize(q,(w,h),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC) for q in(c,o,n)]
        X=gx*cw+(cw-w)//2; Y=gy*ch+(ch-h)-pad
        col[Y:Y+h,X:X+w]=c; al[Y:Y+h,X:X+w]=o; nor[Y:Y+h,X:X+w]=n
        xs=np.nonzero(o[int(h*.97):].max(0)>120)[0]
        rects.append([X/N,Y/N,w/N,h/N,round(float((X+(xs.mean() if len(xs) else w/2))/N),4)])
    col=dilate(col,al); meta[name]=rects
    cv2.imwrite(O+f'leaf_{name}_c.jpg',col,[cv2.IMWRITE_JPEG_QUALITY,88])
    cv2.imwrite(O+f'leaf_{name}_d.jpg',np.stack([al,nor[...,1],nor[...,2]],-1),[cv2.IMWRITE_JPEG_QUALITY,90,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    print(name,[round(r[2]/r[3],2) for r in rects])
F=S+'fern_02/textures/fern_02_'
c,a,n=[cv2.imread(F+k+'_1k.jpg') for k in('diff','arm','nor_gl')]
o=np.clip((250-a[...,1].astype(int))*8,0,255).astype(np.uint8)
m=(o>120).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((9,9)))
k,lab,st,_=cv2.connectedComponentsWithStats(m); L=sorted([i for i in range(1,k) if st[i][4]>6000],key=lambda i:-st[i][3])
it=[]
for i in L:
    x,y,w,h,_a=st[i]; q=(lab==i).astype(np.uint8); it.append((c[y:y+h,x:x+w],(o*q)[y:y+h,x:x+w],n[y:y+h,x:x+w]))
print('fern',len(it)); pack('fern',it,6,1)
g=[cv2.imread(S+f'Foliage001_{k}.jpg') for k in('Color','Opacity','NormalGL')]
o=g[1][...,0]; k,lab,st,_=cv2.connectedComponentsWithStats((o>110).astype(np.uint8))
L=sorted([i for i in range(1,k) if st[i][4]>5000],key=lambda i:st[i][0]); it=[]
for i in L:
    x,y,w,h,_a=st[i]; it.append((g[0][y:y+h,x:x+w],o[y:y+h,x:x+w],g[2][y:y+h,x:x+w]))
print('grass',len(it)); pack('grass',it,len(it),1)
json.dump(meta,open(O+'leaves.json','w'))
# ---- materials
def mat(name,c,n,h,sat=1,gain=1,tint=(1,1,1)):
    c=cv2.imread(S+c) if isinstance(c,str) else c; n=cv2.imread(S+n); h=cv2.imread(S+h,0)
    c=cv2.resize(c,(1024,1024),interpolation=cv2.INTER_AREA); n=cv2.resize(n,(1024,1024),interpolation=cv2.INTER_AREA); h=cv2.resize(h,(1024,1024),interpolation=cv2.INTER_AREA)
    f=c.astype(np.float32); l=f.mean(-1,keepdims=True); f=(l+(f-l)*sat)*gain*np.array(tint[::-1],np.float32); c=np.clip(f,0,255).astype(np.uint8)
    lo,hi=np.percentile(h,[.5,99.5]); h=np.clip((h.astype(np.float32)-lo)/(hi-lo)*255,0,255).astype(np.uint8)
    cv2.imwrite(O+f'mat_{name}_c.jpg',c,[cv2.IMWRITE_JPEG_QUALITY,84])
    cv2.imwrite(O+f'mat_{name}_d.jpg',np.stack([h,n[...,1],n[...,2]],-1),[cv2.IMWRITE_JPEG_QUALITY,86,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    print(name,c.reshape(-1,3).mean(0)[::-1].round(),h.mean().round())
A=lambda i:(f'Bark{i}_Color.jpg',f'Bark{i}_NormalGL.jpg',f'Bark{i}_Displacement.jpg')
mat('oak',*A('001'),gain=.9,tint=(1.04,1,.93))
mat('beech',*A('010'))
mat('pine',*A('004'),sat=1.25,tint=(1.02,.95,.86))
mat('spruce',*A('014'))
mat('plane',*A('009'),gain=.86)
mat('linden',*A('002'))
mat('lichen','jolcham_diff.jpg','jolcham_nor_gl.jpg','jolcham_disp.jpg',gain=1.15)
mat('dead',*A('015'),sat=.6,gain=1.05)
mat('moss','Moss001_Color.jpg','Moss001_NormalGL.jpg','Moss001_Displacement.jpg')
mat('litter','winter_diff.jpg','winter_nor_gl.jpg','winter_disp.jpg')
mat('soil','fl04_diff.jpg','fl04_nor_gl.jpg','fl04_disp.jpg')
# birch: white papery bark built from the smooth scan, plus lenticels and black diamonds
rng=np.random.default_rng(5); base=cv2.imread(S+'Bark010_Color.jpg'); H=1024
g=cv2.cvtColor(base,cv2.COLOR_BGR2GRAY).astype(np.float32); g=(g-g.mean())/g.std()
def wrapblur(im,sx,sy): p=cv2.copyMakeBorder(im,200,200,200,200,cv2.BORDER_WRAP); return cv2.GaussianBlur(p,(0,0),sigmaX=sx,sigmaY=sy)[200:-200,200:-200]
def wn(sx,sy): q=wrapblur(rng.standard_normal((H,H)).astype(np.float32),sx,sy); return q/q.std()
dark=np.zeros((H,H),np.float32)
def stroke(x,y,w,t,amt):
    ys=np.arange(-int(t*3)-2,int(t*3)+3); xs=np.arange(-int(w),int(w)+1); X,Y=np.meshgrid(xs,ys)
    wob=np.interp(xs,np.linspace(-w,w,6),rng.normal(0,t*.7,6)); e=np.clip(1-(X/w)**2,0,1)**.6
    v=amt*np.exp(-((Y-wob)/(t*e+.3))**2)*(e>0); yy=(y+ys)%H; xx=(x+xs)%H; dark[np.ix_(yy,xx)]=np.maximum(dark[np.ix_(yy,xx)],v)
for _ in range(520): stroke(rng.integers(H),rng.integers(H),rng.uniform(5,45),rng.uniform(.8,2.4),rng.uniform(.35,.95))
for _ in range(9):
    x,y=rng.integers(H),rng.integers(H); s=rng.uniform(18,52)
    for j in range(int(s*1.4)): stroke(x+int(rng.normal(0,2)),y+int((j-s*.7)*1.1),max(3,s*2.0*(1-abs(j/(s*.7)-1))**1.2),rng.uniform(1.5,3.5),rng.uniform(.6,1))
band=wn(90,3)*.6+wn(30,1)*.4; warm=wn(70,40)
col=np.stack([205+10*g*.6+band*6-warm*9,216+10*g*.6+band*6-warm*3,222+10*g*.6+band*6+warm*2],-1)
grey=np.clip(wn(60,90)-.9,0,1)[...,None]; col=col*(1-.45*grey)
d=dark[...,None]; col=col*(1-d)+np.array([26,30,36])*d; col=np.clip(col*.9,0,255).astype(np.uint8)
ht=np.clip(150+band*10+g*8-dark*110,0,255).astype(np.float32); hs=wrapblur(ht,1,1)
gx=(np.roll(hs,-1,1)-np.roll(hs,1,1))*.02; gy=(np.roll(hs,-1,0)-np.roll(hs,1,0))*.02
nz=1/np.sqrt(gx*gx+gy*gy+1); nx,ny=-gx*nz,gy*nz
cv2.imwrite(O+'mat_birch_c.jpg',col,[cv2.IMWRITE_JPEG_QUALITY,86])
cv2.imwrite(O+'mat_birch_d.jpg',np.stack([np.clip(hs,0,255),(ny+1)*127.5,(nx+1)*127.5],-1).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,88,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
ns='oak beech pine spruce plane linden lichen birch dead moss litter soil'.split()
t=[cv2.resize(cv2.imread(O+f'mat_{n}_c.jpg'),(400,400),interpolation=cv2.INTER_AREA) for n in ns]
