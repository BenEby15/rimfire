// Rimfire renderer: looking straight down a round rock well. Builder B. All art is generated here.
// World space: the well axis is +z (toward the camera), the rim is z=0, depth d sits at z=-d.
// Contract angle a runs clockwise on screen, so world = (cos a, -sin a, -depth).
import * as THREE from 'three';

const DEPTH = 4, TAU = Math.PI * 2, CAM_H = 1.5;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let seed = 20061;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * rnd();

// ---------------------------------------------------------------- GLSL noise (tileable)
const NOISE = /* glsl */`
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p+19.19)); }
float vn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=hash(mod(i,per)), b=hash(mod(i+vec2(1,0),per)), c=hash(mod(i+vec2(0,1),per)), d=hash(mod(i+1.,per));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 uv, float per){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(uv*per,per); per*=2.; a*=.5; } return s/.97; }
float ridged(vec2 uv, float per){ float s=0., a=.55; for(int i=0;i<5;i++){ float n=1.-abs(vn(uv*per,per)*2.-1.); s+=a*n*n; per*=2.; a*=.5; } return s; }
// F2-F1 cell borders: dark cracks
float cells(vec2 uv, float per, out float id){ vec2 p=uv*per, i=floor(p), f=fract(p); float a=8., b=8.; id=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,per); float d=length(g+hash2(c)*.9-f);
    if(d<a){ b=a; a=d; id=hash(c+7.7); } else if(d<b) b=d; }
  return b-a; }
`;

// Each surface defines: float H(uv) and void shade(uv,h) -> col, rough, metal
const SURF = {
  rock: `
    vec2 warp(vec2 uv){ return uv + (vec2(fbm(uv+.13,5.),fbm(uv+.71,5.))-.5)*.16; }
    float H(vec2 uv){ vec2 w=warp(uv); float i1,i2;
      float c1=cells(w,5.,i1), c2=cells(w+(vec2(fbm(uv,11.),fbm(uv+.4,11.))-.5)*.08,13.,i2);
      float h=ridged(w,4.)*.62 + smoothstep(0.,.45,c1)*.25 + smoothstep(0.,.3,c2)*.12 + i2*.07;
      h-= (1.-smoothstep(0.,.07,c1))*.16 + (1.-smoothstep(0.,.05,c2))*.07*smoothstep(.35,.6,vn(uv*7.,7.));
      float i3; float c3=cells(w,34.,i3); h-=(1.-smoothstep(0.,.12,c3))*.05;
      return h + fbm(uv,48.)*.13; }
    void shade(vec2 uv, float h){ vec2 w=warp(uv); float i1; float c1=cells(w,5.,i1);
      float t=fbm(w,7.), r=fbm(uv+.37,3.);
      col=mix(vec3(.052,.026,.012), vec3(.30,.152,.035), smoothstep(.3,.75,t));
      col=mix(col, vec3(.20,.058,.016), smoothstep(.52,.72,r)*.75);      // rust patches
      col=mix(col, vec3(.085,.075,.038), smoothstep(.55,.75,fbm(uv+.81,4.))*.7); // tarnish
      float ridge=smoothstep(.62,.9,h);
      col=mix(col, vec3(.86,.52,.095), ridge*.85);
      col=mix(col, vec3(1.,.80,.30), smoothstep(.84,1.02,h));
      float crack=smoothstep(.0,.11,c1);
      col*=mix(.12,1.,crack)*mix(.45,1.08,smoothstep(.2,.65,h));
      col*=.72+.56*fbm(uv,90.);
      float fleck=smoothstep(.72,.82,vn(uv*180.,180.))*smoothstep(.42,.75,h)*smoothstep(.45,.6,fbm(uv+.6,14.));
      col=mix(col, vec3(1.,.74,.22), fleck);
      metal=clamp(fleck+ridge*.55,0.,1.)*crack;
      rough=mix(.9,.52,ridge); rough=mix(rough,.24,fleck); metal*=.8;
      float i3; float fc=cells(w+(vec2(fbm(uv+.2,23.),fbm(uv+.9,23.))-.5)*.05,34.,i3); col*=mix(.45,1.,max(smoothstep(.0,.09,fc),smoothstep(.4,.6,fbm(uv+.3,9.)))); col*=.93; }`,
  red: `
    float H(vec2 uv){ float i; float c=cells(uv+(vec2(fbm(uv,6.),fbm(uv+.5,6.))-.5)*.14,4.,i);
      return fbm(uv,8.)*.55 + i*.18 - (1.-smoothstep(0.,.09,c))*.35 + fbm(uv,40.)*.12; }
    void shade(vec2 uv, float h){ col=mix(vec3(.20,.008,.004), vec3(.66,.045,.014), smoothstep(.1,.6,h));
      col=mix(col, vec3(.95,.20,.05), smoothstep(.55,.75,h)); col*=.75+.5*fbm(uv,32.); rough=.42; metal=.12; }`,
  orange: `
    float groove(vec2 uv){ float x=uv.x*9. + abs(uv.y-.5)*3.2; return smoothstep(.06,.34,abs(fract(x)-.5)); }
    float H(vec2 uv){ return groove(uv)*.5 + fbm(uv,32.)*.07; }
    void shade(vec2 uv, float h){ col=mix(vec3(.36,.07,.0), vec3(.95,.29,.003), groove(uv)); col*=.85+.3*fbm(uv,24.);
      rough=.36; metal=.2; }`,
  silver: `
    float rivet(vec2 uv){ vec2 p=vec2(abs(uv.x-.5),abs(uv.y-.5))-vec2(.37,.29); p.x*=2.; return 1.-smoothstep(.05,.09,length(p)); }
    float frame(vec2 uv){ vec2 p=abs(uv-.5); float d=max((p.x-.29)*2.,p.y-.2); return smoothstep(.0,.04,abs(d)); }
    float H(vec2 uv){ return frame(uv)*.3 + rivet(uv)*.55 + vn(vec2(uv.x*6.,uv.y*96.),96.)*.04; }
    void shade(vec2 uv, float h){ float br=vn(vec2(uv.x*5.,uv.y*110.),110.);
      col=vec3(.46,.60,.86)*(.85+.28*br); col*=mix(.45,1.,frame(uv)); col=mix(col,vec3(.9,.92,.95),rivet(uv));
      rough=.27+.15*br; metal=.92; }`,
  brushed: `
    float H(vec2 uv){ return vn(vec2(uv.x*4.,uv.y*128.),128.)*.05 + vn(vec2(uv.x*8.,uv.y*256.),256.)*.03; }
    void shade(vec2 uv, float h){ float br=vn(vec2(uv.x*3.,uv.y*140.),140.); col=vec3(.74,.77,.82)*(.82+.32*br);
      rough=.26+.14*br; metal=1.; }`,
};

