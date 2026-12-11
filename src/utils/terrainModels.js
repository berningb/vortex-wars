// Model coordinates are x across, y toward the viewer, z up. All dimensions
// are in hex radii. Each band connects two rings of a triangulated mesh.
export function terrainMesh(kind, variant) {
  let seed = variant + 83;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  const faces = [];
  const angle = variant * 1.37 + .38;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function point(x,y,z) {
    return [x*cos-y*sin,x*sin+y*cos,z];
  }
  function band(a,b,color) {
    a.forEach((v,i) => {
      const j = (i+1)%a.length;
      faces.push([v,a[j],b[i],color],[a[j],b[j],b[i],color]);
    });
  }
  function column(x,y,n,levels,rough=0) {
    const angles = Array.from({length:n},(_,i)=>i*Math.PI*2/n);
    const ridges = angles.map(()=>1+rough*(random()-.5));
    let last;
    for (const [z,r,color,dx=0,dy=0] of levels) {
      const ring = angles.map((a,i)=>point(x+dx+r*ridges[i]*Math.cos(a),
        y+dy+r*ridges[i]*Math.sin(a),z+r*rough*(random()-.5)*.35));
      if (last) band(last,ring,color);
      last = ring;
    }
  }
  function block(x,y,w,d,z,h,color,roof) {
    const ring = (level,width) => [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
      point(x+a*width/2,y+b*d/2,level));
    const top = ring(z+h,w);
    band(ring(z,w),top,color);
    band(top,ring(z+h+(roof ? w*.52 : 0),0),roof || color);
  }
  if (kind === 'plains') {
    for (let i=0;i<5;i++) {
      const x = random()-.5, y = (random()-.5)*.58, r = .11+random()*.22;
      const grass = variant%2 === 0;
      column(x,y,8,[[0,r],[r*.52,r*.66,grass?0x818331:0xb69861],
        [r*.71,0,grass?0xb9b04c:0xe2ca8b]],.26);
    }
  } else if (kind === 'forest') {
    for (let i=0;i<7;i++) {
      const a = i*2.4, r = Math.sqrt(i)*.235;
      const x = Math.cos(a)*r,y = Math.sin(a)*r,h = i ? .55+random()*.54 : 1.32;
      column(x,y,6,[[0,.052],[h*.48,.038,0x854736]]);
      const green = [0x215841,0x336134,0x183e32][i%3];
      for (let j=0;j<4;j++) {
        const z = h*(.14+j*.18), radius = h*(.26-j*.039);
        column(x,y,9,[[z,radius*.55],[z+.035,radius,0x0b3938],
          [z+h*.36,0,j===3 ? 0x66954d : green]],.38);
      }
    }
  } else if (kind==='hills' || kind==='badlands') {
    for (let i=0;i<6;i++) {
      const a=i*2.4,r=i ? .49 : 0,h=i ? .32+random()*.51 : 1.12+random()*.22;
      const snow = kind==='hills';
      column(r*Math.cos(a),r*Math.sin(a),11,[[0,.47*h],[.38*h,.35*h,snow?0x58554b:0x9a4f39],
        [.76*h,.165*h,snow?0x9e998b:0xd87843,.08],
        [h,0,snow?0xe9fbff:0xffbc6a,.12,-.06]],.66);
    }
  } else if (kind==='farmland' || kind==='fields') {
    block(0,0,1.23,.94,0,.06,0x754621);
    for (let i=0;i<10;i++) {
      const x = i*.12-.54;
      const field = kind === 'fields';
      block(x,field ? 0 : .14,.092,field ? .86 : .59,.06,.04+random()*.04,
        (i+variant)%3 ? 0xcca851 : 0x919346);
    }
    if (kind==='fields') return faces;
    block(-.22,-.27,.55,.4,.06,.32,0xffcf8c,0xb53d26);
    block(-.22,-.064,.15,.024,.06,.21,0x442334);
    block(-.39,-.33,.09,.1,.36,.25,0xa07859);
  } else if (kind==='marsh') {
    column(0,0,14,[[0,.65],[.04,.58,0x60a88e],[.055,0,0x377575]],.36);
    for(let i=0;i<28;i++){
      const a=random()*5.2,x=Math.cos(a)*.52,y=Math.sin(a)*.52;
      column(x,y,5,[[0,.055],[.22+random()*.36,0,i%3?0x8bb443:0xe9af4f,x*.16,y*.16]]);
    }
  }
  return faces;
}

const cache = new Map();
const resolution = 256;

// Depth-test the tiny models once per camera and variation. This keeps the
// board interactive even on systems without WebGL.
export function terrainRender(kind,variant,iso) {
  const key = [kind,variant,iso].join('/');
  if(cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  const n = resolution;
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  if(!ctx) return null;
  const pixels = ctx.createImageData(n,n);
  const depth = new Float32Array(n*n).fill(-Infinity);
  const pitch = iso ? .55 : .91, up = Math.sqrt(1-pitch*pitch);
  const project = ([x,y,z]) => [n*(.5+x/3),n*(.55+(pitch*y-up*z)/3),up*y+pitch*z];
  const diff = (a,b) => a.map((v,i)=>v-b[i]);
  for (const [a,b,c,color] of terrainMesh(kind,variant)) {
    const p = project(a),q = project(b),r = project(c);
    const [u,v,w]=diff(q,p),[s,t,h]=diff(r,p);
    const det = u*t-v*s;
    if(det<.001) continue;
    const [ax,ay,az]=diff(b,a),[bx,by,bz]=diff(c,a);
    const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
    const sun = Math.max(0,(-.62*x-.18*y+.76*z)/Math.hypot(x,y,z));
    const light = .47 + .62*sun;
    const rgb = [(color>>16)*light+sun*22,((color>>8)&255)*light+sun*12,(color&255)*light+14];
    const right=Math.min(n-1,Math.max(p[0],q[0],r[0]));
    const bottom=Math.min(n-1,Math.max(p[1],q[1],r[1]));
    for(let j=Math.max(0,Math.ceil(Math.min(p[1],q[1],r[1])));j<=bottom;j++){
      for(let i=Math.max(0,Math.ceil(Math.min(p[0],q[0],r[0])));i<=right;i++){
        const f=((i-p[0])*t-(j-p[1])*s)/det,g=((j-p[1])*u-(i-p[0])*v)/det;
        if(f<0 || g<0 || f+g>1) continue;
        const d=p[2]+w*f+h*g,k=j*n+i;
        if(d<=depth[k]) continue;
        depth[k]=d;
        const grain = ((Math.imul(i, 13171) ^ Math.imul(j, 7169)) & 7) - 3;
        const grey = (rgb[0]+rgb[1]+rgb[2])/3;
        for (let channel=0;channel<3;channel++) {
          pixels.data[k*4+channel] = rgb[channel]*.68 + grey*.32 + grain;
        }
        pixels.data[k*4+3]=255;
      }
    }
  }
  ctx.putImageData(pixels,0,0);
  const url=canvas.toDataURL();
  cache.set(key,url);
  return url;
}
