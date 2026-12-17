import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { CameraController } from './CameraController';

export type Quality = 'high' | 'low';

const EXPOSURE = 0.85;

/** Scene, lighting, sky, shadows and post-processing. */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraController;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private hemi = new THREE.HemisphereLight(0xbcd7ff, 0x5a6b45, 1.1);
  private sky = new Sky();
  private composer: EffectComposer | null = null;
  private bloom: BloomEffect | null = null;
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private envSky = new Sky();
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private lastEnvSun = -99;
  quality: Quality;
  /** Called when the browser takes the WebGL context away. */
  onContextLost: () => void = () => {};
  /** 0 = day, 1 = night. */
  night = 0;

  /** Tablet GPUs: cap resolution and use cheaper ambient occlusion. */
  private readonly touch: boolean;

  constructor(container: HTMLElement, quality: Quality = 'high', touch = false) {
    this.quality = quality;
    this.touch = touch;
    this.renderer = new THREE.WebGLRenderer({ antialias: quality === 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(this.pixelRatio(quality));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLost();
    });
    this.cam = new CameraController(this.renderer.domElement);

    this.scene.fog = new THREE.Fog(0xc9d8e6, 180, 520);
    this.sky.scale.setScalar(4000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.85;
    this.scene.add(this.sky);
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.sun.castShadow = true;
    // Tablets share little GPU memory: a 4096² shadow map alone needs 64 MB.
    const shadowSize = quality === 'high' && !touch ? 4096 : quality === 'high' || !touch ? 2048 : 1024;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 600;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.setupPipeline();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private setupPipeline(): void {
    this.composer?.dispose();
    this.composer = null;
    if (this.quality === 'low') {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = EXPOSURE;
      return;
    }
    try {
      this.buildComposer();
    } catch (err) {
      // Some mobile GPUs cannot run the post-processing chain: fall back to plain rendering.
      console.warn('Post-processing unavailable, using low quality', err);
      this.quality = 'low';
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = EXPOSURE;
    }
  }

  private buildComposer(): void {
    this.renderer.toneMapping = THREE.NoToneMapping;
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(this.scene, this.cam.camera));
    // Ambient occlusion needs four extra full-screen HDR buffers (~75 MB on an iPad screen):
    // tablets skip it so "Hoch" stays within Safari's graphics memory budget.
    if (!this.touch) {
      const ao = new N8AOPostPass(this.scene, this.cam.camera, window.innerWidth, window.innerHeight);
      ao.configuration.aoRadius = 1.6;
      ao.configuration.distanceFalloff = 0.6;
      ao.configuration.intensity = 2.6;
      ao.configuration.gammaCorrection = false;
      ao.setQualityMode('Medium');
      composer.addPass(ao);
    }
    this.bloom = new BloomEffect({ intensity: 0.6, luminanceThreshold: 0.9, luminanceSmoothing: 0.25, mipmapBlur: true });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    composer.addPass(new EffectPass(this.cam.camera, this.bloom, new VignetteEffect({ darkness: 0.35, offset: 0.3 }), tone));
    composer.addPass(new EffectPass(this.cam.camera, new SMAAEffect()));
    this.composer = composer;
  }

  private pixelRatio(q: Quality): number {
    return Math.min(window.devicePixelRatio, q === 'low' || this.touch ? 1.5 : 2);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.cam.resize(w, h);
  }

  /** dayTime in [0,1): 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  setTimeOfDay(dayTime: number): void {
    const angle = (dayTime - 0.25) * Math.PI * 2;
    const elevation = Math.sin(angle) * 0.72; // lower sun = longer, nicer shadows
    const azimuth = 0.6 + dayTime * 1.2;
    const sunDir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(Math.asin(elevation)), elevation, Math.sin(azimuth) * Math.cos(Math.asin(elevation))).normalize();
    const dayF = THREE.MathUtils.smoothstep(elevation, -0.12, 0.25);
    this.night = 1 - THREE.MathUtils.smoothstep(elevation, -0.18, 0.08);
    // Light follows the camera target so the shadow map covers what's visible.
    const t = this.cam.target;
    const lightDir = elevation > 0.05 ? sunDir : new THREE.Vector3(-0.3, 0.8, 0.4).normalize(); // moonlight
    this.sun.position.copy(t).addScaledVector(lightDir, 250);
    this.sun.target.position.copy(t);
    const ext = THREE.MathUtils.clamp(this.cam.distance * 1.1, 30, 170);
    const sc = this.sun.shadow.camera;
    if (sc.right !== ext) {
      sc.left = -ext;
      sc.right = ext;
      sc.top = ext;
      sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    const warm = THREE.MathUtils.smoothstep(elevation, 0, 0.35);
    this.sun.color.setRGB(1, 0.72 + 0.26 * warm, 0.5 + 0.44 * warm);
    this.sun.intensity = 2.1 * dayF + 0.3 * this.night;
    if (this.night > 0.5) this.sun.color.setRGB(0.6, 0.7, 1);
    this.hemi.intensity = 0.18 + 0.5 * dayF;
    this.hemi.color.setRGB(0.55 + 0.2 * dayF, 0.65 + 0.2 * dayF, 1);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sunDir);
    const fogDay = new THREE.Color(0xc6d6e4);
    const fogDusk = new THREE.Color(0xd9a77c);
    const fogNight = new THREE.Color(0x0d1522);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(fogDay).lerp(fogDusk, (1 - warm) * dayF * 0.6).lerp(fogNight, this.night);
    this.renderer.toneMappingExposure = EXPOSURE;
    // Re-bake reflections occasionally.
    if (Math.abs(elevation - this.lastEnvSun) > 0.05) {
      this.lastEnvSun = elevation;
      const eu = this.envSky.material.uniforms;
      eu.turbidity.value = 4;
      eu.rayleigh.value = 1.4;
      eu.sunPosition.value.copy(sunDir);
      this.envTarget?.dispose();
      this.envTarget = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      this.scene.environment = this.envTarget.texture;
      this.scene.environmentIntensity = 0.12 + 0.3 * dayF;
    }
    this.bloom && (this.bloom.intensity = 0.08 + this.night * 1.2);
  }

  render(dt: number): void {
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.cam.camera);
  }
}
