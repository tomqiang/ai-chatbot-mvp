# art/*.png + json -> public/toyshop/*.webp + features/toyshop/lib/shell/art.ts
import json,os,glob
from PIL import Image
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); O=R+'/public/toyshop'; os.makedirs(O,exist_ok=True); os.makedirs(R+'/features/toyshop/lib/shell',exist_ok=True)
A={}
def r(x):
    if isinstance(x,float): return round(x,5)
    if isinstance(x,list): return [r(i) for i in x]
    if isinstance(x,dict): return {k:r(v) for k,v in x.items()}
    return x
for f in sorted(glob.glob('art/*.png')):
    k=os.path.basename(f)[:-4]
    if k in('i3_x',): continue
    j=json.load(open(f'art/{k}.json')); im=Image.open(f).convert('RGBA')
    if k in('shop','work','house','end','floor'):
        import numpy as np
        a=np.asarray(im).astype(float).copy(); H,W=a.shape[:2]; y,x=np.mgrid[0:H,0:W]; e=np.minimum(np.minimum(x,W-1-x),np.minimum(y,H-1-y))/(W*(.2 if k=='end' else .07)); m=np.clip(e,0,1); m=m*m*(3-2*m)
        soft=a[...,3]<250; a[...,3]=np.where(soft,a[...,3]*m,a[...,3]); im=Image.fromarray(a.astype('uint8'),'RGBA')
    if im.getextrema()[3][0]==255: im=im.convert('RGB')
    im.save(f'{O}/{k}.webp',quality=84 if not k.startswith('s_') else 88,method=6); A[k]=r(j)
if os.path.exists('title.png'): t=Image.open('title.png').convert('RGB'); t.save(O+'/title.webp',quality=84,method=6); A['title']=dict(w=1,h=.625)
open(R+'/features/toyshop/lib/shell/art.ts','w').write('''// 自动生成：Blender 渲染图里各个东西在画面上的位置（以图宽为 1）。不要手改。
export type P2 = [number, number]
export type Box = [number, number, number, number]
export interface Basis {
  o: P2
  x: P2
  y: P2
  z: P2
}
export const ART = '''+json.dumps(A,ensure_ascii=False,separators=(',',':'))+''' as const
export type Pic = keyof typeof ART
''')
print(len(A),sum(os.path.getsize(O+'/'+x) for x in os.listdir(O))//1024,'KB')
