import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Mesh, Object3D, PlaneGeometry, Points, ShaderMaterial, Vector2, type WebGLRenderer,
} from "three";
import { random, tau } from "./layout";

const skyShader = `
  varying vec2 vUv;
  uniform vec2 shift;
  uniform float aspect;

  float mist(vec2 p, vec2 size, float tilt) {
    p.y += p.x * tilt;
    p /= size;
    return 1. - smoothstep(0., 1., dot(p,p));
  }

  void main() {
    vec2 uv = vUv + shift * .15;
    vec3 sky = vec3(.0021,.0042,.0108);
    sky += vec3(.001,.007,.014) * mist(uv - vec2(.05,.58), vec2(.45,.29), -.81);
    sky += vec3(.001,.006,.009) * mist(uv - vec2(.14,.57), vec2(.26,.11), -.64);
    sky += vec3(.006,.005,.014) * mist(uv - vec2(.94,.39), vec2(.48,.34), -.95);
    sky += vec3(.002,.004,.009) * mist(uv - vec2(.83,.38), vec2(.34,.13), -.79);
    sky += vec3(.001,.004,.006) * mist(uv - vec2(.32,.01), vec2(.43,.23), .39);

    vec2 p = (vUv - vec2(.918,.785)) * vec2(aspect,1.) + shift * .26;
    float d = length(p);
    if (d < .145) {
      vec3 glow = vec3(1.,.72,.45);
      sky += glow * .042 * pow(1. - d / .145, 4.);
      float disc = max(max(abs(p.x),abs(p.y)), dot(abs(p),vec2(.707)));
      float ray = max(abs(p.x), abs(p.y)) + min(abs(p.x), abs(p.y)) * 4.;
      sky += glow * .29 * (1. - smoothstep(.027,.033,ray));
      sky += glow * .043 * (1. - smoothstep(.023,.024,disc));
      sky += glow * .19 * (1. - smoothstep(.015,.016,disc));
      sky += glow * 1.65 * (1. - smoothstep(.009,.0105,disc));
    }
    gl_FragColor = vec4(sky,1.);
  }`;

const orbitShader = `
  uniform float aspect;
  uniform vec2 shift;
  varying vec3 light;
  void main() {
    vec3 p = (instanceMatrix * vec4(position,1.)).xyz;
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    float sun = dot(n, normalize(vec3(1.,.52,-.24)));
    #ifdef HULL
      light = instanceColor * (.36 + .64 * max(0.,sun));
    #else
      float band = .09 + .13 * step(-.42,sun) + .26 * step(.08,sun) + .42 * step(.55,sun);
      light = instanceColor * band * (.88 + .32 * sun + .13 * n.y);
      light += vec3(.003,.006,.016) * (1. - n.y);
      light += vec3(.046,.087,.12) * step(n.z,.31) * (.19 + max(0.,sun));
    #endif
    vec2 uv = vec2(.081,.796) + (p.xy * min(.116,aspect*.082) - shift*.56) / vec2(aspect,1.);
    gl_Position = vec4(uv*2.-1., .99994 - p.z*.00002, 1.);
  }`;

