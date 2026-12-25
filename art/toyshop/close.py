from kit import *
from rooms import *
def flights(warm=260,cool=120):
    light('AREA',(-3,-5,5),warm,(1,.80,.62),3,(0,0,.6)); light('AREA',(4,-5,3),cool,(.6,.68,1),3,(0,0,.6)); light('AREA',(0,-3,7),60,(1,.9,.8),4,(0,0,0)); world((.80,.72,.82),.42)
SPR={}
def sprite(name,fn,cam,ortho,px,tz=.3,**k):
    s=begin(40); film(); (isolights if cam=='iso' else flights)(); fn()
    (isocam if cam=='iso' else frontcam)((0,0,tz),ortho,res(px,px)); save('s_'+name,dict(ortho=ortho,**basis()))
def keyitem(): between((0,0,.05),(0,0,.52),.035,gold); box((.07,0,.12),(.12,.05,.07),gold,bev=.01); [tor((q*.14,0,.68),.13,.04,gold,(90,0,0)) for q in(-1,1)]
def crankitem(): between((-.25,0,.45),(.2,0,.45),.04,gold); between((.2,0,.45),(.2,0,.12),.035,gold); between((.2,-.02,.12),(.2,-.26,.12),.06,pk); sph((.2,0,.45),.055,gold); cyl((-.25,0,.45),.075,.08,gold,(0,90,0),v=8)
def battery(): cyl((0,0,.36),.17,.5,bl,bev=.03); cyl((0,0,.2),.172,.16,ye,bev=.01); cyl((0,0,.64),.06,.07,gold); text((0,-.18,.42),'+',.22,wh)
def bigrobot():
    box((0,0,.52),(.72,.42,.62),bl,bev=.07); box((0,0,1.12),(.62,.40,.46),wh,bev=.08); box((0,-.20,1.12),(.50,.05,.33),screen,bev=.05)
    cyl((0,0,1.39),.03,.12,gold); 
    for q in(-1,1):
        box((q*.2,0,.12),(.22,.32,.24),dk,bev=.05); cyl((q*.34,0,1.12),.07,.08,pk,(0,90,0)); box((q*.46,-.02,.62),(.13,.17,.42),bl,(0,q*-16,0),.05); sph((q*.53,-.05,.40),.095,pk)
    box((0,-.21,.56),(.44,.04,.24),wh,bev=.03)
    for q in range(3): cyl((-.13+q*.13,-.235,.56),.05,.03,screen,(90,0,0),bev=.01); tor((-.13+q*.13,-.25,.56),.05,.01,gold,(90,0,0))
def truck():
    box((.95,0,.62),(.62,.92,.62),pk,bev=.1); box((1.05,0,1.05),(.46,.86,.42),pk,bev=.1); box((1.285,0,1.07),(.03,.7,.28),bl,bev=.02); box((1.03,-.435,1.07),(.3,.03,.26),bl,bev=.02)
    box((-.35,0,.42),(2.0,1.0,.14),wd,bev=.03)
    for s in(-1,1): box((-.35,s*.48,.62),(2.0,.05,.3),cr,bev=.02)
    box((-1.33,0,.62),(.05,1.0,.3),cr,bev=.02); box((.62,0,.75),(.05,1.0,.55),cr,bev=.02)
    for x in(-.95,.05,1.0):
        for s in(-1,1): cyl((x,s*.47,.22),.22,.14,dk,(90,0,0),bev=.03); cyl((x,s*.55,.22),.1,.03,ye,(90,0,0))
    sph((1.27,-.3,.62),.07,glow); sph((1.27,.3,.62),.07,glow)