// Render the procedural maps once on the GPU: albedo, normal (from height) and ORM.
function bake(renderer, name, size, bump) {
  const cam = new THREE.Camera(), scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const out = {};
  for (const [key, mode] of [['map', 0], ['normalMap', 1], ['orm', 2]]) {
    const rt = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      colorSpace: mode === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    });
    rt.texture.anisotropy = 4;
    quad.material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: NOISE + 'vec3 col; float rough, metal;' + SURF[name] + `
        varying vec2 vUv;
        void main(){
          ${mode === 1 ? `float e=1./${size}.0; float k=${bump.toFixed(2)}*${size}.0*.5/256.;
          vec2 g=vec2(H(vUv+vec2(e,0))-H(vUv-vec2(e,0)), H(vUv+vec2(0,e))-H(vUv-vec2(0,e)))*k;
          gl_FragColor=vec4(normalize(vec3(-g,1.))*.5+.5,1.);`
          : `float h=H(vUv); shade(vUv,h); gl_FragColor=${mode === 0 ? 'vec4(col,1.)' : 'vec4(1.,rough,metal,1.)'};`}
        }`,
    });
    renderer.setRenderTarget(rt); renderer.render(scene, cam);
    quad.material.dispose(); out[key] = rt.texture;
  }
  renderer.setRenderTarget(null); quad.geometry.dispose();
  return out;
}

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const radial = (size, stops) => canvasTex(size, size, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
});

// Depth shading shared by everything inside the well: fall into shadow, then catch the core's light.
function depthShade(mat, floor, glow, uni) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uFloor = { value: floor }; sh.uniforms.uGlowK = { value: glow };
    sh.uniforms.uGlow = uni.glow; sh.uniforms.uFlare = uni.flare; sh.uniforms.uFly = uni.fly;
    sh.vertexShader = 'varying float vWZ;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vWZ=(modelMatrix*vec4(transformed,1.)).z;');
    sh.fragmentShader = 'varying float vWZ; uniform float uFloor,uGlowK,uFlare,uFly; uniform vec3 uGlow;\n' +
      sh.fragmentShader.replace('#include <opaque_fragment>', `
        float dp=clamp(-vWZ/4.,0.,1.);
        outgoingLight*=mix(1.,mix(uFloor,.8,uFly),smoothstep(0.,.6,dp));
        outgoingLight+=uGlow*(diffuseColor.rgb*1.6+.025)*pow(smoothstep(.56,1.,dp),2.)*uGlowK*(1.+uFlare);
        #include <opaque_fragment>`);
  };
  return mat;
}

// The boulder field: two samplings of the rock maps blended by noise (hides the tile), then dimmed with
// distance so the well stays the brightest thing on screen. Only the hottest glints keep their punch.
function outerRock(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec2 vRock;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vRock=position.xy;');
    const B = uv => `(-${uv}*.773+vec2(.37,.61))`;
    sh.fragmentShader = `varying vec2 vRock;
      float rh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float rn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+1.),f.x),f.y); }
      ` + sh.fragmentShader
      .replace('#include <map_fragment>', `float rm=smoothstep(.4,.6,rn(vRock*1.7)*.7+rn(vRock*4.3+9.)*.3);
        diffuseColor*=mix(texture2D(map,vMapUv), texture2D(map,${B('vMapUv')}), rm);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness*mix(texture2D(roughnessMap,vRoughnessMapUv).g, texture2D(roughnessMap,${B('vRoughnessMapUv')}).g, rm);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor=metalness*mix(texture2D(metalnessMap,vMetalnessMapUv).b, texture2D(metalnessMap,${B('vMetalnessMapUv')}).b, rm);`)
      .replace('#include <normal_fragment_maps>', `vec3 mapN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        vec3 mapB=texture2D(normalMap,${B('vNormalMapUv')}).xyz*2.-1.; mapB.xy*=-1.;
        mapN=mix(mapN,mapB,rm); mapN.xy*=normalScale; normal=normalize(tbn*mapN);`)
      .replace('#include <opaque_fragment>', `float rr=length(vRock);
        float glint=smoothstep(.55,1.4,dot(outgoingLight,vec3(.3,.6,.1)));
        outgoingLight*=mix(.63,.25,smoothstep(1.2,3.1,rr))*(1.+glint*.6);
        #include <opaque_fragment>`);
  };
  return mat;
}