function orbit(uniforms: { shift: { value: Vector2 }; aspect: { value: number } }) {
  const material = (hull: boolean) => new ShaderMaterial({
    uniforms, defines: hull ? { HULL: 1 } : {},
    vertexShader: orbitShader,
    fragmentShader: `varying vec3 light; void main() { gl_FragColor = vec4(light,1.); }`,
  });
  const worlds = new InstancedMesh(new IcosahedronGeometry(1, 3), material(false), 3);
  worlds.geometry.computeVertexNormals();
  const pose = new Object3D(), tone = new Color();
  function globe(i: number, x: number, y: number, size: number, color: string) {
    pose.rotation.set(.2, .4, -.22 + i);
    pose.position.set(x, y, 0); pose.scale.setScalar(size); pose.updateMatrix();
    worlds.setMatrixAt(i, pose.matrix); worlds.setColorAt(i, tone.set(color));
  }
  globe(0, 0, 0, 1, "#547794");
  globe(1, 1.37, -.85, .24, "#737893");
  globe(2, .93, -1.23, .105, "#54758c");

  const ring = new InstancedMesh(new BoxGeometry(), material(true), 32 * 4);
  let count = 0;
  function girder(angle: number, radius: number, width: number, length: number, height: number, color: string) {
    pose.position.set(0, 0, 0);
    pose.rotation.set(-1.22, 0, .34, "ZXY");
    pose.rotateZ(angle); pose.translateX(radius);
    pose.scale.set(width, length, height); pose.updateMatrix();
    ring.setMatrixAt(count, pose.matrix); ring.setColorAt(count++, tone.set(color));
  }
  for (let i = 0; i < 32; i++) {
    if (i === 1 || i === 13 || i === 14 || i === 24 || i === 25) continue;
    const a = i * tau / 32;
    girder(a, 1.64, .126, .31, .072, "#495c73");
    girder(a, 1.77, .04, .32, .035, "#738fa4");
    if (i % 4 === 0 || i === 23 || i === 26) {
      girder(a, 1.67, .31, .14, .128, "#687991");
      girder(a, 1.83, .055, .07, .078, "#6bafc2");
    }
  }
  girder(4.66, 1.79, .06, .09, .075, "#425875");
  girder(4.77, 1.55, .035, .058, .05, "#567689");
  girder(4.93, 1.91, .04, .06, .06, "#425875");
  ring.count = count;
  return { worlds, ring };
}

export function backdrop(renderer: WebGLRenderer) {
  const group = new Group();
  const shift = { value: new Vector2() }, aspect = { value: 1 }, pixel = { value: 1 };
  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { shift, aspect }, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy,1.,1.); }`,
    fragmentShader: skyShader,
  }));
  sky.renderOrder = -100;
  const { worlds, ring } = orbit({ shift, aspect });
  const rng = random(86428);
  const stars = [740, 300, 68].map((count, i) => {
    const coords = new Float32Array(count * 3);
    for (let j = 0; j < coords.length; j++) coords[j] = rng();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(coords, 3));
    const material = new ShaderMaterial({
      uniforms: { shift, aspect, pixel, layer: { value: i } },
      blending: AdditiveBlending, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float aspect, layer, pixel;
        uniform vec2 shift;
        varying vec3 light;
        void main(){
          float seed = position.z;
          vec2 uv = fract(position.xy - shift * (.21 + layer*.44) / vec2(aspect,1.));
          light = mix(vec3(.48,.73,1.), vec3(1.,.86,.7), seed*seed);
          light *= (.09 + .47 * seed*seed) * (.75 + layer*.5);
          gl_Position = vec4(uv*2.-1., .999998, 1.);
          gl_PointSize = (1.5 + seed*.95 + layer*.68) * pixel;
        }`,
      fragmentShader: `
        varying vec3 light;
        void main() {
          vec2 p = gl_PointCoord * 2.-1.;
          gl_FragColor = vec4(light * exp(-dot(p,p)*4.5), 1.);
        }`,
    });
    const points = new Points(geometry, material);
    points.renderOrder = -30;
    return points;
  });
  const layers = [sky, worlds, ring, ...stars];
  for (const layer of layers) layer.frustumCulled = false;
  group.add(...layers);
  return {
    group,
    update(t: number, x: number, z: number, yaw: number, ratio: number, quality: number) {
      aspect.value = ratio; pixel.value = renderer.getPixelRatio();
      shift.value.set(Math.sin(t * .025) * .01 + .09 * Math.sin(yaw) + .086 * Math.tanh(x / 90),
        Math.cos(t * .035) * .008 - .074 * Math.tanh(z / 90) + .04 * (1 - Math.cos(yaw)));
      stars[2].visible = quality < 1;
      ring.visible = quality < 2;
      stars[1].visible = quality < 3;
    },
    dispose() {
      worlds.dispose(); ring.dispose();
      for (const layer of layers) { layer.material.dispose(); layer.geometry.dispose(); }
    },
  };
}
