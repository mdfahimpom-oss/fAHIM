import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbMode } from '../types/studio';

interface AIOrbProps {
  mode?: OrbMode;
  audioLevel?: number;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

// Pre-allocated math helpers to avoid GC in the animation loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function AIOrb({ mode = 'idle', audioLevel = 0, className = '', size = 'lg' }: AIOrbProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<OrbMode>(mode);
  const audioRef = useRef<number>(audioLevel);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    audioRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(160, container.clientWidth || 320);
    const height = Math.max(160, container.clientHeight || 320);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 5.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // Studio environment reflection for metallic orbital gyroscope rings
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Lighting rig (warm key + cool fill + purple/blue rim)
    const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x0f172a, 0.9);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xf5f3ff, 2.2);
    keyLight.position.set(4, 5, 4);
    scene.add(keyLight);
    const purpleRim = new THREE.PointLight(0xa855f7, 8, 12);
    purpleRim.position.set(-2.6, 1.5, 2.2);
    scene.add(purpleRim);
    const blueRim = new THREE.PointLight(0x2563eb, 7, 12);
    blueRim.position.set(2.6, -1.5, 2.2);
    scene.add(blueRim);

    // Composite Hero Group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Inner plasma core with custom GLSL wave + Fresnel shader
    const coreGeo = new THREE.IcosahedronGeometry(1.12, 5);
    const coreUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0.25 },
      uColorA: { value: new THREE.Color('#8B5CF6') },
      uColorB: { value: new THREE.Color('#2563EB') },
      uColorC: { value: new THREE.Color('#E879F9') },
    };
    const coreMat = new THREE.ShaderMaterial({
      uniforms: coreUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uEnergy;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying float vWave;

        void main() {
          vec3 pos = position;
          float wave = sin(pos.x * 3.1 + uTime * 1.4) *
                       cos(pos.y * 2.8 - uTime * 1.1) *
                       sin(pos.z * 3.4 + uTime * 0.9);
          float pulse = sin(length(pos.xy) * 5.0 - uTime * 2.6) * 0.4;
          float disp = (wave * 0.085 + pulse * 0.025) * (0.7 + uEnergy * 1.8);
          pos += normal * disp;
          vWave = wave * 0.5 + 0.5;
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uEnergy;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform vec3 uColorC;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying float vWave;

        void main() {
          vec3 viewDir = normalize(vViewPos);
          float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.4);
          vec3 inner = mix(uColorB * 0.45, uColorA, smoothstep(0.15, 0.85, vWave));
          float band = sin(vWave * 10.0 - uTime * 2.2) * 0.5 + 0.5;
          vec3 base = mix(inner, uColorC, band * 0.25 * (0.6 + uEnergy));
          vec3 rim = mix(uColorB, uColorC, 0.55) * fresnel * (1.5 + uEnergy * 1.2);
          vec3 deepCore = vec3(0.05, 0.04, 0.14) * (1.0 - fresnel);
          vec3 finalCol = deepCore + base * 0.85 + rim;
          gl_FragColor = vec4(finalCol, 0.96);
        }
      `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);

    // 2. Geodesic lattice wireframe shell
    const latticeGeo = new THREE.IcosahedronGeometry(1.36, 2);
    const latticeMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      wireframe: true,
      transparent: true,
      opacity: 0.18,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    rootGroup.add(latticeMesh);

    // 3. Outer Fresnel atmosphere shell
    const haloGeo = new THREE.SphereGeometry(1.56, 32, 32);
    const haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      uniforms: {
        uGlowColor: { value: new THREE.Color('#8B5CF6') },
        uIntensity: { value: 0.65 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uGlowColor;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float rim = pow(0.62 - dot(normalize(vNormal), normalize(vViewPos)), 3.2);
          rim = clamp(rim, 0.0, 1.0);
          gl_FragColor = vec4(uGlowColor, rim * uIntensity);
        }
      `,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    rootGroup.add(haloMesh);

    // 4. Dual brushed metallic gyroscope rings + beacon nodes
    const ringMatA = new THREE.MeshStandardMaterial({
      color: 0xc4b5fd,
      metalness: 0.92,
      roughness: 0.2,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.35,
    });
    const ringMatB = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      metalness: 0.88,
      roughness: 0.25,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.35,
    });

    const ringGeoA = new THREE.TorusGeometry(1.76, 0.018, 16, 120);
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.rotation.x = Math.PI * 0.38;
    ringA.rotation.y = Math.PI * 0.14;
    rootGroup.add(ringA);

    const ringGeoB = new THREE.TorusGeometry(2.02, 0.012, 16, 120);
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.rotation.x = -Math.PI * 0.32;
    ringB.rotation.z = Math.PI * 0.2;
    rootGroup.add(ringB);

    // Accent beacon nodes mounted on rings
    const nodeGeo = new THREE.SphereGeometry(0.055, 16, 16);
    const nodeMatA = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xa855f7,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });
    const nodeMatB = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });
    const nodeA = new THREE.Mesh(nodeGeo, nodeMatA);
    nodeA.position.set(1.76, 0, 0);
    ringA.add(nodeA);

    const nodeB = new THREE.Mesh(nodeGeo, nodeMatB);
    nodeB.position.set(-2.02, 0, 0);
    ringB.add(nodeB);

    // 5. Instanced orbital energy particles
    const particleCount = 180;
    const particleGeo = new THREE.OctahedronGeometry(0.022, 0);
    const particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    const particles = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    particles.frustumCulled = false;

    const orbits: Array<{ r: number; theta: number; phi: number; speed: number; s: number }> = [];
    for (let i = 0; i < particleCount; i++) {
      const r = 1.6 + Math.random() * 0.95;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI * 0.92;
      const speed = (0.12 + Math.random() * 0.25) * (Math.random() > 0.5 ? 1 : -1);
      const s = 0.65 + Math.random() * 1.15;
      orbits.push({ r, theta, phi, speed, s });

      if (i % 3 === 0) _color.set('#A855F7');
      else if (i % 3 === 1) _color.set('#3B82F6');
      else _color.set('#E9D5FF');
      particles.setColorAt(i, _color);
    }
    if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
    rootGroup.add(particles);

    // Pointer tilt tracking
    let targetRotX = 0;
    let targetRotY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetRotY = nx * 0.35;
      targetRotX = ny * 0.25;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(120, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let elapsed = 0;
    let smoothEnergy = 0.25;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(0.05, clock.getDelta() || 0.016);
      const curMode = modeRef.current;
      const audio = audioRef.current;

      let targetEnergy = 0.22;
      let speedMult = 1.0;
      if (curMode === 'listening') {
        targetEnergy = 0.48 + audio * 0.9;
        speedMult = 1.45;
      } else if (curMode === 'thinking' || curMode === 'processing') {
        targetEnergy = 0.85;
        speedMult = 2.35;
      } else if (curMode === 'speaking') {
        targetEnergy = 0.65 + audio * 0.85 + Math.abs(Math.sin(elapsed * 7)) * 0.2;
        speedMult = 1.85;
      }

      elapsed += delta * speedMult;
      smoothEnergy = THREE.MathUtils.damp(smoothEnergy, targetEnergy, 6, delta);

      coreUniforms.uTime.value = elapsed;
      coreUniforms.uEnergy.value = smoothEnergy;
      haloMat.uniforms.uIntensity.value = 0.55 + smoothEnergy * 0.35;

      const scalePulse = 1 + smoothEnergy * 0.08 + Math.sin(elapsed * 2) * 0.015;
      coreMesh.scale.setScalar(scalePulse);
      coreMesh.rotation.y += delta * 0.22 * speedMult;

      latticeMesh.rotation.y -= delta * 0.16 * speedMult;
      latticeMesh.rotation.x += delta * 0.08 * speedMult;
      latticeMat.opacity = 0.14 + smoothEnergy * 0.18;

      ringA.rotation.z += delta * 0.38 * speedMult;
      ringB.rotation.z -= delta * 0.29 * speedMult;

      rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, targetRotY, 4, delta);
      rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, targetRotX, 4, delta);
      rootGroup.position.y = Math.sin(elapsed * 0.9) * 0.06;

      for (let i = 0; i < particleCount; i++) {
        const o = orbits[i];
        const a = o.theta + elapsed * o.speed;
        const rad = o.r + Math.sin(elapsed * 1.4 + i) * 0.05;
        _dummy.position.set(
          Math.cos(a) * Math.cos(o.phi) * rad,
          Math.sin(o.phi) * rad + Math.sin(elapsed + i) * 0.04,
          Math.sin(a) * Math.cos(o.phi) * rad
        );
        _dummy.rotation.set(a, elapsed * 0.8, 0);
        _dummy.scale.setScalar(o.s * (0.85 + smoothEnergy * 0.35));
        _dummy.updateMatrix();
        particles.setMatrixAt(i, _dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      coreGeo.dispose();
      coreMat.dispose();
      latticeGeo.dispose();
      latticeMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      ringGeoA.dispose();
      ringMatA.dispose();
      ringGeoB.dispose();
      ringMatB.dispose();
      nodeGeo.dispose();
      nodeMatA.dispose();
      nodeMatB.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const sizeClass =
    size === 'sm' ? 'w-32 h-32' : size === 'md' ? 'w-56 h-56' : 'w-72 h-72 sm:w-80 sm:h-80 lg:w-[360px] lg:h-[360px]';

  return (
    <div className={`relative flex items-center justify-center ${sizeClass} ${className}`}>
      <div className="absolute inset-0 rounded-full orb-glow-halo pointer-events-none" />
      <div ref={mountRef} className="relative z-10 w-full h-full" />
    </div>
  );
}