// Bevelled box in (arc u, depth v, protrusion w) space, then wrapped onto the inside of the well.
// Spans u in [-ha,ha] radians and depth [z0,z1]; protrusion goes from h0 (rim side) to h1 (deep side),
// so the visible face tilts up toward the camera.
function curvedBlock(ha, z0, z1, h0, h1, bevel, nu = 14, base = 1.012, lift = 0) {
  const hv = (z1 - z0) / 2, hw = 0.5 * Math.max(h0, h1), r = Math.min(bevel, ha * .45, hv * .45, hw * .9);
  const axis = (half, mid) => {
    const inner = half - r, a = [-half, -inner - r * .72, -inner - r * .35];
    for (let i = 0; i <= mid; i++) a.push(-inner + 2 * inner * i / mid);
    a.push(inner + r * .35, inner + r * .72, half); return a;
  };
  const ax = [axis(ha, nu), axis(hv, 3), axis(hw, 1)], half = [ha, hv, hw];
  const pos = [], nor = [], uv = [], idx = [];
  const face = (k, sign) => { // k = the axis the face is perpendicular to
    const i = k === 0 ? 2 : 0, j = k === 1 ? 2 : 1, A = ax[i], B = ax[j], start = pos.length / 3;
    for (const b of B) for (const a of A) {
      const p = [0, 0, 0]; p[i] = a; p[j] = b; p[k] = sign * half[k];
      const c = p.map((x, n) => clamp(x, -half[n] + r, half[n] - r));
      const d = p.map((x, n) => x - c[n]), l = Math.hypot(d[0], d[1], d[2]) || 1;
      const n = d.map(x => x / l), q = c.map((x, m) => x + n[m] * r);
      const u = q[0], v = q[1], tv = (v + hv) / (2 * hv);
      const top = h0 + (h1 - h0) * tv, wt = (q[2] + hw) / (2 * hw);        // w: 0 wall side, 1 axis side
      const radius = base - wt * top - lift, th = u;                        // u is already radians (radius ~1)
      const depth = (z0 + z1) / 2 + v;
      pos.push(radius * Math.cos(th), -radius * Math.sin(th), -depth);
      // normal: tilt for the wedge, then rotate into the cylinder frame (t, -depth, inward)
      let nt = n[0], nz = -n[1], ni = n[2];
      nz += ni * (h1 - h0) / (2 * hv) * 1; const nl = Math.hypot(nt, nz, ni); nt /= nl; nz /= nl; ni /= nl;
      nor.push(-Math.sin(th) * nt - Math.cos(th) * ni, -Math.cos(th) * nt + Math.sin(th) * ni, nz);
      // the two faces the camera sees both get the full pattern
      if (k === 1) uv.push((u + ha) / (2 * ha), wt * .9 + .05); else uv.push((u + ha) / (2 * ha), 1 - tv);
    }
    const W = A.length;
    for (let y = 0; y < B.length - 1; y++) for (let x = 0; x < W - 1; x++) {
      const a = start + y * W + x, b = a + 1, c = a + W, e = c + 1;
      idx.push(a, b, e, a, e, c);
    }
  };
  face(0, 1); face(0, -1); face(1, 1); face(1, -1); face(2, 1); face(2, -1);
  // fix winding per triangle so it agrees with the analytic normals
  const P = i => new THREE.Vector3().fromArray(pos, i * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
    const fn = b.sub(a).cross(c.sub(a));
    const s = fn.x * (nor[idx[t] * 3] + nor[idx[t + 1] * 3] + nor[idx[t + 2] * 3]) +
      fn.y * (nor[idx[t] * 3 + 1] + nor[idx[t + 1] * 3 + 1] + nor[idx[t + 2] * 3 + 1]) +
      fn.z * (nor[idx[t] * 3 + 2] + nor[idx[t + 1] * 3 + 2] + nor[idx[t + 2] * 3 + 2]);
    if (s < 0) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// JS value noise for geometry relief
function noise2(x, y) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy;
}
function boulder(x, y, f) { // returns [dome, crevice]
  const px = x * f + noise2(x * 3, y * 3) * .7, py = y * f + noise2(x * 3 + 9, y * 3) * .7, ix = Math.floor(px), iy = Math.floor(py);
  let a = 9, b = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    const d = Math.hypot(cx + noise2(cx * 7.3 + .5, cy * 5.1 + .5) * 1.0 - px, cy + noise2(cx * 3.7 + 11.5, cy * 9.2 + .5) * 1.0 - py);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return [clamp(1 - a * a, 0, 1), smooth(0, .22, b - a)];
}

function rubble(salt) { // a jagged slab, about 2 x 1.5 x 1; group 0 is the surviving brick face (+z)
  const box = new THREE.BoxGeometry(2, 1.5, 1, 3, 3, 2), p = box.attributes.position, uv = box.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // hashed by position so faces stay joined at their edges
    const h = k => noise2(x * 5.3 + z * 2.9 + salt + k, y * 4.7 - z * 3.1 + k * 1.7) - .5;
    const bite = .62 + .7 * noise2(x * 1.9 + salt, y * 2.3 + z * .7 + salt);   // ragged outline
    const skin = z > .49;
    p.setXYZ(i, x * bite + h(1) * .55, y * bite + h(2) * .5, z + h(3) * (skin ? .08 : .75));
    uv.setXY(i, .28 + uv.getX(i) * .44, .2 + uv.getY(i) * .6);
  }
  const g = box.toNonIndexed(); g.computeVertexNormals();
  const faces = box.groups.map(f => [f.start, f.count]);   // px nx py ny pz nz
  g.clearGroups();
  faces.forEach(([start, count], f) => g.addGroup(start, count, f === 4 ? 0 : 1));
  box.dispose();
  return g;
}

