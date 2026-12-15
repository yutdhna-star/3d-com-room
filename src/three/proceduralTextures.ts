import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorTiles: THREE.CanvasTexture;
  projectorScreen: THREE.CanvasTexture;
  screenAvailable: THREE.CanvasTexture;
  screenOccupied: THREE.CanvasTexture;
  screenSelected: THREE.CanvasTexture;
  screenMaintenance: THREE.CanvasTexture;
  qrPedestal: THREE.CanvasTexture;
  hologramGate: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFloorTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e7edf3';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile grid (4x4 tiles per repeat)
  const step = 128;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const shade = (gx + gy) % 2 === 0 ? '#ecf1f6' : '#e4ebf1';
      ctx.fillStyle = shade;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  ctx.strokeStyle = '#cfd9e3';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = configureColorTexture(canvas, maxAnisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 6);
  return tex;
}

function createProjectorScreenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Clean bright slide backdrop
  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, '#f8fafc');
  grad.addColorStop(1, '#e6f4f1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Top institutional stripe
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, 1024, 22);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 22, 1024, 6);

  // Stylized BCN Chainat emblem circle
  ctx.save();
  ctx.translate(512, 155);
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#0f766e';
  ctx.stroke();

  // Flame/torch motif inside crest
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.bezierCurveTo(22, -16, 20, 14, 0, 32);
  ctx.bezierCurveTo(-20, 14, -22, -16, 0, -38);
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.bezierCurveTo(10, -8, 9, 10, 0, 20);
  ctx.bezierCurveTo(-9, 10, -10, -8, 0, -22);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.restore();

  // Institutional Title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('วิทยาลัยพยาบาลบรมราชชนนี ชัยนาท', 512, 285);

  ctx.fillStyle = '#0f766e';
  ctx.font = '600 26px sans-serif';
  ctx.fillText('Boromarajonani College of Nursing Chainat', 512, 332);

  ctx.fillStyle = '#475569';
  ctx.font = '500 22px sans-serif';
  ctx.fillText('Computer Laboratory · 56 All-in-One Stations · 6.00 m × 12.00 m', 512, 392);

  // Subtle decorative bottom bar
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(262, 434, 500, 3);

  return configureColorTexture(canvas, maxAnisotropy);
}

function createMonitorTexture(
  mode: 'available' | 'occupied' | 'selected' | 'maintenance',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  if (mode === 'available') {
    const g = ctx.createLinearGradient(0, 0, 256, 160);
    g.addColorStop(0, '#0f766e');
    g.addColorStop(1, '#0284c7');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 160);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(16, 16, 224, 128);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('READY', 128, 76);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#ccfbf1';
    ctx.fillText('BCN Chainat Lab', 128, 102);
  } else if (mode === 'occupied') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 160);
    // Top browser bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 24);
    // Sidebar + content blocks representing active nursing informatics work
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(8, 32, 56, 118);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(74, 34, 170, 28);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(74, 72, 110, 14);
    ctx.fillRect(74, 94, 160, 14);
    ctx.fillRect(74, 116, 140, 14);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(194, 72, 50, 24);
  } else if (mode === 'selected') {
    const g = ctx.createLinearGradient(0, 0, 256, 160);
    g.addColorStop(0, '#059669');
    g.addColorStop(1, '#14b8a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 144);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('SELECTED', 128, 86);
  } else {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 64, 256, 32);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('MAINTENANCE', 128, 85);
  }

  return configureColorTexture(canvas, maxAnisotropy);
}

function createQrPedestalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 256);

  // Header
  ctx.fillStyle = '#14b8a6';
  ctx.fillRect(0, 0, 256, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('BCN CHAINAT LAB', 128, 28);

  // Clean lab badge graphic instead of QR
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(36, 66, 184, 128);
  ctx.strokeStyle = '#14b8a6';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 66, 184, 128);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('56 STATIONS', 128, 118);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Computer Lab 1', 128, 148);

  ctx.fillStyle = '#5eead4';
  ctx.font = '14px sans-serif';
  ctx.fillText('คลิกเลือกที่นั่งในห้องได้เลย', 128, 232);

  return configureColorTexture(canvas, maxAnisotropy);
}

function createHologramGateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(20, 184, 166, 0.55)');
  grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.25)');
  grad.addColorStop(1, 'rgba(20, 184, 166, 0.02)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(153, 246, 228, 0.45)';
  ctx.lineWidth = 2;
  for (let y = 16; y < 256; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  return configureColorTexture(canvas, maxAnisotropy);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(
  maxAnisotropy: number,
): ProceduralTextureSet {
  const floorTiles = createFloorTileTexture(maxAnisotropy);
  const projectorScreen = createProjectorScreenTexture(maxAnisotropy);
  const screenAvailable = createMonitorTexture('available', maxAnisotropy);
  const screenOccupied = createMonitorTexture('occupied', maxAnisotropy);
  const screenSelected = createMonitorTexture('selected', maxAnisotropy);
  const screenMaintenance = createMonitorTexture('maintenance', maxAnisotropy);
  const qrPedestal = createQrPedestalTexture(maxAnisotropy);
  const hologramGate = createHologramGateTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture();

  return {
    floorTiles,
    projectorScreen,
    screenAvailable,
    screenOccupied,
    screenSelected,
    screenMaintenance,
    qrPedestal,
    hologramGate,
    contactShadow,
    dispose: () => {
      floorTiles.dispose();
      projectorScreen.dispose();
      screenAvailable.dispose();
      screenOccupied.dispose();
      screenSelected.dispose();
      screenMaintenance.dispose();
      qrPedestal.dispose();
      hologramGate.dispose();
      contactShadow.dispose();
    },
  };
}
