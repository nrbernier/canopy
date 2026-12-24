# Cuts single leaves out of the ambientCG LeafSet scans and packs them into atlases (tex/leaf_*).
# Put the original scans in tools/scans/ (or point SCANS at them); see the README for sources.
import cv2,numpy as np,json,os
H=os.path.dirname(os.path.abspath(__file__)); S=os.environ.get('SCANS',H+'/scans/'); O=H+'/../tex/'
# name:(set, rot90 count CCW, grid cols, rows, keep)
sets={'oak':('016',0,3,2),'beech':('024',0,3,2),'birch':('014',0,3,2),'maple':('010',0,2,2),'linden':('004',0,3,2),'hornbeam':('001',0,3,2),'hazel':('009',0,3,2),'ivy':('017',0,3,2),
 'dead':(('012','011','008'),None,4,3),'fir':('019',3,3,1)}
N=1024; meta={}
def comps(sid):
    c=cv2.imread(S+f'LeafSet{sid}_Color.jpg'); o=cv2.imread(S+f'LeafSet{sid}_Opacity.jpg',0); n=cv2.imread(S+f'LeafSet{sid}_NormalGL.jpg')
    m=(o>110).astype(np.uint8); k,lab,st,_=cv2.connectedComponentsWithStats(m)
    L=[i for i in range(1,k) if st[i][4]>9000]; L.sort(key=lambda i:-st[i][4])
    out=[]
    for i in L:
        x,y,w,h,a=st[i]; p=3
        x0,y0,x1,y1=max(0,x-p),max(0,y-p),min(c.shape[1],x+w+p),min(c.shape[0],y+h+p)
        mm=cv2.dilate((lab[y0:y1,x0:x1]==i).astype(np.uint8),np.ones((3,3)))
        out.append((c[y0:y1,x0:x1].copy(),(o[y0:y1,x0:x1]*mm),n[y0:y1,x0:x1].copy(),a))
    return out
def rotn(img,k,n):  # rotate image and normal vectors by k*90 ccw
    img=np.rot90(img,k).copy()
    if n:
        f=img[...,::-1].astype(np.float32)/127.5-1  # rgb
        x,y=f[...,0].copy(),f[...,1].copy()
        for _ in range(k%4): x,y=-y,x
        f[...,0],f[...,1]=x,y
        img=np.clip((f+1)*127.5,0,255).astype(np.uint8)[...,::-1].copy()
    return img
def dilate(c,o):
    m=(o>150).astype(np.uint8); inv=1-m
    _,lab=cv2.distanceTransformWithLabels(inv,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    ys,xs=np.nonzero(m); lut=np.zeros((lab.max()+1,2),int); lut[lab[ys,xs]]=np.stack([ys,xs],1)
    q=lut[lab]; r=c[q[...,0],q[...,1]]; return np.where(m[...,None]>0,c,r)
for name,(sid,rot,gc,gr) in sets.items():
    col=np.zeros((N,N,3),np.uint8); al=np.zeros((N,N),np.uint8); nor=np.full((N,N,3),128,np.uint8); nor[...,0]=255
    cw,ch=N//gc,N//gr; rects=[]
    items=[]
    if isinstance(sid,tuple):
        for s,r,cnt in zip(sid,(3,0,1),(5,4,3)):
            cs=comps(s)[:cnt]
            items+=[(rotn(c,r,0),rotn(o,r,0),rotn(n,r,1),a) for c,o,n,a in cs]
    else:
        items=comps(sid)[:gc*gr]
        if rot=='fir': pass
        elif rot: items=[(rotn(c,rot,0),rotn(o,rot,0),rotn(n,rot,1),a) for c,o,n,a in items]
    for i,(c,o,n,a) in enumerate(items[:gc*gr]):
        gx,gy=i%gc,i//gc; pad=5
        s=min((cw-2*pad)/c.shape[1],(ch-2*pad)/c.shape[0]); w,h=int(c.shape[1]*s),int(c.shape[0]*s)
        c=dilate(c,o)
        c=cv2.resize(c,(w,h),interpolation=cv2.INTER_AREA);o=cv2.resize(o,(w,h),interpolation=cv2.INTER_AREA);n=cv2.resize(n,(w,h),interpolation=cv2.INTER_AREA)
        X=gx*cw+(cw-w)//2; Y=gy*ch+(ch-h)-pad
        col[Y:Y+h,X:X+w]=c; al[Y:Y+h,X:X+w]=o; nor[Y:Y+h,X:X+w]=n
        # petiole x (bottom row centroid)
        rows=o[int(h*.97):]; xs=np.nonzero(rows.max(0)>120)[0]; px=(X+(xs.mean() if len(xs) else w/2))/N
        rects.append([X/N,Y/N,w/N,h/N,round(float(px),4)])
    # global dilation
    col=dilate(col,al)
    meta[name]=rects
    cv2.imwrite(O+f'leaf_{name}_c.jpg',col,[cv2.IMWRITE_JPEG_QUALITY,88])
    data=np.stack([al,nor[...,1],nor[...,2]],-1)  # B=alpha, G=ny, R=nx
    cv2.imwrite(O+f'leaf_{name}_d.jpg',data,[cv2.IMWRITE_JPEG_QUALITY,90,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    print(name,len(items),[round(r[2]/r[3],2) for r in rects])
json.dump(meta,open(O+'leaves.json','w'))
