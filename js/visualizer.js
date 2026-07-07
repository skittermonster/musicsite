// =========================================
// visualizer.js — Three.js scene, shaders,
// post-processing pipeline
// =========================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

let scene, camera, renderer, composer, mesh, material;
let customPass;
let clock;
let animationId = null;
let isRunning = false;

// Audio data (updated externally each frame)
let currentBass = 0;
let currentMid = 0;
let currentHigh = 0;

// Mouse tracking
let targetMouse = new THREE.Vector2(0, 0);
let currentMouse = new THREE.Vector2(0, 0);

// =========================================
// VERTEX SHADER
// =========================================
const vertexShader = `
  uniform float uTime;
  uniform float uBass;
  uniform float uMid;
  uniform vec2 uMouse;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vDisplacement;

  // Simplex-ish noise
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0/6.0, 1.0/3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
  }

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);

    // Multi-layered displacement
    float speed = uTime * 0.8;
    float bassIntensity = 0.5 + uBass * 3.5;

    float noise1 = snoise(position * 1.5 + speed) * 0.5;
    float noise2 = snoise(position * 3.0 - speed * 1.3) * 0.25;
    float noise3 = snoise(position * 6.0 + speed * 2.0) * 0.15 * uBass;

    // Digital glitch displacement that snaps
    float glitch = step(0.85, snoise(position * 8.0 + floor(uTime * 20.0))) * uBass * 0.6;

    // Avant-garde explosion: sharp spikes shooting out on heavy bass
    float spike = step(0.95, fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 45.164))) * 43758.5453)) * uBass * 3.0;

    // Mouse-directed glitch spikes
    // Calculate how closely the vertex normal aligns with the mouse position in 3D
    vec3 mouseDir = normalize(vec3(uMouse.x * 2.5, uMouse.y * 2.5, 1.0));
    float mouseAlign = max(0.0, dot(normal, mouseDir));
    // Create erratic spikes where alignment is high
    float mouseSpike = step(0.85, fract(sin(dot(position.xyz, vec3(1.0)) * 10.0 + uTime * 30.0) * 43758.5453)) * pow(mouseAlign, 4.0) * 2.0;

    float displacement = (noise1 + noise2 + noise3 + glitch + spike + mouseSpike) * bassIntensity;
    vDisplacement = displacement;

    // Entire mesh pulses with bass
    vec3 newPosition = position * (1.0 + uBass * 0.4) + normal * displacement;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
  }
`;

// =========================================
// FRAGMENT SHADER
// =========================================
const fragmentShader = `
  uniform float uTime;
  uniform float uBass;
  uniform float uMid;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vDisplacement;

  void main() {
    // Grid lines
    float gridX = step(0.96, fract(vUv.x * 20.0));
    float gridY = step(0.96, fract(vUv.y * 20.0));
    float grid = gridX + gridY;

    // Rim lighting
    float rim = 1.0 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0);
    rim = pow(rim, 2.0);

    // Base color — always visible dark red
    vec3 baseColor = vec3(0.12, 0.02, 0.02);

    // Highlight color — red that scales with bass
    vec3 redGlow = vec3(1.0, 0.0, 0.2) * (0.5 + uBass * 2.0);

    // Displacement-driven hot spots
    float hotSpot = smoothstep(0.3, 1.0, abs(vDisplacement));

    // Compose
    vec3 color = baseColor;
    color += redGlow * rim * (0.6 + uBass);
    color += redGlow * grid * 0.5;
    color += vec3(1.0, 0.2, 0.0) * hotSpot * uBass * 0.8;

    // Bright flash on heavy bass
    color += vec3(1.0, 0.0, 0.1) * smoothstep(0.7, 1.0, uBass) * 0.5;

    // Avant-garde toxic shift on peak bass
    if (uBass > 0.85 && fract(uTime * 10.0) > 0.5) {
       color.rgb = vec3(0.0, 1.0, 0.8) - color.rgb; // Invert to cyan
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

// =========================================
// POST-PROCESSING SHADER (Grunge Pass)
// =========================================
const GrungeShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0.0 },
    bass: { value: 0.0 },
    resolution: { value: new THREE.Vector2() },
    uMouse: { value: new THREE.Vector2() },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float bass;
    uniform vec2 resolution;
    uniform vec2 uMouse;
    varying vec2 vUv;

    float random(vec2 st) {
      return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;

      // Mouse parallax shift
      vec2 mouseOffset = uMouse * 0.02 * (1.0 + bass);
      uv -= mouseOffset;

      // Vertical tracking roll on heavy bass
      if (bass > 0.7) {
        float roll = random(vec2(floor(time * 5.0), 0.0));
        if (roll > 0.8) {
           uv.y = fract(uv.y + time * 2.0);
        }
      }

      // Avant-garde UV Slicing (Data Moshing simulation)
      if (bass > 0.6) {
        float sliceY = floor(uv.y * 30.0) / 30.0;
        float sliceOffset = (random(vec2(sliceY, time)) - 0.5) * bass * 0.4;
        uv.x += sliceOffset;
      }

      // Chromatic aberration — intensity scales with bass (extreme)
      float aberration = 0.01 + bass * 0.08;
      float r = texture2D(tDiffuse, uv + vec2(aberration, 0.0)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - vec2(aberration, 0.0)).b;
      vec4 color = vec4(r, g, b, 1.0);

      // Screen tear — random horizontal displacement on bass spikes (lower threshold, harder tear)
      if (bass > 0.3) {
        float tearChance = random(vec2(floor(uv.y * 80.0), floor(time * 20.0)));
        if (tearChance > 0.8) {
          float tearOffset = (random(vec2(time, uv.y)) - 0.5) * 0.3 * bass;
          color.rgb = texture2D(tDiffuse, fract(uv + vec2(tearOffset, 0.0))).rgb;
          // Red channel bleed on tear
          color.r += 0.8 * bass;
          // Sometimes drop green/blue entirely
          if (random(vec2(time)) > 0.5) {
             color.gb *= 0.1;
          }
        }
      }

      // Blocky digital corruption
      if (bass > 0.8) {
         vec2 blockUv = floor(uv * vec2(20.0, 20.0));
         if (random(blockUv + floor(time * 10.0)) > 0.9) {
            color.rgb = 1.0 - color.rgb; // invert small blocks
         }
      }

      // Vignette
      float vignette = 1.0 - smoothstep(0.2, 1.3, length(uv - 0.5) * 1.5);
      color.rgb *= vignette;

      // Film grain (stronger)
      float grain = random(uv + fract(time)) * 0.15;
      color.rgb += grain - 0.075;

      // Occasional full-frame flicker on massive bass
      if (bass > 0.85) {
        float flicker = random(vec2(floor(time * 40.0), 0.0));
        if (flicker > 0.7) {
           if (flicker > 0.85) {
              color.rgb = vec3(1.0, 0.0, 0.1); // Pure red flash
           } else {
              color.rgb = vec3(1.0) - color.rgb; // High-contrast negative
           }
        }
      }

      gl_FragColor = color;
    }
  `,
};

