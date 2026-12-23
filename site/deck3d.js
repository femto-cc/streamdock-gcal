import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const COLS = 3;
const ROWS = 2;
const KEY_COUNT = COLS * ROWS;

const KEY_SIZE = 0.68;
const KEY_GAP = 0.14;
const CAP_DEPTH = 0.098;
const PRESS_DEPTH = 0.056;
const GRID_W = COLS * KEY_SIZE + (COLS - 1) * KEY_GAP;
const GRID_H = ROWS * KEY_SIZE + (ROWS - 1) * KEY_GAP;

const BODY_W = GRID_W + 0.3;
const BODY_H = GRID_H + 0.3;
const BODY_D = 0.36;
const DECK_TILT_RAD = -0.42;

const TEX_SIZE = 256;

const ACRYLIC_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vLocalViewDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vLocalPos = position;
    vLocalNormal = normalize(normal);

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    // Camera position transformed into keycap local space for exact Snell refraction
    vec3 localCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    vLocalViewDir = normalize(localCam - position);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ACRYLIC_FRAG = /* glsl */ `
  uniform sampler2D uScreenTex;
  uniform float uHover;
  uniform float uPressDepth;
  uniform float uKeySize;
  uniform float uCapDepth;

  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vLocalViewDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  // Crisp studio softbox environment evaluated analytically for razor-sharp acrylic highlights
  vec3 sampleStudioEnv(vec3 dir) {
    vec3 d = normalize(dir);
    vec3 col = mix(vec3(0.025, 0.032, 0.048), vec3(0.06, 0.075, 0.105), smoothstep(-0.3, 0.8, d.y));

    // Main overhead rectangular softbox (tilted slightly to create diagonal sheen across keys)
    if (d.y > 0.12) {
      vec2 p = d.xz / max(d.y, 0.12);
      // Rotate softbox slightly for natural product-photography reflection line
      float c = 0.94;
      float s = 0.34;
      vec2 rp = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
      vec2 box = smoothstep(vec2(1.45, 0.55), vec2(0.85, 0.22), abs(rp - vec2(0.25, 0.48)));
      float softbox = box.x * box.y;
      col += vec3(1.55, 1.62, 1.78) * softbox;

      // Secondary narrow key strip reflection
      vec2 strip = smoothstep(vec2(1.9, 0.18), vec2(1.3, 0.04), abs(rp - vec2(-0.55, -0.55)));
      col += vec3(0.85, 0.92, 1.15) * strip.x * strip.y;
    }

    // Cool left rim light strip (catches beveled acrylic edges)
    float leftRim = pow(max(dot(d, normalize(vec3(-0.82, 0.44, 0.36))), 0.0), 28.0);
    col += vec3(0.85, 1.15, 1.65) * leftRim * 1.4;

    // Warm right-top key highlight
    float rightKey = pow(max(dot(d, normalize(vec3(0.72, 0.56, 0.41))), 0.0), 42.0);
    col += vec3(1.6, 1.45, 1.28) * rightKey * 1.3;

    // Subtle cool lower bounce from desk
    float bounce = pow(max(dot(d, normalize(vec3(0.0, -0.65, 0.76))), 0.0), 6.0);
    col += vec3(0.07, 0.09, 0.13) * bounce;

    return col;
  }

  // Sample the recessed LCD with internal total-reflection mirroring along the acrylic walls
  vec3 sampleRefractedLcd(vec3 origin, vec3 rayDir, float lcdZ, float screenSpan, out float travelDist, out float edgeMask) {
    float denom = max(-rayDir.z, 0.14);
    travelDist = max((origin.z - lcdZ) / denom, 0.0);
    vec2 hitXY = origin.xy + rayDir.xy * travelDist;

    vec2 uv = hitXY / screenSpan + 0.5;

    // Rounded-rect signed distance outside active LCD aperture [0,1]
    vec2 centered = abs(uv - 0.5) - (0.5 - 0.09);
    float outDist = max(length(max(centered, 0.0)) + min(max(centered.x, centered.y), 0.0) - 0.09, 0.0);

    vec2 clampedUv = clamp(uv, 0.008, 0.992);
    vec3 directCol = texture2D(uScreenTex, clampedUv).rgb;

    // Crisp recessed LCD window surrounded by a dark matte hardware bezel + subtle acrylic light bleed
    float activeWindow = 1.0 - smoothstep(0.0, 0.028, outDist);
    float wallGlow = exp(-outDist * 10.5) * 0.18;

    edgeMask = 1.0 - activeWindow;
    vec3 housingDark = vec3(0.012, 0.014, 0.02);
    return mix(housingDark + directCol * wallGlow, directCol, activeWindow);
  }

  void main() {
    vec3 N = normalize(vLocalNormal);
    vec3 V = normalize(vLocalViewDir);
    vec3 Nw = normalize(vWorldNormal);
    vec3 Vw = normalize(cameraPosition - vWorldPos);

    // LCD sits fixed behind the keycap; pressing down brings the acrylic closer and shrinks the tile image
    float pressT = clamp(uPressDepth / 0.056, 0.0, 1.0);
    float lcdZ = -uCapDepth * 0.42 + uPressDepth;
    float screenSpan = uKeySize * (0.72 - 0.065 * pressT);

    // Slightly stronger refraction bend near the curved bevel shoulders for unmistakable acrylic distortion
    float shoulder = 1.0 - clamp(N.z, 0.0, 1.0);
    vec3 Nrefract = normalize(vec3(N.xy * (1.0 + shoulder * 0.35), max(N.z, 0.08)));

    // Chromatic dispersion across PMMA acrylic IOR (1.482 - 1.512)
    vec3 rayR = refract(-V, Nrefract, 1.0 / 1.480);
    vec3 rayG = refract(-V, Nrefract, 1.0 / 1.496);
    vec3 rayB = refract(-V, Nrefract, 1.0 / 1.516);

    // Guard against total internal reflection on extreme grazing side faces
    if (length(rayR) < 0.001) rayR = reflect(-V, N);
    if (length(rayG) < 0.001) rayG = reflect(-V, N);
    if (length(rayB) < 0.001) rayB = reflect(-V, N);

    float distR, distG, distB;
    float edgeR, edgeG, edgeB;

    vec3 colR = sampleRefractedLcd(vLocalPos, rayR, lcdZ, screenSpan, distR, edgeR);
    vec3 colG = sampleRefractedLcd(vLocalPos, rayG, lcdZ, screenSpan, distG, edgeG);
    vec3 colB = sampleRefractedLcd(vLocalPos, rayB, lcdZ, screenSpan, distB, edgeB);

    // Subtle dispersion mostly visible along the curved acrylic bevels, keeping center text razor-sharp
    float dispStrength = smoothstep(0.06, 0.55, shoulder);
    vec3 centerSharp = colG;
    vec3 dispersed = vec3(colR.r, colG.g, colB.b);
    vec3 transmitted = mix(centerSharp, dispersed, dispStrength * 0.85);

    // Beer-Lambert optical acrylic absorption (subtle cool glass tint at thick grazing paths)
    vec3 absorption = exp(-distG * vec3(0.55, 0.42, 0.28));
    transmitted *= absorption;

    // Slight IPS backlight lift + hover feedback
    float backlight = 1.08 + uHover * 0.16;
    transmitted *= backlight;

    // Subtle dark vignette at the very bottom skirt of the side walls
    float skirtShade = smoothstep(-uCapDepth * 0.52, -uCapDepth * 0.12, vLocalPos.z);
    transmitted *= mix(0.32, 1.0, skirtShade);

    // Physical Schlick Fresnel for PMMA acrylic (F0 = 0.04)
    float NdotV = max(dot(Nw, Vw), 0.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.6);

    // Crisp studio reflection off the pillowed acrylic surface and rounded bevels
    vec3 Rw = reflect(-Vw, Nw);
    vec3 envRefl = sampleStudioEnv(Rw);

    // Sharp micro-bevel specular highlight from key & rim lights
    vec3 keyDir = normalize(vec3(3.8, 6.2, 4.8) - vWorldPos);
    vec3 rimDir = normalize(vec3(-4.6, 3.8, -2.8) - vWorldPos);
    vec3 Hkey = normalize(keyDir + Vw);
    vec3 Hrim = normalize(rimDir + Vw);

    float specTight = pow(max(dot(Nw, Hkey), 0.0), 190.0) * 1.45;
    float specBroad = pow(max(dot(Nw, Hkey), 0.0), 28.0) * 0.14;
    float specRim = pow(max(dot(Nw, Hrim), 0.0), 90.0) * 0.65;

    // Thin bright internal edge-catch line along the molded acrylic shoulder
    float bevelBand = smoothstep(0.18, 0.58, shoulder) * smoothstep(0.96, 0.62, shoulder);
    vec3 acrylicEdgeCatch = vec3(0.42, 0.52, 0.68) * bevelBand * (0.11 + 0.225 * fresnel);

    // Combine transmitted backlit LCD + Fresnel reflections + specular highlights
    vec3 finalCol = transmitted * (1.0 - fresnel * 0.46)
      + envRefl * (0.045 + fresnel * 0.92)
      + vec3(1.0, 0.97, 0.94) * (specTight * 1.15 + specBroad * 0.75)
      + vec3(0.72, 0.85, 1.0) * specRim
      + acrylicEdgeCatch;

    gl_FragColor = vec4(finalCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function traceRoundedRect(target, w, h, r, cx = 0, cy = 0) {
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  target.moveTo(cx - hw + rad, cy - hh);
  target.lineTo(cx + hw - rad, cy - hh);
  target.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + rad);
  target.lineTo(cx + hw, cy + hh - rad);
  target.quadraticCurveTo(cx + hw, cy + hh, cx + hw - rad, cy + hh);
  target.lineTo(cx - hw + rad, cy + hh);
  target.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - rad);
  target.lineTo(cx - hw, cy - hh + rad);
  target.quadraticCurveTo(cx - hw, cy - hh, cx - hw + rad, cy - hh);
  return target;
}

function createPillowedKeycapGeometry(size, depth) {
  const bevel = 0.028;
  const innerSize = size - bevel * 2;
  const innerRadius = 0.115;
  const coreDepth = Math.max(depth - bevel * 2, 0.01);

  const shape = traceRoundedRect(new THREE.Shape(), innerSize, innerSize, innerRadius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: 20,
  });
  geo.translate(0, 0, -coreDepth / 2);

  const pos = geo.attributes.position;
  const half = size * 0.5;
  const halfD = depth * 0.5;

  // Gently dome the front face like a real molded acrylic keycap so reflections roll organically
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0) {
      const nx = x / half;
      const ny = y / half;
      const r2 = Math.min(nx * nx + ny * ny, 1.4);
      const frontWeight = Math.min(z / halfD, 1.0);
      const dome = Math.max(0, 1.0 - r2 * 0.72) * 0.011 * frontWeight * frontWeight;
      pos.setZ(i, z + dome);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createDarkStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06080c);

  const topBox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.5, 2.7), side: THREE.DoubleSide }),
  );
  topBox.position.set(1.5, 7.5, 3.5);
  topBox.rotation.x = Math.PI / 2.4;
  topBox.rotation.z = -0.22;
  envScene.add(topBox);

  const leftStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.5, 2.2), side: THREE.DoubleSide }),
  );
  leftStrip.position.set(-9, 3, 2);
  leftStrip.rotation.y = Math.PI / 2.3;
  envScene.add(leftStrip);

  const rightStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.35, 1.2), side: THREE.DoubleSide }),
  );
  rightStrip.position.set(9.5, 2, 3);
  rightStrip.rotation.y = -Math.PI / 2.3;
  envScene.add(rightStrip);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  for (const mesh of [topBox, leftStrip, rightStrip]) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  return envTex;
}

function createKeyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#090b0e';
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { canvas, ctx, texture };
}

function drawSvgToCanvas(svg, ctx, texture, token, getToken) {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (getToken() !== token) return;
    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    ctx.drawImage(img, 0, 0, TEX_SIZE, TEX_SIZE);
    texture.needsUpdate = true;
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createDeck3D(container, options = {}) {
  const { onKeyPress = () => {}, reducedMotion = false } = options;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  const gl = renderer.getContext();
  if (!gl) {
    renderer.dispose();
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const envTex = createDarkStudioEnvironment(renderer);
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 40);
  camera.position.set(0.58, 0.78, 4.55);
  const lookTarget = new THREE.Vector3(0, -0.06, 0);
  camera.lookAt(lookTarget);

  const ambient = new THREE.AmbientLight(0xcbd5e1, 0.35);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.75);
  keyLight.position.set(3.8, 6.2, 4.8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.45);
  rimLight.position.set(-4.6, 3.8, -2.8);
  scene.add(rimLight);

  const frontFill = new THREE.DirectionalLight(0x94a3b8, 0.55);
  frontFill.position.set(0.4, -1.2, 4.5);
  scene.add(frontFill);

  const deckRig = new THREE.Group();
  scene.add(deckRig);

  const bodyGroup = new THREE.Group();
  bodyGroup.rotation.x = DECK_TILT_RAD;
  bodyGroup.position.set(0, 0.12, 0.12);
  deckRig.add(bodyGroup);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x161a23,
    roughness: 0.5,
    metalness: 0.28,
  });

  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x05070a,
    roughness: 0.85,
    metalness: 0.06,
  });

  const standMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.58,
    metalness: 0.22,
  });

  const FACE_RADIUS = 0.22;
  const FACE_DEPTH = 0.095;
  const CUTOUT_SIZE = KEY_SIZE + 0.065;
  const CUTOUT_RADIUS = 0.16;
  const BACK_DEPTH = BODY_D - FACE_DEPTH;

  const backShape = traceRoundedRect(new THREE.Shape(), BODY_W, BODY_H, FACE_RADIUS);
  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: BACK_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.028,
    bevelSegments: 5,
    curveSegments: 20,
  });
  backGeo.translate(0, 0, -BODY_D / 2);
  const chassisBack = new THREE.Mesh(backGeo, chassisMat);
  bodyGroup.add(chassisBack);

  const faceShape = traceRoundedRect(new THREE.Shape(), BODY_W, BODY_H, FACE_RADIUS);
  for (let i = 0; i < KEY_COUNT; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const kx = -GRID_W / 2 + KEY_SIZE / 2 + col * (KEY_SIZE + KEY_GAP);
    const ky = GRID_H / 2 - KEY_SIZE / 2 - row * (KEY_SIZE + KEY_GAP);
    faceShape.holes.push(
      traceRoundedRect(new THREE.Path(), CUTOUT_SIZE, CUTOUT_SIZE, CUTOUT_RADIUS, kx, ky),
    );
  }
  const faceGeo = new THREE.ExtrudeGeometry(faceShape, {
    depth: FACE_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 5,
    curveSegments: 20,
  });
  faceGeo.translate(0, 0, BODY_D / 2 - FACE_DEPTH);
  const faceplate = new THREE.Mesh(faceGeo, chassisMat);
  bodyGroup.add(faceplate);

  const standGroup = new THREE.Group();
  deckRig.add(standGroup);

  const standBaseGeo = new RoundedBoxGeometry(BODY_W * 0.74, 0.11, 1.45, 3, 0.045);
  const standBase = new THREE.Mesh(standBaseGeo, standMat);
  standBase.position.set(0, -0.88, -0.24);
  standGroup.add(standBase);

  const standSpineGeo = new RoundedBoxGeometry(BODY_W * 0.54, 0.88, 0.22, 3, 0.05);
  const standSpine = new THREE.Mesh(standSpineGeo, standMat);
  standSpine.position.set(0, -0.44, -0.44);
  standSpine.rotation.x = 0.28;
  standSpine.castShadow = true;
  standSpine.receiveShadow = true;
  standGroup.add(standSpine);

  const wellGeo = new THREE.PlaneGeometry(CUTOUT_SIZE + 0.04, CUTOUT_SIZE + 0.04);
  const skirtShape = traceRoundedRect(new THREE.Shape(), KEY_SIZE - 0.05, KEY_SIZE - 0.05, 0.125);
  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
    depth: 0.055,
    bevelEnabled: false,
    curveSegments: 16,
  });
  skirtGeo.translate(0, 0, -0.0275);
  const capGeo = createPillowedKeycapGeometry(KEY_SIZE, CAP_DEPTH);

  const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const keys = [];
  const hitMeshes = [];

  for (let i = 0; i < KEY_COUNT; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const x = -GRID_W / 2 + KEY_SIZE / 2 + col * (KEY_SIZE + KEY_GAP);
    const y = GRID_H / 2 - KEY_SIZE / 2 - row * (KEY_SIZE + KEY_GAP);

    const well = new THREE.Mesh(wellGeo, recessMat);
    well.position.set(x, y, BODY_D / 2 - FACE_DEPTH + 0.015);
    bodyGroup.add(well);

    const keyGroup = new THREE.Group();
    const restZ = BODY_D / 2 + 0.029;
    keyGroup.position.set(x, y, restZ);
    bodyGroup.add(keyGroup);

    const skirt = new THREE.Mesh(skirtGeo, chassisMat);
    skirt.position.z = -0.028;
    keyGroup.add(skirt);

    const { canvas, ctx, texture } = createKeyTexture();
    texture.anisotropy = maxAnisotropy;

    const capMat = new THREE.ShaderMaterial({
      vertexShader: ACRYLIC_VERT,
      fragmentShader: ACRYLIC_FRAG,
      uniforms: {
        uScreenTex: { value: texture },
        uHover: { value: 0 },
        uPressDepth: { value: 0 },
        uKeySize: { value: KEY_SIZE },
        uCapDepth: { value: CAP_DEPTH },
      },
    });

    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.z = 0.028;
    cap.castShadow = true;
    cap.userData.keyIndex = i;
    keyGroup.add(cap);

    hitMeshes.push(cap);
    keys.push({
      index: i,
      group: keyGroup,
      restZ,
      depth: 0,
      targetDepth: 0,
      hover: 0,
      canvas,
      ctx,
      texture,
      capMat,
      lastSvg: '',
      token: 0,
      pressTimer: null,
    });
  }

  let isReducedMotion = Boolean(reducedMotion);
  let disposed = false;
  let animFrameId = 0;

  let targetYaw = -0.22;
  let targetPitch = 0.02;
  let currentYaw = targetYaw;
  let currentPitch = targetPitch;
  let hoverYaw = 0;
  let hoverPitch = 0;

  let dragging = false;
  let dragMoved = false;
  let pointerDownTime = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hoveredKey = -1;
  let pressedKey = -1;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pickKey(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return -1;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    if (hits.length === 0) return -1;
    return hits[0].object.userData.keyIndex ?? -1;
  }

  function releasePressedKey() {
    if (pressedKey < 0) return -1;
    const idx = pressedKey;
    pressedKey = -1;
    const key = keys[idx];
    if (key) key.targetDepth = 0;
    return idx;
  }

  function triggerKeyPress(index) {
    const key = keys[index];
    if (!key) return;
    if (key.pressTimer) {
      clearTimeout(key.pressTimer);
      key.pressTimer = null;
    }
    key.targetDepth = PRESS_DEPTH;
    key.pressTimer = setTimeout(() => {
      key.pressTimer = null;
      if (!disposed && pressedKey !== index) key.targetDepth = 0;
    }, 135);
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    pointerDownTime = performance.now();
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    renderer.domElement.setPointerCapture?.(e.pointerId);

    const hit = pickKey(e.clientX, e.clientY);
    if (hit >= 0) {
      pressedKey = hit;
      const key = keys[hit];
      if (key.pressTimer) {
        clearTimeout(key.pressTimer);
        key.pressTimer = null;
      }
      key.targetDepth = PRESS_DEPTH;
    }
  }

  function onPointerMove(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (dragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      if (!dragMoved && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 5) {
        dragMoved = true;
        releasePressedKey();
      }
      if (dragMoved || pressedKey < 0) {
        targetYaw = THREE.MathUtils.clamp(targetYaw + dx * 0.0065, -0.62, 0.52);
        targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0045, -0.26, 0.28);
      }
      return;
    }

    if (rect.width > 0 && rect.height > 0 && !isReducedMotion) {
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      hoverYaw = nx * 0.055;
      hoverPitch = ny * 0.03;
    }

    const hit = pickKey(e.clientX, e.clientY);
    if (hit !== hoveredKey) {
      hoveredKey = hit;
      renderer.domElement.style.cursor = hit >= 0 ? 'pointer' : 'grab';
    }
  }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false;
    renderer.domElement.releasePointerCapture?.(e.pointerId);
    const released = releasePressedKey();
    if (!dragMoved) {
      const hit = released >= 0 ? released : pickKey(e.clientX, e.clientY);
      if (hit >= 0) {
        const longPress = performance.now() - pointerDownTime >= 420;
        onKeyPress(hit, { longPress });
      }
    }
  }

  function onPointerCancel(e) {
    if (!dragging) return;
    dragging = false;
    dragMoved = false;
    releasePressedKey();
    renderer.domElement.releasePointerCapture?.(e.pointerId);
  }

  function onPointerLeave() {
    hoverYaw = 0;
    hoverPitch = 0;
    hoveredKey = -1;
    if (!dragging) renderer.domElement.style.cursor = 'grab';
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onTouchStart(e) {
    if (e.touches.length === 1) {
      e.preventDefault();
    }
  }

  function onSelectStart(e) {
    e.preventDefault();
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerCancel);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  renderer.domElement.addEventListener('touchstart', onTouchStart, { passive: false });
  renderer.domElement.addEventListener('selectstart', onSelectStart);

  function resize() {
    if (disposed) return;
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 440;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  const clock = new THREE.Clock();

  function animate() {
    if (disposed) return;
    animFrameId = requestAnimationFrame(animate);
    if (document.hidden) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    const idleYaw = isReducedMotion || dragging ? 0 : Math.sin(t * 0.45) * 0.025;
    const idlePitch = isReducedMotion || dragging ? 0 : Math.cos(t * 0.35) * 0.01;

    const goalYaw = targetYaw + hoverYaw + idleYaw;
    const goalPitch = targetPitch + hoverPitch + idlePitch;

    const damp = 1 - Math.exp(-8 * dt);
    currentYaw += (goalYaw - currentYaw) * damp;
    currentPitch += (goalPitch - currentPitch) * damp;

    deckRig.rotation.y = currentYaw;
    deckRig.rotation.x = currentPitch;

    const keyDamp = 1 - Math.exp(-22 * dt);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      key.depth += (key.targetDepth - key.depth) * keyDamp;
      key.group.position.z = key.restZ - key.depth;
      key.capMat.uniforms.uPressDepth.value = key.depth;

      const targetHover = hoveredKey === i ? 1 : 0;
      key.hover += (targetHover - key.hover) * keyDamp;
      key.capMat.uniforms.uHover.value = key.hover;
    }

    renderer.render(scene, camera);
  }

  animate();

  return {
    setKeys(svgs) {
      for (let i = 0; i < KEY_COUNT; i += 1) {
        const key = keys[i];
        const svg = svgs[i];
        if (!svg || svg === key.lastSvg) continue;
        key.lastSvg = svg;
        key.token += 1;
        const expected = key.token;
        drawSvgToCanvas(svg, key.ctx, key.texture, expected, () => key.token);
      }
    },
    pressKey(index) {
      triggerKeyPress(index);
    },
    setReducedMotion(flag) {
      isReducedMotion = Boolean(flag);
      if (isReducedMotion) {
        hoverYaw = 0;
        hoverPitch = 0;
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('selectstart', onSelectStart);
      for (const k of keys) {
        clearTimeout(k.pressTimer);
        k.texture.dispose();
        k.capMat.dispose();
      }
      for (const geo of [
        deskGeo,
        chassisGeo,
        lipGeo,
        bedGeo,
        chinGeo,
        standBaseGeo,
        standSpineGeo,
        wellGeo,
        skirtGeo,
        capGeo,
      ]) {
        geo.dispose();
      }
      for (const mat of [deskMat, chassisMat, bezelLipMat, recessMat, standMat]) {
        mat.dispose();
      }
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
