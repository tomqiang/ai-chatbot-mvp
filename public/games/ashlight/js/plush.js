// Small sewn details in joint-local space. Bake each rigid group into one
// vertex-coloured mesh so a row of stitches doesn't cost a row of draw calls.
(function () {
  const G=window.G, B=BABYLON, V=B.Vector3, M=B.MeshBuilder;
  G.plush={face, ribbon, satchel, shade};

  function craft(parent,parts,name) {
    const scene=parent.getScene(), pieces=[];
    function add(m,c,x=0,y=0,z=0) {
      m.position.set(x,y,z);
      const col=G.hex(c), data=new Float32Array(m.getTotalVertices()*4);
      for(let i=0;i<data.length;i+=4) {
        data[i]=col.r; data[i+1]=col.g; data[i+2]=col.b; data[i+3]=1;
      }
      m.setVerticesData(B.VertexBuffer.ColorKind,data);
      pieces.push(m);
      return m;
    }
    function oval(c,x,y,z,w,h,d,angle=0) {
      const m=add(M.CreateSphere('bead',{diameterX:w,diameterY:h,diameterZ:d,segments:7},scene),c,x,y,z);
      m.rotation.z=angle;
      return m;
    }
    function line(c,r,points) {
      const path=points.map(a=>new V(...a));
      add(M.CreateTube('thread',{path,radius:r,tessellation:6,cap:B.Mesh.CAP_ALL},scene),c);
    }
    function stitch(c,r,path,n) {
      for(let i=0;i<n;i++) line(c,r,[path((i+.18)/n),path((i+.8)/n)]);
    }
    function finish() {
      const mesh=B.Mesh.MergeMeshes(pieces,true,true);
      mesh.name=name; mesh.parent=parent; mesh.isPickable=false;
      mesh.material=G.stdMat(scene,'p_sewn',{diffuse:G.hex('#716055'),emissive:G.hex('#a4a6a9'),specular:G.hex('#231b13')});
      parts.push(mesh);
      return mesh;
    }
    return {add,oval,line,stitch,finish};
  }

  // Occlusion beneath the chin, independent of the world shadow quality.
  function shade(torso) {
    const p=torso.getVerticesData('position'), c=[];
    for(let i=0;i<p.length;i+=3) {
      const d=G.clamp((p[i+1]+.04)/.36,0,1);
      c.push(1-.21*d*d,1-.31*d*d,1-.34*d*d,1);
    }
    torso.setVerticesData('color',c);
  }

  function face(head,parts,eye,side,yier) {
    const sc=head.getScene(), shine=G.stdMat(sc,'p_eyeLight',{noLight:true,emissive:G.hex('#fff8de')});
    // Highlights live under the blink transform, even during a head tilt.
    const dot=M.CreateSphere('catchlight',{diameter:yier ? 0.023:.029,segments:6},sc);
    dot.parent=eye; dot.material=shine; dot.isPickable=false;
    dot.position.set(.018,.022,.059); dot.scaling.z=1.75; parts.push(dot);
    // The patch hugs the head instead of floating off the cheek in profile.
    const x0=side*(yier ? 0.386:.476), y0=yier?-.206:-.258, r=yier ? 0.118:.143;
    const pos=[],normals=[],indices=[],colors=[],uvs=[];
    const N=32;
    for(let j=0;j<=5;j++) for(let i=0;i<N;i++) {
      const a=i*2*Math.PI/N, k=j/5;
      const x=x0+r*k*Math.cos(a), y=y0+r*.96*k*Math.sin(a);
      const s=head.surf(x,y);
      const h=.0035+.011*(1-k*k);
      pos.push(x+s.nx*h,y+s.ny*h,s.z+s.nz*h);
      normals.push(s.nx,s.ny,s.nz);
      const edge=k*k*.095;
      colors.push(1,1-edge,1-edge*1.4,1); uvs.push(i/N,k);
      if(j>0) {
        const b=j*N+i, c=j*N+(i+1)%N;
        indices.push(b-N,c,b,c-N,c,b-N);
      }
    }
    const patch=new B.Mesh(yier?'ycheek':'pcheek',sc), data=new B.VertexData();
    Object.assign(data,{positions:pos,normals,indices,uvs,colors}); data.applyToMesh(patch);
    patch.parent=head; patch.isPickable=false;
    const tint=G.hex(yier?'#ffa4ae':'#ffcf82');
    patch.material=G.stdMat(sc,yier?'y_cheek':'p_cheek',{diffuse:tint.scale(.26),emissive:tint.scale(.91),backFace:false});
    parts.push(patch);
    const detail=craft(head,parts,'cheekThread');
    for(const dx of [-.025,.018]) {
      const x=x0+dx,y=y0+.005,s=head.surf(x,y);
      const dash=detail.oval(yier?'#eb7986':'#efa64f',x+s.nx*.018,y+s.ny*.018,s.z+s.nz*.018,.016,.051,.009,-.38);
      dash.rotation.y=Math.atan2(s.nx,s.nz);
      dash.rotation.x=-Math.asin(s.ny);
    }
    detail.finish();
  }

  function ribbon(parent,parts,ear) {
    const sc=parent.getScene(), group=craft(parent,parts,ear?'yRibbon':'yBowTie');
    const base=ear?'#e54f5f':'#543038', edge=ear?'#ff9a94':'#90544c', fold=ear?'#a62948':'#321e2a';
    for(const s of [-1,1]) {
      const wing=group.add(G.blob(sc,'loop',.213,.207,.112,2.65,2.65,10),base,.103*s,0,0);
      // Pinch each loop at the knot and give the velvet two soft folds.
      const p=wing.getVerticesData('position');
      for(let i=0;i<p.length;i+=3) {
        const u=G.clamp(.5+s*p[i]/.213,0,1);
        p[i+1]*=.28+.78*u;
        p[i+2]+=.014*Math.cos(p[i+1]*64)*(1-u);
      }
      const n=[];
      B.VertexData.ComputeNormals(p,wing.getIndices(),n);
      wing.updateVerticesData('position',p); wing.updateVerticesData('normal',n);
      wing.rotation.z=.14*s;
      group.oval(fold,.102*s,.003,.054,.125,.025,.018,.06*s);
      group.oval(edge,.145*s,.064,.043,.083,.014,.016,.45*s);
      if(ear) {
        group.oval(fold,.068*s,-.088,-.01,.082,.178,.053,.54*s);
        group.oval(base,.066*s,-.085,.006,.07,.17,.05,.54*s);
      }
    }
    group.oval(fold,0,0,.053,.117,.139,.068);
    group.oval(ear?'#ff756d':'#77464a',0,.006,.069,.097,.12,.055);
    group.oval('#c48040',0,-.012,.105,.077,.077,.034);
    group.oval('#ffda7d',0,-.008,.12,.057,.057,.024);
    group.oval('#fff7d6',.008,.005,.131,.018,.018,.011);
    const mesh=group.finish();
    if(ear) {
      mesh.position.set(-.342,.39,.246);
      mesh.rotation.set(-.36,-.33,.34); mesh.scaling.setAll(.96);
    } else {
      mesh.position.set(0,.596,.351);
      mesh.scaling.setAll(.91);
    }
    return mesh;
  }

  function satchel(parent,torso,parts) {
    const sc=parent.getScene(), strap=craft(parent,parts,'pStrap');
    const leather='#603d34', lining='#a96942', thread='#ffe2a4', teal='#489ba0';
    for(const side of [-1,1]) {
      const point=(t,dy=0,lift=0)=>{
        const x=.716*t-.35,y=.691-.338*t+dy;
        const z=torso.surf(x,y-torso.position.y).z;
        return [x,y,side*(z+.009+lift)];
      };
      const curve=Array.from({length:23},(_,i)=>point(i/22));
      strap.line(leather,.044,curve);
      strap.line(teal,.034,curve.map(([x,y,z])=>[x,y,z+side*.016]));
      strap.stitch(thread,.0045,t=>point(t,.004,.051),14);
    }
    strap.finish();
    const group=craft(parent,parts,'pSatchel');
    const pouch=(col,w,h,d,y,z)=>group.add(G.blob(sc,'pouch',w,h,d,3.4,3.8,12),col,0,y,z);
    pouch(leather,.337,.267,.143,0,0);
    pouch('#62b3b7',.313,.24,.156,0,.007);
    pouch('#2d6976',.33,.158,.078,.046,.063);
    pouch('#97dadd',.326,.151,.071,.058,.079);
    group.stitch(thread,.0047,t=>[.27*(t-.5),.006+.028*Math.pow(2*t-1,4),.111],10);
    group.oval(lining,0,-.018,.117,.081,.115,.023);
    group.oval('#ffda7d',0,-.013,.134,.057,.058,.023);
    for(const s of [-1,1]) group.oval('#ffda7d',s*.132,.083,.107,.027,.027,.025);
    const bag=group.finish();
    bag.position.set(.334,.327,.258); bag.rotation.set(-.08,.55,-.17);
    return bag;
  }
})();
