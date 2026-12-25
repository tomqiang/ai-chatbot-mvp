import bpy, math, random
from mathutils import Vector, Matrix
R=math.radians
def reset(w=1440,h=900,samples=96,exposure=0,look='AgX - Medium High Contrast'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True
    s.cycles.max_bounces=8; s.cycles.sample_clamp_indirect=6; s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.03
    s.render.resolution_x=w; s.render.resolution_y=h; s.view_settings.view_transform='AgX'
    try: s.view_settings.look=look
    except Exception as e: print(e)
    s.view_settings.exposure=exposure
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True
    return s
def world(c,st=1):
    n=bpy.context.scene.world.node_tree.nodes.get('Background')
    n.inputs[0].default_value=(*c,1); n.inputs[1].default_value=st
def mat(name,col,rough=.6,metal=0,emit=0,noise=0,scale=6,bump=0,wood=False,trans=0,sub=0,coat=0,stretch=(1,1,1),dark=.5):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*col,1); b.inputs['Emission Strength'].default_value=emit
    if trans: b.inputs['Transmission Weight'].default_value=trans
    if sub: b.inputs['Subsurface Weight'].default_value=sub; b.inputs['Subsurface Radius'].default_value=(.1,.05,.03)
    if coat: b.inputs['Coat Weight'].default_value=coat
    if noise or bump or wood:
        tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch
        nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=scale; nz.inputs['Detail'].default_value=8
        if wood: mp.inputs['Scale'].default_value=stretch if stretch!=(1,1,1) else (1,12,12); nz.inputs['Distortion'].default_value=1.2
        nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],nz.inputs['Vector'])
        rp=nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position=.3; rp.color_ramp.elements[1].position=.7
        rp.color_ramp.elements[0].color=(*[c*dark for c in col],1); rp.color_ramp.elements[1].color=(*[min(1,c*1.15) for c in col],1)
        fac=[o for o in nz.outputs][0]
        nt.links.new(fac,rp.inputs[0])
        if noise or wood: nt.links.new(rp.outputs[0],b.inputs['Base Color'])
        if bump:
            bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.02
            nt.links.new(fac,bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    return m
def _fin(o,m,bev=0,seg=3,smooth=True):
    if m: o.data.materials.append(m)
    if bev:
        d=o.modifiers.new('b','BEVEL'); d.width=bev; d.segments=seg; d.limit_method='ANGLE'
    if smooth and o.type=='MESH':
        for p in o.data.polygons: p.use_smooth=True
        o.data.set_sharp_from_angle(angle=R(40)) if hasattr(o.data,'set_sharp_from_angle') else None
    return o
def box(p,s,m,rot=(0,0,0),bev=.01):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p,rotation=[R(a) for a in rot]); o=bpy.context.object
    o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return _fin(o,m,bev)
def cyl(p,r,h,m,rot=(0,0,0),v=48,bev=.005,r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,vertices=v,location=p,rotation=[R(a) for a in rot])
    else: bpy.ops.mesh.primitive_cone_add(radius1=r,radius2=r2,depth=h,vertices=v,location=p,rotation=[R(a) for a in rot])
    return _fin(bpy.context.object,m,bev)
def between(a,b,r,m,v=24,r2=None,bev=0):
    a,b=Vector(a),Vector(b); d=b-a; q=d.to_track_quat('Z','Y').to_euler()
    return cyl((a+b)/2,r,d.length,m,[math.degrees(x) for x in q],v,bev,r2)
def sph(p,r,m,s=(1,1,1),rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,segments=48,ring_count=24,location=p,rotation=[R(a) for a in rot]); o=bpy.context.object; o.scale=s; return _fin(o,m)
def tor(p,r,t,m,rot=(0,0,0),v=64):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=v,minor_segments=14,location=p,rotation=[R(a) for a in rot]); return _fin(bpy.context.object,m)
def lathe(p,prof,m,rot=(0,0,0),v=48):
    vs=[];fs=[]
    for i in range(v):
        a=2*math.pi*i/v
        for r,z in prof: vs.append((r*math.cos(a),r*math.sin(a),z))
    n=len(prof)
    for i in range(v):
        for j in range(n-1):
            k=(i+1)%v; fs.append((i*n+j,k*n+j,k*n+j+1,i*n+j+1))
    return mesh(vs,fs,m,p,rot)
