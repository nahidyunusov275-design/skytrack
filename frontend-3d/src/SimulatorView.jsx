import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const AIRPORT_META = {
  GYD: { label: 'Bakı (GYD)', accent: 0x00d4ff, runwayLength: 1400 },
  NAJ: { label: 'Naxçıvan (NAJ)', accent: 0xf59e0b, runwayLength: 1150 },
  GAN: { label: 'Gəncə (GAN)', accent: 0x38bdf8, runwayLength: 1150 },
  LLK: { label: 'Lənkəran (LLK)', accent: 0x22c55e, runwayLength: 1100 },
  GBB: { label: 'Qəbələ (GBB)', accent: 0x34d399, runwayLength: 1200 },
  ZTU: { label: 'Zaqatala (ZTU)', accent: 0xa78bfa, runwayLength: 1050 },
  FZL: { label: 'Füzuli (FZL)', accent: 0xfbbf24, runwayLength: 1250 },
};

function createAircraftMesh(accentColor) {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.2,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.4,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.8,
  });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.2, 16, 24), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.4, 4.2, 24), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -10.1);
  nose.castShadow = true;
  group.add(nose);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.9, 3.2), glassMat);
  canopy.position.set(0, 1.15, -6.2);
  group.add(canopy);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 4.2), hullMat);
  wings.position.set(0, -0.1, -0.8);
  wings.castShadow = true;
  group.add(wings);

  const leftTip = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 4.2), trimMat);
  leftTip.position.set(-11.4, -0.1, -0.8);
  group.add(leftTip);

  const rightTip = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 4.2), trimMat);
  rightTip.position.set(11.4, -0.1, -0.8);
  group.add(rightTip);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(9, 0.25, 2.2), hullMat);
  hStab.position.set(0, 0.4, 6.8);
  group.add(hStab);

  const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, 3.4), trimMat);
  vTail.position.set(0, 2.5, 6.4);
  vTail.castShadow = true;
  group.add(vTail);

  const redLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  );
  redLight.position.set(-12.2, -0.1, -0.8);
  group.add(redLight);

  const greenLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x34c759 })
  );
  greenLight.position.set(12.2, -0.1, -0.8);
  group.add(greenLight);

  return group;
}

function createRunwayGroup(length, accentColor) {
  const runwayGroup = new THREE.Group();

  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(46, length),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0.12, -length / 2 + 120);
  runwayGroup.add(asphalt);

  const dashGeo = new THREE.PlaneGeometry(1.4, 26);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  for (let z = 80; z > -length + 140; z -= 55) {
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.18, z);
    runwayGroup.add(dash);
  }

  const edgeMat = new THREE.MeshBasicMaterial({ color: accentColor });
  for (const side of [-21, 21]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(1.2, length), edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(side, 0.16, -length / 2 + 120);
    runwayGroup.add(edge);
  }

  const lightGeo = new THREE.SphereGeometry(1.5, 8, 8);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  for (let i = 1; i <= 8; i++) {
    const lamp = new THREE.Mesh(lightGeo, lightMat);
    lamp.position.set(0, 2.2, 120 + i * 38);
    runwayGroup.add(lamp);
  }

  return runwayGroup;
}