function gridGeometry(nA, nR, fn) { // closed around the angle, fn(angle, j/nR) -> [x,y,z,u,v,r,g,b]
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= nR; j++) for (let i = 0; i <= nA; i++) {
    const v = fn(i / nA * TAU, j / nR, i);
    pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); col.push(v[5], v[6], v[7]);
  }
  const W = nA + 1;
  for (let j = 0; j < nR; j++) for (let i = 0; i < nA; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; // weld the seam normals
  for (let j = 0; j <= nR; j++) {
    const a = j * W, b = a + nA;
    const v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

const SPARKS = 320, SHARDS = 96, TRAIL = 30;
const KIND = { r: 'red', red: 'red', o: 'orange', orange: 'orange', s: 'silver', silver: 'silver' };
const TINT = { red: new THREE.Color(.75, .05, .02), orange: new THREE.Color(1, .38, .02), silver: new THREE.Color(.75, .8, .9) };

export class View {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    if (!r.getContext()) throw new Error('WebGL unavailable');
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x070403);
    this.camera = new THREE.PerspectiveCamera(60, 1, .03, 60);
    this.camera.position.set(0, 0, CAM_H);
    this.uni = { glow: { value: new THREE.Color(1, .27, .035) }, flare: { value: 0 }, fly: { value: 0 } };
    this.time = 0; this.flare = 0; this.shake = 0; this.redT = 0; this.paddleHit = 0; this.hitT = 0;
    this.calm = false; this.fly = null; this.afterFly = 0; this.lay = null; this.level = null;
    this.bricks = new Map(); this.geoCache = new Map(); this.history = [];
    this._env(); this._textures(); this._lights(); this._rock(); this._wall(); this._rim();
    this._core(); this._paddle(); this._ball(); this._fx(); this._overlay();
    const w = canvas.clientWidth || canvas.width || 800, h = canvas.clientHeight || canvas.height || 600;
    this.layout({ width: w, height: h, cx: w / 2, cy: h / 2, rim: Math.min(w, h) * .43, dpr: globalThis.devicePixelRatio || 1 });
  }

  _env() { // tiny studio so metals have something to reflect
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 p; void main(){ vec3 c=mix(vec3(.10,.035,.012),vec3(.16,.14,.14),smoothstep(-.6,.5,p.z));
        c+=vec3(1.6,.55,.12)*pow(max(0.,-p.z),3.); c+=vec3(2.4,2.1,1.7)*pow(max(0.,dot(p,normalize(vec3(-.6,.55,.6)))),12.);
        c+=vec3(.7,.85,1.1)*pow(max(0.,dot(p,normalize(vec3(.7,-.4,.55)))),18.); c+=vec3(.9)*smoothstep(.9,.99,p.z);
        gl_FragColor=vec4(c,1.); }`,
    })));
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(s, .02).texture; pm.dispose();
    this.scene.environmentIntensity = .75;
  }

  _textures() {
    const R = this.renderer;
    this.tex = {
      rock: bake(R, 'rock', 1024, 5.2), red: bake(R, 'red', 256, 3.0), orange: bake(R, 'orange', 256, 3.2),
      silver: bake(R, 'silver', 256, 3.4), brushed: bake(R, 'brushed', 256, 2.0),
    };
    this.glowTex = radial(128, [[0, 'rgba(255,255,255,1)'], [.18, 'rgba(255,255,255,.6)'], [.45, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']]);
    this.smokeTex = canvasTex(256, 256, (g, w) => {
      for (let i = 0; i < 90; i++) {
        const a = rr(0, TAU), d = rr(.3, .92) * w / 2, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, s = rr(14, 46);
        const gr = g.createRadialGradient(x, y, 0, x, y, s);
        gr.addColorStop(0, `rgba(255,255,255,${rr(.08, .22)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
    });
    const std = (t, o) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, ...o,
    });
    this.std = std;
    const em = { red: 0x2a0200, orange: 0x220800, silver: 0x121c30 };
    this.brickMat = {}; this.brickMatHurt = {};
    for (const k of ['red', 'orange', 'silver']) {
      this.brickMat[k] = depthShade(std(this.tex[k], { emissive: em[k] }), .62, .45, this.uni);
      this.brickMatHurt[k] = depthShade(std(this.tex[k], { emissive: k === 'silver' ? 0x0a101c : 0x1a0802, color: 0x9aa0ac, normalScale: new THREE.Vector2(2.6, 2.6) }), .62, .45, this.uni);
    }
  }

  _lights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffd9a8, 0x200a04, .45));
    const key = new THREE.DirectionalLight(0xffdca4, 3.4); key.position.set(-.75, .8, .55); s.add(key);
    this.coreLight = new THREE.PointLight(0xff4a0c, 2.4, 3.2, 1.4); this.coreLight.position.set(0, 0, -3.55); s.add(this.coreLight);
    this.hitLight = new THREE.PointLight(0xffa040, 0, 2.4, 1.6); s.add(this.hitLight);
  }

  _rock() { // boulder field outside the rim, far enough to fill any canvas
    const g = gridGeometry(420, 130, (a, t) => {
      const rad = 1.1 + Math.pow(t, 1.45) * 6.6, x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const [d1, c1] = boulder(x, y, 2.8), [d2, c2] = boulder(x + 5.2, y + 1.7, 7);
      const rise = smooth(1.1, 1.42, rad);
      const z = -.035 + rise * (d1 * .1 * c1 + d2 * .05 * c2 + noise2(x * 11, y * 11) * .03 + noise2(x * 27, y * 27) * .012);
      const ao = (.34 + .66 * c1) * (.66 + .34 * c2) * (.35 + .65 * smooth(1.1, 1.3, rad));
      const warm = noise2(x * 1.3 + 4, y * 1.3), k = ao * (.5 + .75 * noise2(x * 2.1, y * 2.1));
      return [x, y, z, x / 1.55, y / 1.55, k * (1 + warm * .15), k * (.9 + .1 * warm), k * (.86 - warm * .12)];
    });
    g.index.array.reverse(); g.computeVertexNormals(); // face the camera
    if (g.attributes.normal.getZ(400) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    // Normals are taken from the full relief, then the mesh is pressed nearly flat away from the rim.
    // Seen from straight above, a flat plane never smears, but it still lights like boulders.
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const rad = Math.hypot(p.getX(i), p.getY(i));
      p.setZ(i, -.035 + (p.getZ(i) + .035) * (1 - .93 * smooth(1.2, 1.75, rad)));
    }
    this.rock = new THREE.Mesh(g, outerRock(this.std(this.tex.rock, { vertexColors: true, normalScale: new THREE.Vector2(1.5, 1.5), envMapIntensity: .65 })));
    this.scene.add(this.rock);
  }

  _wall() {
    const zMax = DEPTH + .05;
    const g = gridGeometry(200, 90, (a, t) => {
      const d = t * zMax, x = Math.cos(a), y = Math.sin(a);
      const [d1, c1] = boulder(x * 2 + d * .9, y * 2 - d * .7, 1.35), [d2] = boulder(x * 2 - d * 1.3 + 7, y * 2 + d, 3);
      // only ever pushed outward, so the wall never covers the ball
      const rad = 1.004 + (1 - d1 * c1) * .06 * smooth(0, .12, d) + (1 - d2) * .018;
      const k = (.45 + .55 * c1) * (.6 + .4 * d1) * (.2 + .8 * smooth(0, .16, d));
      return [x * rad, y * rad, -d, a / TAU * 3, d / 2.1, k, k * .93, k * .9];
    });
    const n = g.attributes.normal; const p = g.attributes.position;
    if (n.getX(2000) * p.getX(2000) + n.getY(2000) * p.getY(2000) > 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    const m = depthShade(this.std(this.tex.rock, { vertexColors: true, color: 0x8a6656, envMapIntensity: .08, normalScale: new THREE.Vector2(1.4, 1.4) }), .07, 1.0, this.uni);
    this.wall = new THREE.Mesh(g, m); this.scene.add(this.wall);
  }

  _rim() {
    const pts = [[.985, -.075], [.987, -.008], [1.0, .014], [1.022, .03], [1.075, .036], [1.092, .022], [1.098, .03], [1.125, .024], [1.15, -.05]]
      .map(p => new THREE.Vector2(p[0], p[1]));
    const lathe = new THREE.LatheGeometry(pts, 180); lathe.rotateX(Math.PI / 2);
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a4038, metalness: .95, roughness: .36, side: THREE.DoubleSide, roughnessMap: this.tex.rock.orm });
    metal.roughness = .55;
    this.scene.add(new THREE.Mesh(lathe, metal));
    const edge = new THREE.Mesh(new THREE.TorusGeometry(.993, .0055, 8, 220), new THREE.MeshBasicMaterial({ color: 0xffe2ad, toneMapped: false }));
    edge.position.z = .006; this.scene.add(edge); this.edge = edge;
    const bolt = new THREE.InstancedMesh(new THREE.SphereGeometry(.017, 10, 6, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x9a8264, metalness: 1, roughness: .3 }), 32);
    const o = new THREE.Object3D();
    for (let i = 0; i < 32; i++) { const a = (i + .5) / 32 * TAU; o.position.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, .034); o.updateMatrix(); bolt.setMatrixAt(i, o.matrix); }
    this.scene.add(bolt);
  }

  _core() {
    this.coreU = { uT: { value: 0 }, uFlare: this.uni.flare, uRed: { value: 0 }, uHot: { value: 0 } };
    const core = new THREE.Mesh(new THREE.CircleGeometry(1.09, 96), new THREE.ShaderMaterial({
      uniforms: this.coreU,
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: NOISE + `
        uniform float uT,uFlare,uRed,uHot; varying vec2 p;
        void main(){
          float r=length(p)/.99; float an=uT*.06; mat2 m=mat2(cos(an),-sin(an),sin(an),cos(an)); vec2 q=m*p;
          vec2 w=q+.09*vec2(vn(q*4.+uT*.21,64.)-.5, vn(q*4.+7.-uT*.17,64.)-.5)*2.;
          float id; float cr=cells(w+vec2(uT*.012,-uT*.009),5.5,id);
          float n=vn(w*7.+uT*.11,64.)*.4+vn(w*15.-uT*.19,64.)*.3+vn(w*31.+uT*.3,64.)*.14+id*.1+smoothstep(0.,.35,cr)*.12-.01;
          vec3 c=mix(vec3(.045,.11,.004), vec3(.45,.60,.015), smoothstep(.34,.56,n));
          c=mix(c, vec3(1.2,.95,.06), smoothstep(.57,.70,n));
          c=mix(c, vec3(1.8,1.7,.7), smoothstep(.73,.84,n));
          c=mix(c, vec3(1.15,.28,.008), smoothstep(.50,.74,r+(n-.5)*.4));
          c=mix(c, vec3(.78,.035,.008), smoothstep(.70,.88,r+(n-.5)*.34));
          c=mix(c, vec3(.11,.004,.002), smoothstep(.86,1.04,r+(n-.5)*.2));
          c=mix(c, vec3(2.0,1.4,.4)*(.6+.8*n), uHot*(1.-smoothstep(.3,.98,r+(n-.5)*.3)));
          c*=1.+uFlare*(.9-.5*r); c=mix(c,vec3(1.3,.04,.01),uRed*.7);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }));
    core.position.z = -DEPTH; this.scene.add(core);
    const add = (z, s, color, op) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: this.glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.position.z = z; m.renderOrder = 2; this.scene.add(m); return m;
    };
    this.halo = add(-DEPTH + .2, 2.7, 0xff3a08, .42);
    this.halo2 = add(-DEPTH + .75, 1.5, 0xc0c030, .09);
    this.smoke = [[-.8, 0x000000, .7, .025], [-2.2, 0x0a0504, .45, -.035], [-3.6, 0x4a1003, .35, .05]].map(([z, color, opacity, spin], i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1.03, 64), new THREE.MeshBasicMaterial({ map: this.smokeTex, color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
      m.position.z = z; m.rotation.z = i * 2.1; m.userData = { spin, opacity }; m.renderOrder = 1; this.scene.add(m); return m;
    });
  }

  _paddle() {
    this.paddle = new THREE.Group();
    this.padMat = this.std(this.tex.brushed, { emissive: 0xffffff, emissiveIntensity: .03, envMapIntensity: 1.35, color: 0xc4cad4 });
    this.padDark = new THREE.MeshStandardMaterial({ color: 0x3a3026, metalness: .9, roughness: .32 });
    this.padStrip = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
    this.scene.add(this.paddle); this.padHalf = 0;
  }
  _buildPaddle(half) {
    for (const m of this.paddle.children) m.geometry.dispose();
    this.paddle.clear(); this.padHalf = half;
    // curvedBlock works in depth coords; negative depth is above the rim. base 1.1 = outer radius.
    const body = new THREE.Mesh(curvedBlock(half, -.11, -.02, .185, .2, .04, 28, 1.1), this.padMat);
    const strip = new THREE.Mesh(curvedBlock(Math.max(.02, half - .065), -.118, -.104, .022, .022, .006, 28, 1.012), this.padStrip);
    this.paddle.add(body, strip);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(curvedBlock(.026, -.118, -.018, .196, .212, .02, 2, 1.106), this.padDark);
      cap.rotation.z = -s * (half - .026); this.paddle.add(cap);
    }
  }

  _sprite(map, color, blending, order, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, blending, depthTest: false, depthWrite: false, toneMapped: false }));
    s.scale.setScalar(size); s.renderOrder = order; this.scene.add(s); return s;
  }

  _ball() {
    const ballTex = canvasTex(128, 128, g => {
      const gr = g.createRadialGradient(50, 46, 2, 64, 64, 60);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(.45, '#ffffff'); gr.addColorStop(.75, '#e4ecf6'); gr.addColorStop(1, '#8d9bb0');
      g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 60, 0, TAU); g.fill();
      g.lineWidth = 6; g.strokeStyle = '#141018'; g.beginPath(); g.arc(64, 64, 60, 0, TAU); g.stroke();
    });
    const ring = radial(128, [[0, 'rgba(0,0,0,.8)'], [.45, 'rgba(0,0,0,.7)'], [1, 'rgba(0,0,0,0)']]);
    this.ballDark = this._sprite(ring, 0xffffff, THREE.NormalBlending, 20, .26);
    this.ballGlow = this._sprite(this.glowTex, 0xbfd8ff, THREE.AdditiveBlending, 21, .34);
    this.ball = this._sprite(ballTex, 0xffffff, THREE.NormalBlending, 23, .13);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ map: radial(64, [[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
    this.shadow.renderOrder = 3; this.scene.add(this.shadow);
    this.trail = this._points(TRAIL, 22);
  }

  // one-draw-call additive point cloud with per-point size (world units) and colour
  _points(n, order) {
    const g = new THREE.BufferGeometry();
    const attr = k => new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(3)); g.setAttribute('aColor', attr(3)); g.setAttribute('aSize', attr(1));
    this.scaleU ||= { value: 500 };
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: this.scaleU }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
      vertexShader: `attribute float aSize; attribute vec3 aColor; varying vec3 vC; uniform float uScale;
        void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vC=aColor; gl_Position=projectionMatrix*mv;
          gl_PointSize=aSize>0.?min(aSize*uScale/max(.1,-mv.z),96.):0.; }`,
      fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d);
        gl_FragColor=vec4(vC*a*a*1.6,1.); }`,
    }));
    p.frustumCulled = false; p.renderOrder = order; this.scene.add(p); return p;
  }

  _fx() {
    // Rubble: one face keeps the brick's own surface, every other face is a rough matte break.
    this.shards = {};
    const inner = { red: 0x7a3020, orange: 0x9a5020, silver: 0x646a78 };
    ['red', 'orange', 'silver'].forEach((k, n) => {
      const skin = this.std(this.tex[k], { emissive: k === 'silver' ? 0x182030 : 0x4a1000, flatShading: true });
      const broken = new THREE.MeshStandardMaterial({ color: inner[k], roughness: 1, metalness: 0, flatShading: true,
        normalMap: this.tex.rock.normalMap, normalScale: new THREE.Vector2(2, 2), envMapIntensity: .2, emissive: k === 'silver' ? 0x050608 : 0x160400 });
      const m = new THREE.InstancedMesh(rubble(n * 17 + 3), [skin, broken], SHARDS);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.visible = false;
      this.shards[k] = m; this.scene.add(m);
    });
    this.shardData = {}; this.nextShard = { red: 0, orange: 0, silver: 0 };
    this.dummy = new THREE.Object3D(); this.dummy.scale.setScalar(0); this.dummy.updateMatrix();
    for (const k in this.shards) {
      this.shardData[k] = Array.from({ length: SHARDS }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3() }));
      for (let i = 0; i < SHARDS; i++) this.shards[k].setMatrixAt(i, this.dummy.matrix);
    }
    this.sparks = this._points(SPARKS, 12);
    this.sparkData = Array.from({ length: SPARKS }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, c: new THREE.Color() }));
    this.nextSpark = 0;
    this.flashes = Array.from({ length: 10 }, () => {
      const s = this._sprite(this.glowTex, 0xff7a18, THREE.AdditiveBlending, 10, .1); s.visible = false;
      s.userData = { life: 0, max: 1, size: 1 }; return s;
    });
    this.nextFlash = 0;
    this.v = new THREE.Vector3();
  }

  _overlay() { // vignette, miss pulse and the fly-through light, all in one clip-space quad
    this.ovU = { uRed: { value: 0 }, uLight: { value: 0 }, uFade: { value: 0 }, uC: { value: new THREE.Vector2() }, uRim: { value: 1 }, uH: { value: 1 } };
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.ovU, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `uniform float uRed,uLight,uFade,uRim,uH; uniform vec2 uC;
        void main(){ vec2 p=vec2(gl_FragCoord.x,uH-gl_FragCoord.y)-uC; float d=length(p)/uRim;
          float vig=smoothstep(1.15,2.9,d)*.72;
          vec3 c=vec3(0.); float a=vig;
          float red=uRed*(.18+.62*smoothstep(.2,1.9,d)); c=c*(1.-red)+vec3(.75,.02,.0)*red; a=a+red*(1.-a);
          vec3 gold=mix(vec3(1.,.985,.9),vec3(1.,.72,.2),clamp(d*.6,0.,1.));
          float l=clamp(uLight*(1.45-.45*clamp(d,0.,1.)),0.,1.); c=c*(1.-l)+gold*l; a=a+l*(1.-a);
          c=c*(1.-uFade); a=a+uFade*(1.-a);
          gl_FragColor=vec4(c,a); }`,
    }));
    q.frustumCulled = false; q.renderOrder = 100; this.scene.add(q);
  }

  setLevel(game) {
    for (const b of this.bricks.values()) this.scene.remove(b.mesh);
    for (const g of this.geoCache.values()) g.dispose();
    this.bricks.clear(); this.geoCache.clear(); this.history.length = 0;
    this.level = game; this.fly = null; this.afterFly = 0; this.uni.fly.value = 0; this.flare = this.redT = this.shake = 0;
    this.camera.position.z = CAM_H;
    for (const k in this.shardData) for (const s of this.shardData[k]) s.life = 0;
    for (const s of this.sparkData) s.life = 0;
    game.rings.forEach((ring, ri) => {
      for (const b of ring.bricks) {
        const kind = KIND[b.kind] || 'red';
        const ha = (b.a1 - b.a0) / 2 - .016, z0 = ring.z0 + .018, z1 = ring.z1 - .018;
        const key = `${kind}|${ha.toFixed(3)}|${z0}|${z1}`;
        let geo = this.geoCache.get(key);
        if (!geo) this.geoCache.set(key, geo = curvedBlock(ha, z0, z1, .06, .145, .032));
        const mesh = new THREE.Mesh(geo, this.brickMat[kind]);
        this.scene.add(mesh);
        this.bricks.set(b.id, { mesh, brick: b, ring, ri, kind, hits: b.hits, hurt: false, pop: 0 });
      }
    });
  }

  layout({ width, height, cx, cy, rim, dpr = 1 }) {
    this.lay = { width, height, cx, cy, rim };
    const pr = Math.min(dpr, 2);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(width, height, true);
    this.pr = pr;
    this.ovU.uRim.value = rim * pr; this.ovU.uH.value = Math.round(height * pr);
    this._project(cx, cy);
  }
  _project(cx, cy) { // pinhole camera with its principal point on the well axis
    const { width, height, rim } = this.lay, f = rim * CAM_H, n = this.camera.near, k = n / f;
    this.camera.projectionMatrix.makePerspective(-cx * k, (width - cx) * k, cy * k, (cy - height) * k, n, this.camera.far);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.scaleU.value = f * this.pr;
    this.ovU.uC.value.set(cx * this.pr, cy * this.pr);
  }

  _at(a, depth, radius, out = this.v) { return out.set(Math.cos(a) * radius, -Math.sin(a) * radius, -depth); }

  _spark(pos, color, n, speed, size) {
    for (let i = 0; i < n; i++) {
      const s = this.sparkData[this.nextSpark = (this.nextSpark + 1) % SPARKS];
      s.p.copy(pos); s.c.copy(color);
      s.v.set(rr(-1, 1), rr(-1, 1), rr(-.5, 1.5)).multiplyScalar(speed);
      s.life = s.max = rr(.25, .7); s.s = size * rr(.5, 1.4);
    }
  }
  _flash(pos, size, color, life) {
    const s = this.flashes[this.nextFlash = (this.nextFlash + 1) % this.flashes.length];
    s.position.copy(pos); s.material.color.set(color); s.visible = true;
    Object.assign(s.userData, { life, max: life, size });
  }
  _shatter(pos, rec, combo) {
    const k = Math.min(combo, 10) / 10, n = 8 + Math.round(6 * k);
    const ang = Math.atan2(pos.y, pos.x), tx = -Math.sin(ang), ty = Math.cos(ang), span = (rec.brick.a1 - rec.brick.a0) * .5;
    for (let i = 0; i < n; i++) {
      const s = this.shardData[rec.kind][this.nextShard[rec.kind] = (this.nextShard[rec.kind] + 1) % SHARDS];
      const u = (i / (n - 1) - .5) * 2;
      s.p.set(pos.x + tx * u * span * .8, pos.y + ty * u * span * .8, pos.z + rr(-.1, .1));
      if (this.calm) s.v.set(-pos.x * rr(0, .25), -pos.y * rr(0, .25), rr(0, .25));
      else s.v.set(tx * u * .8 - pos.x * rr(-.35, .5), ty * u * .8 - pos.y * rr(-.35, .5), rr(2.4, 5.2));
      s.e.set(rr(0, TAU), rr(0, TAU), rr(0, TAU)); s.w.set(rr(-9, 9), rr(-9, 9), rr(-9, 9));
      s.s.set(rr(.7, 1.3), rr(.6, 1.2), rr(.5, 1)).multiplyScalar(rr(.04, .072) * (i % 4 ? 1 : 1.3));
      s.life = s.max = this.calm ? rr(.3, .45) : rr(.65, 1.15);
    }
    this._flash(pos, .8 + k * 1.5, 0xff5a08, .42);
    this._flash(pos, .4 + k * .6, 0xffa020, .28);
    this._flash(pos, .24 + k * .3, 0xfff0c0, .18);
    this._spark(pos, this._c.setRGB(1, .5, .08), 22 + Math.round(34 * k), 1.3 + k * 1.2, .075 + k * .02);
    this.hitLight.position.set(pos.x * .65, pos.y * .65, pos.z + .25); this.hitT = 1 + k;
    this.flare = Math.min(1.4, this.flare + .05 + combo * .035);
  }

  _event(e, game) {
    if (e.type === 'brick') {
      const rec = this.bricks.get(e.id); if (!rec) return;
      const b = rec.brick, a = rec.ring.rot + (b.a0 + b.a1) / 2;
      const pos = this._at(a, (rec.ring.z0 + rec.ring.z1) / 2, .9, new THREE.Vector3());
      if (b.alive) { // survived the hit: spark and crack
        rec.hurt = true; rec.mesh.material = this.brickMatHurt[rec.kind]; rec.pop = 1;
        this._spark(pos, this._c.setRGB(.8, .85, 1), 14, 1.1, .05); this._flash(pos, .4, 0xcfe0ff, .18);
      } else { rec.mesh.visible = false; this._shatter(pos, rec, e.combo || 1); }
    } else if (e.type === 'paddle') {
      this.paddleHit = 1;
      const pos = this._at(game.ball.a, .02, .95, new THREE.Vector3());
      this._flash(pos, .34, 0xffd9a0, .16); this._spark(pos, this._c.setRGB(1, .8, .45), 8, .7, .035);
    } else if (e.type === 'core') {
      const pos = this._at(e.a, DEPTH - .08, .9, new THREE.Vector3());
      this._flash(pos, 1.1, 0xffc030, .35); this._spark(pos, this._c.setRGB(1, .75, .15), 18, .8, .09);
      this.flare = Math.min(1.4, this.flare + .3);
    } else if (e.type === 'miss') {
      this.redT = 1; this.shake = 1; this.history.length = 0;
      const pos = this._at(e.a, 0, 1, new THREE.Vector3());
      this._flash(pos, .7, 0xff2008, .35);
    } else if (e.type === 'ready' || e.type === 'launch') this.history.length = 0;
  }

  flyThrough(done) {
    const fly = this.fly = { t: 0, done, calm: this.calm, called: false };
    fly.finish = () => { if (!fly.called) { fly.called = true; done && done(); } }; // driven by frame()
  }

  frame(game, events, dt, calm) {
    if (game !== this.level) this.setLevel(game);
    this._c ||= new THREE.Color(); this.calm = !!calm; dt = Math.min(dt || 0, .05); this.time += dt;
    for (const e of events || []) this._event(e, game);
    const t = this.time;

    for (const rec of this.bricks.values()) {
      const { mesh, brick: b, ring } = rec;
      mesh.visible = b.alive;
      if (!b.alive) continue;
      mesh.rotation.z = -(ring.rot + (b.a0 + b.a1) / 2);
      if (b.hits < rec.hits && !rec.hurt) { rec.hurt = true; mesh.material = this.brickMatHurt[rec.kind]; }
      rec.pop = Math.max(0, rec.pop - dt * 7);
      mesh.scale.set(1 + rec.pop * .035, 1 + rec.pop * .035, 1);
    }

    const P = game.paddle;
    if (Math.abs(P.half - this.padHalf) > 1e-4) this._buildPaddle(P.half);
    this.paddleHit = Math.max(0, this.paddleHit - dt * 6);
    const sq = this.paddleHit;
    this.paddle.rotation.z = -P.a;
    this.paddle.scale.set(1 + sq * .03, 1 + sq * .03, 1 - sq * .35);
    this.paddle.position.z = -sq * .012;
    this.padMat.emissiveIntensity = .03 + sq * .75;

    // ball
    const B = game.ball, depth = clamp(B.z, -.35, DEPTH), vis = game.state !== 'over' && game.state !== 'clear';
    for (const o of [this.ball, this.ballGlow, this.ballDark, this.shadow, this.trail]) o.visible = vis;
    const grow = 1 + Math.max(0, depth) * .24, br = B.r || .06;
    this._at(B.a, depth - (depth < .2 ? .09 * (1 - depth / .2) : 0), 1 - br, this.ball.position);
    this.ballGlow.position.copy(this.ball.position); this.ballDark.position.copy(this.ball.position);
    const pulse = game.state === 'ready' ? .5 + .5 * Math.sin(t * 5) : 0;
    this.ball.scale.setScalar(br * 2.5 * grow);
    this.ballGlow.scale.setScalar(br * (5.6 + pulse * 2.4) * grow);
    this.ballGlow.material.opacity = .6 + pulse * .3;
    this.ballDark.scale.setScalar(br * 4.6 * grow);
    this._at(B.a, depth, 1.0, this.shadow.position);
    this.shadow.lookAt(0, 0, -depth); this.shadow.scale.setScalar(br * 2.3 * grow);

    const H = this.history, tp = this.trail.geometry.attributes;
    if (game.state === 'play') { H.unshift({ a: B.a, z: depth, t }); } else H.length = 0;
    while (H.length > 2 && t - H[H.length - 1].t > .2) H.pop();
    if (H.length > 24) H.length = 24;
    for (let i = 0; i < TRAIL; i++) {
      const f = i / TRAIL, x = f * (H.length - 1), j = Math.floor(x), h0 = H[j], h1 = H[Math.min(j + 1, H.length - 1)];
      if (calm || H.length < 2) { tp.aSize.setX(i, 0); continue; }
      let da = h1.a - h0.a; da -= Math.round(da / TAU) * TAU;
      const z = h0.z + (h1.z - h0.z) * (x - j);
      this._at(h0.a + da * (x - j), z, 1 - br);
      tp.position.setXYZ(i, this.v.x, this.v.y, this.v.z);
      tp.aSize.setX(i, br * 3.4 * (1 + z * .24) * (1 - f * .7));
      const k = (1 - f) * (1 - f) * .75; tp.aColor.setXYZ(i, k * .8, k * .9, k * 1.15);
    }
    tp.position.needsUpdate = tp.aSize.needsUpdate = tp.aColor.needsUpdate = true;

    // shards
    const D = this.dummy;
    for (const k in this.shards) {
      const mesh = this.shards[k]; let any = false;
      for (let i = 0; i < SHARDS; i++) {
        const s = this.shardData[k][i];
        if (s.life <= 0 && !s.on) continue;
        s.life -= dt; s.on = s.life > 0; any ||= s.on;
        s.v.z -= dt * (calm ? 0 : 1.6);
        s.p.addScaledVector(s.v, dt);
        s.e.x += s.w.x * dt; s.e.y += s.w.y * dt; s.e.z += s.w.z * dt;
        D.position.copy(s.p); D.rotation.copy(s.e);
        D.scale.copy(s.s).multiplyScalar(s.on ? Math.min(1, s.life / s.max * (calm ? 1 : 2.5)) : 0);
        D.updateMatrix(); mesh.setMatrixAt(i, D.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
      mesh.visible = any;
    }
    const sa = this.sparks.geometry.attributes;
    for (let i = 0; i < SPARKS; i++) {
      const s = this.sparkData[i];
      if (s.life <= 0) { sa.aSize.setX(i, 0); continue; }
      s.life -= dt; s.p.addScaledVector(s.v, dt); s.v.multiplyScalar(1 - dt * 2.4);
      const k = Math.max(0, s.life / s.max);
      sa.position.setXYZ(i, s.p.x, s.p.y, s.p.z); sa.aSize.setX(i, s.s * k);
      sa.aColor.setXYZ(i, s.c.r * (.4 + k), s.c.g * (.4 + k), s.c.b * (.4 + k));
    }
    sa.position.needsUpdate = sa.aSize.needsUpdate = sa.aColor.needsUpdate = true;
    for (const f of this.flashes) {
      const u = f.userData; if (!f.visible) continue;
      u.life -= dt; if (u.life <= 0) { f.visible = false; continue; }
      const k = u.life / u.max;
      f.scale.setScalar(u.size * (1.25 - k * k * .6)); f.material.opacity = k * k;
    }
    this.hitT = Math.max(0, this.hitT - dt * 4);
    this.hitLight.intensity = this.hitT * 4;

    // core mood
    this.flare = Math.max(0, this.flare - dt * (.5 + this.flare * .9));
    const target = this.flare + Math.min(game.combo || 0, 10) * .025;
    this.uni.flare.value += (target - this.uni.flare.value) * Math.min(1, dt * 14);
    const F = this.uni.flare.value, br2 = 1 + Math.sin(t * 1.7) * .06;
    this.redT = Math.max(0, this.redT - dt * 2.2);
    this.coreU.uT.value = t; this.coreU.uRed.value = this.redT;
    this.coreLight.intensity = 2.4 * br2 * (1 + F * 1.6);
    this.halo.material.opacity = (.34 + F * .45) * br2; this.halo.scale.setScalar(1 + F * .2);
    this.halo2.material.opacity = .07 + F * .3;
    for (const s of this.smoke) s.rotation.z += dt * s.userData.spin * (calm ? .3 : 1);
    this.ovU.uRed.value = this.redT * this.redT * .8;

    // camera: shake is a principal-point jitter, flight is a plunge down the axis
    this.shake = Math.max(0, this.shake - dt * 3.2);
    let cx = this.lay.cx, cy = this.lay.cy, light = 0;
    if (!calm && this.shake > 0) {
      const a = this.shake * this.shake * this.lay.rim * .028;
      cx += Math.sin(t * 71) * a; cy += Math.cos(t * 57) * a;
    }
    let camZ = CAM_H;
    if (this.fly) {
      const fl = this.fly; fl.t += dt;
      const u = clamp(fl.t / 1.6, 0, 1);
      if (fl.calm) light = smooth(.1, .9, u);
      else {
        // close the distance to the core geometrically, so the speed-up reads all the way down
        camZ = (CAM_H + DEPTH) * Math.pow(.3 / (CAM_H + DEPTH), Math.pow(u, 1.7)) - DEPTH;
        this.uni.fly.value = smooth(.05, .45, u);
        if (u < .72) for (let i = 0; i < 3; i++) { // embers hang in the well and streak past
          const at = this._at(rr(0, TAU), clamp(-camZ + rr(.4, 2), 0, DEPTH), rr(.55, .95), new THREE.Vector3());
          this._spark(at, this._c.setRGB(1, rr(.4, .8), .12), 1, .15, .035);
        }
        const c = smooth(0, .7, u);
        cx += (this.lay.width / 2 - cx) * c; cy += (this.lay.height / 2 - cy) * c;
        light = smooth(.78, .98, u);
      }
      if (u >= 1) { fl.finish(); this.fly = null; this.afterFly = 1; light = 1; camZ = CAM_H; this.uni.fly.value = 0; }
    } else if (this.afterFly > 0) { this.afterFly = Math.max(0, this.afterFly - dt * 1.4); light = this.afterFly * this.afterFly; }
    this.camera.position.z = camZ;
    this.coreU.uHot.value = smooth(-1.2, -3.4, camZ); // white-gold as we reach it
    for (const s of this.smoke) {
      s.material.opacity = s.userData.opacity * smooth(.15, .9, camZ - s.position.z);
      s.visible = s.material.opacity > .003;
    }
    this.halo2.material.opacity *= smooth(.2, 1.1, camZ - this.halo2.position.z);
    this.halo.material.opacity *= smooth(-.1, 1.2, camZ - this.halo.position.z);
    this.ovU.uLight.value = light;
    this._project(cx, cy);
    this.renderer.render(this.scene, this.camera);
  }
}
