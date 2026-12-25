from lib import *
import math as M, json
from bpy_extras.object_utils import world_to_camera_view as w2c
def mats():
    import builtins; g=vars(builtins)
    def cl(n,c,**k): return mat(n,c,.62,bump=.10,scale=9,**k)
    for n,c in dict(cr=(.90,.76,.55),pk=(.86,.33,.30),gr=(.20,.46,.34),bl=(.16,.38,.58),ye=(.92,.58,.13),br=(.38,.19,.09),wh=(.93,.88,.79),dk=(.07,.05,.06),mint=(.50,.70,.58),teal=(.10,.30,.32),lil=(.52,.38,.62),orr=(.88,.36,.10),wk=(.78,.50,.30),grey=(.55,.55,.58),lgrey=(.80,.80,.80),wax=(.96,.93,.86)).items(): g[n]=cl(n,c)
    g['wd']=mat('wd',(.58,.33,.15),.55,wood=True,scale=1.6,bump=.12,dark=.65); g['wdd']=mat('wdd',(.34,.17,.08),.55,wood=True,scale=1.6,bump=.12,dark=.65,stretch=(10,1,10))
    g['gold']=mat('gold',(.9,.6,.2),.28,1); g['steel']=mat('steel',(.6,.62,.66),.3,1); g['glow']=mat('glow',(1,.70,.32),emit=9); g['pal']=[pk,gr,bl,ye,mint,lil,orr,wh]
    g['screen']=mat('screen',(.02,.05,.07),.12,coat=1); g['cork']=mat('cork',(.50,.28,.13),.9,noise=1,scale=30,bump=.3,dark=.6)
class G:
    """with G(pos,scale,rz): everything made inside is parented"""
    def __init__(s,p=(0,0,0),sc=1,rz=0,rx=0): s.p,s.sc,s.rz,s.rx=p,sc,rz,rx
    def __enter__(s):
        s.e=bpy.data.objects.new('e',None); bpy.context.collection.objects.link(s.e); s.b=set(bpy.data.objects); return s
    def __exit__(s,*a):
        for o in set(bpy.data.objects)-s.b:
            if o.parent is None: o.parent=s.e
        s.e.location=s.p; s.e.scale=(s.sc,)*3 if not isinstance(s.sc,tuple) else s.sc; s.e.rotation_euler=(R(s.rx),0,R(s.rz)); bpy.context.view_layer.update()
def bear(p=(0,0,0),s=1,rz=0,m=None,belly=None,ears='bear'):
    m=m or br; belly=belly or cr
    with G(p,s,rz):
        sph((0,0,.28),.24,m,(1,.9,1.1)); sph((0,-.13,.27),.16,belly,(1,.7,1.05)); sph((0,0,.66),.2,m)
        for q in(-1,1):
            if ears=='bear': sph((q*.15,0,.83),.075,m); sph((q*.15,-.04,.83),.045,belly,(1,.7,1))
            else: sph((q*.09,0,.98),.07,m,(.75,.6,2.6),(0,q*9,0)); sph((q*.09,-.03,.98),.045,pk,(.7,.5,2.8),(0,q*9,0))
            sph((q*.27,-.05,.36),.08,m,(.9,.9,1.6),(0,q*-35,0)); sph((q*.15,-.18,.08),.1,m,(1,1.3,.9)); sph((q*.075,-.185,.70),.024,dk)
        sph((0,-.17,.62),.075,belly); sph((0,-.24,.645),.028,dk if ears=='bear' else pk)
def bunny(p=(0,0,0),s=1,rz=0): bear(p,s,rz,wax,wh,'bunny')
def elephant(p=(0,0,0),s=1,rz=0):
    with G(p,s,rz):
        sph((0,0,.28),.25,bl,(1,.95,1.05)); sph((0,-.15,.26),.15,mint,(1,.6,1)); sph((0,-.02,.66),.21,bl)
        for q in(-1,1):
            sph((q*.27,.03,.68),.17,bl,(.95,.3,1.1),(0,0,q*-18)); sph((q*.275,-.01,.68),.12,pk,(.95,.25,1.1),(0,0,q*-18))
            sph((q*.15,-.17,.08),.1,bl,(1,1.3,.9)); sph((q*.26,-.06,.36),.08,bl,(.9,.9,1.6),(0,q*-35,0)); sph((q*.085,-.2,.72),.024,dk)
        curve([(0,-.2,.63),(0,-.3,.56),(0,-.33,.44),(.02,-.36,.36),(.05,-.43,.36)],.045,bl)
