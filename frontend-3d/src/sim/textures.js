import * as THREE from 'three';

export function createGroundTexture(baseHex, isNight = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const baseColor = new THREE.Color(baseHex);
  if (isNight) baseColor.multiplyScalar(0.28);

  ctx.fillStyle = `#${baseColor.getHexString()}`;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 2 + Math.random() * 14;
    const shade = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRunwayTexture(headingLabel = '16') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1c2430';
  ctx.fillRect(0, 0, 512, 2048);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(26, 0, 12, 2048);
  ctx.fillRect(474, 0, 12, 2048);

  for (let i = 0; i < 8; i++) {
    ctx.fillRect(72 + i * 48, 40, 26, 170);
    ctx.fillRect(72 + i * 48, 1838, 26, 170);
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(110, 270, 80, 220);
  ctx.fillRect(322, 270, 80, 220);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 120px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headingLabel, 256, 610);

  for (let y = 760; y < 1760; y += 130) {
    ctx.fillRect(248, y, 16, 72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTerminalFacadeTexture(code, isNight = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = isNight ? '#0b1324' : '#cbd5e1';
  ctx.fillRect(0, 0, 1024, 256);

  for (let x = 24; x < 1000; x += 42) {
    ctx.fillStyle = isNight ? '#38bdf8' : '#1e3a5f';
    ctx.fillRect(x, 78, 30, 128);
    if (isNight && Math.random() > 0.35) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.fillRect(x, 126, 30, 44);
    }
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(340, 12, 344, 48);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${code} TERMINAL`, 512, 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}