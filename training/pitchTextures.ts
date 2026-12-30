import * as THREE from 'three';
import type {TeamProfile} from './types';
import {createSeededRandom} from './utils';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** High-detail natural-grass pitch texture with mowed bands, micro blades, wear, and FIFA-style markings. */
export function createPitchTexture(profile: TeamProfile): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1480;
  const [canvas, ctx] = makeCanvas(W, H);
  const [rCanvas, rCtx] = makeCanvas(512, 740);
  const rng = createSeededRandom(profile.id === 'nigeria' ? 1047 : 2089);

  // Outer turf apron
  ctx.fillStyle = profile.grassDark;
  ctx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, 512, 740);

  // Pitch inner play rectangle margins (corresponds to ~60x88m surface with 52x80m lined pitch)
  const padX = Math.round(W * 0.08);
  const padY = Math.round(H * 0.065);
  const pitchW = W - padX * 2;
  const pitchH = H - padY * 2;

  // Alternating mowed stripes (lengthwise + subtle cross-bands)
  const stripes = 18;
  const stripeH = pitchH / stripes;
  for (let i = 0; i < stripes; i++) {
    const isLight = i % 2 === 0;
    ctx.fillStyle = isLight ? profile.grassLight : profile.grassDark;
    ctx.fillRect(padX, padY + i * stripeH, pitchW, stripeH + 1);
    rCtx.fillStyle = isLight ? '#c2c2c2' : '#dedede';
    rCtx.fillRect(
      Math.round(padX * 0.5),
      Math.round((padY + i * stripeH) * 0.5),
      Math.round(pitchW * 0.5),
      Math.round(stripeH * 0.5) + 1,
    );
  }

  // Subtle cross-mow checker sheen
  const vStripes = 10;
  const vStripeW = pitchW / vStripes;
  for (let j = 0; j < vStripes; j++) {
    ctx.fillStyle =
      j % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(padX + j * vStripeW, padY, vStripeW, pitchH);
  }

  // Rich organic grass micro-noise and blade strokes
  for (let i = 0; i < 26000; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const s = 1 + rng() * 2.2;
    const t = rng();
    if (t < 0.45) {
      ctx.fillStyle = 'rgba(255,255,210,0.065)';
    } else if (t < 0.85) {
      ctx.fillStyle = 'rgba(10,35,10,0.09)';
    } else {
      ctx.fillStyle = 'rgba(130,195,85,0.075)';
    }
    ctx.fillRect(x, y, s, s * 1.4);
  }

  // Subtle natural turf blade lines
  ctx.lineWidth = 1;
  for (let i = 0; i < 4500; i++) {
    const x = rng() * W;
    const y = rng() * H;
    ctx.strokeStyle =
      rng() > 0.5 ? 'rgba(220,245,160,0.075)' : 'rgba(15,48,14,0.09)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y - 4 - rng() * 6);
    ctx.stroke();
  }

  // Subtle authentic wear around goal mouths and penalty spots
  const wearSpots = [
    [W / 2, padY + 42, 68, 28],
    [W / 2, padY + pitchH - 42, 68, 28],
    [W / 2, padY + 148, 20, 14],
    [W / 2, padY + pitchH - 148, 20, 14],
    [W / 2, H / 2, 34, 34],
  ];
  for (const [wx, wy, rx, ry] of wearSpots) {
    const grad = ctx.createRadialGradient(wx, wy, 2, wx, wy, Math.max(rx, ry));
    grad.addColorStop(0, 'rgba(118, 98, 62, 0.28)');
    grad.addColorStop(0.55, 'rgba(98, 92, 52, 0.12)');
    grad.addColorStop(1, 'rgba(98, 92, 52, 0)');
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp white chalk pitch markings
  ctx.strokeStyle = 'rgba(248, 250, 248, 0.94)';
  ctx.fillStyle = 'rgba(248, 250, 248, 0.94)';
  ctx.lineWidth = 6.5;

  // Outer touchline & goal lines
  ctx.strokeRect(padX, padY, pitchW, pitchH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(padX, H / 2);
  ctx.lineTo(padX + pitchW, H / 2);
  ctx.stroke();

  // Center circle & spot
  const centerR = pitchW * 0.165;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, centerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 8, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes & 6-yard boxes (north & south)
  const penW = pitchW * 0.62;
  const penH = pitchH * 0.19;
  const sixW = pitchW * 0.29;
  const sixH = pitchH * 0.068;
  const penSpotOffset = pitchH * 0.128;

  // North (top, -Z)
  ctx.strokeRect((W - penW) / 2, padY, penW, penH);
  ctx.strokeRect((W - sixW) / 2, padY, sixW, sixH);
  ctx.beginPath();
  ctx.arc(W / 2, padY + penSpotOffset, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W / 2, padY + penSpotOffset, centerR * 0.85, 0.64, Math.PI - 0.64);
  ctx.stroke();

  // South (bottom, +Z)
  ctx.strokeRect((W - penW) / 2, padY + pitchH - penH, penW, penH);
  ctx.strokeRect((W - sixW) / 2, padY + pitchH - sixH, sixW, sixH);
  ctx.beginPath();
  ctx.arc(W / 2, padY + pitchH - penSpotOffset, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    W / 2,
    padY + pitchH - penSpotOffset,
    centerR * 0.85,
    Math.PI + 0.64,
    Math.PI * 2 - 0.64,
  );
  ctx.stroke();

  // Corner arcs
  const cR = 20;
  ctx.beginPath();
  ctx.arc(padX, padY, cR, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + pitchW, padY, cR, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX, padY + pitchH, cR, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + pitchW, padY + pitchH, cR, Math.PI, Math.PI * 1.5);
  ctx.stroke();

  // Subtle dashed training grid lines in midfield corners for authentic training-ground polish
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 12]);
  ctx.strokeRect(padX + 26, H / 2 - 140, 210, 280);
  ctx.strokeRect(W - padX - 236, H / 2 - 140, 210, 280);
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = 4;

  return {map, roughnessMap};
}

