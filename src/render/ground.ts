import * as THREE from 'three';
import type { Quality } from '../contracts.ts';
import type { Rng } from '../sim/rng.ts';
import { smooth } from './build.ts';
import type { Land } from './land.ts';

/** Numbers that change every frame and are shared by every moving material. */
export interface Live {
  uTime: { value: number };
  /** Towards the sun. */
  uSun: { value: THREE.Vector3 };
  uSunColour: { value: THREE.Color };
  /** How far the water has climbed over the sand paths. */
  uSink: { value: number };
  /** 0 to 1: how soaked the sand paths look. */
  uWet: { value: number };
  /** 0 to 1 over the last seconds before the water comes. */
  uWarn: { value: number };
}
export const makeLive = (): Live => ({
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColour: { value: new THREE.Color(1, 1, 1) },
  uSink: { value: 0 }, uWet: { value: 0 }, uWarn: { value: 0 },
});

const c = (hex: string) => ({ value: new THREE.Color(hex) });

const HEAD = /* glsl */ `
varying vec3 vW;
uniform sampler2D uField, uNoise;
uniform vec2 uSize, uDim, uFlow;
uniform float uRes, uTime, uSink, uWet, uWarn, uPathR;
uniform vec3 uSunColour, uGrassDark, uGrass, uGrassLight, uEarth, uBank, uRiver, uRiverDeep, uSand, uSandWet, uSea, uShallow, uFloor;
vec3 gGlow;

vec4 field( vec2 p ) {
  vec2 o = p - clamp( p, vec2( 0. ), uSize );
  vec2 b = sin( o * .06 ) * min( abs( o ) * .12, 6. );
  vec4 f = textureLod( uField, ( clamp( p + b.yx, vec2( 0. ), uSize ) * uRes + .5 ) / uDim, 0. );
  float l = length( o );
  f.ba += l;
  #ifdef SEA
    f.rg -= l;
  #endif
  return f;
}
float smax( float a, float b, float k ) {
  float h = max( k - abs( a - b ), 0. ) / k;
  return max( a, b ) + h * h * k * .25;
}
vec3 grass( vec2 p, vec4 f, vec4 n1, vec4 n3 ) {
  float big = n1.r * .62 + n1.g * .38;
  float fine = n3.b;
  #ifdef FINE
    float blade = texture2D( uNoise, p * vec2( .05, .13 ) ).a;
  #else
    float blade = .5;
  #endif
  float v = big + ( fine - .5 ) * .22 + ( blade - .5 ) * .22;
  vec3 g = mix( uGrassDark, uGrass, smoothstep( .2, .5, v ) );
  g = mix( g, uGrassLight, smoothstep( .48, .84, v ) );
  g *= .93 + .14 * blade;
  // Past the edge of the field the grass is left long.
  float o = length( p - clamp( p, vec2( 0. ), uSize ) );
  g *= mix( vec3( 1. ), vec3( .86, .9, .84 ), smoothstep( .3, 3., o ) );
  // Worn earth under walls and houses, leaf litter under woods.
  float worn = smoothstep( .75, .0, f.b + ( fine - .5 ) * .7 );
  g = mix( g, uEarth, worn * .55 );
  g = mix( g, uFloor, smoothstep( .5, -.9, f.a + ( fine - .5 ) * 1.2 ) );
  return g;
}
`;

