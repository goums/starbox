import { LinearToneMapping, type PerspectiveCamera, type Scene, Vector2, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export function postfx(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
  const quality = new URLSearchParams(location.search).get("quality");
  const fixed = quality === "high" || quality === "medium" || quality === "low";
  let level = quality === "low" ? 3 : quality === "medium" ? 1 : 0;
  const composer = new EffectComposer(renderer);
  const render = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), .17, .32, 1.36);
  const output = new OutputPass();
  output.material.fragmentShader = output.material.fragmentShader.replace("// color space", `
    vec2 corner = vUv - .5;
    gl_FragColor.rgb *= 1. - .33 * smoothstep(.09, .52, dot(corner,corner));`);
  renderer.toneMapping = LinearToneMapping;
  renderer.toneMappingExposure = .97;
  renderer.info.autoReset = false;
  composer.addPass(render); composer.addPass(bloom); composer.addPass(output);
  let width = 1, height = 1, samples = 0, elapsed = 0;
  function resize(w: number, h: number) {
    width = w; height = h;
    const ratio = level === 0 ? Math.min(1.65, Math.max(1.18, devicePixelRatio)) : level === 3 ? .82 : 1;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio); composer.setSize(w, h);
    bloom.enabled = level < 2;
    samples = elapsed = 0;
  }
  return {
    resize,
    get level() { return level; },
    render(dt: number) {
      if (!fixed && level < 3) {
        elapsed += Math.min(dt, .1);
        if (++samples >= 45) {
          if (elapsed > samples * .022) { ++level; resize(width, height); }
          samples = elapsed = 0;
        }
      }
      renderer.info.reset();
      composer.render(dt);
    },
    dispose() {
      bloom.materialHighPassFilter.dispose();
      render.dispose(); bloom.dispose(); output.dispose(); composer.dispose();
    },
  };
}