/** Surrounding mowed compound lawn / athletic track grass texture. */
export function createSurroundGrassTexture(profile: TeamProfile): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rng = createSeededRandom(profile.id === 'nigeria' ? 401 : 709);
  ctx.fillStyle = profile.id === 'nigeria' ? '#2c6424' : '#295729';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 11000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(120,175,70,0.08)' : 'rgba(15,35,12,0.12)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Classic geometric paneled match football texture. */
export function createFootballTexture(profile: TeamProfile): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle leather sheen micro-texture
  const rng = createSeededRandom(99);
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(rng() * 512, rng() * 256, 2, 2);
  }

  const drawPanel = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  };

  // Banded modern geometric match-ball panels
  const accent = profile.id === 'nigeria' ? '#0b7a4b' : '#172e63';
  const secondary = profile.id === 'nigeria' ? '#16a34a' : '#dc2626';

  ctx.strokeStyle = 'rgba(30,41,59,0.45)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 128);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const pts = [
    [64, 58, accent],
    [192, 58, secondary],
    [320, 58, accent],
    [448, 58, secondary],
    [128, 128, '#111827'],
    [256, 128, '#111827'],
    [384, 128, '#111827'],
    [0, 128, '#111827'],
    [512, 128, '#111827'],
    [64, 198, secondary],
    [192, 198, accent],
    [320, 198, secondary],
    [448, 198, accent],
  ] as const;

  for (const [cx, cy, col] of pts) {
    drawPanel(cx, cy, 24, col);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Perforated diamond mesh texture for realistic goal nets. */
export function createNetTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(245, 248, 252, 0.92)';
  ctx.lineWidth = 3.2;

  const step = 16;
  for (let i = -128; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2.5);
  return tex;
}

/** Modern training complex architectural glass curtain-wall facade texture. */
export function createFacadeTexture(profile: TeamProfile): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = profile.buildingBase;
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal slab bands
  for (let r = 0; r < 3; r++) {
    const y = 18 + r * 78;
    // Glazed curtain window strip
    const grad = ctx.createLinearGradient(0, y, 0, y + 52);
    grad.addColorStop(0, '#3a6285');
    grad.addColorStop(0.45, '#5989b0');
    grad.addColorStop(1, '#263d55');
    ctx.fillStyle = grad;
    ctx.fillRect(14, y, 484, 52);

    // Subtle interior sunlit highlight
    ctx.fillStyle = 'rgba(255,250,230,0.12)';
    for (let x = 22; x < 486; x += 62) {
      ctx.fillRect(x, y + 6, 46, 38);
    }

    // Window mullions
    ctx.fillStyle = '#25313e';
    for (let x = 14; x <= 498; x += 44) {
      ctx.fillRect(x, y, 4, 52);
    }

    // Structural parapet accent
    ctx.fillStyle = r === 1 ? profile.buildingAccent : profile.buildingBase;
    ctx.fillRect(0, y + 52, 512, 22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Perimeter pitchside advertising/training board texture tailored to team camp. */
export function createPerimeterBoardTexture(profile: TeamProfile): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 96);
  ctx.fillStyle = profile.boardPrimary;
  ctx.fillRect(0, 0, 512, 96);

  // Diagonal dynamic graphic stripes
  ctx.fillStyle = profile.boardAccent;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(110, 0);
  ctx.lineTo(165, 0);
  ctx.lineTo(55, 96);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = profile.boardSecondary;
  ctx.fillRect(0, 0, 512, 7);
  ctx.fillRect(0, 89, 512, 7);

  ctx.font = 'bold 34px "Barlow Condensed", sans-serif';
  ctx.fillStyle = profile.boardSecondary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    profile.id === 'nigeria'
      ? 'NATIONAL TRAINING CAMP · ABUJA'
      : 'NATIONAL PERFORMANCE CENTER',
    268,
    50,
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp atmospheric concrete apron texture. */
export function createTrackApronTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rng = createSeededRandom(55);
  ctx.fillStyle = '#8b9094';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,25,30,0.08)';
    ctx.fillRect(rng() * 256, rng() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