const LAND = /* glsl */ `
{
  vec2 p = vW.xz;
  vec4 f = field( p );
  vec4 n1 = texture2D( uNoise, p * .0105 + .13 );
  vec4 n3 = texture2D( uNoise, p * .043 );
  gGlow = vec3( 0. );
  vec3 col;
  #ifdef SEA
    float land = f.r + ( n3.g - .5 ) * .3;
    float t = uTime;
    vec4 w1 = texture2D( uNoise, p * .017 + vec2( t * .004, t * .0026 ) );
    vec4 w2 = texture2D( uNoise, p * .031 - vec2( t * .0045, -t * .003 ) );
    float lap = sin( t * .9 + w1.r * 9. ) * .09;
    float path = f.g - uSink;
    // Just before the flood the water starts to nibble at the paths.
    float nibble = uWarn * ( .22 + .2 * sin( t * 5. + ( p.x + p.y ) * .7 ) );
    float s = smax( f.r, path - nibble, 2.6 ) + lap;
    // Sand, with grass on the middle of each island.
    float dune = smoothstep( 1.1, 3.1, land + ( n1.g - .5 ) * 2.4 );
    vec3 sand = uSand * ( .9 + .2 * n3.b );
    float wet = smoothstep( .6, .1, s ) * .8;
    float onPath = smoothstep( .9, -.4, f.r ) * smoothstep( -.3, .1, f.g );
    float pools = smoothstep( .1, -.12, n3.g - uWarn * .72 + .02 ) * uWarn;
    wet = max( wet, onPath * uWet );
    sand = mix( sand, uSandWet, wet );
    sand = mix( sand, uSea, onPath * pools * .8 );
    gGlow += uSunColour * onPath * pools * .06 * ( .5 + .5 * sin( t * 6. ) );
    vec3 g = mix( grass( p, f, n1, n3 ), sand, .12 );
    col = mix( sand, g, dune );
    // Water, clear at the edge, so a drowned path still shows as a pale bar.
    float depth = max( -s, 0. );
    float rip = w1.g + w2.b - 1.;
    vec3 sea = mix( uShallow, uSea, smoothstep( .0, 3.4, depth ) ) * ( 1. + rip * .09 );
    float cover = 1. - exp( -depth * 1.5 );
    vec3 water = mix( mix( uSandWet, uShallow, .35 ), sea, cover );
    // The drowned path stays faintly in view, so nobody forgets where it was.
    water = mix( water, uSand * vec3( .62, .86, .84 ), .34 * smoothstep( -.2, .5, f.g ) * smoothstep( .2, 1., depth ) );
    float edge = depth + ( w2.r - .5 ) * .35;
    float foam = smoothstep( .3, .1, edge ) * .8 + smoothstep( .1, .0, abs( edge - .75 - .28 * sin( t * .7 + w1.r * 7. ) ) ) * .35 * smoothstep( .4, .6, w2.g );
    water = mix( water, vec3( .86, .93, .9 ), clamp( foam, 0., 1. ) );
    float under = smoothstep( .03, -.03, s );
    col = mix( col, water, under );
    float crest = smoothstep( .07, .0, abs( w1.g * .55 + w2.r * .45 - .52 ) ) * under * smoothstep( .5, 3., depth );
    crest *= smoothstep( .45, .75, w2.b );
    col = mix( col, vec3( .5, .76, .8 ), crest * .06 );
    gGlow += uSunColour * crest * smoothstep( .62, .8, w2.b ) * .025;
  #else
    col = grass( p, f, n1, n3 );
    float lip = ( n3.b - .5 ) * .3;
    if ( f.r < 1.4 ) {
      // Trodden, muddy edge.
      col = mix( col, uBank, smoothstep( .62, .3, f.r + lip ) );
      if ( f.r < .02 ) {
        // Look down past the bank to the water, which lies a little below the field.
        vec3 v = normalize( cameraPosition - vW );
        vec2 run = -v.xz / max( v.y, .25 );
        const float DEEP = .55;
        float hit = -1., s = f.r;
        for ( int i = 1; i <= 5; i ++ ) {
          float d = DEEP * float( i ) / 5.;
          s = field( p + run * d ).r;
          if ( hit < 0. && d > -s * 1.9 ) hit = d;
        }
        if ( hit > 0. ) {
          col = uBank * mix( .95, .5, hit / DEEP ) * ( .85 + .3 * n3.a );
        } else {
          vec2 q = p + run * DEEP;
          float t = uTime;
          vec4 w1 = texture2D( uNoise, q * .026 - uFlow * t * .016 );
          vec4 w2 = texture2D( uNoise, q * vec2( .05, .036 ) - uFlow * t * .029 + .37 );
          float depth = -s;
          float rip = w1.g + w2.b - 1.;
          col = mix( uRiver, uRiverDeep, smoothstep( .2, 3., depth ) ) * ( 1. + rip * .2 );
          float edge = depth - .3 + ( w2.g - .5 ) * .35;
          col = mix( col, vec3( .8, .9, .88 ), smoothstep( .13, .0, edge ) * .5 );
          float streak = smoothstep( .1, .0, abs( w1.g * .6 + w2.r * .4 - .52 ) );
          col = mix( col, vec3( .55, .78, .82 ), streak * smoothstep( .4, .7, w2.b ) * .08 );
          gGlow += uSunColour * streak * smoothstep( .62, .8, w2.b ) * .035;
          // The far bank throws a little shade on the water.
          col *= mix( .72, 1., smoothstep( .25, .8, depth ) );
        }
      }
    }
  #endif
  // Soft shade where things stand on the ground.
  col *= mix( .62, 1., smoothstep( -.1, .95, f.b ) );
  diffuseColor.rgb = col;
}
`;

