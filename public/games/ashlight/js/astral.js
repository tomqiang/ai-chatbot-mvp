// Starfall Sanctuary and the Eclipse Owl. Local forward on the rig is +Z.
(function () {
  const G=window.G, B=BABYLON, M=B.MeshBuilder, V=B.Vector3, PI=Math.PI, tau=2*PI;
  const sweepRange=6.2, sweepAngle=1.67, impactRadius=4.25;
  G.astral={build};
  G.owl={make,update,intent};

  function build(scene,L,mk,low) {
    const sky=mk(M.CreateSphere('sky',{diameter:900,segments:24,sideOrientation:B.Mesh.BACKSIDE},scene));
    sky.infiniteDistance=true; sky.isPickable=false; sky.applyFog=false;
    G.vista.build(scene,L,L.biome,sky,mk,low);
    // Use local distances throughout so the inlaid dial and collision rim match.
    const floor=mk(M.CreateDisc('starDial',{radius:L.radius,tessellation:192},scene));
    floor.rotation.x=PI/2; floor.position.set(L.center,0,L.center); floor.isPickable=false;
    const vertexSource=`
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec2 p;
      void main() {
        p=position.xy;
        gl_Position=worldViewProjection*vec4(position,1.);
      }`;
    const fragmentSource=`
      precision highp float;
      varying vec2 p;
      uniform vec4 actors, sweep;
      uniform float radius;
      float hash(vec2 v) {
        vec3 q=fract(v.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 v) {
        vec2 i=floor(v),f=fract(v);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float line(float d, float w) {
        float aa=max(.009,fwidth(d)*.54);
        return 1.-smoothstep(w-aa,w+aa,abs(d));
      }
      void main() {
        float r=length(p), a=atan(p.y,p.x)/6.2831853;
        float course=floor(r/2.);
        float blocks=8.*(1.+floor(course*.5));
        vec2 id=vec2(floor(a*blocks+course*.5),course);
        float seam=min(abs(fract(r*.5+.5)-.5)*2.,abs(fract(a*blocks+course*.5+.5)-.5)*6.283*r/blocks);
        float veins=noise(p*.64)*.58+noise(p*1.7)*.25+noise(p*6.)*.17;
        vec3 c=mix(vec3(.115,.113,.19),vec3(.32,.31,.44),hash(id)*.4+veins*.6);
        c+=.048*noise(p*23.)+.055*line(veins-.5,.013);
        c*=1.-.58*line(seam,.024);
        c+=.042*line(seam-.056,.012);
        float t=(fract(a*12.+.5)-.5)*.5235988;
        vec2 arm=vec2(cos(t),abs(sin(t)))*r;
        float star=arm.y+arm.x*.13;
        float trim=max(line(r-4.,.065),line(r-4.34,.026));
        trim=max(trim,max(line(r-12.,.085),line(r-12.36,.027)));
        trim=max(trim,max(line(r-14.,.074),line(r-14.28,.024)));
        trim=max(trim,max(line(r-25.,.043),line(r-25.55,.082)));
        trim=max(trim,line(r-radius+.38,.15));
        if(r>4.4 && r<12.) {
          trim=max(trim,line(star-1.51,.041));
          c+=vec3(.095,.06,.01)*step(star,1.51)*step(t,0.);
        }
        float spoke=abs(fract(a*120.+.5)-.5)*.68;
        if(r>12.55 && r<13.86) trim=max(trim,line(spoke,.034)*step(13.45-step(arm.y,.18)*.9,r));
        if(r>14.4 && r<25.) {
          trim=max(trim,line(abs(arm.x-19.5)*.32+arm.y-1.55,.04));
          trim=max(trim,line(length(arm-vec2(19.5,0.))-.69,.044));
        }
        vec3 gold=mix(vec3(.51,.30,.145),vec3(.97,.78,.43),veins);
        c=mix(c,gold,trim*.88);
        c+=vec3(.21,.089,.062)*pow(max(0.,p.y/radius),2.);
        vec2 hero=p-actors.xy, boss=p-actors.zw;
        c*=1.-.72*exp(-dot(hero,hero)*1.65);
        c*=1.-.68*exp(-dot(boss,boss)*.14);
        // The gold sector follows the windup, then freezes with the wing.
        float dist=length(boss);
        float dotFacing=dot(boss,sweep.xy)/max(.001,dist);
        float sector=step(sweep.z,dotFacing)*step(dist,sweep.w);
        float edge=max(line(dist-sweep.w,.059),line(dotFacing-sweep.z,.012));
        c+=sector*vec3(1.,.47,.09)*(.15+edge*.9+line(dist-sweep.w*.82,.034)*.4);
        gl_FragColor=vec4(c,1.);
      }`;
    const mat=L.dial=mk(new B.ShaderMaterial('dial',scene,{vertexSource,fragmentSource},{
      attributes:['position'],uniforms:['worldViewProjection','actors','radius','sweep'],
    }));
    mat.setFloat('radius',L.radius);
    mat.setVector4('sweep',new B.Vector4(0,0,0,-1));
    mat.setVector4('actors',new B.Vector4(0,-10,0,5));
    mat.backFaceCulling=false; floor.material=mat;
  }

  function make(scene) {
    const node=(name,parent,x=0,y=0,z=0)=>{
      const n=new B.TransformNode(name,scene);
      n.parent=parent; n.position.set(x,y,z); return n;
    };
    const root=node('owl',null), body=node('mantle',root), head=node('mask',body,0,5.56,.38);
    const halo=node('orrery',body,0,5.38,-1.16), wings=[];
    const paint=(name,hex,k=.29)=>G.stdMat(scene,'foe_owl_'+name,{
      diffuse:G.hex(hex),emissive:G.hex(hex).scale(k),specular:G.hex('#55466a'),backFace:false,
    });
    const dark=paint('night','#16152d'), ink=paint('indigo','#302856'), blue=paint('steel','#555792');
    const pearl=paint('pearl','#fff0d3',.42), brass=paint('bronze','#b96930',.36), gold=paint('gold','#ffc65e',.48);
    const glow=G.glowMat(scene,'foe_lunar',G.hex('#42ecff'),1.65);
    const sun=G.glowMat(scene,'foe_solar',G.hex('#ffb349'),1.45);
    const groups=new Map(), meshes=[];
    // Batch rigid pieces in joint-local coordinates. Only five joints need animating.
    function add(joint,m,mat,x,y,z) {
      m.position.set(x,y,z); m.material=mat;
      if (!groups.has(joint)) groups.set(joint,new Map());
      const batch=groups.get(joint);
      if (!batch.has(mat)) batch.set(mat,[]);
      batch.get(mat).push(m); return m;
    }
    function oval(joint,mat,x,y,z,w,h,d) {
      return add(joint,M.CreateSphere('gem',{diameterX:w,diameterY:h,diameterZ:d,segments:12},scene),mat,x,y,z);
    }
    function rim(joint,mat,x,y,z,r,w) {
      const m=add(joint,M.CreateTorus('filigree',{diameter:r*2,thickness:w,tessellation:64},scene),mat,x,y,z);
      m.rotation.x=PI/2; return m;
    }
    // Folded, swept flight feathers. A raised spine catches light on one vane.
    function blade(joint,mat,x,y,z,X,Y,Z,width,bend=0) {
      const dx=X-x, dy=Y-y, len=Math.hypot(dx,dy), nx=-dy/len, ny=dx/len;
      const positions=[], indices=[], normals=[];
      for(const [t,w] of [[0,.19],[.24,.48],[.56,.5],[.82,.29],[1,0]]) {
        const mid=4*bend*t*(1-t);
        for (const k of [-1,0,1]) {
          const offset=mid+k*w*width;
          positions.push(dx*t+nx*offset,dy*t+ny*offset,(Z-z)*t+(k===0?w*width*.46:0));
        }
      }
      for(let i=0;i<12;i++) if (i%3!==2) indices.push(i,i+1,i+3,i+3,i+1,i+4);
      B.VertexData.ComputeNormals(positions,indices,normals);
      const data=new B.VertexData();
      Object.assign(data,{positions,indices,normals,uvs:new Float32Array(positions.length/3*2)});
      const m=new B.Mesh('feather',scene); data.applyToMesh(m); add(joint,m,mat,x,y,z);
    }
    oval(body,dark,0,3.44,0,4.26,5.1,3.44);
    oval(body,ink,0,3.52,.42,3.79,4.86,3.22);
    oval(head,ink,0,0,0,4.86,3.83,3.38);
    rim(halo,gold,0,0,0,3.42,.115);
    rim(halo,sun,0,0,0,3.21,.04);
    rim(halo,brass,0,0,0,3.68,.052);
    for(let i=0;i<48;i++) {
      const a=tau*i/48, x=Math.sin(a), y=Math.cos(a), r=i%6===0 ? 4.49 : i%2 ? 3.64 : 3.89;
      blade(halo,i%6===0?sun:gold,x*3.34,y*3.34,0,x*r,y*r,.04,i%6===0 ? 0.35 : 0.105);
      if (i%6===0) oval(halo,glow,x*3.42,y*3.42,.13,.26,.26,.23);
    }
    for (const s of [-1,1]) {
      const wing=node('pinion',body,s*1.43,4.03,-.55);
      wings.push({s,wing});
      for(let i=0;i<13;i++) {
        const t=i/12, x=s*(10.46-8.34*Math.pow(t,1.52)), y=4.83-7.93*t;
        const bx=s*(1.14+2.52*(1-t)), by=1.06-2.35*t;
        blade(wing,i%2 ? ink : blue,bx*.53,by*.55,-.3,x,y,-1.1,1.27,s*(-1+.66*t));
        blade(wing,i%3 ? gold : pearl,bx,by,-.14,x,y,-.96,.16,s*(-.93+.64*t));
        blade(wing,glow,x*.84,y*.79-.35,-.59,x*.98,y*.97,-.82,.105);
        blade(wing,i%2 ? dark : ink,bx*.27,by*.15,.08,x*.78,y*.82-.18,-.46,1.19,-s*.41);
        blade(wing,i%2 ? brass : gold,bx*.35,by*.27,.27,x*.66,y*.73,-.11,.81,-s*.35);
        blade(wing,i%2 ? pearl : blue,0,0,.42,x*.59,y*.67,.11,.88,-s*.26);
      }
      blade(wing,gold,0,0,.3,s*7.95,4.13,-.1,1.06,s*.52);
      blade(wing,pearl,0,.36,.5,s*6.37,4.18,.25,.91,s*.58);
      blade(wing,ink,0,.27,.61,s*5.6,3.83,.4,.46,s*.63);
      rim(wing,gold,s*2.42,1.91,.7,.53,.14);
      oval(wing,glow,s*2.42,1.91,.73,.72,.72,.31);
      // Layered throat plumage and bronze greaves.
      for(let i=0;i<5;i++) {
        const t=i/4;
        blade(body,i%2?blue:ink,s*1.52,4.39-t,1.02,s*(2.24-1.6*t),2.32-t*1.63,1.29,.93,-s*.21);
        blade(body,i%2?pearl:gold,s*1.6,4.25-t,1.29,s*(2.21-1.6*t),2.44-t*1.6,1.56,.24,-s*.21);
      }
      // Graduated gold feathers bordering the heartstone.
      for(let j=0;j<4;j++) {
        const y=3.95-.44*j, x=1.58-.095*j;
        blade(body,j%2 ? blue : ink,s*x,y,1.57,s*.19,y-.83,1.94,.63,s*.17);
        blade(body,gold,s*x,y+.04,1.73,s*.16,y-.8,2.02,.086,s*.17);
      }
      for(let j=0;j<7;j++) {
        const k=j/6;
        oval(body,j%3 ? gold : sun,s*(1.53-k*.96),2.94-.93*k*k,1.87,.108,.108,.109);
      }
      oval(body,brass,s*.97,1.07,.34,1.05,1.51,1.17);
      for(let j=-1;j<=1;j++) {
        const x=s*.96+j*.35;
        oval(body,gold,x,.53,.93,.46,.65,1.34);
        blade(body,pearl,x,.57,1.42,x+j*.22,.05,1.93,.36,j*.12);
      }
      // Ear tufts, circular lacquered eye sockets and a swept ivory brow.
      for(let j=0;j<3;j++) {
        blade(head,j===1?gold:pearl,s*.94,.19,.51,s*(3.06+j*.24),3.26-j*.71,-.25,.97,-s*.38);
      }
      for(let j=0;j<6;j++) {
        const a=j*.41;
        blade(head,j%2?gold:pearl,s*1.01,.06,1.01,s*(1.14+1.67*Math.cos(a)),-.12-1.79*Math.sin(a),1.21,.77,s*.19);
      }
      const x=s*1.04;
      oval(head,brass,x,0,1.31,2.35,2.48,.91);
      oval(head,dark,x,.01,1.64,2.13,2.16,.59);
      rim(head,gold,x,.01,1.8,1.01,.109);
      rim(head,blue,x,.01,1.95,.779,.091);
      oval(head,glow,x,-.04,1.99,1.16,1.28,.34);
      oval(head,dark,x,-.055,2.17,.47,.93,.16);
      oval(head,pearl,x-.14,.12,2.27,.18,.18,.1);
      blade(head,gold,0,.12,2.18,s*2.87,1.52,1.49,.93,s*.06);
      blade(head,pearl,0,.27,2.28,s*2.65,1.98,1.52,.82,s*.14);
      blade(head,gold,0,.49,2.32,s*.96,2.21,1.06,.48,s*.06);
      blade(body,gold,s*1.79,3.97,1.36,0,2.56,2.09,.48,-s*.19);
    }
    blade(body,brass,0,2.58,1.82,0,.86,1.4,.59);
    blade(body,pearl,0,2.5,1.9,0,1.08,1.6,.26);
    blade(head,brass,0,.17,2.2,0,-1.46,2.13,1.14);
    blade(head,gold,0,.17,2.29,0,-1.33,2.29,.96);
    blade(head,glow,0,.61,2.34,0,1.83,1.84,.39);
    oval(body,dark,0,2.95,1.78,1.44,1.44,.58);
    rim(body,gold,0,2.95,2.02,.64,.113);
    rim(body,sun,0,2.95,2.11,.49,.04);
    blade(body,glow,0,3.39,2.19,0,2.49,2.2,.61);
    for(const [joint,batch] of groups) for(const [mat,parts] of batch) {
      const mesh=parts.length===1 ? parts[0] : B.Mesh.MergeMeshes(parts,true,true);
      mesh.parent=joint; mesh.material=mat; mesh.isPickable=false; meshes.push(mesh);
    }
    const wave=M.CreateTorus('eclipseWave',{diameter:2,thickness:.042,tessellation:128},scene);
    wave.material=sun; wave.isPickable=false; wave.setEnabled(false);
    let flash=0, time=0;
    return {
      root, meshes, wave, play(){}, speed(){},
      flash(k,col) {
        flash=k*.55;
        for(const m of meshes) m.overlayColor=col || G.hex('#ffae8c');
      },
      update(dt) {
        time+=dt;
        if (flash>0) {
          flash=Math.max(0,flash-dt*3.6);
          for(const m of meshes) { m.renderOverlay=flash>0; m.overlayAlpha=flash; }
        }
      },
      pose(f,dt) {
        const t=f.t, hot=f.phase===2, down=['broken','parried','riposted','recover','dead'].includes(f.state);
        const lift=f.state==='retreat' ? Math.sin(PI*Math.min(1,t/.96))*.66 : f.state==='dive' ? Math.sin(PI*Math.min(1,t/f.wind)) : 0;
        const beat=Math.sin(time*2.05), charge=f.state==='charge' || f.state==='eclipse';
        const swipe=f.state==='sweep' ? Math.min(1,t/.45)-1.85*G.clamp((t-f.wind+.28)/.21,0,1) : 0;
        root.position.set(f.x,0,f.z); root.rotation.y=f.facing;
        const damp=(v,to)=>G.damp(v,to,10,dt);
        body.position.y=damp(body.position.y,down?-.48:.22+beat*.19);
        root.position.y=lift*3.2;
        body.rotation.x=damp(body.rotation.x,down ? 0.32 : lift*.22);
        body.rotation.y=damp(body.rotation.y,swipe*(f.side || 1)*.56);
        head.rotation.z=damp(head.rotation.z,down ? 0.22 : Math.sin(time*1.4)*.055);
        head.rotation.x=damp(head.rotation.x,charge?-.38:.08);
        halo.rotation.z+=dt*(charge?1.65:hot ? 0.47 : 0.21);
        halo.scaling.setAll(damp(halo.scaling.x,charge?1.33:down ? 0.84 : 1));
        for(const {wing,s} of wings) {
          const attack=s===f.side ? swipe : 0;
          wing.rotation.z=damp(wing.rotation.z,s*(down?-.45:beat*.115+attack*.53+lift*.24+(charge ? 0.29 : 0)));
          wing.rotation.y=damp(wing.rotation.y,s*(down ? 0.72 : attack*1.23+lift*.62));
        }
        glow.emissiveColor=G.hex(hot?'#ff4519':'#41dfff').scale(charge?2.8:1.55);
        if (!f.alive) root.scaling.setAll(Math.max(.001,1-f.deadT*1.4));
      },
      dispose(){ wave.dispose(); root.dispose(); }
    };
  }

  function intent(f) {
    if (G.foes.canRiposte(f)) return '破防 · 靠近处决';
    return ({
      intro:'星陨天坛', retreat:'振翼 · 留意落点', dive:'坠星 · 滚出落点', sweep:'翼刃 · 可弹反', eclipse:'第二阶段 · 赤蚀',
      charge:'月蚀波 · 准备翻滚', wave:'月蚀波 · 迎面翻滚', recover:'收翼 · 反击',
    })[f.state] || (f.phase===2 ? '第二阶段 · 赤蚀' : '第一阶段 · 观星');
  }

  function update(f,dt,L,H) {
    const fx=G.fx, inst=f.inst, wave=inst.wave, t=f.t;
    const d=Math.hypot(H.x-f.x,H.z-f.z), to=G.angTo(f.x,f.z,H.x,H.z);
    const enter=state=>{ f.state=state; f.t=0; };
    const turn=()=>{ f.facing=G.lerpAngle(f.facing,to,1-Math.exp(-7*dt)); };
    const hit=(dmg,parryable=false)=>{
      const result=H.takeHit({dmg,x:f.x,z:f.z,knock:parryable?5:9,heavy:!parryable,parryable,src:f});
      if (result==='parried') G.foes.parried(f);
    };
    const burst=(x,z,r)=>{
      fx.ring(x,z,.4,r,.39,G.hex('#ffad42'),1,.25);
      fx.burst(x,.3,z,G.hex('#ffcc78'),{n:52,speed:9,up:1,grav:9,life:.68,size:.24});
      G.audio.play('boom',1); fx.shake(.39);
    };
    if (!f.alive) f.deadT+=dt;
    if (f.state!=='wave' || !H.alive) wave.setEnabled(false);
    if (f.cue && (f.state!=='dive' || !H.alive)) {
      f.cue.alive=false; f.cue.root.setEnabled(false); f.cue=null;
    }
    if (f.alive && H.alive) switch(f.state) {
      case 'intro':
        if(t>2.6) enter('chase');
        break;
      case 'broken': case 'parried': case 'riposted':
        if(t>f.stunDur) enter('chase');
        break;
      case 'recover':
        if(t>f.recovery) enter('chase');
        break;
      case 'chase': {
        turn();
        if(f.phase===1 && f.hp<=f.maxHp*.5) {
          f.phase=2; enter('eclipse'); G.audio.play('roar',1.3); burst(f.x,f.z,8);
          break;
        }
        if (t<.32 || Math.abs(G.angDiff(f.facing,to))>.28) break;
        if(f.phase===2 && !(f.cd.wave>0) && d<17) {
          enter('charge'); G.audio.play('telegraph'); f.cd.wave=10;
          fx.ring(f.x,f.z,7,.7,1.25,G.hex('#ff7238'),1,.21);
        } else if(d<=5.3 && f.swings>=2 && !(f.cd.dive>0)) {
          // Escape along the clearest backwards diagonal, even when cornered.
          let best=-Infinity;
          for(const offset of [0,1,-1,1.58,-1.58]) {
            const a=f.facing+PI+offset, x=f.x+Math.sin(a)*9, z=f.z+Math.cos(a)*9;
            const edge=Math.hypot(x-L.center,z-L.center);
            const score=Math.hypot(x-H.x,z-H.z)-3*Math.max(0,edge-L.radius+f.r);
            if(score>best) { best=score; f.escape=a; }
          }
          f.swings=0; enter('retreat'); G.audio.play('swing',1.4);
        } else if(d>5.3 && d<=19 && !(f.cd.dive>0)) {
          // Snapshot the impact once. Rolling does not move the target.
          enter('dive'); f.wind=f.phase===2?1.12:1.39; f.cd.dive=5.5;
          f.fromX=f.x; f.fromZ=f.z; f.tx=H.x; f.tz=H.z;
          f.cue=fx.telegraph({x:f.tx,z:f.tz,r:impactRadius,time:f.wind,color:G.hex('#ff6128')});
          G.audio.play('telegraph');
        } else if (d<=5.3) {
          f.swings=(f.swings || 0)+1;
          enter('sweep'); f.side=-(f.side || -1); f.wind=f.phase===2 ? 0.77 : 0.97;
          G.audio.play('telegraph',.72);
        } else {
          const speed=dt*(d>12?9.7:6.2);
          G.world.move(L,f,Math.sin(f.facing)*speed,Math.cos(f.facing)*speed);
        }
        break;
      }
      case 'eclipse':
        if(t>1.2) enter('chase');
        break;
      case 'retreat': {
        const step=dt*14.73*Math.sin(PI*Math.min(1,t/.96));
        G.world.move(L,f,Math.sin(f.escape)*step,Math.cos(f.escape)*step);
        turn();
        if (t>=.96) enter('chase');
        break;
      }
      case 'dive': {
        const k=G.clamp((t/f.wind-.4)/.6,0,1);
        const u=k*k*(3-2*k);
        const stop=Math.min(1,2.55/Math.hypot(f.tx-f.fromX,f.tz-f.fromZ));
        G.world.move(L,f,G.lerp(f.fromX,f.tx,u*(1-stop))-f.x,G.lerp(f.fromZ,f.tz,u*(1-stop))-f.z);
        if (t>=f.wind) {
          burst(f.tx,f.tz,impactRadius);
          if(Math.hypot(H.x-f.tx,H.z-f.tz)<=impactRadius) hit(35);
          f.recovery=1.48; enter('recover');
        }
        break;
      }
      case 'sweep':
        if (t<f.wind*.38) turn();
        if(t>=f.wind) {
          G.audio.play('swing',1.55); fx.shake(.16);
          for(let i=-12;i<=12;i++) {
            const a=f.facing+i*.13;
            fx.spawn(f.x+Math.sin(a)*5,1.14,f.z+Math.cos(a)*5,Math.sin(a)*4,1,Math.cos(a)*4,.27,.46,0,G.hex('#ffc976'),0,0);
          }
          f.recovery=.94; enter('recover');
          if(d<sweepRange && Math.abs(G.angDiff(f.facing,to))<sweepAngle) hit(f.phase===2?29:24,true);
        }
        break;
      case 'charge':
        if(t>=1.25) {
          enter('wave'); f.crossed=false;
          wave.position.set(f.x,.32,f.z); wave.scaling.set(1,10,1);
          wave.setEnabled(true); burst(f.x,f.z,3);
        }
        break;
      case 'wave': {
        // Damage follows the visible leading edge, once per cast even on a dodge.
        const r=1+t*12;
        wave.scaling.set(r,10,r);
        if(!f.crossed && d<=r+.26) { f.crossed=true; hit(31); }
        if(r>22) { wave.setEnabled(false); f.recovery=1.22; enter('recover'); }
        break;
      }
    }
    inst.pose(f,dt);
    const c=L.center;
    L.dial?.setVector4('actors',new B.Vector4(H.x-c,H.z-c,f.x-c,f.z-c));
    L.dial?.setVector4('sweep',new B.Vector4(Math.sin(f.facing),Math.cos(f.facing),Math.cos(sweepAngle),
      H.alive && f.state==='sweep' ? sweepRange : -1));
    L.sky?.setFloat('eclipse',f.phase===2?2:1);
  }
})();
