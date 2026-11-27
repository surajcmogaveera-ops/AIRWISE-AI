import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { StationSummaryRow } from '../lib/apiClient.ts';
import { formatCompassDirection, getCategoryStyles } from '../lib/aqiStyling.ts';
import type { MonitoringStation } from '../shared/types.ts';

interface Atmospheric3DViewProps {
  stations: MonitoringStation[];
  summaries: StationSummaryRow[];
  selectedStationId: string;
  onSelectStation: (id: string) => void;
  initialMode?: SceneMode;
  embedded?: boolean;
}

type SceneMode = 'basin' | 'hardware';

// Pre-allocated scratch helpers outside render loop (zero GC)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

// Map Bengaluru lat/lon (~12.88..13.06, ~77.50..77.72) into 3D terrain coords (-32..32)
function latLonToWorld(lat: number, lon: number): { x: number; z: number } {
  const centerLat = 12.965;
  const centerLon = 77.605;
  const x = (lon - centerLon) * 260;
  const z = -(lat - centerLat) * 260;
  return { x, z };
}

function groundHeightAt(x: number, z: number): number {
  // Smooth Deccan plateau undulation + Bellandur/Hebbal depressions
  const gentle = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.45 + Math.sin((x + z) * 0.04) * 0.35;
  const bellandurDist = Math.hypot(x - 17, z - 8);
  const lakeDip = bellandurDist < 7 ? -0.65 * (1 - bellandurDist / 7) : 0;
  return gentle + lakeDip;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.62)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.22)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrainGridTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle elevation contour bands
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(512 + Math.sin(i) * 40, 512 + Math.cos(i) * 35, 110 + i * 24, 90 + i * 20, i * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Metric coordinate grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let p = 0; p <= 1024; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createOledDisplayTexture(summaryText: string, pm25Label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('AIRWISE ESP32 NODE', 28, 52);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px monospace';
  ctx.fillText(pm25Label, 28, 130);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '24px monospace';
  ctx.fillText(summaryText, 28, 188);

  ctx.fillStyle = '#22c55e';
  ctx.font = '20px monospace';
  ctx.fillText('PMS5003 · BME280 · SCD40', 28, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Atmospheric3DView({
  stations,
  summaries,
  selectedStationId,
  onSelectStation,
  initialMode = 'basin',
  embedded = false,
}: Atmospheric3DViewProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectStation);
  onSelectRef.current = onSelectStation;

  const [sceneMode, setSceneMode] = useState<SceneMode>(initialMode);
  const [showPlume, setShowPlume] = useState(true);
  const [showWind, setShowWind] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  const stateRef = useRef({
    sceneMode: 'basin' as SceneMode,
    showPlume: true,
    showWind: true,
    showRoutes: true,
    explodeFactor: 0,
    selectedStationId,
    summaries,
    stations,
    cameraPresetTrigger: 0,
  });

  stateRef.current.sceneMode = sceneMode;
  stateRef.current.showPlume = showPlume;
  stateRef.current.showWind = showWind;
  stateRef.current.showRoutes = showRoutes;
  stateRef.current.explodeFactor = explodeFactor;
  stateRef.current.selectedStationId = selectedStationId;
  stateRef.current.summaries = summaries;
  stateRef.current.stations = stations;

  const cameraGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(0, 26, 36),
    target: new THREE.Vector3(0, 1.5, 0),
  });

  // Trigger smooth camera focus when selectedStationId or sceneMode changes
  useEffect(() => {
    if (sceneMode === 'hardware') {
      cameraGoalRef.current = {
        active: true,
        pos: new THREE.Vector3(5.6, 3.8, 6.2),
        target: new THREE.Vector3(0, 1.2, 0),
      };
      return;
    }

    const st = stations.find((s) => s.id === selectedStationId);
    if (st) {
      const { x, z } = latLonToWorld(st.latitude, st.longitude);
      const y = groundHeightAt(x, z);
      cameraGoalRef.current = {
        active: true,
        pos: new THREE.Vector3(x + 9.5, y + 8.5, z + 11.5),
        target: new THREE.Vector3(x, y + 2.2, z),
      };
    }
  }, [selectedStationId, sceneMode, stations]);

  // Keyboard shortcut H to toggle dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight - 64;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const horizonHex = 0x0b1120;
    scene.background = new THREE.Color(horizonHex);
    scene.fog = new THREE.FogExp2(horizonHex, 0.014);

    // Mandatory RoomEnvironment IBL on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 220);
    camera.position.set(0, 24, 34);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 3.5;
    controls.maxDistance = 75;
    controls.target.set(0, 1.5, 0);

    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
    });

    // 3-Point Studio + Outdoor Atmospheric Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.1);
    keyLight.position.set(22, 32, 18);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    keyLight.shadow.camera.left = -36;
    keyLight.shadow.camera.right = 36;
    keyLight.shadow.camera.top = 36;
    keyLight.shadow.camera.bottom = -36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-20, 16, -24);
    scene.add(rimLight);

    // Shared disposable resources registry
    const disposables: Array<{ dispose: () => void }> = [envTex];
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createRadialShadowTexture();
    const terrainTex = createTerrainGridTexture(maxAniso);
    const oledTex = createOledDisplayTexture('BENGALURU NODE', 'PM2.5 --');
    disposables.push(shadowTex, terrainTex, oledTex);

    // =========================================================
    // GROUP 1: BENGALURU ATMOSPHERIC BASIN
    // =========================================================
    const basinGroup = new THREE.Group();
    scene.add(basinGroup);

    // Procedural Bengaluru plateau terrain
    const terrainGeo = new THREE.PlaneGeometry(88, 88, 68, 68);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, groundHeightAt(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    basinGroup.add(terrainMesh);
    disposables.push(terrainGeo, terrainMat);

    // Bellandur / Ulsoor reflective water basin
    const lakeGeo = new THREE.CircleGeometry(6.5, 36);
    lakeGeo.rotateX(-Math.PI / 2);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      roughness: 0.14,
      metalness: 0.65,
      transparent: true,
      opacity: 0.86,
    });
    const bellandurLake = new THREE.Mesh(lakeGeo, lakeMat);
    bellandurLake.position.set(17, -0.25, 8);
    basinGroup.add(bellandurLake);
    disposables.push(lakeGeo, lakeMat);

    // Arterial Road Corridors (TubeGeometry)
    const routeGroup = new THREE.Group();
    basinGroup.add(routeGroup);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.6,
    });
    disposables.push(roadMat);

    const orrCurvePts = [
      new THREE.Vector3(-18, groundHeightAt(-18, -12) + 0.12, -12),
      new THREE.Vector3(-2, groundHeightAt(-2, -18) + 0.12, -18),
      new THREE.Vector3(16, groundHeightAt(16, -6) + 0.12, -6),
      new THREE.Vector3(20, groundHeightAt(20, 8) + 0.12, 8),
      new THREE.Vector3(5, groundHeightAt(5, 13) + 0.12, 13),
      new THREE.Vector3(-12, groundHeightAt(-12, 10) + 0.12, 10),
    ];
    const orrCurve = new THREE.CatmullRomCurve3(orrCurvePts, true);
    const orrGeo = new THREE.TubeGeometry(orrCurve, 90, 0.14, 8, true);
    const orrMesh = new THREE.Mesh(orrGeo, roadMat);
    routeGroup.add(orrMesh);
    disposables.push(orrGeo);

    // Instanced urban building blocks (110 blocks) & urban canopy trees (140 trees)
    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.25,
    });
    const bldgCount = 110;
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
    bldgInst.castShadow = !isSoftwareGl;
    bldgInst.receiveShadow = true;

    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < bldgCount; i++) {
      const bx = (rand() - 0.5) * 56;
      const bz = (rand() - 0.5) * 56;
      const by = groundHeightAt(bx, bz);
      const sx = 0.7 + rand() * 1.3;
      const sy = 0.8 + rand() * 3.1;
      const sz = 0.7 + rand() * 1.3;
      _vec3A.set(bx, by + sy * 0.5, bz);
      _euler.set(0, rand() * Math.PI, 0);
      _quat.setFromEuler(_euler);
      _scale.set(sx, sy, sz);
      _mat4.compose(_vec3A, _quat, _scale);
      bldgInst.setMatrixAt(i, _mat4);
    }
    bldgInst.instanceMatrix.needsUpdate = true;
    bldgInst.computeBoundingSphere();
    basinGroup.add(bldgInst);
    disposables.push(bldgGeo, bldgMat);

    // Instanced urban trees with ±15% scale & color variation
    const treeGeo = new THREE.ConeGeometry(0.42, 1.35, 7);
    const treeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    const treeCount = 140;
    const treeInst = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
    const tintColor = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const tx = (rand() - 0.5) * 62;
      const tz = (rand() - 0.5) * 62;
      const ty = groundHeightAt(tx, tz);
      const sc = 0.85 + rand() * 0.3; // ±15%
      _vec3A.set(tx, ty + 0.65 * sc, tz);
      _quat.identity();
      _scale.set(sc, sc, sc);
      _mat4.compose(_vec3A, _quat, _scale);
      treeInst.setMatrixAt(i, _mat4);
      tintColor.setHSL(0.39 + (rand() - 0.5) * 0.04, 0.45, 0.24 + rand() * 0.08);
      treeInst.setColorAt(i, tintColor);
    }
    treeInst.instanceMatrix.needsUpdate = true;
    if (treeInst.instanceColor) treeInst.instanceColor.needsUpdate = true;
    treeInst.computeBoundingSphere();
    basinGroup.add(treeInst);
    disposables.push(treeGeo, treeMat);

    // =========================================================
    // COMPOSITE 9-PART BENGALURU CAAQMS STATION RIGS
    // =========================================================
    const stationRigs: Array<{
      stationId: string;
      group: THREE.Group;
      rotor: THREE.Group;
      beaconMat: THREE.MeshStandardMaterial;
      haloMat: THREE.MeshBasicMaterial;
      hitProxy: THREE.Mesh;
    }> = [];

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.05 });
    const steelMastMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.88 });
    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.2 });
    const solarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.2, metalness: 0.68 });
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });
    const shadowPlaneGeo = new THREE.PlaneGeometry(3.4, 3.4);
    shadowPlaneGeo.rotateX(-Math.PI / 2);

    // LatheGeometry for CPCB cyclone sampling inlet head
    const cyclonePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.14, 0.0),
      new THREE.Vector2(0.14, 0.22),
      new THREE.Vector2(0.32, 0.3),
      new THREE.Vector2(0.36, 0.36),
      new THREE.Vector2(0.12, 0.45),
      new THREE.Vector2(0.0, 0.48),
    ];
    const cycloneGeo = new THREE.LatheGeometry(cyclonePts, 18);
    const plinthGeo = new THREE.CylinderGeometry(0.95, 1.08, 0.28, 8);
    const mastGeo = new THREE.CylinderGeometry(0.1, 0.13, 3.1, 14);
    const cabinetGeo = new THREE.BoxGeometry(0.76, 0.95, 0.56);
    const louverGeo = new THREE.BoxGeometry(0.54, 0.36, 0.04);
    const solarGeo = new THREE.BoxGeometry(0.92, 0.05, 0.62);
    const beaconGeo = new THREE.SphereGeometry(0.24, 18, 18);
    const haloGeo = new THREE.RingGeometry(1.15, 1.42, 32);
    haloGeo.rotateX(-Math.PI / 2);
    const hitGeo = new THREE.CylinderGeometry(1.4, 1.4, 4.4, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const armGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8);
    const cupGeo = new THREE.SphereGeometry(0.08, 10, 10);

    disposables.push(
      concreteMat,
      steelMastMat,
      cabinetMat,
      solarMat,
      contactShadowMat,
      shadowPlaneGeo,
      cycloneGeo,
      plinthGeo,
      mastGeo,
      cabinetGeo,
      louverGeo,
      solarGeo,
      beaconGeo,
      haloGeo,
      hitGeo,
      hitMat,
      armGeo,
      cupGeo,
    );

    const clickableProxies: THREE.Object3D[] = [];

    for (const st of stateRef.current.stations) {
      const rig = new THREE.Group();
      const { x, z } = latLonToWorld(st.latitude, st.longitude);
      const y = groundHeightAt(x, z);
      rig.position.set(x, y, z);

      // 1. Contact shadow grounded flush
      const cShadow = new THREE.Mesh(shadowPlaneGeo, contactShadowMat);
      cShadow.position.y = 0.03;
      rig.add(cShadow);

      // 2. Concrete plinth (bottom-center flush with ground)
      const plinth = new THREE.Mesh(plinthGeo, concreteMat);
      plinth.position.y = 0.14;
      plinth.castShadow = !isSoftwareGl;
      plinth.receiveShadow = true;
      rig.add(plinth);

      // 3. Stainless mast
      const mast = new THREE.Mesh(mastGeo, steelMastMat);
      mast.position.y = 1.82;
      mast.castShadow = !isSoftwareGl;
      rig.add(mast);

      // 4. Weatherproof instrument cabinet + 5. recessed louver plate
      const cab = new THREE.Mesh(cabinetGeo, cabinetMat);
      cab.position.set(0, 1.15, 0.24);
      cab.castShadow = !isSoftwareGl;
      rig.add(cab);

      const louver = new THREE.Mesh(louverGeo, concreteMat);
      louver.position.set(0, 1.12, 0.53);
      rig.add(louver);

      // 6. Cyclone inlet head (LatheGeometry)
      const cyclone = new THREE.Mesh(cycloneGeo, steelMastMat);
      cyclone.position.set(0.28, 3.15, 0);
      rig.add(cyclone);

      // 7. Tilted Solar PV Panel
      const solar = new THREE.Mesh(solarGeo, solarMat);
      solar.position.set(-0.42, 2.35, -0.18);
      solar.rotation.x = Math.PI * 0.22;
      rig.add(solar);

      // 8. Rotating 3-cup anemometer rotor
      const rotor = new THREE.Group();
      rotor.position.set(-0.26, 3.38, 0);
      for (let c = 0; c < 3; c++) {
        const armWrap = new THREE.Group();
        armWrap.rotation.y = (c * Math.PI * 2) / 3;
        const arm = new THREE.Mesh(armGeo, steelMastMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.x = 0.18;
        const cup = new THREE.Mesh(cupGeo, cabinetMat);
        cup.position.x = 0.36;
        armWrap.add(arm, cup);
        rotor.add(armWrap);
      }
      rig.add(rotor);

      // 9. Atmospheric AQI Beacon + Ground Halo Ring
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.3,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, 3.55, 0);
      rig.add(beacon);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = 0.06;
      rig.add(halo);
      disposables.push(beaconMat, haloMat);

      // Layer-1 invisible hit proxy for fast raycasting
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.y = 2.0;
      hitProxy.layers.set(1);
      hitProxy.userData.stationId = st.id;
      rig.add(hitProxy);
      clickableProxies.push(hitProxy);

      basinGroup.add(rig);
      stationRigs.push({ stationId: st.id, group: rig, rotor, beaconMat, haloMat, hitProxy });
    }

    // =========================================================
    // INSTANCED AEROSOL PARTICULATE & WIND DISPERSION FIELD
    // =========================================================
    const particleCount = 260;
    const particleGeo = new THREE.IcosahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.6,
    });
    const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    particleInst.frustumCulled = false;
    const particleSeeds = Array.from({ length: particleCount }, () => ({
      x: (rand() - 0.5) * 56,
      y: 0.8 + rand() * 7.5,
      z: (rand() - 0.5) * 56,
      speed: 0.6 + rand() * 0.8,
      scale: 0.6 + rand() * 0.9,
    }));
    basinGroup.add(particleInst);
    disposables.push(particleGeo, particleMat);

    // Wind direction vector arrows (InstancedMesh)
    const arrowGeo = new THREE.ConeGeometry(0.18, 0.9, 6);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    });
    const arrowCount = 24;
    const arrowInst = new THREE.InstancedMesh(arrowGeo, arrowMat, arrowCount);
    arrowInst.frustumCulled = false;
    const arrowPositions = Array.from({ length: arrowCount }, (_, idx) => {
      const col = idx % 6;
      const row = Math.floor(idx / 6);
      return {
        x: (col - 2.5) * 9.5,
        z: (row - 1.5) * 11,
      };
    });
    basinGroup.add(arrowInst);
    disposables.push(arrowGeo, arrowMat);

    // =========================================================
    // GROUP 2: 10-PART COMPOSITE ESP32 + PMS5003 + BME280 + SCD40 POD
    // =========================================================
    const hardwareGroup = new THREE.Group();
    hardwareGroup.visible = false;
    scene.add(hardwareGroup);

    const hwShadow = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5).rotateX(-Math.PI / 2), contactShadowMat);
    hwShadow.position.y = 0.02;
    hardwareGroup.add(hwShadow);

    // Beveled enclosure base (ExtrudeGeometry)
    const boxShape = new THREE.Shape();
    boxShape.moveTo(-1.4, -1.0);
    boxShape.lineTo(1.4, -1.0);
    boxShape.lineTo(1.4, 1.0);
    boxShape.lineTo(-1.4, 1.0);
    boxShape.closePath();

    const chassisGeo = new THREE.ExtrudeGeometry(boxShape, {
      depth: 0.35,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    chassisGeo.rotateX(-Math.PI / 2);
    const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.15 });
    const hwChassis = new THREE.Mesh(chassisGeo, chassisMat);
    hwChassis.position.y = 0.06;

    const pcbGeo = new THREE.BoxGeometry(2.4, 0.07, 1.65);
    const pcbMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.5, metalness: 0.12 });
    const hwPcb = new THREE.Mesh(pcbGeo, pcbMat);
    hwPcb.position.y = 0.55;

    const rfCanGeo = new THREE.BoxGeometry(0.68, 0.14, 0.56);
    const rfCanMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.18, metalness: 0.94 });
    const hwRfCan = new THREE.Mesh(rfCanGeo, rfCanMat);
    hwRfCan.position.set(-0.68, 0.66, -0.25);

    const pmsGeo = new THREE.BoxGeometry(1.05, 0.44, 0.88);
    const pmsMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.25, metalness: 0.85 });
    const hwPms = new THREE.Mesh(pmsGeo, pmsMat);
    hwPms.position.set(0.45, 0.82, 0.18);

    const nozzleGeo = new THREE.LatheGeometry(
      [new THREE.Vector2(0.08, 0), new THREE.Vector2(0.15, 0), new THREE.Vector2(0.15, 0.22), new THREE.Vector2(0.09, 0.25)],
      16,
    );
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.92 });
    const hwNozzle = new THREE.Mesh(nozzleGeo, brassMat);
    hwNozzle.rotation.z = -Math.PI / 2;
    hwNozzle.position.set(1.0, 0.82, 0.18);

    const lipoGeo = new THREE.BoxGeometry(1.1, 0.22, 0.72);
    const lipoMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.78 });
    const hwLipo = new THREE.Mesh(lipoGeo, lipoMat);
    hwLipo.position.set(-0.5, 0.36, 0.3);

    const scdGeo = new THREE.BoxGeometry(0.46, 0.18, 0.46);
    const hwScd = new THREE.Mesh(scdGeo, rfCanMat);
    hwScd.position.set(-0.65, 0.7, 0.42);

    const oledGeo = new THREE.BoxGeometry(0.92, 0.08, 0.56);
    const oledMat = new THREE.MeshStandardMaterial({ map: oledTex, roughness: 0.25, metalness: 0.1 });
    const hwOled = new THREE.Mesh(oledGeo, oledMat);
    hwOled.position.set(0.1, 1.24, -0.35);

    const lidGeo = new THREE.ExtrudeGeometry(boxShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    lidGeo.rotateX(-Math.PI / 2);
    const lidMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.0,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.35 : 1,
      ior: 1.5,
      thickness: 0.4,
      depthWrite: false,
    });
    const hwLid = new THREE.Mesh(lidGeo, lidMat);
    hwLid.position.y = 1.48;
    hwLid.renderOrder = 2;

    hardwareGroup.add(hwChassis, hwLipo, hwPcb, hwRfCan, hwPms, hwNozzle, hwScd, hwOled, hwLid);
    disposables.push(
      chassisGeo,
      chassisMat,
      pcbGeo,
      pcbMat,
      rfCanGeo,
      rfCanMat,
      pmsGeo,
      pmsMat,
      nozzleGeo,
      brassMat,
      lipoGeo,
      lipoMat,
      scdGeo,
      oledGeo,
      oledMat,
      lidGeo,
      lidMat,
    );

    const explodedTargets = [
      { mesh: hwChassis, baseY: 0.06, offset: -0.2 },
      { mesh: hwLipo, baseY: 0.36, offset: 0.35 },
      { mesh: hwPcb, baseY: 0.55, offset: 0.9 },
      { mesh: hwRfCan, baseY: 0.66, offset: 1.4 },
      { mesh: hwScd, baseY: 0.7, offset: 1.5 },
      { mesh: hwPms, baseY: 0.82, offset: 1.95 },
      { mesh: hwNozzle, baseY: 0.82, offset: 1.95 },
      { mesh: hwOled, baseY: 1.24, offset: 2.55 },
      { mesh: hwLid, baseY: 1.48, offset: 3.25 },
    ];
    let currentExplode = 0;

    // Pre-warm shaders once on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Throttled Raycasting on Layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let lastHoverCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (stateRef.current.sceneMode !== 'basin') {
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableProxies, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const onClick = (ev: MouseEvent) => {
      if (stateRef.current.sceneMode !== 'basin') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableProxies, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData.stationId as string | undefined;
        if (sid) onSelectRef.current(sid);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);

    const onResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || (embedded ? 520 : window.innerHeight - 64);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(() => onResize());
    resizeObserver.observe(mount);

    // Paced continuous animation loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const stState = stateRef.current;

      basinGroup.visible = stState.sceneMode === 'basin';
      hardwareGroup.visible = stState.sceneMode === 'hardware';
      routeGroup.visible = stState.showRoutes;
      particleInst.visible = stState.showPlume;
      arrowInst.visible = stState.showWind;

      // Smooth damped camera goal transition
      if (cameraGoalRef.current.active) {
        const alpha = 1 - Math.exp(-5.0 * delta);
        camera.position.lerp(cameraGoalRef.current.pos, alpha);
        controls.target.lerp(cameraGoalRef.current.target, alpha);
        if (camera.position.distanceTo(cameraGoalRef.current.pos) < 0.08) {
          cameraGoalRef.current.active = false;
        }
      }
      controls.update();

      // Update Bengaluru station rigs with live AQI colors & wind speed
      const activeSummary =
        stState.summaries.find((s) => s.station.id === stState.selectedStationId) ??
        stState.summaries[0];
      const windSpeed = activeSummary?.windSpeedKmh ?? 9;
      const windDeg = activeSummary?.windDirectionDeg ?? 250;
      const windRad = ((windDeg + 180) * Math.PI) / 180; // advection direction
      const windVx = Math.sin(windRad) * Math.max(0.6, windSpeed * 0.14);
      const windVz = Math.cos(windRad) * Math.max(0.6, windSpeed * 0.14);

      if (stState.sceneMode === 'basin') {
        for (const rig of stationRigs) {
          const sum = stState.summaries.find((s) => s.station.id === rig.stationId);
          const col = getCategoryStyles(sum?.category ?? 'Unavailable').threeHex;
          rig.beaconMat.color.setHex(col);
          rig.beaconMat.emissive.setHex(col);
          rig.haloMat.color.setHex(col);
          const isSel = rig.stationId === stState.selectedStationId;
          rig.haloMat.opacity = isSel ? 0.92 : 0.42;
          rig.beaconMat.emissiveIntensity = isSel ? 1.45 : 0.7;

          const spd = Math.max(1.2, (sum?.windSpeedKmh ?? 8) * 0.32);
          rig.rotor.rotation.y += delta * spd;
        }

        if (stState.showPlume) {
          const pm25Level = activeSummary?.pm25 ?? 35;
          const pScaleFactor = THREE.MathUtils.clamp(pm25Level / 45, 0.55, 2.1);
          for (let i = 0; i < particleCount; i++) {
            const p = particleSeeds[i];
            p.x += windVx * p.speed * delta;
            p.z += windVz * p.speed * delta;
            if (p.x > 28) p.x = -28;
            if (p.x < -28) p.x = 28;
            if (p.z > 28) p.z = -28;
            if (p.z < -28) p.z = 28;

            const bobY = p.y + Math.sin(elapsed * 1.4 + i) * 0.25;
            _vec3A.set(p.x, bobY, p.z);
            _quat.identity();
            const sc = p.scale * pScaleFactor;
            _scale.set(sc, sc, sc);
            _mat4.compose(_vec3A, _quat, _scale);
            particleInst.setMatrixAt(i, _mat4);
          }
          particleInst.instanceMatrix.needsUpdate = true;
        }

        if (stState.showWind) {
          _euler.set(0, windRad, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          for (let i = 0; i < arrowCount; i++) {
            const ap = arrowPositions[i];
            const h = groundHeightAt(ap.x, ap.z) + 4.8 + Math.sin(elapsed * 1.8 + i) * 0.25;
            _vec3A.set(ap.x, h, ap.z);
            _mat4.compose(_vec3A, _quat, _scale);
            arrowInst.setMatrixAt(i, _mat4);
          }
          arrowInst.instanceMatrix.needsUpdate = true;
        }
      } else {
        // Hardware Pod Mode: smoothly damp exploded view layers
        currentExplode = THREE.MathUtils.damp(currentExplode, stState.explodeFactor, 8, delta);
        for (const item of explodedTargets) {
          item.mesh.position.y = item.baseY + item.offset * currentExplode;
        }
        hardwareGroup.rotation.y = Math.sin(elapsed * 0.25) * 0.15;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const activeSummary =
    summaries.find((s) => s.station.id === selectedStationId) ?? summaries[0] ?? null;
  const catStyle = getCategoryStyles(activeSummary?.category ?? 'Unavailable');

  return (
    <div
      className={`relative w-full bg-[#0B1120] overflow-hidden select-none ${
        embedded ? 'h-[500px] sm:h-[540px] rounded-xl border border-slate-200 dark:border-slate-800' : 'h-[calc(100vh-64px)]'
      }`}
    >
      {/* Dedicated Isolated WebGL Mount Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {webglLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B1120] text-slate-200 text-sm">
          WebGL rendering context suspended. Refresh to restore the 3D atmospheric twin.
        </div>
      )}

      {/* Minimal Top-Left Spec Readout Badge (No side cards, no backdrop-filter over WebGL) */}
      <div
        className="absolute top-4 left-4 z-10 px-4 py-2.5 rounded-lg border border-slate-700/80 text-slate-100 pointer-events-auto"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
      >
        <div className="text-[11px] font-mono text-slate-400">
          {sceneMode === 'basin'
            ? '3D Bengaluru Atmospheric Twin · Click any station mast to focus'
            : 'ESP32 + PMS5003 + BME280 + SCD40 Hardware Assembly'}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-sm font-mono tabular-nums">
          <span className="font-display font-semibold text-white">
            {activeSummary?.station.name ?? 'Bengaluru'}
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className={catStyle.text}>
            AQI {activeSummary?.aqi ?? 'N/A'} ({activeSummary?.category ?? 'Unavailable'})
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-300">
            PM2.5 {activeSummary?.pm25 !== null && activeSummary?.pm25 !== undefined ? `${activeSummary.pm25} µg/m³` : '—'}
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-cyan-400">
            Wind {activeSummary?.windSpeedKmh ?? '—'} km/h {formatCompassDirection(activeSummary?.windDirectionDeg ?? null)}
          </span>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock (Zero Viewport Occlusion, No backdrop-filter) */}
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center transition-transform duration-300"
        style={{
          width: 'min(900px, 94vw)',
          transform: dockCollapsed ? 'translate(-50%, calc(100% - 34px))' : 'translate(-50%, 0)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="px-3.5 py-1 text-[11px] font-medium text-slate-200 border border-b-0 border-slate-700/80 rounded-t-lg inline-flex items-center gap-1.5 hover:text-white transition-colors"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls (H)
            </>
          )}
        </button>

        <div
          className="w-full px-4 py-3 rounded-xl border border-slate-700/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
        >
          {/* Scene Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-800/90 rounded-lg">
            <button
              type="button"
              onClick={() => setSceneMode('basin')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                sceneMode === 'basin' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Bengaluru Basin
            </button>
            <button
              type="button"
              onClick={() => setSceneMode('hardware')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                sceneMode === 'hardware' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              ESP32 Sensor Pod
            </button>
          </div>

          {sceneMode === 'basin' ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Focus station in 3D"
                value={selectedStationId}
                onChange={(e) => onSelectStation(e.target.value)}
                className="h-8 px-2.5 bg-slate-800 border border-slate-700 rounded-md text-xs text-slate-100"
              >
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowPlume((v) => !v)}
                className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap ${
                  showPlume
                    ? 'bg-cyan-950 border-cyan-600 text-cyan-200'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Particulate Plume
              </button>

              <button
                type="button"
                onClick={() => setShowWind((v) => !v)}
                className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap ${
                  showWind
                    ? 'bg-cyan-950 border-cyan-600 text-cyan-200'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Wind Vectors
              </button>

              <button
                type="button"
                onClick={() => setShowRoutes((v) => !v)}
                className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap ${
                  showRoutes
                    ? 'bg-cyan-950 border-cyan-600 text-cyan-200'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                ORR Corridor
              </button>

              <button
                type="button"
                onClick={() => {
                  cameraGoalRef.current = {
                    active: true,
                    pos: new THREE.Vector3(0, 24, 34),
                    target: new THREE.Vector3(0, 1.5, 0),
                  };
                }}
                className="px-2.5 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                City Overview
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-4 flex-1 max-w-md">
              <label htmlFor="explode-slider" className="font-mono text-slate-300 whitespace-nowrap">
                Exploded View: {Math.round(explodeFactor * 100)}%
              </label>
              <input
                id="explode-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(Number(e.target.value))}
                className="w-full accent-cyan-500"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
