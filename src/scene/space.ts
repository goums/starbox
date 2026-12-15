import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group, HalfFloatType, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshLambertMaterial, Object3D, OrthographicCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { type Layout, random, tau } from "./layout";
import { stations } from "./station";

const screen = `
  varying vec2 vUv;
  void main(){
    vUv = uv;
    gl_Position = vec4(position.xy, .999999, 1.);
  }`;
const noise = `
  float hash(vec2 p){
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
               mix(hash(i+vec2(0,1)), hash(i+vec2(1)), f.x), f.y);
  }
  float fbm(vec2 p){
    float n = 0., amp = .53;
    for (int i = 0; i < 7; i++) {
      n += amp * noise(p);
      amp *= .5;
      p = mat2(1.66, 1.21, -1.21, 1.66) * p + 3.71;
    }
    return n;
  }`;

function clouds(renderer: WebGLRenderer) {
  const target = new WebGLRenderTarget(1280, 800, { type: HalfFloatType, depthBuffer: false });
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    vertexShader: screen,
    fragmentShader: `${noise}
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - .5) * vec2(5.5, 3.6);
        float flow = fbm(p * 1.4 + 12.);
        float haze = fbm(p * 2.7 + vec2(flow, -flow) * 1.8);
        float band = exp(-1.55 * abs(p.y - p.x * .53 + flow * 2.3 - 1.));
        float folds = pow(abs(haze - .62), .6);
        float wisps = fbm(p * 6.3 + 2.6 * haze);
        float dust = pow(max(0., haze * 1.6 - wisps * .39), 2.);
        vec3 nebula = mix(vec3(.008,.084,.135), vec3(.076,.027,.17), smoothstep(-1.5,1.,p.x));
        nebula += vec3(.117,.008,.065) * smoothstep(.46,.85,flow);
        vec3 sky = vec3(.0011,.0027,.01) + vec3(.001,.002,.007)*vUv.y;
        sky += nebula * (.033 + band * (dust + .06)) * (.17 + 1.28 * folds);
        gl_FragColor = vec4(sky,1.);
      }`,
  }));
  scene.add(quad);
  renderer.setRenderTarget(target);
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); quad.material.dispose();
  return target;
}