def go(w):
    if w=='shelf':
        s=begin(); film(); flights()
        box((0,.3,1.0),(6,.1,6),teal,bev=0); hx=1.56
        for z in(0,.62,1.24,1.86): box((0,0,z-.03),(2*hx+.12,.5,.06),wd,bev=.02)
        for x in(-1,1): box((x*(hx+.03),0,.93),(.06,.5,1.95),wd,bev=.02)
        box((0,.23,.93),(2*hx,.03,1.9),wdd,bev=0)
        frontcam((0,0,.93),3.5,res(1400,1000)); save(w,dict(basis=basis(),x=[-1.3+i*.52 for i in range(6)],z=[0,.62,1.24],k=.62))
    if w=='register':
        s=begin(); film(); flights(); frontcam((0,0,1.17),2.8,res(1200,1200)); box((0,.8,.0),(6,3,.1),wd,bev=0); box((0,2.0,1.5),(8,.1,6),teal,bev=0)
        box((0,.25,.32),(2.0,1.1,.56),pk,bev=.1); box((0,.45,1.12),(1.7,.75,1.42),pk,bev=.12)
        box((0,.35,2.13),(1.3,.4,.52),wh,bev=.07); box((0,.14,2.13),(1.12,.04,.36),screen,bev=.03); cyl((0,.35,1.84),.12,.2,gold)
        box((0,-.31,.32),(1.7,.04,.36),cr,bev=.03); sph((0,-.36,.32),.06,gold)
        r={}
        for i,k in enumerate(['1','2','3','4','5','6','7','8','9','清','0','开']):
            x=-.48+(i%3)*.48; z=1.66-(i//3)*.28; m={'清':ye,'开':gr}.get(k,wh); box((x,.05,z),(.40,.10,.235),m,bev=.04); text((x,-.012,z),k,.17,wh if k=='开' else dk); r[k]=bbox((x,.03,z),(.46,.02,.28))
        save(w,dict(keys=r,screen=bbox((0,.1,2.13),(1.12,.0,.36))))
    if w=='cabinet':
        s=begin(); film(); flights(); frontcam((0,0,1.32),2.9,res(1200,1200)); box((0,2.0,1.5),(8,.1,8),wk,bev=0)
        box((0,.5,1.0),(2.5,1,2.6),teal,bev=.06); box((0,.48,2.34),(2.65,1.1,.09),wd,bev=.03)
        box((0,-.02,1.62),(2.2,.06,1.0),cr,bev=.04); r={}
        for q,m in enumerate((pk,ye,gr,bl,lil)): x=-.84+q*.42; cyl((x,-.08,1.38),.165,.12,m,(90,0,0),bev=.03); tor((x,-.05,1.38),.175,.02,gold,(90,0,0)); r[q]=bbox((x,-.05,1.38),(.40,0,.40))
        l=[]
        for q in range(5): x=-.1+q*.22; cyl((x,-.06,1.86),.065,.05,screen,(90,0,0)); tor((x,-.06,1.86),.068,.013,gold,(90,0,0)); l.append(pt((x,-.09,1.86)))
        for q in range(5): box((-.78,-.055,2.0-q*.075),(.14+q*.055,.03,.055),lgrey,bev=.02)
        between((-.5,-.06,2.02),(-.5,-.06,1.74),.012,dk); cyl((-.5,-.06,1.71),.035,.07,dk,(180,0,0),r2=0)
        for q in range(2): box((0,-.02,.86-q*.52),(2.2,.06,.44),cr,bev=.04); sph((0,-.09,.86-q*.52),.07,gold)
        save(w,dict(btn=r,led=l,ledr=.065/2.9))
    if w=='music':
        s=begin(); film(); flights(); frontcam((.1,0,1.22),3.1,res(1200,1200)); box((0,.8,-.05),(8,3,.1),wd,bev=0); box((0,2.4,1.5),(8,.1,8),wk,bev=0)
        box((0,.4,.78),(2.7,1.0,1.5),pk,bev=.08); box((0,.9,2.05),(2.7,.1,1.1),pk,(-8,0,0),.05); box((0,.80,2.05),(2.3,.05,.8),wh,(-8,0,0),.03)
        duck((0,.62,1.72),1.35,-62); 
        for q in(-1,1): tor((q*.75,.72,2.1),.13,.03,gold,(82,0,0)); 
        box((-.08,-.12,.80),(2.2,.06,1.18),wh,bev=.03); H={}
        for r in range(3):
            box((-1.06,-.16,1.17-r*.37),(.13,.03,.05+.0),[bl,ye,pk][r],bev=.01)
            for c in range(6): x=-.83+c*.33; z=1.17-r*.37; cyl((x,-.15,z),.085,.05,dk,(90,0,0),bev=.004); tor((x,-.155,z),.09,.014,gold,(90,0,0)); H[f'{r},{c}']=pt((x,-.17,z))
        cyl((1.36,.1,.8),.13,.12,gold,(0,90,0)); 
        save(w,dict(basis=basis(),holes=H,step=.33/3.1,crank=pt((1.42,.05,.8)),play=bbox((1.42,0,.7),(.4,.1,.9))))
    if w=='robot':
        s=begin(); film(); flights(); box((0,.8,-.05),(8,3,.1),mint,bev=0); box((0,2.4,1.5),(8,.1,8),teal,bev=0); bigrobot(); sph((0,0,1.5),.085,lgrey)
        frontcam((0,0,.80),1.95,res(1200,1200))
        save(w,dict(face=bbox((0,-.23,1.12),(.50,0,.33)),belly=[pt((-.13+q*.13,-.25,.56)) for q in range(3)],ant=pt((0,0,1.5)),antr=.085/1.95,hit=dict(head=bbox((0,-.1,1.24),(.75,0,.62)),left=bbox((-.5,-.1,.56),(.30,0,.6)),right=bbox((.5,-.1,.56),(.30,0,.6)),belly=bbox((0,-.2,.55),(.60,0,.5)))))
    if w=='door':
        s=begin(); film(); flights(); frontcam((0,0,1.18),2.75,res(1200,1200)); box((0,.3,1.3),(9,.1,9),teal,bev=0); box((0,.8,-.05),(8,3,.1),mint,bev=0)
        for x in(-1.08,1.08): box((x,.2,1.3),(.14,.14,2.7),wh,bev=.03)
        box((0,.2,2.62),(2.3,.14,.14),wh,bev=.03); box((0,.2,1.28),(2.0,.1,2.55),wd,bev=.03); box((0,.14,1.88),(1.4,.05,.95),mat('dw',(.16,.25,.62),.2,emit=1.0),bev=.02); box((0,.10,1.88),(1.4,.04,.05),wd,bev=.01); box((0,.10,1.88),(.05,.04,.95),wd,bev=.01)
        sph((.42,.10,2.12),.12,mat('moon',(1,.9,.65),emit=3),(1,.2,1)); box((-.1,.05,1.80),(.85,.03,.36),cr,(0,4,0),.02); text((-.1,.02,1.80),'打烊',.25,pk,(90,-4,0))
        L=[]
        for q in range(3): x=-.6+q*.6; between((x,.15,1.02),(x,.0,1.02),.045,steel); L.append(pt((x,.02,.80)))
        save(w,dict(basis=basis(),locks=L,door=bbox((0,.1,1.28),(2.0,0,2.55))))
    if w=='pack':
        s=begin(); film(); flights(); box((0,.8,-.05),(8,3.4,.1),wd,bev=0); box((0,2.4,1.5),(8,.1,8),wk,bev=0)
        z0=1.0; W=3.0
        box((0,.2,z0-.5),(W+.1,.6,.9),wdd,bev=.03); box((0,.15,z0-.02),(W+.2,.7,.06),cr,bev=.02); box((0,.42,z0+.55),(W,.04,1.1),wk,bev=.01); box((0,.15,z0+1.1),(W+.1,.6,.05),wk,bev=.02)
        for q in range(6): box((-W/2+q*W/5,.15,z0+.55),(.04,.55,1.1),wk,bev=.01)
        box((0,-.11,z0-.45),(1.3,.02,.42),wh,bev=.01); text((0,-.125,z0-.45),'装箱处',.24,pk)
        frontcam((0,0,1.0),3.4,res(1300,1300)); save(w,dict(basis=basis(),x=[-W/2+(q+.5)*W/5 for q in range(5)],y=.1,z=z0+.02,floor=[-.55,-.0]))
    if w=='floor':
        s=begin(); film(); isolights(); work(); isocam((GX+2.5*CELL,GY+2*CELL,.27),4.9,res(1300,1300)); save(w,dict(basis=basis(),grid=dict(x=GX,y=GY,c=CELL,z=.06)))
    if w=='house':
        s=begin(); film(); isolights(); cx,cy=GX+2.5*CELL,GY+2*CELL
        box((cx,cy,-.09),(3.75,3.1,.18),wh,bev=.04); gridfloor(a=mint,b=cr)
        box((cx,cy+1.58,.75),(3.75,.08,1.7),pk,bev=.02); box((cx-1.85,cy,.75),(.08,3.1,1.7),lil,bev=.02)
        for q in range(4): sph((cx-1.2+q*.8,cy+1.53,1.0),.09,wh,(1,.2,1))
        box((cx+.5,cy+1.52,1.0),(.01,.01,.01),wh); box((cx-1.8,cy+.2,.95),(.04,.8,.7),wh,bev=.02); box((cx-1.77,cy+.2,.95),(.04,.68,.58),mat('ww',(.20,.28,.66),.25,emit=.9),bev=.01)
        light('POINT',(cx,cy,2.0),30,(1,.72,.4),.2); catcher(40,-.18)
        isocam((cx,cy,.27),4.9,res(1300,1300)); save(w,dict(basis=basis(),grid=dict(x=GX,y=GY,c=CELL,z=.06)))
    if w=='end':
        s=begin(48,.35); film(); light('AREA',(-6,-5,5),900,(1,.72,.45),3,(0,0,.4)); light('AREA',(5,-5,7),300,(.7,.8,1),5,(0,0,0)); world((1,.82,.72),.55)
        truck(); z=.49
        bear((-.95,.12,z),.95,-10); duck((-.45,-.2,z),1.0,-50); bunny((-.45,.24,z),.8); elephant((.05,.2,z),.8); rocket((.4,.2,z),.9); robot((.05,-.22,z),.72); rings((.4,-.2,z),.8); ball((-1.05,-.28,z),.7); duck((.95,0,1.26),.55,-40,mint)
        catcher(40); isocam((-.02,0,.72),4.0,res(1200,1000)); save(w,{})
    if w=='cork' or w=='wood':
        s=begin(24); world((1,.9,.8),.7); light('AREA',(-2,-3,4),120,(1,.85,.7),2,(0,0,0)); box((0,0,0),(5,5,.1),cork if w=='cork' else wdd,bev=0); s.render.resolution_x,s.render.resolution_y=res(900,900); c=camera((0,0,6),(0,.0001,0),50,ortho=2.6); save(w,{})
FT=dict(duck=lambda:duck(rz=-58),mduck=lambda:duck(rz=-58,m=mint),bear=lambda:bear(m=lil,belly=wh),rocket=lambda:rocket(),robot=lambda:robot(m=gr),ball=lambda:ball(),rings=lambda:rings(),blocks=lambda:blocks(),bunny=lambda:bunny(),elephant=lambda:elephant(),brown=lambda:bear())
def sprites(group):
    if group=='front':
        for k,f in FT.items(): sprite('f_'+k,f,'front',1.55,440,.60)
        for k,m in dict(red='pk',blue='bl',yellow='ye').items():
            for o in(0,1): sprite(f'lock_{k}{o}',lambda:lock((0,0,0),eval(m),bool(o)),'front',.95,360,.08)
        for k,f in dict(key=keyitem,crank=crankitem,battery=battery).items(): sprite('i_'+k,f,'front',1.0,260,.42)
        sprite('i_duckkey',lambda:(tor((-.12,0,.68),.11,.035,pk,(90,0,0)),tor((.12,0,.68),.11,.035,pk,(90,0,0)),between((0,0,.1),(0,0,.56),.035,pk),sph((0,0,.1),.05,pk)),'front',1.0,260,.42)
        sprite('pin',lambda:sph((0,0,0),.1,gold,(1,.8,1)),'front',.3,120,0)
        sprite('mcrank',lambda:(cyl((0,0,0),.09,.12,gold,(90,0,0)),between((0,-.05,0),(0,-.05,-.42),.035,gold),between((0,-.05,-.42),(0,-.3,-.42),.07,pk)),'front',1.2,360,0)
        for q in range(5): sprite(f'ring{q}',lambda:tor((0,0,.05+q*.085),.17-q*.025,.045,lgrey),'front',.7,420,.27)
        sprite('post',lambda:(cyl((0,0,.0),.2,.03,wd),between((0,0,0),(0,0,.45),.03,wd),sph((0,0,.50),.06,wd)),'front',.7,420,.27)
    if group=='iso':
        for k in('duck','mduck','bear','rocket','robot','ball','rings','blocks'): sprite('i3_'+k,FT[k],'iso',1.3,300,.42)
        sprite('big',lambda:bear(),'iso',1.3,420,.42); 
        sprite('bot0',lambda:robot(),'iso',1.3,360,.42)
        for q in range(4): sprite(f'wduck{q}',lambda:duck(rz=q*90,key=True),'iso',1.3,360,.3)
        for i,f in enumerate(FURN): sprite(f'furn{i}',f,'iso',1.3,420,.35)
        sprite('train',lambda:train(),'iso',1.7,560,.25); sprite('bat3',battery,'iso',1.0,220,.36)
        for q in range(5): sprite(f'iring{q}',lambda:tor((0,0,.05+q*.085),.17-q*.025,.045,lgrey),'iso',.8,300,.27)
        sprite('ipost',lambda:(cyl((0,0,.0),.2,.03,wd),between((0,0,0),(0,0,.45),.03,wd),sph((0,0,.50),.06,wd)),'iso',.8,300,.27)
        for k in('bunny','elephant'): sprite('i3_'+k,FT[k],'iso',1.45,330,.52)
        for k,m in dict(red='pk',blue='bl',yellow='ye').items(): sprite(f'ilock_{k}',lambda:lock((0,0,0),eval(m),False,.62,90),'iso',.6,160,.05)
if __name__=='__main__':
    for w in sys.argv[1:]:
        if w in('front','iso'): sprites(w)
        else: go(w)
