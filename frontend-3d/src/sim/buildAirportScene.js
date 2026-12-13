import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createGroundTexture,
  createRunwayTexture,
  createTerminalFacadeTexture,
} from './textures';

function disposeObject3D(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry?.dispose();
    if (Array.isArray(obj.material)) {
      obj.material.forEach((m) => m?.dispose());
    } else {
      obj.material?.dispose();
    }
  });
}

// gyd_terminal.glb söndürülüb: bu fayl hava limanı binası deyil, peyk əsaslı
// səth modelidir və Google Earth materialı ehtiva edir. Funksiya saxlanılır ki,
// lazım olanda yenidən aktiv etmək mümkün olsun.
// eslint-disable-next-line no-unused-vars
function attachGydTerminalModel(group, fallbackTerminal, centerZ, runwayWidth) {
  const loader = new GLTFLoader();

  loader.load(
    '/models/gyd_terminal.glb',
    (gltf) => {
      if (fallbackTerminal) {
        group.remove(fallbackTerminal);
        fallbackTerminal.geometry?.dispose();
        if (Array.isArray(fallbackTerminal.material)) {
          fallbackTerminal.material.forEach((m) => m?.dispose());
        } else {
          fallbackTerminal.material?.dispose();
        }
      }

      const model = gltf.scene;
      model.name = 'gyd_terminal_glb';

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);

      const maxDim = Math.max(size.x, size.z) || 1;
      const scale = 260 / maxDim;
      model.scale.setScalar(scale);

      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);

      model.position.set(
        runwayWidth / 2 + 190,
        -scaledBox.min.y + 0.2,
        centerZ + 70
      );

      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      group.add(model);
    },
    undefined,
    (err) => {
      console.warn('GYD GLB yüklənmədi, fallback terminal qalır:', err);
      if (fallbackTerminal) fallbackTerminal.visible = true;
    }
  );
}

// Modeli elə fırladır ki, ən nazik ölçü Y (yuxarı) oxuna düşsün.
function orientLayoutToGround(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const m = new THREE.Matrix4();
  if (size.z <= size.x && size.z <= size.y) {
    m.makeRotationX(-Math.PI / 2); // Z → Y
  } else if (size.x <= size.y && size.x <= size.z) {
    m.makeRotationZ(Math.PI / 2); // X → Y
  }

  if (!m.equals(new THREE.Matrix4())) {
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        obj.geometry.applyMatrix4(m);
        obj.geometry.computeBoundingBox();
        obj.geometry.computeBoundingSphere();
      }
    });
    root.updateMatrixWorld(true);
  }

  const afterBox = new THREE.Box3().setFromObject(root);
  const afterSize = new THREE.Vector3();
  afterBox.getSize(afterSize);
  console.info('[GYD Layout] before:', size, 'after:', afterSize);
}

function attachGydLayoutBackdrop(group, centerZ, runwayWidth, enabled, state) {
  if (!enabled) return;

  const loader = new GLTFLoader();

  loader.load(
    `/models/gyd_layout.glb?v=${Date.now()}`,
    (gltf) => {
      if (state.disposed) {
        disposeObject3D(gltf.scene);
        return;
      }

      const layout = gltf.scene;
      layout.name = 'gyd_layout_backdrop';

      orientLayoutToGround(layout);

      const box = new THREE.Box3().setFromObject(layout);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxFootprint = Math.max(size.x, size.z) || 1;
      const scale = 2200 / maxFootprint;

      const wrapper = new THREE.Group();
      wrapper.name = 'gyd_layout_wrapper';

      layout.position.set(-center.x, -box.min.y, -center.z);
      wrapper.add(layout);
      wrapper.scale.setScalar(scale);

      wrapper.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(wrapper);

      wrapper.position.set(
        runwayWidth / 2 + 1650,
        -scaledBox.min.y - 2.0,
        centerZ - 1100
      );

      const cloneMat = (m) => {
        const clone = m.clone();
        clone.side = THREE.DoubleSide;
        clone.polygonOffset = true;
        clone.polygonOffsetFactor = 4;
        clone.polygonOffsetUnits = 4;
        return clone;
      };

      wrapper.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.frustumCulled = true;

          obj.material = Array.isArray(obj.material)
            ? obj.material.map(cloneMat)
            : obj.material
              ? cloneMat(obj.material)
              : obj.material;
        }
      });

      state.layout = wrapper;
      group.add(wrapper);
    },
    undefined,
    (err) => {
      console.warn('GYD layout yüklənmədi:', err);
    }
  );
}