export function makeGround(land: Land, noise: THREE.Texture, live: Live, q: Quality): THREE.Mesh {
  const { w, h } = land.map;
  const cell = land.sea ? 60 : q === 'low' ? 9 : 5;
  // Lay the grid so that border lines fall on corners and the field itself stays perfectly flat.
  const x0 = -Math.ceil(260 / cell) * cell, z0 = -Math.ceil(330 / cell) * cell;
  const nx = Math.ceil((w + 260 - x0) / cell), nz = Math.ceil((h + 230 - z0) / cell);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3), idx: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, k = j * (nx + 1) + i;
      pos.set([x, land.height(x, z), z], k * 3);
      if (i < nx && j < nz) idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  const m = new THREE.MeshLambertMaterial();
  m.defines = { ...(land.sea ? { SEA: 1 } : {}), ...(q === 'low' ? {} : { FINE: 1 }) };
  m.customProgramCacheKey = () => `ground-${land.sea}-${q === 'low'}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, live, {
      uField: { value: land.tex }, uNoise: { value: noise },
      uSize: { value: new THREE.Vector2(w, h) }, uDim: { value: new THREE.Vector2(land.nx, land.ny) },
      uRes: { value: land.res }, uPathR: { value: land.pathR },
      uFlow: { value: land.flowsDown ? new THREE.Vector2(0, 1) : new THREE.Vector2(1, 0) },
      uGrassDark: c('#6d8b30'), uGrass: c('#8fa349'), uGrassLight: c('#acb668'), uEarth: c('#7a6a3c'), uFloor: c('#33401a'),
      uBank: c('#96704a'), uRiver: c('#4793a4'), uRiverDeep: c('#3a8499'),
      uSand: c('#dcc9a6'), uSandWet: c('#a98d62'), uSea: c('#3a94a8'), uShallow: c('#74b9bb'),
    });
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vW;\nvoid main() {\n vW = position;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', HEAD + '\nvoid main() {')
      .replace('#include <color_fragment>', LAND)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Grass tufts and a few daisies. */
export function makeTufts(land: Land, rng: Rng, noiseAt: (u: number, v: number) => number, live: Live, q: Quality): THREE.InstancedMesh[] {
  const { w, h } = land.map;
  const per = { low: 0.09, medium: 0.2, high: 0.3 }[q];
  const reach = 26, area = (w + 2 * reach) * (h + 2 * reach);
  const want = Math.min(Math.round(area * per), { low: 1500, medium: 5000, high: 10000 }[q]);
  const blades = q === 'low' ? 4 : 7;
  const pos: number[] = [], col: number[] = [], nor: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rng.range(-0.5, 0.5), out = rng.range(0.16, 0.5), tall = rng.range(0.4, 0.85), wd = 0.05;
    const dx = Math.cos(a), dz = Math.sin(a), r = 0.07;
    const bx = dx * r, bz = dz * r, mx = dx * (r + out * 0.4), mz = dz * (r + out * 0.4), my = tall * 0.6;
    const p = (x: number, y: number, z: number, k: number) => { pos.push(x, y, z); col.push(k, k, k); nor.push(0, 1, 0); };
    p(bx - dz * wd, 0, bz + dx * wd, 0.62); p(bx + dz * wd, 0, bz - dx * wd, 0.62); p(mx + dz * wd * 0.8, my, mz - dx * wd * 0.8, 0.95);
    p(bx - dz * wd, 0, bz + dx * wd, 0.62); p(mx + dz * wd * 0.8, my, mz - dx * wd * 0.8, 0.95); p(mx - dz * wd * 0.8, my, mz + dx * wd * 0.8, 0.95);
    p(mx - dz * wd * 0.8, my, mz + dx * wd * 0.8, 0.95); p(mx + dz * wd * 0.8, my, mz - dx * wd * 0.8, 0.95); p(dx * (r + out), tall, dz * (r + out), 1.25);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'tuft';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = live.uTime;
    s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float uTime;\nvoid main() {').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 at = instanceMatrix[3].xz;
      transformed.xz += vec2( .16, .06 ) * position.y * ( sin( uTime * 1.7 + at.x * .35 + at.y * .2 ) + .5 * sin( uTime * 3.1 + at.x ) );`);
    // Blades are thin: light both sides as if they were the ground they grow from.
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
  };
  const spots: number[][] = [], petals: number[][] = [];
  for (let guard = 0; spots.length < want && guard < want * 8; guard++) {
    const x = rng.range(-reach, w + reach), y = rng.range(-reach, h + reach);
    const n = noiseAt(x * 0.031, y * 0.031);
    if (rng.next() > 0.25 + smooth(0.35, 0.75, n)) continue;
    const o = land.outside(x, y);
    if (o > 0 && o < 0.6) continue;
    if (land.shore(x, y) < (land.sea ? 2.4 : 0.75) || land.solid(x, y) < 0.25 || land.wood(x, y) < 0.2) continue;
    spots.push([x, y, rng.range(0.75, 1.5), rng.next() * 6.28, rng.next(), o]);
  }
  const mesh = new THREE.InstancedMesh(g, mat, spots.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const lo = new THREE.Color('#64832a'), hi = new THREE.Color('#93a848'), K = new THREE.Color();
  spots.forEach(([x, y, s, a, t], i) => {
    M.compose(P.set(x, land.height(x, y), y), Q.setFromAxisAngle(up, a), S.set(s, s * (0.8 + t * 0.4), s));
    mesh.setMatrixAt(i, M);
    mesh.setColorAt(i, K.copy(lo).lerp(hi, t));
  });
  mesh.receiveShadow = true;
  // Blades throw no shadow: thousands of tiny ones only turn the whole field dull.
  mesh.frustumCulled = false;
  if (q === 'low') return [mesh];

  // Daisies and buttercups in drifts.
  const many = q === 'high' ? 900 : 450;
  for (let guard = 0; petals.length < many && guard < 600; guard++) {
    const cx = rng.range(-reach, w + reach), cy = rng.range(-reach, h + reach), kind = rng.next();
    for (let i = 0; i < 9; i++) {
      const x = cx + rng.range(-1, 1) * 2.6, y = cy + rng.range(-1, 1) * 2;
      if (land.shore(x, y) < (land.sea ? 3 : 1) || land.solid(x, y) < 0.4 || land.wood(x, y) < 0.4) continue;
      petals.push([x, y, kind, rng.range(0.7, 1.3)]);
    }
  }
  const fg = new THREE.CircleGeometry(0.11, 5).rotateX(-Math.PI / 2 + 0.35).translate(0, 0.16, 0);
  const fm = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial(), petals.length);
  const kinds = ['#f4efdc', '#f0cf4a', '#e9b8cf'].map((x) => new THREE.Color(x));
  petals.forEach(([x, y, k, s], i) => {
    fm.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, land.height(x, y), y));
    fm.setColorAt(i, kinds[k < 0.55 ? 0 : k < 0.85 ? 1 : 2]);
  });
  fm.frustumCulled = false;
  return [mesh, fm];
}