def duck(p=(0,0,0),s=1,rz=0,m=None,key=False):
    m=m or ye
    with G(p,s,rz):
        sph((0,0,.17),.18,m,(1.3,1,.85)); sph((.15,0,.4),.12,m); sph((.27,0,.38),.05,orr,(1.3,1,.5)); sph((-.22,0,.25),.07,m,(1.4,.8,.7))
        for q in(-1,1): sph((.21,q*.08,.44),.016,dk); sph((-.02,q*.16,.2),.1,m,(1.2,.4,.8))
        if key:
            between((-.06,0,.3),(-.06,0,.44),.018,gold); 
            for q in(-1,1): tor((-.06,q*.055,.5),.05,.016,gold,(0,90,0))
def rings(p=(0,0,0),s=1,cols=None):
    cols=cols or [gr,orr,lil,ye,bl]
    with G(p,s):
        for q in range(5): tor((0,0,.05+q*.085),.17-q*.025,.045,cols[q])
        sph((0,0,.5),.06,ye)
def rocket(p=(0,0,0),s=1):
    with G(p,s):
        lathe((0,0,0),[(0,.08),(.1,.08),(.14,.25),(.12,.5),(.0,.72)],wh); lathe((0,0,.001),[(.119,.5),(0,.728)],pk); sph((0,-.12,.38),.05,bl)
        for q in range(3): a=q*2.1-1.57; box((.15*M.cos(a),.15*M.sin(a),.1),(.12,.03,.2),pk,(0,0,M.degrees(a)),.012)
def robot(p=(0,0,0),s=1,rz=0,m=None):
    m=m or bl
    with G(p,s,rz):
        box((0,0,.3),(.34,.24,.34),m,bev=.04); box((0,0,.6),(.27,.22,.22),wh,bev=.04); cyl((0,0,.76),.015,.1,gold); sph((0,0,.82),.035,pk)
        for q in(-1,1): cyl((q*.07,-.115,.62),.035,.03,screen,(90,0,0)); box((q*.1,0,.07),(.1,.16,.14),dk,bev=.03); box((q*.22,0,.3),(.07,.1,.26),m,(0,q*-12,0),.03)
        for q in range(3): cyl((-.08+q*.08,-.125,.32),.025,.03,[pk,ye,gr][q],(90,0,0))
def ball(p=(0,0,0),s=1):
    with G(p,s): sph((0,0,.2),.2,lil); tor((0,0,.2),.2,.022,wh,(70,25,0))
def blocks(p=(0,0,0),s=1):
    k=.22*s; x,y,z=p
    for i,(a,b,c,t) in enumerate([(-.55,0,0,'一'),(.55,.1,0,'三'),(-.02,0,1.02,'七')]):
        box((x+a*k,y+b*k,z+(c+.5)*k),(k,k,k),[pk,bl,mint][i],(0,0,[6,-9,4][i]),.022); text((x+a*k,y+b*k-k*.53,z+(c+.5)*k),t,k*.62,wh,(90,0,[6,-9,4][i]))
TOYS=dict(duck=lambda:duck(rz=-62),mduck=lambda:duck(rz=-62,m=mint),bear=lambda:bear(m=pk,belly=wh),rocket=lambda:rocket(),robot=lambda:robot(m=gr),ball=lambda:ball(),rings=lambda:rings(),blocks=lambda:blocks())
def lock(p,m,open=False,s=1,rz=0):
    with G(p,s,rz):
        box((0,0,0),(.30,.12,.26),m,bev=.04); cyl((0,-.065,.0),.035,.02,dk,(90,0,0)); box((0,-.066,-.05),(.022,.02,.07),dk,bev=.004)
        z=.13+(.09 if open else 0); pts=[(-.09,0,z-.03),(-.09,0,z+.10),(-.05,0,z+.17),(.05,0,z+.17),(.09,0,z+.10),(.09,0,z-.03)]
        if open: pts=[(-.09,0,.08),(-.09,0,z+.10),(-.12,.03,z+.17),(-.2,.05,z+.17),(-.25,.05,z+.10),(-.25,.05,z+.02)]
        curve(pts,.026,steel)
def train(p=(0,0,0),s=1):
    with G(p,s):
        for i,x in enumerate((.42,0,-.42)):
            box((x,0,.13),(.36,.2,.07),[pk,bl,ye][i],bev=.02)
            for q in(-.1,.1):
                for w in(-.1,.1): cyl((x+q,w,.07),.06,.04,dk,(90,0,0)); cyl((x+q,w*1.2,.07),.025,.03,gold,(90,0,0))
        between((.32,0,.25),(.58,0,.25),.085,pk); box((.32,0,.29),(.15,.2,.22),pk,bev=.03); box((.32,0,.42),(.2,.25,.035),bl,bev=.012); cyl((.52,0,.37),.035,.13,dk); sph((.60,0,.24),.045,glow)
        for x in(0,-.42):
            for a,b,w,h in((0,.09,.36,.02),(0,-.09,.36,.02),(.17,0,.02,.2),(-.17,0,.02,.2)): box((x+a,b,.21),(w,h,.11),[None,bl,ye][1 if x==0 else 2],bev=.008)
        between((.29,.0,.42),(.29,0,.50),.014,gold)