export function buildAirportScene(scene, profile, isNight, options = {}) {
  const group = new THREE.Group();
  const layoutState = { disposed: false, layout: null };
  const len = profile.runwayLength;
  const wid = profile.runwayWidth;
  const centerZ = -len / 2 + 120;

  const groundTex = createGroundTexture(profile.groundColor, isNight);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(12000, 12000),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  if (profile.terrain === 'coastal') {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(3600, 12000),
      new THREE.MeshStandardMaterial({
        color: profile.seaColor,
        roughness: 0.25,
        metalness: 0.45,
      })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(2950, 0.08, -900);
    group.add(sea);
  }

  const peakCount = 48;
  const peakGeo = new THREE.ConeGeometry(1, 1, 7);
  const peakMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x1e293b : profile.terrain === 'mountain' ? 0x5c6b5a : 0x7c7865,
    roughness: 0.95,
  });
  const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < peakCount; i++) {
    const angle = (i / peakCount) * Math.PI * 2;
    const radius = 1850 + (i % 4) * 360;
    const h = profile.mountainHeight * (0.45 + ((i * 17) % 10) / 12);
    const w = 260 + ((i * 31) % 280);
    const px = Math.cos(angle) * radius;
    const pz = Math.sin(angle) * radius - 450;
    const clampedX = profile.terrain === 'coastal' && px > 1100 ? px - 2200 : px;
    dummy.position.set(clampedX, h * 0.45, pz);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    peaks.setMatrixAt(i, dummy.matrix);
  }
  group.add(peaks);

  const rwyTex = createRunwayTexture(profile.headingLabel);
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(wid, len),
    new THREE.MeshStandardMaterial({ map: rwyTex, roughness: 0.85 })
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.16, centerZ);
  runway.receiveShadow = true;
  group.add(runway);

  const edgeCount = Math.floor(len / 36) * 2;
  const edgeGeo = new THREE.SphereGeometry(1.1, 6, 6);
  const edgeMat = new THREE.MeshBasicMaterial({ color: isNight ? profile.accent : 0xfef08a });
  const edgeLights = new THREE.InstancedMesh(edgeGeo, edgeMat, edgeCount);
  let idx = 0;
  for (let z = 110; z > -len + 120; z -= 36) {
    for (const side of [-wid / 2 - 2, wid / 2 + 2]) {
      dummy.position.set(side, 1.3, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx++, dummy.matrix);
    }
  }
  group.add(edgeLights);

  const papiColors = [0xffffff, 0xffffff, 0xef4444, 0xef4444];
  papiColors.forEach((col, i) => {
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.2, 2.6),
      new THREE.MeshBasicMaterial({ color: col })
    );
    lamp.position.set(-wid / 2 - 14, 1.4, -220 - i * 8);
    group.add(lamp);
  });

  const termFacade = createTerminalFacadeTexture(profile.code, isNight);
  const terminalWidth = profile.terminalStyle === 'modern' ? 250 : 170;
  const terminal = new THREE.Mesh(
    new THREE.BoxGeometry(terminalWidth, 34, 68),
    new THREE.MeshStandardMaterial({ map: termFacade, roughness: 0.45, metalness: 0.2 })
  );
  terminal.position.set(wid / 2 + 150, 17, centerZ + 80);
  terminal.castShadow = true;
  group.add(terminal);

  if (profile.code === 'GYD') {
    // attachGydTerminalModel(group, terminal, centerZ, wid); // söndürüldü
    attachGydLayoutBackdrop(group, centerZ, wid, Boolean(options.showLayout), layoutState);
  }

  if (profile.hasTower) {
    const tower = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(6, 9, 76, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 })
    );
    shaft.position.y = 38;
    tower.add(shaft);

    const cab = new THREE.Mesh(
      new THREE.CylinderGeometry(13, 10, 14, 12),
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x38bdf8 : 0x0f172a,
        emissive: isNight ? 0x0284c7 : 0x000000,
        emissiveIntensity: isNight ? 0.9 : 0,
      })
    );
    cab.position.y = 82;
    tower.add(cab);

    tower.position.set(wid / 2 + 125, 0, centerZ + 360);
    group.add(tower);
  }

  for (let i = 0; i < profile.hangars; i++) {
    const hangar = new THREE.Mesh(
      new THREE.BoxGeometry(56, 20, 44),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 })
    );
    hangar.position.set(-wid / 2 - 95, 10, centerZ - 120 + i * 95);
    group.add(hangar);
  }

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 150, 12),
    new THREE.MeshBasicMaterial({ color: profile.accent, transparent: true, opacity: 0.48 })
  );
  beacon.position.set(0, 75, -len + 160);
  group.add(beacon);

  scene.add(group);

  const dispose = () => {
    layoutState.disposed = true;
    if (layoutState.layout) {
      group.remove(layoutState.layout);
      disposeObject3D(layoutState.layout);
      layoutState.layout = null;
    }
  };

  return { group, beacon, dispose };
}