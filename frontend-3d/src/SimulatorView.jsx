import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const AIRPORT_LABELS = {
  GYD: 'Bakı (GYD)',
  NAJ: 'Naxçıvan (NAJ)',
  GAN: 'Gəncə (GAN)',
  LLK: 'Lənkəran (LLK)',
  GBB: 'Qəbələ (GBB)',
  ZTU: 'Zaqatala (ZTU)',
  FZL: 'Füzuli (FZL)',
};

const SimulatorView = ({ targetAirport = 'GYD', plane = null, onExit }) => {
  const mountRef = useRef(null);
  const [cameraMode, setCameraMode] = useState('chase');
  const [isNight, setIsNight] = useState(false);

  const initialSpeedKts = plane?.speed ? Math.max(50, Math.min(300, Math.round(plane.speed))) : 50;
  const initialAltFt = plane?.alt ? Math.max(5, Math.min(500, Math.round(plane.alt / 100))) : 20;

  const [speed, setSpeed] = useState(initialSpeedKts);
  const [altitude, setAltitude] = useState(initialAltFt);

  const airplaneRef = useRef(null);
  const keys = useRef({
    w: false,
    a: false,
    s: false,
    d: false,
    arrowup: false,
    arrowdown: false,
  });

  const groundTextureUrl = '/images/airports/gbb_ground.jpg';
  const terminalDayUrl = '/images/airports/gbb_terminal_day.png';
  const terminalNightUrl = '/images/airports/gbb_terminal_night.png';

  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(keys.current, key)) {
        keys.current[key] = true;
        if (key.startsWith('arrow')) e.preventDefault();
      }
    };
    const handleKeyUp = (e) => {
      const key = e.key.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(keys.current, key)) {
        keys.current[key] = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isNight ? 0x091326 : 0x87ceeb);
    scene.fog = new THREE.Fog(isNight ? 0x091326 : 0x87ceeb, 1000, 3000);

    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      10000
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    mountRef.current.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, isNight ? 0.35 : 0.8);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, isNight ? 0.45 : 1);
    dirLight.position.set(100, 200, 100);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const textureLoader = new THREE.TextureLoader();
    const groundTexture = textureLoader.load(groundTextureUrl);
    const groundGeometry = new THREE.PlaneGeometry(4000, 2250);
    const groundMaterial = new THREE.MeshStandardMaterial({ map: groundTexture });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const terminalMaterial = new THREE.SpriteMaterial({
      map: textureLoader.load(isNight ? terminalNightUrl : terminalDayUrl),
      transparent: true,
    });
    const terminalSprite = new THREE.Sprite(terminalMaterial);
    terminalSprite.scale.set(200, 100, 1);
    terminalSprite.position.set(0, 30, -300);
    scene.add(terminalSprite);

    const poleGeo = new THREE.CylinderGeometry(1, 1, 100, 8);
    const poleMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(0, 50, -300);
    scene.add(pole);

    const lineMaterial = new THREE.LineBasicMaterial({ color: 0xff0000 });
    const linePoints = [new THREE.Vector3(0, initialAltFt, 0), new THREE.Vector3(0, 50, -300)];
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(linePoints);
    const airportLine = new THREE.Line(lineGeometry, lineMaterial);
    scene.add(airportLine);

    const airplaneGroup = new THREE.Group();

    const bodyGeo = new THREE.CylinderGeometry(1.5, 1.5, 15, 32);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.rotation.x = Math.PI / 2;
    body.castShadow = true;
    airplaneGroup.add(body);

    const wingGeo = new THREE.BoxGeometry(20, 0.3, 3);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xdddddd });
    const wings = new THREE.Mesh(wingGeo, wingMat);
    wings.castShadow = true;
    airplaneGroup.add(wings);

    const tailGeo = new THREE.BoxGeometry(0.3, 4, 3);
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xdddddd });
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.position.set(0, 2, 6);
    tail.castShadow = true;
    airplaneGroup.add(tail);

    airplaneGroup.position.set(0, initialAltFt, 0);
    scene.add(airplaneGroup);
    airplaneRef.current = airplaneGroup;

    let animationFrameId;
    let currentSpeed = Math.max(2, Math.min(25, initialSpeedKts / 10));
    let currentPitch = 0;
    let currentRoll = 0;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      if (airplaneRef.current) {
        const planeMesh = airplaneRef.current;

        if (keys.current.w) currentPitch += 0.02;
        if (keys.current.s) currentPitch -= 0.02;
        if (keys.current.a) currentRoll += 0.03;
        if (keys.current.d) currentRoll -= 0.03;

        currentPitch = Math.max(-Math.PI / 2, Math.min(currentPitch, Math.PI / 2));
        currentRoll *= 0.95;

        if (keys.current.arrowup) currentSpeed += 0.5;
        if (keys.current.arrowdown) currentSpeed -= 0.5;
        currentSpeed = Math.max(0, Math.min(currentSpeed, 30));

        planeMesh.rotation.set(currentPitch, 0, currentRoll);

        const forward = new THREE.Vector3(0, 0, -1);
        forward.applyQuaternion(planeMesh.quaternion);
        planeMesh.position.addScaledVector(forward, currentSpeed * 0.5);

        if (planeMesh.position.y < 5) {
          planeMesh.position.y = 5;
          currentPitch = 0;
        }

        setSpeed(Math.round(currentSpeed * 10));
        setAltitude(Math.round(planeMesh.position.y));

        const positions = airportLine.geometry.attributes.position.array;
        positions[0] = planeMesh.position.x;
        positions[1] = planeMesh.position.y;
        positions[2] = planeMesh.position.z;
        airportLine.geometry.attributes.position.needsUpdate = true;

        if (cameraMode === 'chase') {
          const camOffset = new THREE.Vector3(0, 10, 30);
          camOffset.applyQuaternion(planeMesh.quaternion);
          camera.position.copy(planeMesh.position).add(camOffset);
          camera.lookAt(planeMesh.position);
        } else {
          const camOffset = new THREE.Vector3(0, 2, -5);
          camOffset.applyQuaternion(planeMesh.quaternion);
          camera.position.copy(planeMesh.position).add(camOffset);
          const lookAtOffset = new THREE.Vector3(0, 2, -100);
          lookAtOffset.applyQuaternion(planeMesh.quaternion);
          camera.lookAt(planeMesh.position.clone().add(lookAtOffset));
        }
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
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [cameraMode, isNight, initialAltFt, initialSpeedKts]);

  const activeCallsign = plane?.callsign || plane?.hex || 'Sərbəst uçuş';
  const airportLabel = AIRPORT_LABELS[targetAirport] || targetAirport || 'GYD';

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 9999,
        backgroundColor: '#87ceeb',
      }}
    >
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: 20,
          zIndex: 10,
          color: 'white',
          backgroundColor: 'rgba(0,0,0,0.65)',
          padding: '15px 25px',
          borderRadius: '8px',
          fontFamily: 'monospace',
          border: '1px solid #00ff00',
        }}
      >
        <div style={{ fontSize: '14px', color: '#ffcc00', marginBottom: '6px' }}>
          ✈️ {activeCallsign} → {airportLabel}
        </div>
        <div style={{ fontSize: '20px', marginBottom: '5px' }}>
          Sürət: <span style={{ color: '#00ff00' }}>{speed} kts</span>
        </div>
        <div style={{ fontSize: '20px' }}>
          Hündürlük: <span style={{ color: '#00ffff' }}>{altitude} ft</span>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: 20,
          right: 20,
          zIndex: 10,
          color: 'white',
          backgroundColor: 'rgba(0,0,0,0.65)',
          padding: '15px',
          borderRadius: '8px',
          fontFamily: 'sans-serif',
          fontSize: '14px',
        }}
      >
        <div style={{ fontWeight: 'bold', marginBottom: '10px', color: '#ffcc00' }}>İdarəetmə:</div>
        <div><b>W / S</b> - Burnu qaldır / Aşağı sal</div>
        <div><b>A / D</b> - Sağa / Sola dön</div>
        <div><b>↑ / ↓</b> - Sürəti artır / Azalt</div>
      </div>

      <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10 }}>
        <button
          onClick={onExit}
          style={{
            padding: '10px 20px',
            backgroundColor: '#ff4d4d',
            color: 'white',
            border: 'none',
            borderRadius: '5px',
            cursor: 'pointer',
            fontWeight: 'bold',
          }}
        >
          ❌ Simulyatordan Çıx
        </button>
      </div>

      <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: '10px' }}>
        <button onClick={() => setCameraMode('chase')} style={{ padding: '10px', cursor: 'pointer' }}>
          Chase
        </button>
        <button onClick={() => setCameraMode('cockpit')} style={{ padding: '10px', cursor: 'pointer' }}>
          Kokpit
        </button>
        <button onClick={() => setIsNight(!isNight)} style={{ padding: '10px', cursor: 'pointer' }}>
          {isNight ? 'Gündüz' : 'Gecə'}
        </button>
      </div>

      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
};

export default SimulatorView;