import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  AreaWorldResponse,
  FeatureImpact,
  InspectedObject,
  LayerVisibility,
  SimulationResponse,
} from "../types/civicpulse";

interface ThreeWorldCanvasProps {
  world: AreaWorldResponse | null;
  simulation: SimulationResponse | null;
  layers: LayerVisibility;
  elevationScale: number;
  is3D: boolean;
  resetSignal: number;
  focusedImpact: FeatureImpact | null;
  onInspect: (obj: InspectedObject | null) => void;
}

const BUILDING_COLORS: Record<string, number> = {
  hospital: 0xf43f5e,
  school: 0xf59e0b,
  shelter: 0x10b981,
  utility: 0x22d3ee,
  commercial: 0x9ca3af,
  residential: 0x525866,
};

const POI_COLORS: Record<string, number> = {
  hospital: 0xf43f5e,
  school: 0xfbbf24,
  shelter: 0x34d399,
  emergency: 0xf97316,
  utility: 0x22d3ee,
};

function sampleTerrainY(
  x: number,
  z: number,
  world: AreaWorldResponse,
  elevationScale: number
): number {
  const { rows, cols, width_m, depth_m, elevations, min_elevation_m } = world.terrain;
  const u = x / width_m + 0.5;
  const vSouth = z / depth_m + 0.5;
  const fc = Math.max(0, Math.min(cols - 1.0001, u * (cols - 1)));
  const fr = Math.max(0, Math.min(rows - 1.0001, vSouth * (rows - 1)));
  const c0 = Math.floor(fc);
  const r0 = Math.floor(fr);
  const c1 = Math.min(c0 + 1, cols - 1);
  const r1 = Math.min(r0 + 1, rows - 1);
  const dc = fc - c0;
  const dr = fr - r0;

  const h00 = elevations[r0][c0];
  const h10 = elevations[r0][c1];
  const h01 = elevations[r1][c0];
  const h11 = elevations[r1][c1];
  const h = (h00 * (1 - dc) + h10 * dc) * (1 - dr) + (h01 * (1 - dc) + h11 * dc) * dr;
  return (h - min_elevation_m) * elevationScale;
}

function scoreToThreeColor(score: number): THREE.Color {
  if (score >= 80) return new THREE.Color(0xe11d48); // Very high (rose)
  if (score >= 65) return new THREE.Color(0xf59e0b); // High (amber)
  if (score >= 45) return new THREE.Color(0x06b6d4); // Moderate (cyan)
  return new THREE.Color(0x38bdf8);                  // Low (sky)
}

function disposeGroup(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj: any) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m: any) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        } else {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      }
    });
  }
}

