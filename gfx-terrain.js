// Стратег Гейм · gfx-terrain.js — Рельеф и вода: сетка земли и её шейдер (7 фактур, маски дорог и полей, туман войны), вода с глубиной и пеной.
import './gfx-world.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { fbm, clamp, sstep, N, HALF } from './data.js';
import { S } from './mapgen.js';
import { MOBILE, tex, UT } from './gfx.js';
import { world, V } from './gfx-world.js';

let colAttr; // перенесено из gfx-world.js
let terrain; // перенесено из gfx-world.js
// перенесено из раздела «В2: дороги, районы, города»
function buildTerrain() {
  const SUB = MOBILE ? 2 : 3, n = N * SUB + 1, pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), w1 = new Float32Array(n * n * 4), w2 = new Float32Array(n * n * 4), idx = new Uint32Array(N * SUB * N * SUB * 6);
  const Hb = (x, z) => { const i = Math.min(N - 1, Math.floor(x)), j = Math.min(N - 1, Math.floor(z)), fx = x - i, fz = z - j, H = (a, b) => S.H[b * (N + 1) + a]; return H(i, j) * (1 - fx) * (1 - fz) + H(i + 1, j) * fx * (1 - fz) + H(i, j + 1) * (1 - fx) * fz + H(i + 1, j + 1) * fx * fz; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / SUB, z = j / SUB, k = j * n + i; pos.set([x - HALF, Hb(x, z), z - HALF], k * 3); uv.set([(x - HALF) / 4, -(z - HALF) / 4], k * 2); }
  let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.set([a, c, b, b, c, d], q); q += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const nrm = g.attributes.normal.array, near = (x, z, R, f) => { for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const ii = Math.floor(x) + dx, jj = Math.floor(z) + dz; if (ii >= 0 && jj >= 0 && ii < N && jj < N && f(jj * N + ii)) return true; } return false; };
  for (let k = 0; k < n * n; k++) { const x = pos[k * 3] + HALF, y = pos[k * 3 + 1], z = pos[k * 3 + 2] + HALF, ti0 = Math.min(N - 1, Math.floor(x)), tj0 = Math.min(N - 1, Math.floor(z)), t = tj0 * N + ti0, slope = 1 - nrm[k * 3 + 1];
    let rock = sstep(0.16, 0.32, slope) + (S.type[t] === 4 ? 0.55 : 0);
    const snow = sstep(10.2, 11.2, y + (fbm(x * 0.3, z * 0.3, 7) - 0.5) * 1.2);
    const wet = near(x, z, 2, (kk) => S.type[kk] <= 1), sand = (wet ? 1 - sstep(0.35, 1.0, y) : 0) + (y < 0.02 ? 1 : 0);
    let dirt = sstep(0.58, 0.78, fbm(x * 0.09, z * 0.09, 11)) * 0.5 + (S.woodCap[t] > 0 ? 0.3 : 0) + (S.clay[t] ? 0.4 : 0);
    rock = clamp(rock); dirt = clamp(dirt); const grass = Math.max(0, 1 - rock - dirt - sand), sum = grass + dirt + rock + sand;
    w1.set([grass / sum, dirt / sum, rock / sum, sand / sum], k * 4); w2.set([snow, S.fert0[t], 0, 0], k * 4); }
  g.setAttribute('w1', new THREE.BufferAttribute(w1, 4)); g.setAttribute('w2', new THREE.BufferAttribute(w2, 4));
  // маски по клеткам: дороги, поля и раскраска (туман, слои, границы)
  const md = new Uint8Array(N * N * 4), od = new Uint8Array(N * N * 4);
  V.mask = new THREE.DataTexture(md, N, N, THREE.RGBAFormat); V.mask.magFilter = THREE.LinearFilter; V.mask.minFilter = THREE.LinearFilter; V.mask.needsUpdate = true;
  V.over = new THREE.DataTexture(od, N, N, THREE.RGBAFormat); V.over.magFilter = THREE.LinearFilter; V.over.minFilter = THREE.LinearFilter; V.over.needsUpdate = true;
  const T = ['grass', 'dirt', 'rock', 'sand', 'field', 'road', 'snow'];
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, map: tex('grass'), normalMap: tex('grass_n', false), normalScale: new THREE.Vector2(0.9, 0.9) });
  m.onBeforeCompile = (sh) => {
    for (const t of T) { sh.uniforms['t_' + t] = { value: tex(t) }; sh.uniforms['n_' + t] = { value: tex(t + '_n', false) }; } sh.uniforms.mask = { value: V.mask }; sh.uniforms.over = { value: V.over }; sh.uniforms.HALF = { value: HALF }; sh.uniforms.NN = { value: N };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 w1; attribute vec4 w2; varying vec4 vW1; varying vec4 vW2; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW1 = w1; vW2 = w2; vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    const decl = T.map((t) => `uniform sampler2D t_${t}; uniform sampler2D n_${t};`).join('\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${decl}\nuniform sampler2D mask; uniform sampler2D over; uniform float HALF; uniform float NN; varying vec4 vW1; varying vec4 vW2; varying vec3 vWP;
      vec4 MK; vec4 OV;
      vec3 terrainCol(vec2 p){ vec2 u=p/4.0; float macro=texture2D(t_grass,p/37.0).g; float macro2=texture2D(t_dirt,p/61.0).r;
        vec3 gr = texture2D(t_grass,u*1.1).rgb*(0.8+0.5*macro); gr = mix(gr*vec3(1.12,1.0,0.7), gr, clamp(vW2.y*1.6,0.0,1.0));
        vec3 c = gr*vW1.x + texture2D(t_dirt,u*1.3).rgb*vW1.y + texture2D(t_rock,u*0.6).rgb*vW1.z*(0.85+0.3*macro2) + texture2D(t_sand,u*1.2).rgb*vW1.w;
        c = mix(c, texture2D(t_dirt,u*1.3).rgb*vec3(1.04,0.97,0.88), smoothstep(0.2,0.9,MK.b)*0.8);
        c = mix(c, texture2D(t_field,u*1.6).rgb, smoothstep(0.35,0.75,MK.g)); c = mix(c, texture2D(t_road,u*2.0).rgb, smoothstep(0.3,0.6,MK.r)*0.95); c = mix(c, texture2D(t_snow,u).rgb, vW2.x); return c; }
      vec3 terrainN(vec2 p){ vec2 u=p/4.0; vec3 nd = texture2D(n_dirt,u*1.3).xyz; vec3 n = texture2D(n_grass,u*1.1).xyz*vW1.x + nd*vW1.y + texture2D(n_rock,u*0.6).xyz*vW1.z + texture2D(n_sand,u*1.2).xyz*vW1.w;
        n = mix(n, nd, max(max(smoothstep(0.35,0.75,MK.g), smoothstep(0.3,0.6,MK.r)), smoothstep(0.2,0.9,MK.b)*0.8)); n = mix(n, vec3(0.5,0.5,1.0), vW2.x*0.6); return n*2.0-1.0; }`)
      .replace('#include <map_fragment>', 'vec2 tuv = (vWP.xz + HALF) / NN; MK = texture2D(mask, tuv); MK.a = texture2D(mask, tuv + (texture2D(t_dirt, vWP.xz / 7.0).rg - 0.5) * 1.6 / NN).a; OV = texture2D(over, tuv); diffuseColor.rgb *= terrainCol(vWP.xz); diffuseColor.rgb *= mix(1.0, 0.55, smoothstep(0.35, -0.2, vWP.y)); diffuseColor.rgb = mix(diffuseColor.rgb, OV.rgb, OV.a);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = terrainN(vWP.xz);'))
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(0.004, 0.0048, 0.006), smoothstep(0.15, 0.85, MK.a) * 0.86);\n#include <opaque_fragment>'); };
  terrain = new THREE.Mesh(g, m); terrain.receiveShadow = true; world.add(terrain); colAttr = null; }

// Вода — одна плоскость на всю карту на высоте 0.02. Цвет зависит от глубины: у берега светлее и прозрачнее, видно дно;
// у самого берега пена набегает полосами. Глубину шейдер берёт из V.wdep — высоты углов клеток S.H (как у сетки земли).
function buildWater() {
  const wn = tex('water_n', false), wn2 = wn.clone(); wn2.needsUpdate = true; wn.repeat.set(40, 40); wn2.repeat.set(17, 17); V.wn = [wn, wn2];
  // глубина под гладью в каждом углу клетки: байт 0…255 ↔ −0.5…2.6 (отрицательная — суша)
  const M1 = N + 1, dep = new Uint8Array(M1 * M1 * 4);
  for (let q = 0; q < M1 * M1; q++) { dep[q * 4] = Math.round(clamp((0.02 - S.H[q] + 0.5) / 3.1) * 255); dep[q * 4 + 3] = 255; }
  if (V.wdep) V.wdep.dispose();
  const dt = (V.wdep = new THREE.DataTexture(dep, M1, M1, THREE.RGBAFormat)); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshPhysicalMaterial({ color: 0x1f3d44, roughness: 0.06, metalness: 0, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35), clearcoat: 1, clearcoatRoughness: 0.12, clearcoatNormalMap: wn2, clearcoatNormalScale: new THREE.Vector2(0.25, 0.25), transparent: true, opacity: 0.93 }));
  water.material.onBeforeCompile = (sh) => { sh.uniforms.mask = { value: V.mask }; sh.uniforms.wdep = { value: dt }; sh.uniforms.uT = UT; sh.uniforms.HALF = { value: HALF }; sh.uniforms.NN = { value: N };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mask; uniform sampler2D wdep; uniform float uT; uniform float HALF; uniform float NN; varying vec3 vWP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wD = texture2D(wdep, (vWP.xz + HALF + 0.5) / (NN + 1.0)).r * 3.1 - 0.5; // глубина: < 0 под сушей, 0 — берег
        float wSh = 1.0 - smoothstep(0.0, 1.1, wD);                                    // мелководье
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.15, 0.13), wSh * 0.8);
        diffuseColor.a = mix(diffuseColor.a, 0.72, wSh);
        float wN = texture2D(normalMap, vNormalMapUv * 0.31).r;                       // рябь — из карты нормалей воды
        float wFoam = clamp(smoothstep(0.2, 0.0, wD) * smoothstep(-0.04, 0.0, wD) * (0.45 + 0.6 * sin(wD * 60.0 + uT * 2.4 + wN * 7.0)), 0.0, 1.0) * 0.8;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.64, 0.62), wFoam);
        diffuseColor.a = mix(diffuseColor.a, 0.97, wFoam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, wFoam);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - wFoam;')
      .replace('#include <opaque_fragment>', 'float fw = smoothstep(0.15, 0.85, texture2D(mask, (vWP.xz + HALF) / NN).a); outgoingLight = mix(outgoingLight, vec3(0.004, 0.0048, 0.006), fw * 0.86); diffuseColor.a = mix(diffuseColor.a, 1.0, fw);\n#include <opaque_fragment>'); };
  water.material.customProgramCacheKey = () => 'water-v18';
  water.rotation.x = -Math.PI / 2; water.position.y = 0.02; water.receiveShadow = true; world.add(water); }

export { buildTerrain, buildWater };