def mesh(vs,fs,m,p=(0,0,0),rot=(0,0,0),smooth=True,solid=0):
    me=bpy.data.meshes.new('m'); me.from_pydata(vs,[],fs); me.update(); o=bpy.data.objects.new('m',me)
    bpy.context.collection.objects.link(o); o.location=p; o.rotation_euler=[R(a) for a in rot]
    _fin(o,m,0,3,smooth)
    if solid: d=o.modifiers.new('s','SOLIDIFY'); d.thickness=solid
    return o
def text(p,t,size,m,rot=(90,0,0),ext=.004,align='CENTER'):
    c=bpy.data.curves.new('t','FONT'); c.body=t; c.size=size; c.extrude=ext; c.align_x=align; c.align_y='CENTER'
    c.font=bpy.data.fonts.load('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',check_existing=True)
    o=bpy.data.objects.new('t',c); bpy.context.collection.objects.link(o); o.location=p; o.rotation_euler=[R(a) for a in rot]; c.materials.append(m); return o
def curve(pts,r,m,cyc=False):
    c=bpy.data.curves.new('c','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=5; c.resolution_u=16
    sp=c.splines.new('NURBS'); sp.points.add(len(pts)-1); sp.order_u=min(4,len(pts)); sp.use_endpoint_u=not cyc; sp.use_cyclic_u=cyc
    for q,a in zip(sp.points,pts): q.co=(*a,1)
    o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); c.materials.append(m); return o
def light(kind,p,e,col,size=.2,target=None,spot=60,blend=.5):
    l=bpy.data.lights.new('l',kind); l.energy=e; l.color=col
    if kind=='AREA': l.size=size
    elif kind=='SUN': l.angle=size
    else: l.shadow_soft_size=size
    if kind=='SPOT': l.spot_size=R(spot); l.spot_blend=blend
    o=bpy.data.objects.new('l',l); bpy.context.collection.objects.link(o); o.location=p
    if target is not None: o.rotation_euler=(Vector(target)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    o.visible_camera=False
    return o
def camera(p,t,lens=24,ortho=None,fstop=None,focus=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.clip_end=500
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    if fstop: c.dof.use_dof=True; c.dof.aperture_fstop=fstop; c.dof.focus_distance=focus or (Vector(t)-Vector(p)).length
    o=bpy.data.objects.new('cam',c); bpy.context.collection.objects.link(o); o.location=p
    o.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=o; return o
def render(path):
    s=bpy.context.scene; s.render.filepath=path; bpy.ops.render.render(write_still=True)
def imgplane(p,w,h,path,emit,rot):
    o=mesh([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],None,p,rot,False)
    uv=o.data.uv_layers.new(); 
    for i,c in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[i].uv=c
    m=bpy.data.materials.new('img'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=emit
    out=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],out.inputs[0]); o.data.materials.append(m); return o
def books(x0,x1,y,z,cols,rnd,h=(.18,.27),d=.16,axis=0):
    x=x0
    while x<x1-.02:
        w=rnd.uniform(.02,.05); hh=rnd.uniform(*h); lean=rnd.choice([0]*9+[8])
        if rnd.random()<.06: x+=rnd.uniform(.05,.14); continue
        box((x+w/2,y,z+hh/2),(w,d,hh),rnd.choice(cols),(0,lean,0),.004); x+=w+.002
import os,sys
Q=os.environ.get('Q','lo')
def size(): return dict(w=800,h=500,samples=14) if Q=='lo' else dict(w=1440,h=900,samples=int(os.environ.get('S','48')))