export function backdrop(renderer: WebGLRenderer) {
  const group = new Group(), texture = clouds(renderer);
  const time = { value: 0 }, shift = { value: new Vector2() }, aspect = { value: 1 }, pixel = { value: 1 };
  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { nebula: { value: texture.texture }, shift, aspect, time },
    depthTest: false, depthWrite: false, vertexShader: screen,
    fragmentShader: `${noise}
      varying vec2 vUv;
      uniform sampler2D nebula;
      uniform vec2 shift;
      uniform float aspect, time;
      void main() {
        vec3 color = texture2D(nebula, .1 + vUv * .8 + shift * .25).rgb;
        vec2 scale = vec2(aspect, 1.);
        vec2 p = ((vUv - vec2(.074,.814)) * scale + shift * .42) / .119;
        p = mat2(.966,-.259,.259,.966) * p;
        float d = length(p);
        if (d < 2.55) {
          float ring = length(p * vec2(1.,4.25));
          vec3 light = normalize(vec3(1.,.49,.18));
          float edge = max(0., d - 1.);
          color += vec3(.026,.083,.23) * exp(-edge * 8.) * clamp(.52 + p.x*.4,0.,1.);
          if (d < 1.) {
            vec3 n = vec3(p, sqrt(1.-d*d));
            float latitude = n.y - .14*n.z;
            float swirls = noise(p * vec2(3.,12.) + time * .015);
            float band = noise(vec2(latitude * 13. + swirls * .47, 2.3));
            float vein = noise(vec2(latitude * 53. + swirls * 1.27, 10.));
            float lum = smoothstep(-.32,1.,dot(n,light));
            vec3 gas = mix(vec3(.068,.092,.245), vec3(.29,.39,.69), .73*band+.27*vein);
            gas += vec3(.19,.065,.068) * smoothstep(.61,.77,band);
            vec3 rim = vec3(.22,.54,.96) * pow(1.-n.z,3.6) * (.2+lum);
            color = vec3(.006,.011,.032) + gas * (.026 + .72*lum) + rim;
          }
          if ((d > 1. || p.y < 0.) && ring > 1.26 && ring < 2.16) {
            float belts = smoothstep(1.26,1.51,ring) * (1.-smoothstep(1.96,2.16,ring));
            belts *= .56 + .38 * noise(vec2(ring * 81.,2.));
            if (ring > 1.72 && ring < 1.78 || ring > 1.94 && ring < 1.96) belts *= .21;
            color = mix(color, vec3(.32,.39,.65), belts * (.49 + p.x*.16));
          }
        }
        vec2 s = (vUv - vec2(.91,.77)) * scale + shift * .32;
        float r = length(s);
        color += vec3(1.,.56,.26) * (.19*exp(-r*21.) + 1.5*exp(-r*93.) + 5.*(1.-smoothstep(.006,.01,r)));
        color += vec3(.78,.42,.22) * exp(-abs(s.y)*530. - abs(s.x)*15.);
        color += vec3(.14,.085,.037) * exp(-abs(r-.061)*940.);
        gl_FragColor = vec4(color,1.);
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -100; group.add(sky);
  const rng = random(86428);
  const stars = [4400, 1350, 260].map((count, i) => {
    const coords = new Float32Array(count * 3);
    for (let j = 0; j < coords.length; j++) coords[j] = rng();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(coords, 3));
    const material = new ShaderMaterial({
      uniforms: { time, shift, aspect, pixel, layer: { value: i } },
      blending: AdditiveBlending, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float time, aspect, layer, pixel;
        uniform vec2 shift;
        varying vec3 light;
        void main(){
          float seed = position.z;
          vec2 ratio = vec2(aspect,1.);
          vec2 uv = fract(position.xy - shift * (.38 + layer*.34) / ratio);
          float planet = length((uv - vec2(.074,.814)) * ratio + shift*.42);
          float blink = .8 + .2 * sin(time * (seed+.42) + seed * 1000.);
          light = mix(vec3(.48,.74,1.), vec3(1.,.76,.61), seed*seed);
          light *= blink * (.24 + pow(seed,7.) * 1.1) * (.53 + layer*.8) * smoothstep(.119,.124,planet);
          gl_Position = vec4(uv*2.-1., .999998, 1.);
          gl_PointSize = (1.2 + seed + layer*layer*1.13) * pixel;
        }`,
      fragmentShader: `
        varying vec3 light;
        void main(){
          vec2 p = gl_PointCoord * 2.-1.;
          float r = dot(p,p);
          gl_FragColor = vec4(light * (exp(-r*11.) + .12*exp(-r*3.)), 1.);
        }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false; points.renderOrder = -30;
    group.add(points);
    return { points, count };
  });
  return {
    group,
    update(t: number, x: number, z: number, yaw: number, ratio: number, sparse: boolean) {
      time.value = t; aspect.value = ratio; pixel.value = renderer.getPixelRatio();
      shift.value.set(Math.sin(t * .036) * .018 + .11 * Math.sin(yaw) + .085 * Math.tanh(x / 90),
        Math.cos(t * .048) * .012 - .074 * Math.tanh(z / 90) + .04 * (1 - Math.cos(yaw)));
      for (const layer of stars) layer.points.geometry.setDrawRange(0, sparse ? Math.ceil(layer.count * .4) : layer.count);
    },
    dispose() {
      texture.dispose(); sky.material.dispose(); sky.geometry.dispose();
      for (const { points } of stars) { points.material.dispose(); points.geometry.dispose(); }
    },
  };
}

export function sector(map: Layout, previous: Layout) {
  const group = new Group(), ports = stations(map.bases), time = { value: 0 };
  const old = new Map(previous.bases.map(b => [b.key, b]));
  const shifts = map.bases.flatMap(b => {
    const start = old.get(b.key);
    return start && (start.x !== b.x || start.z !== b.z) ? [{ b, start, x: b.x, z: b.z }] : [];
  });
  let progress = 0;
  const rng = random(2271), size = Math.max(map.width, map.depth);
  const grid = new Mesh(new PlaneGeometry((size + 12) * 2, (size + 12) * 2).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      varying vec2 coord, edge;
      void main() {
        coord = position.xz / 4.; edge = uv*2.-1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord, edge;
      void main(){
        vec2 a = abs(fract(coord - .5)-.5) / fwidth(coord);
        float grid = 1.-smoothstep(.0, .91, min(a.x,a.y));
        float crosshair = 1.-smoothstep(1.,3.,max(a.x,a.y));
        float fade = 1.-smoothstep(.51,1.12,length(edge));
        gl_FragColor = vec4(.11,.61,1., fade*(.019*grid + .031*crosshair));
      }`,
  }));
  grid.position.y = -1.65; grid.renderOrder = -20;
  const beam = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: { time }, depthWrite: false, transparent: true, blending: AdditiveBlending,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform float time;
      void main(){
        float d = abs(coord.y-.5);
        float pulse = exp(-abs(coord.x - fract(.16*time)) * 39.);
        float line = exp(-d*24.) + .14*exp(-d*6.);
        gl_FragColor = vec4(.17,.65,1.,line*(.21+2.17*pulse));
      }`,
  }), map.roads.length);
  const pose = new Object3D();
  function lanes() {
    for (let i = 0; i < map.roads.length; i++) {
      const [a, b] = map.roads[i];
      pose.position.set((a.x + b.x) / 2, -.6, (a.z + b.z) / 2);
      pose.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
      pose.scale.set(Math.hypot(b.x - a.x, b.z - a.z), 1, 1.6);
      pose.updateMatrix(); beam.setMatrixAt(i, pose.matrix);
    }
    beam.instanceMatrix.needsUpdate = true;
  }
  lanes();
  const rock = new IcosahedronGeometry(1, 0);
  const field = new InstancedMesh(rock, new MeshLambertMaterial({ flatShading: true }), 188);
  const tone = new Color();
  const rocks = Array.from({ length: field.count }, (_, i) => {
    const a = rng() * tau, r = 1.06 + rng() * .47;
    const x = (map.width + 6) * r * Math.sin(a), z = (map.depth + 6) * r * Math.cos(a);
    const y = -rng() * 8 - 1, s = (.16 + rng() ** 4 * 1.37) * Math.min(1.6, size / 26);
    field.setColorAt(i, tone.set(i % 4 ? "#49536b" : "#645c6c").multiplyScalar(.4 + rng() * .64));
    return { x, y, z, s, a, rate: .018 + rng() * .087 };
  });
  const dustCoords = new Float32Array(420 * 3);
  for (let i = 0; i < dustCoords.length; i += 3) {
    dustCoords[i] = (rng() * 2 - 1) * map.width;
    dustCoords[i + 1] = rng() * 7 - 2;
    dustCoords[i + 2] = (rng() * 2 - 1) * map.depth;
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute("position", new Float32BufferAttribute(dustCoords, 3));
  const dust = new Points(dustGeo, new ShaderMaterial({
    uniforms: { time }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      uniform float time;
      varying float alpha;
      void main() {
        float p = position.x + position.y;
        vec3 q = position + vec3(sin(.19*time+p), cos(.41*time+p), cos(.34*time+p));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(q,1.);
        gl_PointSize = clamp(64./gl_Position.w, 1., 4.);
        alpha = .16 + .13*sin(1.4*time+p);
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){ gl_FragColor = vec4(.43,.93,1.,alpha * max(0.,1.-length(gl_PointCoord-.5)*2.)); }`,
  }));
  group.add(grid, ports.group, beam, field, dust);
  return {
    group,
    update(t: number, dt: number) {
      const moving = shifts.length > 0 && progress < 1;
      if (moving) {
        progress = Math.min(1, progress + dt / .83);
        const k = progress * progress * (3 - 2 * progress);
        for (const { b, start, x, z } of shifts) {
          b.x = start.x + (x - start.x) * k;
          b.z = start.z + (z - start.z) * k;
        }
        lanes();
      }
      time.value = t; ports.update(t, moving);
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i];
        pose.position.set(r.x, r.y, r.z);
        pose.rotation.set(r.a, r.a + t * r.rate, t * r.rate);
        pose.scale.set(r.s, r.s * .73, r.s * 1.19);
        pose.updateMatrix(); field.setMatrixAt(i, pose.matrix);
      }
      field.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      ports.dispose(); beam.dispose(); field.dispose();
      for (const mesh of [grid, beam, field, dust]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
