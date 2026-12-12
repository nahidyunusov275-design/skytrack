import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getAirportProfile } from './sim/airports';
import { buildAirportScene } from './sim/buildAirportScene';
import { buildAircraftMesh } from './sim/buildAircraftMesh';

const SimulatorView = ({ targetAirport = 'GYD', plane = null, onExit }) => {
  const mountRef = useRef(null);
  const [cameraMode, setCameraMode] = useState('chase');
  const [isNight, setIsNight] = useState(false);
  const [showLayout, setShowLayout] = useState(false);
  const [touchdown, setTouchdown] = useState(false);
  const [resetTick, setResetTick] = useState(0);

  const profile = getAirportProfile(targetAirport);

  const initialSpeedKts = plane?.speed
    ? Math.max(110, Math.min(240, Math.round(plane.speed * 0.4)))
    : 150;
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

  useEffect(() => {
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
    scene.fog = new THREE.FogExp2(skyColor, isNight ? 0.00038 : 0.00022);

    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.2,
      16000
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isNight ? 1.15 : 1.02;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(
      isNight ? 0x38bdf8 : 0xbae6fd,
      isNight ? 0x0f172a : 0x57534e,
      isNight ? 0.45 : 0.85
    );
    scene.add(hemiLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, isNight ? 0.25 : 0.45);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, isNight ? 0.65 : 1.35);
    dirLight.position.set(180, 320, 140);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const { beacon, dispose: disposeAirport } = buildAirportScene(scene, profile, isNight, {
      showLayout,
    });

    const { group: airplaneGroup, fans, gearGroup, beaconLight } = buildAircraftMesh(profile.accent);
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
    let lastTime = performance.now();
    let hudTimer = 0;

    let currentSpeed = Math.max(45, Math.min(130, initialSpeedKts * 0.65));
    let currentPitch = 0;
    let currentRoll = 0;
    let currentYaw = 0;
    let verticalVel = 0;
    let hasLanded = false;

    const animate = (now) => {
      animationFrameId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const planeMesh = airplaneRef.current;
      if (!planeMesh) return;

      const k = keys.current;

      if (k.climb) currentPitch += 0.72 * dt;
      if (k.dive) currentPitch -= 0.72 * dt;
      if (!k.climb && !k.dive) currentPitch *= Math.pow(0.25, dt);

      if (k.left) {
        currentRoll += 1.05 * dt;
        currentYaw += 0.48 * dt;
      }
      if (k.right) {
        currentRoll -= 1.05 * dt;
        currentYaw -= 0.48 * dt;
      }

      currentPitch = Math.max(-0.55, Math.min(0.58, currentPitch));
      currentRoll *= Math.pow(0.18, dt);

      if (k.up) currentSpeed += 26 * dt;
      if (k.down) currentSpeed -= 28 * dt;
      if (k.brake) currentSpeed -= 48 * dt;
      if (!k.up && !k.down && !k.brake) {
        currentSpeed *= Math.pow(0.94, dt);
      }
      currentSpeed = Math.max(0, Math.min(220, currentSpeed));

      planeMesh.rotation.order = 'YXZ';
      planeMesh.rotation.set(currentPitch, currentYaw, currentRoll);

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(planeMesh.quaternion);
      planeMesh.position.addScaledVector(forward, currentSpeed * dt);

      const targetClimbRate = currentPitch * currentSpeed * 0.42;
      const gravity = currentSpeed < 30 ? 18 : 2.5;
      const desiredVel =
        k.climb && currentSpeed >= 18 ? Math.max(targetClimbRate, 18) : targetClimbRate - gravity;
      verticalVel += (desiredVel - verticalVel) * Math.min(1, 3.2 * dt);

      planeMesh.position.y += verticalVel * dt;

      if (planeMesh.position.y <= 3.4) {
        planeMesh.position.y = 3.4;
        if (verticalVel < 0) verticalVel = 0;
        if (currentPitch < 0) currentPitch = 0;
        if (!hasLanded && currentSpeed > 8) {
          hasLanded = true;
          setTouchdown(true);
        }
      } else if (hasLanded && planeMesh.position.y > 22) {
        hasLanded = false;
        setTouchdown(false);
      }

      fans.forEach((f) => {
        f.rotation.z += (0.35 + currentSpeed * 0.015) * 60 * dt;
      });
      gearGroup.visible = planeMesh.position.y <= 90;
      beaconLight.scale.setScalar(0.7 + 0.55 * Math.sin(now * 0.012));

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        setSpeed(Math.round(currentSpeed * 1.45));
        setAltitude(Math.round(planeMesh.position.y));
      }

      const linePos = airportLine.geometry.attributes.position.array;
      linePos[0] = planeMesh.position.x;
      linePos[1] = planeMesh.position.y;
      linePos[2] = planeMesh.position.z;
      airportLine.geometry.attributes.position.needsUpdate = true;

      if (cameraMode === 'chase') {
        const camOffset = new THREE.Vector3(0, 12, 38).applyQuaternion(planeMesh.quaternion);
        camera.position.lerp(planeMesh.position.clone().add(camOffset), Math.min(1, 7.5 * dt));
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
    animationFrameId = requestAnimationFrame(animate);

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      disposeAirport?.();
      lineGeometry.dispose();
      renderer.dispose();
    };
  }, [cameraMode, isNight, showLayout, initialAltFt, initialSpeedKts, profile.code, resetTick]);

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
        <div style={{ fontSize: '14px', color: '#ffcc00', marginBottom: '4px' }}>
          ✈️ {activeCallsign} → {profile.label}
        </div>
        <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '6px' }}>
          {profile.terminalNote}
        </div>
        <div style={{ fontSize: '20px', marginBottom: '4px' }}>
          Sürət: <span style={{ color: '#22c55e' }}>{speed} kts</span>
        </div>
        <div style={{ fontSize: '20px' }}>
          Hündürlük: <span style={{ color: '#38bdf8' }}>{altitude} ft</span>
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
        {profile?.code === 'GYD' && (
          <button
            type="button"
            onClick={() => setShowLayout((v) => !v)}
            style={{
              padding: '10px 14px',
              cursor: 'pointer',
              backgroundColor: showLayout ? '#16a34a' : '#1e293b',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.25)',
              borderRadius: '4px',
            }}
          >
            {showLayout ? 'Layout: Açıq' : 'Layout: Bağlı'}
          </button>
        )}
      </div>

      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
};

export default SimulatorView;