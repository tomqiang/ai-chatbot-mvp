// The drowned abbey. All geometry is scenery outside the playable islands.
(function () {
  const G = window.G, B = BABYLON, MB = B.MeshBuilder, V = B.Vector3;
  G.vista = { build };

  // The dome is camera-centred. Project the cloud banks and the stars in
  // different directions so the moon stays fixed when the camera turns.
  const vertexSource = `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    varying vec3 ray;
    void main() {
      ray = position;
      gl_Position = worldViewProjection * vec4(position,1.0);
    }`;
  const fragmentSource = `
    precision highp float;
    varying vec3 ray;
    uniform vec3 zenith, horizon, moon;
    uniform float eclipse, skyTime;
    float hash(vec2 p) {
      vec3 v = fract(p.xyx * vec3(0.1031,0.1030,0.0973));
      v += dot(v,v.yzx + 33.33);
      return fract((v.x+v.y)*v.z);
    }
    float noise(vec2 p) {
      vec2 cell = floor(p), k = fract(p);
      k = k*k*(3.0-2.0*k);
      return mix(mix(hash(cell),hash(cell+vec2(1,0)),k.x),
                 mix(hash(cell+vec2(0,1)),hash(cell+1.),k.x),k.y);
    }
    void main(){
      vec3 n = normalize(ray);
      float h = smoothstep(-0.19,0.46,n.y);
      vec3 c = mix(horizon,zenith,pow(h,0.64));
      vec2 p = n.xz * 3.6 / (abs(n.y+0.18)+0.11);
      p += vec2(.024,.005)*skyTime;
      float veil = 0.52*noise(p)+0.28*noise(p*2.8)+0.14*noise(p*6.1)+0.06*noise(p*14.);
      float d = length(n-normalize(moon));
      c += vec3(0.47,0.63,0.8)*exp(-8.*d);
      if (d < .049) {
        float maria = smoothstep(.32,.74,.7*noise(n.xy*56.)+.3*noise(n.xy*152.));
        vec3 disc = vec3(1.,.964,.875) - vec3(.112,.099,.07)*maria;
        c = mix(disc,c,smoothstep(.046,.049,d));
      }
      vec2 s = (n.xy + n.z*vec2(0.35,0.15))*96.;
      c += smoothstep(0.964,1.0,hash(floor(s))) * (1.0-smoothstep(0.,0.14,length(fract(s)-0.5))) * h * smoothstep(.05,.07,d) * (.84+.16*sin(skyTime*1.6+floor(s.x)*3.+floor(s.y)));
      c = mix(c,horizon*1.17,0.53*smoothstep(0.43,0.8,veil)*(1.0-smoothstep(0.12,0.6,n.y)));
      if(eclipse>0.5){
        float fire=eclipse-1.;
        float a=atan(n.y-moon.y,n.x-moon.x);
        float edge=abs(d-.115);
        float flare=noise(vec2(cos(a),sin(a))*14.+d*25.);
        vec3 amber=mix(vec3(1.,.52,.21),vec3(1.,.18,.07),fire);
        c = mix(c,vec3(.79,.17,.24),fire*.27*(1.-h));
        c += amber*(.27*exp(-4.*edge)+.75*exp(-edge*(26.+55.*flare)));
        c = mix(vec3(.092,.043,.137)+amber*.23*exp(-55.*edge),c,smoothstep(.113,.116,d));
        c += vec3(1.,.86,.49)*exp(-310.*edge);
        float hoops=min(abs(d-.148),abs(d-.153));
        c += amber*.55*(1.-smoothstep(.0002,.0014,hoops));
        float ticks=abs(fract(a*15.27887)-.5);
        c+=amber*.64*step(.144,d)*step(d,.157)*step(ticks,.043);
      }
      gl_FragColor = vec4(c,1.);
    }`;

  // A pointed silhouette keeps the glass and its glow in the same shape.
  // The lead lines are analytic so there is no texture atlas or per-window draw.
  function lancetMesh(scene) {
    const mesh=new B.Mesh('abbey_glass',scene), vd=new B.VertexData();
    vd.positions=[-.5,-.5,0,.5,-.5,0, .5,.17,0,.36,.34,0, 0,.5,0,-.36,.34,0,-.5,.17,0];
    vd.indices=[0,1,2,0,2,6,6,2,3,6,3,5,5,3,4];
    vd.normals=[];
    B.VertexData.ComputeNormals(vd.positions,vd.indices,vd.normals);
    vd.applyToMesh(mesh);
    return mesh;
  }
  function stainedGlass(scene,mk) {
    const glass=mk(new B.ShaderMaterial('glass_glow',scene,{
      vertexSource:`
        precision highp float;
        attribute vec3 position;
        attribute vec4 world0,world1,world2,world3;
        uniform mat4 viewProjection;
        varying vec2 pane;
        varying vec2 tint;
        void main() {
          vec4 wp=mat4(world0,world1,world2,world3)*vec4(position,1.);
          gl_Position=viewProjection*wp;
          pane=position.xy+vec2(.5);
          tint=vec2(fract(sin(dot(world3.xz,vec2(42.,11.)))*1354.),gl_Position.w);
        }`,
      fragmentSource:`
        precision highp float;
        varying vec2 pane,tint;
        void main(){
          float x=abs(pane.x-.5), y=pane.y;
          float cell=abs(fract(3.*y)-.5);
          float lead=min(x,.5-cell);
          float diamond=x+cell*.88;
          float inset=smoothstep(.048,.112,lead)*(1.-smoothstep(.378,.485,x));
          vec3 jewel=mix(vec3(.91,.24,.12),vec3(1.,.73,.29),y);
          jewel=mix(jewel,vec3(.31,.62,1.),smoothstep(.48,.72,y)*(.42+.57*tint.x));
          jewel=mix(jewel,vec3(1.,.85,.51),1.-smoothstep(.15,.25,diamond));
          vec3 c=mix(vec3(.12,.056,.11),jewel,inset);
          float haze=smoothstep(32.,115.,tint.y);
          gl_FragColor=vec4(mix(c*(.83+.17*tint.x),vec3(.20,.18,.32),haze),1.);
        }`,
    },{attributes:['position','world0','world1','world2','world3'],uniforms:['viewProjection']}));
    glass.backFaceCulling=false;
    glass.emissiveColor=G.hex('#ffab57').scale(.56);
    return glass;
  }

  function build(scene, L, biome, sky, mk, low) {
    const skyMat = mk(new B.ShaderMaterial('nightSky', scene, { vertexSource, fragmentSource }, {
      attributes: ['position'], uniforms: ['worldViewProjection','zenith','horizon','moon','eclipse','skyTime'],
    }));
    skyMat.backFaceCulling = false;
    skyMat.setColor3('zenith', G.hex(L.souls ? '#10152f' : L.camp ? '#251d51' : biome.skyTop));
    skyMat.setColor3('horizon', G.hex(L.souls ? '#666a96' : L.camp ? '#f4a78f' : biome.skyBottom));
    skyMat.setVector3('moon', new V(L.souls ? 0.23 : 0.18, L.souls ? 0.118 : 0.2, 1));
    skyMat.setFloat('eclipse',L.astral ? 1 : 0);
    L.sky=skyMat;
    skyMat.setFloat('skyTime',0);
    if (L.astral) {
      skyMat.setVector3('moon',new V(0.342,0.266,1));
      skyMat.setColor3('horizon',G.hex('#ffac78'));
      skyMat.setColor3('zenith',G.hex('#241544'));
    }
    sky.material = skyMat;
    if (!L.souls && !L.camp) return;

    const rng = G.makeRng(8193), groups = {};
    const masonry = mk(new B.StandardMaterial('ruinStone', scene));
    masonry.specularColor = G.hex('#242639');
    masonry.diffuseTexture = G.tex.get(scene, 'noise', 256);
    const light = mk(new B.StandardMaterial('abbey_glow', scene));
    light.disableLighting = true;
    light.emissiveColor = G.hex('#ffad52').scale(1.45);
    const slate = G.hex('#575772'), stone = G.hex('#87859a'), trim = G.hex('#b5a899');
    const dark = G.hex('#353448'), gold = G.hex('#d19b62');
    // One instanced batch per primitive and material, irrespective of the number of arches.
    function piece(kind, x,y,z, w,h,d, color, yaw=0, roll=0) {
      const group = groups[kind] || (groups[kind] = { matrices: [], colors: [] });
      const m = B.Matrix.Compose(new V(w,h,d), B.Quaternion.RotationYawPitchRoll(yaw,0,roll), new V(x,y,z));
      group.matrices.push(...m.m);
      const a = rng.range(0.88,1.06);
      group.colors.push(color.r*a,color.g*a,color.b*a,1);
    }
    const block = (...args) => piece('block', ...args);
    const lit = (x,y,z,w,h,d,yaw) => piece('light',x,y,z,w,h,d,B.Color3.White(),yaw);
    const glass=L.souls && !L.astral ? stainedGlass(scene,mk) : null;
    function lancet(x,y,z,w,h,sideway) {
      if (!glass) { lit(x,y,z,sideway ? .06 : w,h,sideway ? w : .06);return; }
      piece('glass',x,y,z,w*2.28,h*1.19,.087,B.Color3.White(),sideway ? Math.PI/2 : 0);
    }
    function tower(x,z,w,h) {
      block(x,h/2-15,z,w,h+30,w,slate);
      if (glass) {
        block(x,-4.55,z,w*1.21,9.6,w*1.21,stone);
        block(x,.17,z,w*1.32,.68,w*1.32,trim);
      }
      for (const a of [0.26,0.62,0.88,1]) block(x,h*a,z,w*1.16,0.38,w*1.16,stone);
      for (const side of [-1,1]) {
        for (const edge of [-1,1]) {
          const tx=x+side*w*0.51, tz=z+edge*w*0.51;
          block(tx,h*0.5,tz,w*0.17,h*1.11,w*0.17,stone);
          piece('spire',tx,h*1.06+w*0.35,tz,w*0.23,w*0.8,w*0.23,dark);
        }
        for (let k=-1;k<=1;k++) {
          const gap = k*w*0.23;
          for (const a of [0.47,0.755]) {
            if (rng() > 0.3) lancet(x+gap,a*h,z+side*w*.505,w*.052,h*.14,false);
            if (rng() > 0.3) lancet(x+side*w*.505,a*h,z+gap,w*.052,h*.14,true);
          }
        }
      }
      piece('spire',x,h+w*0.95,z,w*1.08,w*1.95,w*1.08,dark,Math.PI/4);
      block(x,h+w*1.95,z,0.09,1.7,0.09,gold);
    }

    // Build a pointed arch out of individual voussoirs. Its two centres
    // lie on the spring line, one on either side of the opening.
    function arch(x,z,yaw,r,height,broken) {
      const at = (u,y,v,w,h,d,c,roll=0) => block(x+u*Math.cos(yaw)+v*Math.sin(yaw), y,
        z-u*Math.sin(yaw)+v*Math.cos(yaw),w,h,d,c,yaw,roll);
      for (const side of [-1,1]) {
        const u = side*r, cut = broken && side === 1;
        const top = cut ? height*0.48 : height;
        at(u,top/2-6,0,1.1,top+12,1.22,slate);
        for (const v of [-0.55,0.55]) {
          for (const dx of [-0.38,0.38]) at(u+dx,top/2,v,0.24,top,0.36,stone);
          at(u,top*0.44,v,0.14,top*0.76,0.16,trim);
        }
        for (const [y,w,h,c] of [[0.1,1.8,0.5,stone],[0.52,1.55,0.32,trim],
          [1.2,1.28,0.16,stone],[top-0.36,1.36,0.18,trim],[top,1.64,0.36,stone]]) {
          at(u,y,0,w,h,w,c);
        }
        if (cut) continue;
        piece('spire',x+u*Math.cos(yaw),height+1.63,z-u*Math.sin(yaw),1.2,3.3,1.2,slate, yaw+Math.PI/4);
        const steps = low ? 7 : 12, da = Math.PI / (3*steps);
        for (let j=0;j<(broken ? steps*0.42 : steps);j++) {
          const a = (j+0.5)*da;
          const arc = (radius,v,width,depth,c) => at(side*(radius*Math.cos(a)-r),height+radius*Math.sin(a),
            v,width,radius*da*1.025,depth,c,a*side);
          arc(2*r,0,0.72,1,stone);
          if (!low) for (const v of [-0.53,0.53]) arc(2*r-0.24,v,0.14,0.14,trim);
        }
      }
      if (!broken) {
        const peak=height+1.732*r;
        at(0,peak,0,0.69,0.69,1.25,trim,Math.PI/4);
        at(0,peak-0.92,0,0.046,1.55,0.046,gold);
        lit(x,peak-1.86,z,0.34,0.56,0.34,yaw);
        at(0,peak-1.53,0,0.51,0.12,0.51,dark);
        at(0,peak-2.18,0,0.46,0.11,0.46,dark);
      }
    }

    const tw = G.world.toWorld;
    if (L.astral) {
      const c=L.center, tau=Math.PI*2;
      // A sunken capital under the viaduct. The inner piers frame the eclipse.
      for (let i=0;i<(low?36:84);i++) {
        const a=rng()*tau, r=rng.range(91,172);
        const h=rng.range(4,40)*(Math.abs(Math.sin(a))<0.47 ? 0.28 : 1);
        tower(c+r*Math.sin(a),c+r*Math.cos(a),rng.range(3,9),h);
      }
      for (let i=0;i<24;i++) {
        const a=i*tau/24, x=Math.sin(a), z=Math.cos(a);
        arch(c+x*64,c+z*64,a,64*Math.tan(Math.PI/24),i===1?1:6+(i%3)*2,i%7===3);
        if (i%3===0) {
          const b=a+(i===0 ? 0.64 : Math.PI/8);
          tower(c+Math.sin(b)*75,c+Math.cos(b)*75,7.5,32+(i%2)*9);
        }
        // Faceted lanterns on the lip and buttresses below the platform.
        const r=L.radius+.65, u=c+x*r,v=c+z*r;
        block(u,-5,v,2.1,11,2.1,slate,a);
        block(u,.53,v,2.4,.26,2.4,trim,a);
        block(u,.89,v,1.32,.52,1.32,dark,a);
        block(u,1.17,v,1.64,.16,1.64,gold,a);
        piece('light',u,1.95,v,.68,.68,.68,trim,a,Math.PI/4);
        for(const s of [-1,1]) piece('spire',u+s*.7*z,1.93,v-s*.7*x,.27,1.68,.27,trim,a,-s*.27);
      }
      for(let i=0;i<12;i++) {
        const a=(i+.5)*tau/12, x=Math.sin(a),z=Math.cos(a);
        const u=c+52*x,v=c+52*z,h=i===0?7:i%3===1 ? 29 : 13;
        block(u,h/2-12,v,3.5,h+24,3.5,stone,a);
        for(const s of [-1,1]) {
          block(u+s*1.6*z,h/2,v-s*1.6*x,.52,h+2,4,slate,a);
          lit(u+s*1.25*z-1.8*x,h*.55,v-s*1.25*x-1.8*z,.078,h*.73,.09,a);
        }
        for (const y of [1,2,h-1,h]) block(u,y,v,4.2,.41,4.2,gold,a);
        piece('spire',u,h+5,v,4.4,10,4.4,dark,a+Math.PI/4);
        // Hanging votive lights draped along a parabola between piers.
        const b=a+tau/12, next=i===11?7:(i+1)%3===1?29:13;
        const path=[];
        for(let j=0;j<=36;j++) {
          const t=j/36, px=G.lerp(u,c+52*Math.sin(b),t), pz=G.lerp(v,c+52*Math.cos(b),t);
          const y=G.lerp(h,next,t)-1-27*t*(1-t);
          path.push(new V(px,y,pz));
          if(j%3===0) {
            const drop=j%9===0 ? 2.4 : .85;
            block(px,y-drop/2,pz,.064,drop,.064,dark);
            piece('light',px,y-drop,pz,.33,.33,.33,trim,a,.785);
          }
        }
        const cable=mk(MB.CreateTube('censerChain',{path,radius:.088,tessellation:5},scene));
        cable.isPickable=false; cable.material=masonry;
      }
      // Stone shards suspended in the corona.
      for(let i=0;i<(low?48:150);i++) {
        const a=tau*rng(), r=rng.range(53,120), s=rng.range(.12,1.1);
        block(c+r*Math.sin(a),rng.range(8,49),c+r*Math.cos(a),s,s*1.6,s,slate,a,rng()*tau);
      }
    } else if (L.souls) {
      for (const r of L.rooms) {
        const x=tw(r.cx), z=tw(r.cy);
        // Leave the bridge and the camera corridor clear on all four sides.
        for (let i=0;i<4;i++) {
          const a = i*Math.PI/2;
          const distance = (i%2 ? r.w : r.h) + 1.7;
          const tx = x+Math.sin(a)*distance, tz = z+Math.cos(a)*distance;
          const radius = r.id===8 ? 6 : 4;
          const height = r.id===8 ? 9 : r.id===4 ? 7.5 : 5.1;
          arch(tx,tz,a,radius,height,i===3 && r.id%2===1);
          if (r.id===8 || (r.id===0 && i===0)) {
            for (const s of [-1,1]) arch(tx+Math.cos(a)*s*radius*2,tz-Math.sin(a)*s*radius*2,
              a,radius,height,s===-1);
          }
        }
        // Memorial slabs on the outside of the parapet.
        for (const side of [-1,1]) for (let k=-3;k<=3;k++) {
          if (!k || Math.abs(k)*2.1 > r.w-1) continue;
          const u = x+k*2.1, v = z+side*(r.h+0.4);
          const h=rng.range(0.72,1.7);
          block(u,h*0.5-1,v,0.84,h+2,0.45,slate);
          block(u,h,v,0.55,0.55,0.44,stone,0,Math.PI/4);
          block(u,h*0.7,v,0.064,0.5,0.47,trim);
          block(u,h*0.7+0.05,v,0.32,0.067,0.47,trim);
          if (k%2) lit(u+0.32,0.34,v-side*0.39,0.09,0.37,0.09);
        }
      }
      for (let i=0;i<11;i++) {
        const x=5+i*29;
        tower(x,197+rng.range(-6,12),rng.range(4,9),rng.range(8,23));
        tower(x,15+rng.range(-8,8),rng.range(4,9),rng.range(8,23));
      }
      for (const x of [-11,181,223,269,326]) {
        tower(x,157,6,13+rng.range(0,12));
      }
      // The boss arena is a broken sundial. The brass inlay is static,
      // much dimmer than the orange warning circles and kept below them.
      const arena=L.rooms[8], ax=tw(arena.cx), az=tw(arena.cy);
      const inlay=mk(new B.StandardMaterial('dialBronze',scene));
      inlay.disableLighting=true; inlay.emissiveColor=G.hex('#9e7543');
      for (const radius of [5,5.3,12,12.42,20]) {
        const ring=mk(MB.CreateTorus('dial',{diameter:radius*2,thickness:0.067,tessellation:144},scene));
        ring.position.set(ax,0.058,az); ring.material=inlay; ring.isPickable=false;
      }
      for (let i=0;i<48;i++) {
        const a=i*Math.PI/24;
        const major=i%4===0;
        const length=major ? 2.65 : 0.63, r=11.95-length/2;
        block(ax+Math.sin(a)*r,0.064,az+Math.cos(a)*r,major?0.16:0.062,0.05,length,gold,a);
        if (major) {
          block(ax+Math.sin(a)*8.8,0.063,az+Math.cos(a)*8.8,0.48,0.05,0.48,trim,a+Math.PI/4);
          const tx=ax+Math.sin(a)*30, tz=az+Math.cos(a)*30;
          if (Math.abs(tz-az)>4) {
            block(tx,2.8,tz,1.3,6,1.3,slate,a);
            block(tx,5.8,tz,1.75,0.36,1.75,trim,a);
            lit(tx,6.7,tz,0.6,1.5,0.6,a);
            piece('spire',tx,8,tz,1.46,1.3,1.46,dark,a);
          }
        }
      }
      // The bell towers rise above the chasm between the two causeways.
      for (const x of [22,39,102,154,195,248,287]) tower(x,132,6,rng.range(9,21));
    } else {
      const c = tw(15);
      for (let i=-3;i<=3;i++) {
        const z=c+38+rng.range(0,12), w=rng.range(3,6), h=rng.range(4,13);
        if (i!==0) tower(c+i*12,z,w,h);
      }
      // A suspended garland of little lanterns across the camp.
      if (G.game.state==='title') {
        const path=[];
        for (let i=0;i<=48;i++) {
          const x=i/48;
          const y=3.42+5.2*(x-0.5)**2;
          const u=c-12+x*24;
          path.push(new V(u,y,c+7));
          if (i%3===0) {
            const drop=0.17+(i%2)*0.2;
            block(u,y-drop/2,c+7,0.021,drop,0.021,dark);
            lit(u,y-drop-0.11,c+7,0.16,0.22,0.16,0.42);
            block(u,y-drop+0.01,c+7,0.22,0.066,0.22,gold);
            block(u,y-drop-0.23,c+7,0.21,0.05,0.21,gold);
          }
        }
        const wire=mk(MB.CreateTube('garland',{path,radius:0.019,tessellation:5},scene));
        wire.material=masonry; wire.isPickable=false;
      }
      for (let i=-1;i<=1;i++) arch(c+i*8,c+19,0,4,4.5,i===-1);
    }

    // ---------------------------------------------------------------- grander horizons (settings.soulsVista)
    // Far silhouettes beyond the fog: unlit, tinted toward the horizon by distance, no fog, so they read at any range.
    const vistaStyle = (G.save && G.save.settings && G.save.settings.soulsVista) || 'ranges'; // Tom picked the mountains and walls (2026-12-22)
    if (L.souls && !L.astral && vistaStyle !== 'base') {
      const far = {}, Wd = L.W * G.TILE, Hd = L.H * G.TILE, cx = Wd / 2, cz = Hd / 2;
      // The sky dome is 450 m from the camera, so these giants sit inside it and drift with the camera by a part of
      // its movement: they read as several times further away than they are.
      const farRoot = mk(new B.TransformNode('farRoot', scene)), PAR = 0.72, decks = [];
      const follow = scene.onBeforeRenderObservable.add(() => {
        const c = scene.activeCamera; if (!c) return;
        farRoot.position.set((c.position.x - cx) * PAR, 0, (c.position.z - cz) * PAR);
        for (const d of decks) { d.position.x = c.position.x; d.position.z = c.position.z; }
      });
      farRoot.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(follow));
      const hz = G.hex('#666a96'), ink = G.hex('#1d1b2e');
      const tint = (k) => B.Color3.Lerp(ink, hz, k); // k: 0 near and dark, 1 lost in the haze
      const fp = (kind, x, y, z, w, h, d, c, yaw = 0, pitch = 0, roll = 0) => {
        const g = far[kind] || (far[kind] = { matrices: [], colors: [] });
        g.matrices.push(...B.Matrix.Compose(new V(w, h, d), B.Quaternion.RotationYawPitchRoll(yaw, pitch, roll), new V(x, y, z)).m);
        g.colors.push(c.r, c.g, c.b, 1);
      };
      const glow = (x, y, z, w, h, d, yaw = 0) => fp('glow', x, y, z, w, h, d, B.Color3.White(), yaw);
      if (vistaStyle === 'cathedral') {
        // a cathedral the size of a mountain behind the boss arena, its windows still lit
        const build1 = (x, z, s, k, yaw) => {
          const c = tint(k), cd = tint(k * 0.8), U = (u, v) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)];
          const at = (u, y, v, w, h, d, col) => { const [px, pz] = U(u, v); fp('block', px, y, pz, w, h, d, col, yaw); };
          const sp = (u, y, v, w, h, col) => { const [px, pz] = U(u, v); fp('spire', px, y, pz, w, h, w, col, yaw + Math.PI / 4); };
          const win = (u, y, v, w, h) => { const [px, pz] = U(u, v); glow(px, y, pz, w, h, 0.4 * s, yaw); };
          at(0, -30 * s, 0, 64 * s, 150 * s, 150 * s, c);                 // nave and the rock it stands on
          at(0, 52 * s, 0, 52 * s, 16 * s, 140 * s, cd);                   // roof ridge
          for (const side of [-1, 1]) {
            at(side * 44 * s, 0, -60 * s, 26 * s, 180 * s, 26 * s, c);      // west towers
            sp(side * 44 * s, 118 * s, -60 * s, 30 * s, 56 * s, cd);
            for (let j = 0; j < 7; j++) {
              at(side * 42 * s, 18 * s, (-36 + j * 16) * s, 5 * s, 70 * s, 8 * s, cd); // buttress piers
              const [bx, bz] = U(side * 37 * s, (-36 + j * 16) * s); fp('block', bx, 46 * s, bz, 4 * s, 24 * s, 3 * s, cd, yaw, 0, side * 0.7); // flying arms
              win(side * 32.4 * s, 30 * s, (-28 + j * 16) * s, 0.4 * s, 22 * s);
            }
            for (let r = 0; r < 4; r++) win(side * 44 * s, (30 + r * 18) * s, -73.2 * s, 3 * s, 9 * s);
          }
          sp(0, 120 * s, 10 * s, 26 * s, 110 * s, cd);                     // crossing spire
          win(0, 52 * s, -75.2 * s, 14 * s, 14 * s);                         // rose window
          for (const u of [-7, 0, 7]) win(u * s, 26 * s, -75.2 * s, 3.4 * s, 26 * s);
        };
        // one on every side, so a cathedral always stands on the horizon whichever way the camera looks
        const R0 = Math.max(Wd, Hd) * 0.5 + 120;
        build1(cx, cz + R0 + 40, 1.15, 0.4, 0);
        build1(cx - R0 - 30, cz, 0.95, 0.5, -Math.PI / 2);
        build1(cx + R0 + 30, cz, 0.95, 0.5, Math.PI / 2);
        build1(cx, cz - R0 - 40, 1.05, 0.45, Math.PI);
      } else if (vistaStyle === 'clouds') {
        // a sea of cloud far below the islands, and broken islands drifting in it
        const deck = mk(MB.CreateGround('cloudDeck', { width: 860, height: 860, subdivisions: 1 }, scene));
        const dm = mk(new B.StandardMaterial('cloudDeckM', scene));
        const nt = G.tex.get(scene, 'noise', 256).clone(); nt.uScale = nt.vScale = 26;
        dm.disableLighting = true; dm.emissiveColor = G.hex('#8a87b8'); dm.diffuseColor = B.Color3.Black(); dm.specularColor = B.Color3.Black();
        dm.opacityTexture = nt; dm.alpha = 0.92; dm.fogEnabled = false; dm.backFaceCulling = false;
        deck.material = dm; deck.position.set(cx, -16, cz); deck.isPickable = false;
        const deck2 = mk(deck.clone('cloudDeck2')); deck2.position.y = -26; deck2.material = mk(dm.clone('cloudDeck2M')); deck2.material.emissiveColor = G.hex('#5d5b8a');
        decks.push(deck, deck2);
        nt.uScale = nt.vScale = 12;
        // cloud tops rolling in at the horizon all around
        const puff = mk(new B.StandardMaterial('cloudPuffM', scene));
        puff.disableLighting = true; puff.emissiveColor = G.hex('#9592c2'); puff.diffuseColor = B.Color3.Black(); puff.specularColor = B.Color3.Black(); puff.fogEnabled = false; puff.alpha = 0.9;
        const puffs = [];
        for (let i = 0; i < 90; i++) {
          const a = i / 90 * Math.PI * 2 + rng() * 0.05, r = Math.max(Wd, Hd) * 0.5 + rng.range(60, 170), w = rng.range(30, 70);
          const m = B.Matrix.Compose(new V(w, w * rng.range(0.22, 0.4), w * 0.8), B.Quaternion.RotationYawPitchRoll(a, 0, 0), new V(cx + Math.sin(a) * r, rng.range(-14, -5), cz + Math.cos(a) * r));
          puffs.push(...m.m);
        }
        const pm = mk(MB.CreateSphere('cloudPuff', { diameter: 1, segments: 8 }, scene));
        pm.material = puff; pm.isPickable = false; pm.parent = farRoot; pm.thinInstanceSetBuffer('matrix', new Float32Array(puffs), 16, true); pm.thinInstanceRefreshBoundingInfo(); pm.alwaysSelectAsActiveMesh = true;
        for (let i = 0; i < 26; i++) {
          const a = rng() * Math.PI * 2, r = rng.range(Math.max(Wd, Hd) * 0.62, Math.max(Wd, Hd) * 1.25), s = rng.range(10, 34);
          const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, y = rng.range(-6, 34), k = G.clamp(0.45 + (r - 200) / 500, 0.5, 0.85);
          fp('spire', x, y - s * 1.2, z, s * 1.7, s * 2.4, s * 1.7, tint(k), rng() * 6, Math.PI);  // rocky underside
          fp('block', x, y - s * 0.05, z, s * 1.25, s * 0.5, s * 1.25, tint(k * 0.92), rng() * 6, 0, 0.0);
          for (let t = 0; t < 3; t++) if (rng() < 0.75) {
            const h = rng.range(0.5, 1.6) * s, ox = rng.range(-0.5, 0.5) * s, oz = rng.range(-0.5, 0.5) * s;
            fp('block', x + ox, y + h / 2, z + oz, s * 0.18, h, s * 0.18, tint(k * 0.85));
            fp('spire', x + ox, y + h + s * 0.2, z + oz, s * 0.26, s * 0.4, s * 0.26, tint(k * 0.8), Math.PI / 4);
            if (rng() < 0.5) glow(x + ox, y + h * 0.7, z + oz, s * 0.05, s * 0.12, s * 0.2);
          }
        }
      } else if (vistaStyle === 'ranges') {
        // Three ridgelines of mountains around the graveyard, each a single mesh with a jagged, noisy crest that is
        // lit by the moon along the top and sinks into the horizon haze at the foot; in front of them, broken arcs of
        // castle wall with crenellations and round towers whose windows are still lit. Heights keep most of the sky.
        const h1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
        const vnoise = (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return h1(i) * (1 - u) + h1(i + 1) * u; };
        const ridge = (t, seed) => { // ridged multi-octave noise: sharp crests, soft valleys
          let v = 0, amp = 0.55, fr = 1;
          for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(vnoise(t * fr + seed * 13.7) * 2 - 1); v += n * n * amp; amp *= 0.5; fr *= 2.1; }
          return v;
        };
        const ringMesh = (name, rx, rz, yBase, hMin, hMax, freq, seed, cTop, cBody, cFoot) => {
          const N = 420, pos = [], col = [], ind = [];
          for (let i = 0; i <= N; i++) {
            const a = i / N * Math.PI * 2, t = i / N * freq;
            const crest = hMin + (hMax - hMin) * G.clamp(ridge(t, seed) / 0.95, 0, 1);
            const x = cx + Math.sin(a) * rx, z = cz + Math.cos(a) * rz;
            // crest, shoulder (a little lower, darker), foot (lost in the haze)
            pos.push(x, crest, z, x, crest * 0.62 + yBase * 0.38, z, x, yBase, z);
            col.push(cTop.r, cTop.g, cTop.b, 1, cBody.r, cBody.g, cBody.b, 1, cFoot.r, cFoot.g, cFoot.b, 1);
            if (i < N) { const k = i * 3; ind.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
          }
          const m = mk(new B.Mesh(name, scene));
          const vd = new B.VertexData(); vd.positions = pos; vd.colors = col; vd.indices = ind; vd.applyToMesh(m, false);
          m.material = farVC; m.isPickable = false; m.parent = farRoot; m.alwaysSelectAsActiveMesh = true;
          return m;
        };
        const farVC = mk(new B.StandardMaterial('farRidgeM', scene));
        farVC.disableLighting = true; farVC.emissiveColor = B.Color3.White(); farVC.diffuseColor = B.Color3.Black(); farVC.specularColor = B.Color3.Black();
        farVC.fogEnabled = false; farVC.backFaceCulling = false;
        const moonRim = G.hex('#b4b9e6'), haze = G.hex('#7a7eac'); // brighter haze: the horizon keeps the old sky's soft glow
        // far, mid and near ridges: each nearer one darker, with a fainter moonlit crest
        ringMesh('ridgeFar', 392, 328, -70, 52, 108, 9, 1, B.Color3.Lerp(tint(0.86), moonRim, 0.6), tint(0.82), haze);
        ringMesh('ridgeMid', 345, 282, -70, 34, 80, 13, 2, B.Color3.Lerp(tint(0.72), moonRim, 0.5), tint(0.68), haze);
        ringMesh('ridgeNear', 300, 236, -70, 16, 50, 17, 3, B.Color3.Lerp(tint(0.58), moonRim, 0.4), tint(0.55), B.Color3.Lerp(tint(0.55), haze, 0.7));
        // haze bands between the layers: opaque at the foot, clear above, so each ridge sits in air
        const fadeTex = new B.DynamicTexture('ridgeHaze', { width: 4, height: 128 }, scene, false);
        { const g2 = fadeTex.getContext(), grd = g2.createLinearGradient(0, 0, 0, 128);
          grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0.95)');
          g2.fillStyle = grd; g2.fillRect(0, 0, 4, 128); fadeTex.update(); fadeTex.hasAlpha = true; }
        mk(fadeTex);
        const hazeM = mk(new B.StandardMaterial('ridgeHazeM', scene));
        hazeM.disableLighting = true; hazeM.emissiveColor = haze; hazeM.diffuseColor = B.Color3.Black(); hazeM.specularColor = B.Color3.Black();
        hazeM.opacityTexture = fadeTex; hazeM.fogEnabled = false; hazeM.backFaceCulling = false; hazeM.disableDepthWrite = true;
        for (const [rx, rz, top] of [[262 + 18, 182 + 18, 8], [318, 255, 18], [368, 302, 36]]) {
          const c = mk(MB.CreateCylinder('ridgeHazeBand', { diameter: 2, height: 1, tessellation: 64, cap: B.Mesh.NO_CAP }, scene));
          c.scaling.set(rx, top + 70, rz); c.position.set(cx, (top - 70) / 2, cz); c.material = hazeM; c.isPickable = false; c.parent = farRoot; c.alwaysSelectAsActiveMesh = true;
        }
        // the castle walls: broken arcs on an ellipse outside the islands, crenellated, with round towers
        const wrx = 262, wrz = 182, wallC = tint(0.5), capC = tint(0.6), roofC = tint(0.42);
        const onRing = (a, k = 1) => [cx + Math.sin(a) * wrx * k, cz + Math.cos(a) * wrz * k];
        const towerAt = (a, hTop, rad) => {
          const [x, z] = onRing(a);
          fp('drum', x, (hTop - 45) / 2, z, rad * 2, hTop + 45, rad * 2, wallC);
          fp('drum', x, hTop + 0.8, z, rad * 2.3, 1.6, rad * 2.3, capC);
          for (let m = 0; m < 10; m++) { const b = m / 10 * Math.PI * 2; fp('block', x + Math.sin(b) * rad * 1.08, hTop + 2.4, z + Math.cos(b) * rad * 1.08, 1.4, 1.8, 1.4, capC, b); }
          fp('cone', x, hTop + 2 + rad * 1.1, z, rad * 2.2, rad * 2.6, rad * 2.2, roofC);
          fp('block', x, hTop + 2 + rad * 2.6, z, 0.25, 4, 0.25, roofC);
          const toC = Math.atan2(cx - x, cz - z);
          for (const [y, off] of [[hTop * 0.42, -0.35], [hTop * 0.42, 0.35], [hTop * 0.7, 0], [hTop * 0.18, 0]]) {
            if (rng() < 0.25) continue;
            glow(x + Math.sin(toC + off) * rad * 1.01, y, z + Math.cos(toC + off) * rad * 1.01, 0.9, 2.6, 0.5, toC + off);
          }
        };
        for (const [a0, a1] of [[0.25, 1.15], [1.55, 2.5], [2.85, 3.65], [4.05, 5.0], [5.35, 6.0]]) {
          const n = Math.ceil((a1 - a0) * Math.max(wrx, wrz) / 11);
          const hWall = rng.range(2.5, 5);
          for (let i = 0; i < n; i++) {
            const u = a0 + (a1 - a0) * (i + 0.5) / n, [x, z] = onRing(u), [xa, za] = onRing(a0 + (a1 - a0) * i / n), [xb, zb] = onRing(a0 + (a1 - a0) * (i + 1) / n);
            const len = Math.hypot(xb - xa, zb - za), yaw = Math.atan2(xb - xa, zb - za);
            const top = hWall + Math.sin(u * 7) * 1.5;
            fp('block', x, (top - 45) / 2, z, 4, top + 45, len + 0.3, wallC, yaw);
            fp('block', x, top + 0.3, z, 4.8, 0.6, len + 0.3, capC, yaw);
            for (let m = 0; m < Math.floor(len / 2.4); m++) {
              const t = (m + 0.5) / Math.floor(len / 2.4) - 0.5;
              fp('block', x + Math.sin(yaw) * t * len, top + 1.3, z + Math.cos(yaw) * t * len, 4.6, 1.6, 1.2, capC, yaw);
            }
          }
          towerAt(a0, hWall + rng.range(7, 11), rng.range(4, 5.5));
          towerAt(a1, hWall + rng.range(7, 11), rng.range(4, 5.5));
          if (a1 - a0 > 0.8) towerAt((a0 + a1) / 2, hWall + rng.range(11, 16), rng.range(5, 6.5));
        }
      }
      const farStone = mk(new B.StandardMaterial('farStone', scene));
      farStone.disableLighting = true; farStone.emissiveColor = B.Color3.White(); farStone.diffuseColor = B.Color3.Black(); farStone.specularColor = B.Color3.Black(); farStone.fogEnabled = false;
      const farGlow = mk(new B.StandardMaterial('farGlow', scene));
      farGlow.disableLighting = true; farGlow.emissiveColor = G.hex('#ffb35a'); farGlow.fogEnabled = false;
      for (const [kind, batch] of Object.entries(far)) {
        const mesh = mk(kind === 'spire' ? MB.CreateCylinder('farSpire', { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 4 }, scene)
          : kind === 'peak' ? MB.CreateCylinder('farPeak', { diameterTop: 0.08, diameterBottom: 1, height: 1, tessellation: 6 }, scene)
          : kind === 'drum' ? MB.CreateCylinder('farDrum', { diameter: 1, height: 1, tessellation: 14 }, scene)
          : kind === 'cone' ? MB.CreateCylinder('farCone', { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 14 }, scene)
          : MB.CreateBox('far_' + kind, { size: 1 }, scene));
        mesh.isPickable = false; mesh.material = kind === 'glow' ? farGlow : farStone; mesh.parent = farRoot;
        mesh.thinInstanceSetBuffer('matrix', new Float32Array(batch.matrices), 16, true);
        if (kind !== 'glow') mesh.thinInstanceSetBuffer('color', new Float32Array(batch.colors), 4, true);
        mesh.thinInstanceRefreshBoundingInfo(); mesh.alwaysSelectAsActiveMesh = true;
      }
    }

    for (const [kind,batch] of Object.entries(groups)) {
      const mesh = mk(kind==='glass' ? lancetMesh(scene) : kind==='spire' ? MB.CreateCylinder('spire',{diameterTop:0,diameterBottom:1,height:1,tessellation:4},scene)
        : MB.CreateBox('abbey_'+kind,{size:1},scene));
      mesh.isPickable = false;
      mesh.material = kind==='light' ? light : kind==='glass' ? glass : masonry;
      mesh.thinInstanceSetBuffer('matrix',new Float32Array(batch.matrices),16,true);
      mesh.thinInstanceSetBuffer('color',new Float32Array(batch.colors),4,true);
      mesh.thinInstanceRefreshBoundingInfo();
    }
  }
})();