export function ThreeWorldCanvas({
  world,
  simulation,
  layers,
  elevationScale,
  is3D,
  resetSignal,
  focusedImpact,
  onInspect,
}: ThreeWorldCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const worldRootRef = useRef<THREE.Group | null>(null);
  const waterMeshRef = useRef<THREE.Mesh | null>(null);
  const waterBaseYRef = useRef<Float32Array | null>(null);
  const waterTargetYRef = useRef<Float32Array | null>(null);
  const waterRiseProgressRef = useRef<number>(1);
  const cameraLerpRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  }>({
    active: false,
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
  });

  const groupsRef = useRef<{
    terrain?: THREE.Mesh;
    wireframe?: THREE.Mesh;
    buildings?: THREE.Group;
    roads?: THREE.Group;
    pois?: THREE.Group;
  }>({});
  const osmTexRef = useRef<THREE.Texture | null>(null);
  const selectedMeshRef = useRef<THREE.Mesh | null>(null);
  const selectedOrigEmissiveRef = useRef<number>(0x000000);

  // 1. Initialize Three.js scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101214);
    scene.fog = new THREE.FogExp2(0x101214, 0.00048);

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      1,
      4500
    );
    camera.position.set(0, 420, 490);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 70;
    controls.maxDistance = 1400;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // Cancel automatic camera glide if the user grabs the controls
    controls.addEventListener("start", () => {
      cameraLerpRef.current.active = false;
    });

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x18181b, 1.05);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 1.15);
    sun.position.set(280, 520, 220);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 100;
    sun.shadow.camera.far = 1500;
    const d = 450;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x22d3ee, 0.3);
    fill.position.set(-300, 220, -260);
    scene.add(fill);

    const worldRoot = new THREE.Group();
    scene.add(worldRoot);
    worldRootRef.current = worldRoot;

    // Raycasting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const pickables: THREE.Object3D[] = [];
      if (groupsRef.current.pois?.visible) pickables.push(...groupsRef.current.pois.children);
      if (groupsRef.current.buildings?.visible) pickables.push(...groupsRef.current.buildings.children);
      if (groupsRef.current.roads?.visible) pickables.push(...groupsRef.current.roads.children);

      const hits = raycaster.intersectObjects(pickables, true);

      if (selectedMeshRef.current) {
        const mat = selectedMeshRef.current.material as THREE.MeshStandardMaterial;
        if (mat?.emissive) mat.emissive.setHex(selectedOrigEmissiveRef.current);
        selectedMeshRef.current = null;
      }

      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.inspect) {
          obj = obj.parent;
        }
        if (obj?.userData?.inspect) {
          if (hits[0].object instanceof THREE.Mesh) {
            const m = hits[0].object;
            const mat = m.material as THREE.MeshStandardMaterial;
            if (mat?.emissive) {
              selectedOrigEmissiveRef.current = mat.emissive.getHex();
              mat.emissive.setHex(0x06b6d4);
              selectedMeshRef.current = m;
            }
          }
          onInspect(obj.userData.inspect as InspectedObject);
          return;
        }
      }
      onInspect(null);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // Animation loop: water rise + gentle ripple + POI float + camera glide
    let animId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      // Smoothly animate 3D water surface rising from terrain basins
      if (
        waterMeshRef.current &&
        waterMeshRef.current.visible &&
        waterBaseYRef.current &&
        waterTargetYRef.current
      ) {
        if (waterRiseProgressRef.current < 1) {
          waterRiseProgressRef.current = Math.min(1, waterRiseProgressRef.current + dt * 1.4);
        }
        const ease = 1 - Math.pow(1 - waterRiseProgressRef.current, 3);
        const pos = waterMeshRef.current.geometry.attributes.position as THREE.BufferAttribute;
        const baseArr = waterBaseYRef.current;
        const targetArr = waterTargetYRef.current;

        for (let i = 0; i < pos.count; i++) {
          const y = baseArr[i] + (targetArr[i] - baseArr[i]) * ease;
          const isWet = targetArr[i] > baseArr[i] + 0.1;
          const ripple = isWet ? Math.sin(t * 2.2 + pos.getX(i) * 0.04 + pos.getZ(i) * 0.04) * 0.18 : 0;
          pos.setY(i, y + ripple);
        }
        pos.needsUpdate = true;
      }

      if (groupsRef.current.pois) {
        groupsRef.current.pois.children.forEach((pin, idx) => {
          pin.position.y = (pin.userData.baseY || 20) + Math.sin(t * 2.5 + idx) * 1.4;
        });
      }

      if (cameraLerpRef.current.active) {
        camera.position.lerp(cameraLerpRef.current.targetPos, 0.08);
        controls.target.lerp(cameraLerpRef.current.targetLook, 0.08);
        if (
          camera.position.distanceTo(cameraLerpRef.current.targetPos) < 1.5 &&
          controls.target.distanceTo(cameraLerpRef.current.targetLook) < 1.5
        ) {
          cameraLerpRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onInspect]);

  // 2. Build 3D World whenever `world` or `elevationScale` changes
  useEffect(() => {
    const root = worldRootRef.current;
    if (!root || !world) return;

    disposeGroup(root);
    selectedMeshRef.current = null;
    waterMeshRef.current = null;
    waterBaseYRef.current = null;
    waterTargetYRef.current = null;

    const { rows, cols, width_m, depth_m, elevations, min_elevation_m } = world.terrain;

    // A. Subdivided 3D Terrain Mesh
    const terrainGeo = new THREE.PlaneGeometry(width_m, depth_m, cols - 1, rows - 1);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        pos.setY(idx, (elevations[r][c] - min_elevation_m) * elevationScale);
      }
    }
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.05,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    root.add(terrainMesh);

    const texLoader = new THREE.TextureLoader();
    texLoader.load(`${world.texture_url}?v=${world.area_id}`, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      osmTexRef.current = tex;
      if (layers.osmTexture) {
        terrainMat.map = tex;
        terrainMat.color.setHex(0xe4e7eb);
        terrainMat.needsUpdate = true;
      }
    });

    // Optional terrain wireframe
    const wireMesh = new THREE.Mesh(
      terrainGeo.clone(),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.25 })
    );
    wireMesh.position.y = 0.25;
    wireMesh.visible = layers.wireframe;
    root.add(wireMesh);

    // Charcoal plinth skirt
    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(width_m + 6, 18, depth_m + 6),
      new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.9 })
    );
    basePlinth.position.y = -9.5;
    root.add(basePlinth);

    // B. Extruded 3D Buildings
    const buildingsGroup = new THREE.Group();
    world.buildings.forEach((b) => {
      if (b.footprint.length < 3) return;
      const shape = new THREE.Shape();
      b.footprint.forEach(([x, z], i) => {
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });

      const baseY = sampleTerrainY(b.center[0], b.center[1], world, elevationScale);
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: b.height_m, bevelEnabled: false });
      extrudeGeo.rotateX(-Math.PI / 2);

      const baseColor = BUILDING_COLORS[b.building_type] ?? 0x525866;
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.65,
        metalness: 0.12,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(extrudeGeo, mat);
      mesh.position.y = baseY - 1.2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.featureId = b.id;
      mesh.userData.baseColor = baseColor;
      mesh.userData.baseInspect = {
        kind: "building",
        name: b.name,
        subtitle: `${b.building_type.toUpperCase()} • ${b.height_m}m tall`,
        elevation_m: b.base_elevation_m,
        details: `Ground elevation: ${b.base_elevation_m}m. Footprint extruded from ${
          b.source === "osm_live" ? "OpenStreetMap" : "demo dataset"
        }.`,
        source: b.source === "osm_live" ? "Live OSM" : "Offline Demo",
      } satisfies InspectedObject;
      mesh.userData.inspect = mesh.userData.baseInspect;

      buildingsGroup.add(mesh);
    });
    buildingsGroup.visible = layers.buildings3D;
    root.add(buildingsGroup);

    // C. 3D Roads
    const roadsGroup = new THREE.Group();
    world.roads.forEach((r) => {
      if (r.points.length < 2) return;
      const curvePts = r.points.map(([x, z]) => {
        const y = sampleTerrainY(x, z, world, elevationScale) + 0.55;
        return new THREE.Vector3(x, y, z);
      });
      const curve = new THREE.CatmullRomCurve3(curvePts, false, "centripetal", 0.05);
      const tubeGeo = new THREE.TubeGeometry(
        curve,
        Math.max(8, r.points.length * 3),
        Math.max(0.9, r.width_m * 0.18),
        5,
        false
      );
      const baseColor = r.road_type === "primary" || r.road_type === "trunk" ? 0xd4d4d8 : 0x8e95a2;
      const roadMesh = new THREE.Mesh(
        tubeGeo,
        new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.85 })
      );
      roadMesh.userData.featureId = r.id;
      roadMesh.userData.baseColor = baseColor;
      roadMesh.userData.baseInspect = {
        kind: "road",
        name: r.name,
        subtitle: `ROAD (${r.road_type.replace("_", " ")})`,
        details: `Estimated road width: ${r.width_m}m. Draped over terrain elevation grid.`,
        source: r.source === "osm_live" ? "Live OSM" : "Offline Demo",
      } satisfies InspectedObject;
      roadMesh.userData.inspect = roadMesh.userData.baseInspect;
      roadsGroup.add(roadMesh);
    });
    roadsGroup.visible = layers.roads;
    root.add(roadsGroup);

    // D. Facility Pins (POIs)
    const poisGroup = new THREE.Group();
    world.pois.forEach((p) => {
      const pinGroup = new THREE.Group();
      const baseY = sampleTerrainY(p.position[0], p.position[1], world, elevationScale);
      const pinHeight = 26;
      const color = POI_COLORS[p.category] ?? 0x22d3ee;

      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, pinHeight, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      stem.position.y = -pinHeight / 2;

      const head = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.8, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.35,
          roughness: 0.3,
        })
      );

      pinGroup.add(stem, head);
      pinGroup.position.set(p.position[0], baseY + pinHeight, p.position[1]);
      pinGroup.userData.featureId = p.id;
      pinGroup.userData.baseY = baseY + pinHeight;
      pinGroup.userData.baseInspect = {
        kind: "poi",
        name: p.name,
        subtitle: `FACILITY • ${p.category.toUpperCase()}`,
        elevation_m: p.elevation_m,
        details: `${p.note}. Ground elevation: ${p.elevation_m}m.`,
        source: p.source === "osm_live" ? "Live OSM" : "Offline Demo",
      } satisfies InspectedObject;
      pinGroup.userData.inspect = pinGroup.userData.baseInspect;

      poisGroup.add(pinGroup);
    });
    poisGroup.visible = layers.pois;
    root.add(poisGroup);

    groupsRef.current = {
      terrain: terrainMesh,
      wireframe: wireMesh,
      buildings: buildingsGroup,
      roads: roadsGroup,
      pois: poisGroup,
    };
  }, [world, elevationScale]);

  // 3. Apply / Clear 3D Flood Water Mesh & Highlight Affected Features
  useEffect(() => {
    const root = worldRootRef.current;
    if (!root || !world) return;

    // Remove previous water mesh if present
    if (waterMeshRef.current) {
      root.remove(waterMeshRef.current);
      waterMeshRef.current.geometry.dispose();
      (waterMeshRef.current.material as THREE.Material).dispose();
      waterMeshRef.current = null;
      waterBaseYRef.current = null;
      waterTargetYRef.current = null;
    }

    const bldgMap = new Map(simulation?.building_impacts.map((b) => [b.id, b]) ?? []);
    const roadMap = new Map(simulation?.road_impacts.map((r) => [r.id, r]) ?? []);
    const poiMap = new Map(simulation?.facility_impacts.map((p) => [p.id, p]) ?? []);

    // Update building colors & inspection text
    groupsRef.current.buildings?.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const imp = bldgMap.get(mesh.userData.featureId);

      if (imp && (imp.impact_level === "very_high" || imp.impact_level === "high")) {
        mat.color.setHex(imp.impact_level === "very_high" ? 0xe11d48 : 0xf59e0b);
      } else {
        mat.color.setHex(mesh.userData.baseColor);
      }

      mesh.userData.inspect = imp
        ? {
            ...mesh.userData.baseInspect,
            details: `Simulated impact: ${imp.impact_score}/100 (${imp.status_label}). ${imp.reason}`,
          }
        : mesh.userData.baseInspect;
    });

    // Update road colors & inspection text
    groupsRef.current.roads?.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const imp = roadMap.get(mesh.userData.featureId);

      if (imp && imp.flagged) {
        mat.color.setHex(
          imp.impact_level === "very_high"
            ? 0xf43f5e
            : imp.impact_level === "high"
            ? 0xf59e0b
            : 0x22d3ee
        );
      } else {
        mat.color.setHex(mesh.userData.baseColor);
      }

      mesh.userData.inspect = imp
        ? {
            ...mesh.userData.baseInspect,
            details: `Simulated impact: ${imp.impact_score}/100 (${imp.status_label}). ${imp.reason}`,
          }
        : mesh.userData.baseInspect;
    });

    // Update POI inspection text & scale up flagged pins
    groupsRef.current.pois?.children.forEach((pin) => {
      const imp = poiMap.get(pin.userData.featureId);
      pin.scale.setScalar(imp?.flagged ? 1.35 : 1.0);
      pin.userData.inspect = imp
        ? {
            ...pin.userData.baseInspect,
            details: `Simulated impact: ${imp.impact_score}/100 (${imp.status_label}). ${imp.reason}`,
          }
        : pin.userData.baseInspect;
    });

    if (!simulation) return;

    // Build 3D vertex-colored translucent flood water surface matching the 16x16 terrain grid
    const { rows, cols, width_m, depth_m, elevations, min_elevation_m } = world.terrain;
    const waterGeo = new THREE.PlaneGeometry(width_m, depth_m, cols - 1, rows - 1);
    waterGeo.rotateX(-Math.PI / 2);

    const pos = waterGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const baseYArr = new Float32Array(pos.count);
    const targetYArr = new Float32Array(pos.count);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const terrainY = (elevations[r][c] - min_elevation_m) * elevationScale;
        const score = simulation.water_scores[r]?.[c] ?? 0;

        // Sink dry cells slightly beneath terrain so high ground emerges cleanly above water
        baseYArr[idx] = terrainY - 1.4;
        targetYArr[idx] = score >= 14 ? terrainY + 0.7 + (score / 100) * 4.8 : terrainY - 1.8;
        pos.setY(idx, baseYArr[idx]);

        const col = scoreToThreeColor(score);
        colors[idx * 3] = col.r;
        colors[idx * 3 + 1] = col.g;
        colors[idx * 3 + 2] = col.b;
      }
    }

    waterGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    waterGeo.computeVertexNormals();

    const waterMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.64,
      roughness: 0.18,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.visible = layers.waterOverlay;
    root.add(waterMesh);

    waterMeshRef.current = waterMesh;
    waterBaseYRef.current = baseYArr;
    waterTargetYRef.current = targetYArr;
    waterRiseProgressRef.current = 0;
  }, [simulation, world, elevationScale]);

  // 4. Layer Visibility Toggles
  useEffect(() => {
    const g = groupsRef.current;
    if (waterMeshRef.current) waterMeshRef.current.visible = layers.waterOverlay;
    if (g.buildings) g.buildings.visible = layers.buildings3D;
    if (g.roads) g.roads.visible = layers.roads;
    if (g.pois) g.pois.visible = layers.pois;
    if (g.wireframe) g.wireframe.visible = layers.wireframe;
    if (g.terrain) {
      const mat = g.terrain.material as THREE.MeshStandardMaterial;
      mat.map = layers.osmTexture ? osmTexRef.current : null;
      mat.color.setHex(layers.osmTexture ? 0xe4e7eb : 0x23272d);
      mat.needsUpdate = true;
    }
  }, [layers]);

  // 5. Smooth Camera Glide to Clicked Feature from ResultsPanel
  useEffect(() => {
    if (!focusedImpact || !world) return;
    const [fx, fz] = focusedImpact.focus_pos;
    const fy = sampleTerrainY(fx, fz, world, elevationScale);

    cameraLerpRef.current.targetLook.set(fx, fy + 4, fz);
    cameraLerpRef.current.targetPos.set(
      fx + (is3D ? 115 : 0),
      fy + (is3D ? 135 : 280),
      fz + (is3D ? 135 : 1)
    );
    cameraLerpRef.current.active = true;

    onInspect({
      kind: focusedImpact.feature_type === "facility" ? "poi" : focusedImpact.feature_type,
      name: focusedImpact.name,
      subtitle: `${focusedImpact.feature_type.toUpperCase()} • SCORE ${focusedImpact.impact_score}/100`,
      elevation_m: focusedImpact.elevation_m,
      details: `${focusedImpact.status_label}. ${focusedImpact.reason}`,
      source: "Deterministic Simulation",
    });
  }, [focusedImpact, world, elevationScale, is3D, onInspect]);

  // 6. Camera 3D / 2D & Reset View
  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cameraLerpRef.current.active = false;
    ctrl.target.set(0, 0, 0);
    if (is3D) {
      cam.position.set(0, 410, 480);
    } else {
      cam.position.set(0, 760, 1);
    }
    ctrl.update();
  }, [is3D, resetSignal]);

  return (
    <div className="flex-1 h-full w-full relative overflow-hidden">
      <div ref={mountRef} className="h-full w-full" />
      <div className="absolute bottom-3 left-3 z-10 pointer-events-none text-[10px] text-zinc-400 bg-zinc-950/85 border border-zinc-800 px-2.5 py-1 rounded">
        Left-drag: Orbit • Right-drag: Pan • Scroll: Zoom • Click any 3D building or pin to inspect • Map data &copy; OpenStreetMap
      </div>
    </div>
  );
}