const SimulatorView = ({ targetAirport = 'GYD', plane = null, onExit }) => {
  const mountRef = useRef(null);
  const [cameraMode, setCameraMode] = useState('chase');
  const [isNight, setIsNight] = useState(false);
  const [touchdown, setTouchdown] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [debugInput, setDebugInput] = useState('-');

  const meta = AIRPORT_META[targetAirport] || AIRPORT_META.GYD;

  const initialSpeedKts = plane?.speed
    ? Math.max(120, Math.min(320, Math.round(plane.speed * 0.55)))
    : 180;
  const initialAltFt = plane?.alt
    ? Math.max(25, Math.min(260, Math.round(plane.alt / 120)))
    : 95;

  const [speed, setSpeed] = useState(initialSpeedKts);
  const [altitude, setAltitude] = useState(initialAltFt);

  const airplaneRef = useRef(null);
  const keys = useRef({
    climb: false,
    dive: false,
    left: false,
    right: false,
    up: false,
    down: false,
    brake: false,
  });

  const groundTextureUrl = '/images/airports/gbb_ground.jpg';
  const terminalDayUrl = '/images/airports/gbb_terminal_day.png';
  const terminalNightUrl = '/images/airports/gbb_terminal_night.png';

  useEffect(() => {
    const syncDebug = () => {
      const k = keys.current;
      const active = [
        k.climb && 'W',
        k.dive && 'S',
        k.left && 'A',
        k.right && 'D',
        k.up && '↑',
        k.down && '↓',
        k.brake && 'SPACE',
      ].filter(Boolean);
      setDebugInput(active.length ? active.join('+') : '-');
    };

    const mapCode = (code, key) => {
      if (code === 'KeyW' || key === 'w' || key === 'ц') return 'climb';
      if (code === 'KeyS' || key === 's' || key === 'ы' || key === 'і') return 'dive';
      if (code === 'KeyA' || key === 'a' || key === 'ф') return 'left';
      if (code === 'KeyD' || key === 'd' || key === 'в') return 'right';
      if (code === 'ArrowUp') return 'up';
      if (code === 'ArrowDown') return 'down';
      if (code === 'Space') return 'brake';
      return null;
    };

    const handleKeyDown = (e) => {
      const action = mapCode(e.code, e.key.toLowerCase());
      if (action) {
        keys.current[action] = true;
        if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'Space') {
          e.preventDefault();
        }
        syncDebug();
      }
      if (e.code === 'KeyR' || e.key.toLowerCase() === 'r') {
        setTouchdown(false);
        setResetTick((t) => t + 1);
      }
    };

    const handleKeyUp = (e) => {
      const action = mapCode(e.code, e.key.toLowerCase());
      if (action) {
        keys.current[action] = false;
        syncDebug();
      }
    };

    const handleBlur = () => {
      keys.current = {
        climb: false,
        dive: false,
        left: false,
        right: false,
        up: false,
        down: false,
        brake: false,
      };
      syncDebug();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const skyColor = isNight ? 0x071022 : 0x7cc4f8;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.FogExp2(skyColor, isNight ? 0.0007 : 0.00045);

    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.2,
      12000
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, isNight ? 0.35 : 0.85);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, isNight ? 0.5 : 1.15);
    dirLight.position.set(180, 320, 140);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const textureLoader = new THREE.TextureLoader();
    const groundTexture = textureLoader.load(groundTextureUrl);
    groundTexture.wrapS = THREE.RepeatWrapping;
    groundTexture.wrapT = THREE.RepeatWrapping;
    groundTexture.repeat.set(6, 6);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000),
      new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const runwayGroup = createRunwayGroup(meta.runwayLength, meta.accent);
    scene.add(runwayGroup);

    const terminalSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textureLoader.load(isNight ? terminalNightUrl : terminalDayUrl),
        transparent: true,
      })
    );
    terminalSprite.scale.set(220, 110, 1);
    terminalSprite.position.set(140, 55, -360);
    scene.add(terminalSprite);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 140, 12),
      new THREE.MeshBasicMaterial({ color: meta.accent, transparent: true, opacity: 0.55 })
    );
    beacon.position.set(0, 70, -meta.runwayLength + 160);
    scene.add(beacon);

    const airplaneGroup = createAircraftMesh(meta.accent);
    airplaneGroup.position.set(0, initialAltFt, 260);
    scene.add(airplaneGroup);
    airplaneRef.current = airplaneGroup;

    const lineGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, initialAltFt, 260),
      beacon.position.clone(),
    ]);
    const airportLine = new THREE.Line(
      lineGeometry,
      new THREE.LineBasicMaterial({ color: 0xff4d4d })
    );
    scene.add(airportLine);

    let animationFrameId;
    let frameCount = 0;
    let currentSpeed = Math.max(8, Math.min(22, initialSpeedKts / 14));
    let currentPitch = 0;
    let currentRoll = 0;
    let currentYaw = 0;
    let verticalVel = 0;
    let hasLanded = false;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const planeMesh = airplaneRef.current;
      if (!planeMesh) return;

      const k = keys.current;

      if (k.climb) currentPitch += 0.032;
      if (k.dive) currentPitch -= 0.032;
      if (!k.climb && !k.dive) currentPitch *= 0.95;

      if (k.left) {
        currentRoll += 0.03;
        currentYaw += 0.018;
      }
      if (k.right) {
        currentRoll -= 0.03;
        currentYaw -= 0.018;
      }

      currentPitch = Math.max(-0.65, Math.min(0.72, currentPitch));
      currentRoll *= 0.92;

      if (k.up) currentSpeed += 0.5;
      if (k.down) currentSpeed -= 0.5;
      if (k.brake) currentSpeed *= 0.92;
      currentSpeed = Math.max(0, Math.min(30, currentSpeed));

      planeMesh.rotation.order = 'YXZ';
      planeMesh.rotation.set(currentPitch, currentYaw, currentRoll);

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(planeMesh.quaternion);
      planeMesh.position.addScaledVector(forward, currentSpeed * 0.45);

      // Şaquli qalxma/eniş: W basılanda birbaşa lift verir
      const liftFromPitch = currentPitch * currentSpeed * 0.14;
      const gravity = currentSpeed < 3 ? 0.35 : 0.04;
      verticalVel = verticalVel * 0.85 + liftFromPitch - gravity;
      if (k.climb && currentSpeed >= 2) {
        verticalVel = Math.max(verticalVel, 0.85);
      }

      planeMesh.position.y += verticalVel;

      if (planeMesh.position.y <= 3.2) {
        planeMesh.position.y = 3.2;
        if (verticalVel < 0) verticalVel = 0;
        if (currentPitch < 0) currentPitch = 0;
        if (!hasLanded && currentSpeed > 1) {
          hasLanded = true;
          setTouchdown(true);
        }
      } else if (hasLanded && planeMesh.position.y > 20) {
        hasLanded = false;
        setTouchdown(false);
      }

      frameCount += 1;
      if (frameCount % 4 === 0) {
        setSpeed(Math.round(currentSpeed * 12));
        setAltitude(Math.round(planeMesh.position.y));
      }

      const linePos = airportLine.geometry.attributes.position.array;
      linePos[0] = planeMesh.position.x;
      linePos[1] = planeMesh.position.y;
      linePos[2] = planeMesh.position.z;
      airportLine.geometry.attributes.position.needsUpdate = true;

      if (cameraMode === 'chase') {
        const camOffset = new THREE.Vector3(0, 12, 38).applyQuaternion(planeMesh.quaternion);
        camera.position.lerp(planeMesh.position.clone().add(camOffset), 0.15);
        const lookTarget = planeMesh.position
          .clone()
          .add(new THREE.Vector3(0, 2, -25).applyQuaternion(planeMesh.quaternion));
        camera.lookAt(lookTarget);
      } else {
        const camOffset = new THREE.Vector3(0, 2.2, -5.5).applyQuaternion(planeMesh.quaternion);
        camera.position.copy(planeMesh.position).add(camOffset);
        const lookTarget = planeMesh.position
          .clone()
          .add(new THREE.Vector3(0, 1.2, -120).applyQuaternion(planeMesh.quaternion));
        camera.lookAt(lookTarget);
      }

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [cameraMode, isNight, initialAltFt, initialSpeedKts, meta.accent, meta.runwayLength, resetTick]);

  const activeCallsign = plane?.callsign || plane?.hex || 'Sərbəst uçuş';

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 9999,
        backgroundColor: '#0f172a',
      }}
    >
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: 20,
          zIndex: 10,
          color: 'white',
          backgroundColor: 'rgba(2, 6, 23, 0.78)',
          padding: '15px 22px',
          borderRadius: '10px',
          fontFamily: 'monospace',
          border: '1px solid #22c55e',
        }}
      >
        <div style={{ fontSize: '14px', color: '#ffcc00', marginBottom: '6px' }}>
          ✈️ {activeCallsign} → {meta.label}
        </div>
        <div style={{ fontSize: '20px', marginBottom: '4px' }}>
          Sürət: <span style={{ color: '#22c55e' }}>{speed} kts</span>
        </div>
        <div style={{ fontSize: '20px' }}>
          Hündürlük: <span style={{ color: '#38bdf8' }}>{altitude} ft</span>
        </div>
        <div style={{ marginTop: '6px', fontSize: '12px', color: '#94a3b8' }}>
          Klaviatura: {debugInput}
        </div>
        {touchdown && (
          <div style={{ marginTop: '6px', color: '#4ade80', fontWeight: 'bold' }}>
            ✅ Zolağa toxunuş (Touchdown)
          </div>
        )}
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: 20,
          right: 20,
          zIndex: 10,
          color: 'white',
          backgroundColor: 'rgba(2, 6, 23, 0.78)',
          padding: '15px',
          borderRadius: '10px',
          fontFamily: 'sans-serif',
          fontSize: '14px',
        }}
      >
        <div style={{ fontWeight: 'bold', marginBottom: '8px', color: '#ffcc00' }}>İdarəetmə:</div>
        <div><b>W / S</b> - Burnu qaldır / Aşağı sal</div>
        <div><b>A / D</b> - Sağa / Sola dön</div>
        <div><b>↑ / ↓</b> - Sürəti artır / Azalt</div>
        <div><b>Space</b> - Əyləc</div>
        <div><b>R</b> - Yenidən yanaşma</div>
      </div>

      <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10, display: 'flex', gap: '8px' }}>
        <button
          onClick={onExit}
          style={{
            padding: '10px 18px',
            backgroundColor: '#ef4444',
            color: 'white',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontWeight: 'bold',
          }}
        >
          ❌ Simulyatordan Çıx
        </button>
        <button
          onClick={() => {
            setTouchdown(false);
            setResetTick((t) => t + 1);
          }}
          style={{
            padding: '10px 14px',
            backgroundColor: '#0284c7',
            color: 'white',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontWeight: 'bold',
          }}
        >
          ↻ Sıfırla
        </button>
      </div>

      <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: '8px' }}>
        <button onClick={() => setCameraMode('chase')} style={{ padding: '10px 14px', cursor: 'pointer' }}>
          Chase
        </button>
        <button onClick={() => setCameraMode('cockpit')} style={{ padding: '10px 14px', cursor: 'pointer' }}>
          Kokpit
        </button>
        <button onClick={() => setIsNight(!isNight)} style={{ padding: '10px 14px', cursor: 'pointer' }}>
          {isNight ? 'Gündüz' : 'Gecə'}
        </button>
      </div>

      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
};

export default SimulatorView;