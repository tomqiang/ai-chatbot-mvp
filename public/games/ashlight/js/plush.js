// Small sewn details in joint-local space. Bake each rigid group into one
// vertex-coloured mesh so a row of stitches doesn't cost a row of draw calls.
(function () {
  const G=window.G, B=BABYLON, V=B.Vector3, M=B.MeshBuilder;
  G.plush={face, ribbon, satchel, yellowBag, shade};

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
    const dot=M.CreateSphere('catchlight',{diameter:yier ? .019:.024,segments:12},sc);
    dot.parent=eye; dot.material=shine; dot.isPickable=false;
    if (yier) dot.position.set(.013,.017,.043);
    else dot.position.set(.017,.02,.057);
    dot.scaling.z=1.75; parts.push(dot);
    // The patch hugs the head instead of floating off the cheek in profile.
    const x0=side*(yier ? .37:.481), y0=yier ? -.219:-.278, r=yier ? .106:.135;
    const pos=[],normals=[],indices=[],colors=[],uvs=[];
    const N=32;
    for(let j=0;j<=5;j++) for(let i=0;i<N;i++) {
      const a=i*2*Math.PI/N, k=j/5;
      const x=x0+r*k*Math.cos(a), y=y0+r*(yier ? 1.045:.96)*k*Math.sin(a);
      const s=head.surf(x,y);
      const h=.0035+.011*(1-k*k);
      pos.push(x+s.nx*h,y+s.ny*h,s.z+s.nz*h);
      normals.push(s.nx,s.ny,s.nz);
      const edge=k*k*.074;
      colors.push(1,1-edge,1-edge*1.4,1); uvs.push(i/N,k);
      if(j>0) {
        const b=j*N+i, c=j*N+(i+1)%N;
        indices.push(b-N,c,b,c-N,c,b-N);
      }
    }
    const patch=new B.Mesh(yier?'ycheek':'pcheek',sc), data=new B.VertexData();
    Object.assign(data,{positions:pos,normals,indices,uvs,colors}); data.applyToMesh(patch);
    patch.parent=head; patch.isPickable=false;
    const tint=G.hex(yier?'#ffb3b2':'#ffcb87');
    patch.material=G.stdMat(sc,yier?'y_cheek':'p_cheek',{diffuse:tint.scale(.26),emissive:tint.scale(.91),backFace:false});
    parts.push(patch);

    const detail=craft(head,parts,'cheekThread');
    for(const dx of [-.025,.018]) {
      const x=x0+dx,y=y0+.005,s=head.surf(x,y);
      const dash=detail.oval(yier?'#ee898a':'#efa657',x+s.nx*.018,y+s.ny*.018,s.z+s.nz*.018,.013,yier?.037:.044,.009,-.38);
      dash.rotation.y=Math.atan2(s.nx,s.nz);
      dash.rotation.x=-Math.asin(s.ny);
    }
    detail.finish();
  }

  function ribbon(parent,parts) {
    const sc=parent.getScene(), group=craft(parent,parts,'yBowTie');
    const base='#492a27', edge='#83514a', fold='#301b21';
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
    }
    group.oval(fold,0,0,.053,.117,.139,.068);
    group.oval('#5b3630',0,.006,.069,.097,.12,.055);
    const mesh=group.finish();
    mesh.position.set(0,.71,.313);
    mesh.rotation.x=-.26;
    mesh.scaling.setAll(.76);
    return mesh;
  }

  // Yier wears the yellow satchel on the opposite hip to Bubu. The cord
  // follows the actual torso on both sides. Only the pouch swings.
  function yellowBag(parent,torso,parts,dimensions) {
    const sc=parent.getScene(), strap=craft(parent,parts,'yStrap');
    const piping='#945323', honey='#ffba30', butter='#ffe26c', thread='#fff5c0';
    const point=(t,side,lift)=>{
      const x=.284-.61*t, y=.781-.423*t-.044*Math.sin(t*Math.PI);
      const s=torso.surf(x,y-torso.position.y);
      return [x+s.nx*lift,y+s.ny*lift,side*(s.z+s.nz*lift)];
    };
    // Round the shoulder and hip at the same depth as the front and back
    // seams. Sample the superellipsoid directly, including its rounded base.
    const turn=(hip,lift)=>{
      const [x,y]=point(hip ? 1 : 0,1,0);
      const rx=dimensions.w/2, ry=dimensions.h/2, rz=dimensions.d/2;
      const e=hip ? dimensions.bottom : dimensions.top;
      const span=(1-Math.abs(hip ? (y-torso.position.y)/ry : x/rx)**e)**(1/e);
      const ratio=Math.abs(hip ? x/rx : (y-torso.position.y)/ry)/span;
      const limit=Math.acos(G.clamp(ratio,0,1)**(e/2));
      return Array.from({length:17},(_,i)=>{
        const a=limit*(1-i/8)*(hip ? 1 : -1);
        const w=span*Math.cos(a)**(2/e);
        const z=(span*rz+lift)*Math.sign(a)*Math.abs(Math.sin(a))**(2/e);
        return hip ? [-rx*w-lift,y,z] : [x,torso.position.y+ry*w+lift,z];
      });
    };
    const route=lift=>{
      const across=side=>Array.from({length:26},(_,i)=>point(side>0 ? (i+1)/27 : 1-(i+1)/27,side,lift));
      const path=[...turn(false,lift),...across(1),...turn(true,lift),...across(-1)];
      return [...path,path[0]];
    };
    strap.line(piping,.028,route(.004));
    strap.line(butter,.024,route(.014));
    for(const side of [1,-1]) strap.stitch(thread,.0032,t=>point(t,side,.038),17);
    // A tiny brass slider sits on the return side of the strap.
    strap.oval('#ac6426',-.43,.358,-.085,.046,.082,.062);
    strap.oval('#ffe18a',-.442,.36,-.085,.037,.068,.038);
    strap.finish();

    const bag=craft(parent,parts,'ySunBag');
    const leather=(color,w,h,d,y,z)=>bag.add(G.blob(sc,'pouch',w,h,d,3.8,3.15,12),color,0,y,z);
    leather(piping,.346,.274,.151,-.109,-.006);
    leather(honey,.335,.26,.156,-.108,.002);
    leather('#ffd752',.316,.245,.095,-.105,.042);
    // Domed flap with a curved hem, darker piping and a fine saddle stitch.
    const flap=leather(butter,.334,.148,.09,-.032,.065);
    const pos=flap.getVerticesData('position');
    for(let i=0;i<pos.length;i+=3){
      const x=pos[i]/.167;
      pos[i+1]+=.053*x*x*(.5-pos[i+1]/.148);
    }
    const normals=[];
    B.VertexData.ComputeNormals(pos,flap.getIndices(),normals);
    flap.updateVerticesData('position',pos);
    flap.updateVerticesData('normal',normals);
    const hem=(t,dy,z)=>{
      const u=t*2-1;
      return [.151*u,-.104+.046*u*u+dy,z-.013*u**4];
    };
    bag.line('#b76a22',.009,Array.from({length:21},(_,i)=>hem(i/20,0,.089)));
    bag.stitch(thread,.0042,t=>hem(t,.022,.105),13);
    for(const s of [-1,1]) {
      bag.oval('#a96627',.148*s,-.008,.048,.044,.054,.036);
      bag.oval('#ffec92',.148*s,-.003,.06,.03,.036,.024);
    }
    // A daisy clasp at the seam, legible as a single light spot at distance.
    bag.oval('#c88528',0,-.108,.104,.089,.089,.022);
    for(let j=0;j<5;j++) {
      const a=j*Math.PI*2/5;
      bag.oval('#fff6ce',-.022*Math.sin(a),-.105+.022*Math.cos(a),.116,.029,.043,.016,a);
    }
    bag.oval('#ffac25',0,-.105,.126,.037,.037,.024);
    const mesh=bag.finish();
    mesh.position.set(-.334,.417,.28);
    mesh.rotation.set(-.09,-.48,.14);
    return mesh;
  }

  function satchel(parent,torso,parts) {
    const sc=parent.getScene(), strap=craft(parent,parts,'pStrap');
    const leather='#603d34', lining='#a96942', thread='#ffe2a4', teal='#62b9ca';
    for(const side of [-1,1]) {
      const point=(t,dy=0,lift=0)=>{
        const x=.716*t-.35,y=.726-.362*t-.036*Math.sin(Math.PI*t)+dy;
        const z=torso.surf(x,y-torso.position.y).z;
        return [x,y,side*(z+.009+lift)];
      };
      const curve=Array.from({length:23},(_,i)=>point(i/22));
      strap.line(leather,.044,curve);
      strap.line(teal,.034,curve.map(([x,y,z])=>[x,y,z+side*.016]));
      strap.stitch(thread,.0045,t=>point(t,.004,.051),14);
    }
    // Wrap the strap over the shoulder and under the bag, including the rear view.
    for (const end of [0,1]) {
      const x=end ? .366 : -.35, y=end ? .364 : .726;
      const z=torso.surf(x,y-torso.position.y).z+.009;
      const turn=Array.from({length:17},(_,i)=>{
        const a=i*Math.PI/16;
        return [x+(end?.105:0)*Math.sin(a),y+(end?0:.036)*Math.sin(a),z*Math.cos(a)];
      });
      strap.line(leather,.043,turn);
      strap.line(teal,.032,turn.map(([x,y,z])=>[x+(end?.015:0),y+(end?0:.015),z]));
    }
    strap.finish();
    const group=craft(parent,parts,'pSatchel');
    const pouch=(col,w,h,d,y,z)=>group.add(G.blob(sc,'pouch',w,h,d,3.4,3.8,12),col,0,y,z);
    pouch(leather,.337,.267,.143,0,0);
    pouch('#66b9cd',.313,.24,.156,0,.007);
    pouch('#2d6976',.33,.158,.078,.046,.063);
    pouch('#91dcec',.326,.151,.071,.058,.079);
    group.stitch(thread,.0047,t=>[.27*(t-.5),.006+.028*Math.pow(2*t-1,4),.111],10);
    group.oval(lining,0,-.018,.117,.081,.115,.023);
    group.oval('#ffda7d',0,-.013,.134,.057,.058,.023);
    for(const s of [-1,1]) group.oval('#ffda7d',s*.132,.083,.107,.027,.027,.025);
    // Tiny enamel lantern-star charm attached to the swinging pouch.
    group.line('#875231',.006,[[-.122,.034,.112],[-.136,-.049,.117],[-.115,-.086,.128]]);
    for(let j=0;j<5;j++){
      const a=j*2*Math.PI/5;
      group.oval('#ffdf7e',-.115-.017*Math.sin(a),-.088+.017*Math.cos(a),.133,.022,.042,.014,a);
    }
    const bag=group.finish();
    bag.position.set(.334,.327,.258); bag.rotation.set(-.08,.55,-.17);
    return bag;
  }
})();