def stool(p=(0,0,0),s=1):
    with G(p,s):
        cyl((0,0,.42),.22,.08,pk,bev=.02)
        for a in range(4): between((.12*M.cos(a*1.57+.8),.12*M.sin(a*1.57+.8),.4),(.2*M.cos(a*1.57+.8),.2*M.sin(a*1.57+.8),.02),.03,wd)
def crate(p=(0,0,0),s=1):
    with G(p,s):
        box((0,0,.2),(.46,.46,.38),wd,bev=.025); box((0,0,.392),(.38,.38,.012),wdd,bev=0)
        for a,r in((.235,0),(-.235,0)): box((0,a,.1),(.48,.02,.05),wdd,bev=.006); box((0,a,.3),(.48,.02,.05),wdd,bev=.006)
        for q in range(4): sph((-.12+q*.08,(-1)**q*.07,.43),.075,pal[q*2%7])
def chest(p=(0,0,0),s=1):
    with G(p,s):
        box((0,0,.31),(.46,.42,.58),teal,bev=.03); box((0,0,.62),(.5,.46,.04),wd,bev=.012)
        for q in range(3): box((0,-.215,.13+q*.18),(.38,.03,.145),cr,bev=.015); sph((0,-.24,.13+q*.18),.025,gold)
FURN=[stool,crate,chest]
# --- plates ---
def film(cam_unit=None):
    bpy.context.scene.render.film_transparent=True
def catcher(size=30,z=0):
    o=box((0,0,z-.01),(size,size,.02),wh,bev=0); o.is_shadow_catcher=True; return o
def isolights():
    light('AREA',(-5,-7,8),400,(1,.74,.55),4,(0,0,.5)); light('AREA',(6,-4,6),260,(.5,.58,1),4,(0,0,.5)); world((.72,.66,.86),.34)
ISO=Vector((7.4,-10.6,8.0))
def isocam(target,ortho,res): 
    s=bpy.context.scene; s.render.resolution_x,s.render.resolution_y=res; t=Vector(target); c=camera(t+ISO,t,50,ortho=ortho); bpy.context.view_layer.update(); return c
def frontcam(target,ortho,res,tilt=8,dist=8):
    s=bpy.context.scene; s.render.resolution_x,s.render.resolution_y=res; t=Vector(target); c=camera(t+Vector((0,-dist*M.cos(R(tilt)),dist*M.sin(R(tilt)))),t,50,ortho=ortho); bpy.context.view_layer.update(); return c
def pt(p):
    s=bpy.context.scene; v=w2c(s,s.camera,Vector(p)); return [round(v.x,5),round((1-v.y)*s.render.resolution_y/s.render.resolution_x,5)]
def rect(ps):
    q=[pt(p) for p in ps]; xs=[a[0] for a in q]; ys=[a[1] for a in q]; return [round(min(xs),4),round(min(ys),4),round(max(xs)-min(xs),4),round(max(ys)-min(ys),4)]
def bbox(c,s): 
    return rect([(c[0]+a*s[0]/2,c[1]+b*s[1]/2,c[2]+d*s[2]/2) for a in(-1,1) for b in(-1,1) for d in(-1,1)])
def basis():
    o=pt((0,0,0)); return dict(o=o,x=[round(a-b,5) for a,b in zip(pt((1,0,0)),o)],y=[round(a-b,5) for a,b in zip(pt((0,1,0)),o)],z=[round(a-b,5) for a,b in zip(pt((0,0,1)),o)])
OUT={}
def save(name,data): 
    s=bpy.context.scene; d=dict(w=1,h=round(s.render.resolution_y/s.render.resolution_x,5),**data); json.dump(d,open(f'art/{name}.json','w'),ensure_ascii=False); 
    if os.environ.get('NORENDER')!='1': render(f'{os.getcwd()}/art/{name}.png')
def begin(spp=None,exposure=0): 
    s=reset(100,100,samples=int(os.environ.get('SPP',spp or 48)),exposure=exposure); mats(); return s
SC=float(os.environ.get('SC','1'))
def res(w,h): return (int(w*SC),int(h*SC))