// =========================================
// INIT
// =========================================
export function initVisualizer() {
  const container = document.getElementById('canvas-container');
  if (!container) return;

  clock = new THREE.Clock();

  // Scene
  scene = new THREE.Scene();

  // Camera
  camera = new THREE.PerspectiveCamera(
    70,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  camera.position.z = 3.5;

  // Renderer
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  // Geometry — heavily subdivided icosahedron
  const geometry = new THREE.IcosahedronGeometry(1.5, 30);

  // Material — custom shader
  material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uMouse: { value: new THREE.Vector2() },
    },
    wireframe: false,
  });

  mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  // Post-processing
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  customPass = new ShaderPass(GrungeShader);
  customPass.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
  composer.addPass(customPass);

  // Resize and mouse handlers
  window.addEventListener('resize', onResize);
  window.addEventListener('mousemove', onMouseMove);

  // Start the loop
  isRunning = true;
  animate();
}

function onMouseMove(event) {
  targetMouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  targetMouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
}

function onResize() {
  if (!camera || !renderer || !composer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (customPass) {
    customPass.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
  }
}

// =========================================
// ANIMATION LOOP
// =========================================
function animate() {
  if (!isRunning) return;
  animationId = requestAnimationFrame(animate);

  const elapsed = clock.getElapsedTime();

  // Smooth mouse movement
  currentMouse.lerp(targetMouse, 0.08);

  // Update mesh rotation with mouse parallax
  if (mesh) {
    mesh.rotation.x = elapsed * 0.08 - currentMouse.y * 0.8;
    mesh.rotation.y = elapsed * 0.12 + currentMouse.x * 0.8;

    // Scale mesh wildly on bass drops
    const scale = 1.0 + currentBass * 0.5;
    mesh.scale.set(scale, scale, scale);
  }

  // Update shader uniforms
  if (material) {
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uBass.value = currentBass;
    material.uniforms.uMid.value = currentMid;
    material.uniforms.uMouse.value.copy(currentMouse);
  }

  // Update post-processing uniforms
  if (customPass) {
    customPass.uniforms.time.value = elapsed;
    customPass.uniforms.bass.value = currentBass;
    customPass.uniforms.uMouse.value.copy(currentMouse);
  }

  composer.render();
}

// =========================================
// PUBLIC API
// =========================================

/**
 * Feed audio data into the visualizer each frame.
 */
export function updateAudioData(bass, mid, high) {
  // Smooth the values for less jitter
  currentBass += (bass - currentBass) * 0.3;
  currentMid += (mid - currentMid) * 0.3;
  currentHigh += (high - currentHigh) * 0.3;
}

/**
 * Pause the render loop (saves GPU when scrolled away).
 */
export function pauseVisualizer() {
  isRunning = false;
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
}

/**
 * Resume the render loop.
 */
export function resumeVisualizer() {
  if (isRunning) return;
  isRunning = true;
  clock.start(); // Reset delta to avoid jump
  animate();
}

/**
 * Full cleanup — call when leaving the landing page permanently.
 */
export function destroyVisualizer() {
  pauseVisualizer();
  window.removeEventListener('resize', onResize);
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
  }
  if (composer) composer.dispose();
  scene = null;
  camera = null;
  renderer = null;
  composer = null;
}
