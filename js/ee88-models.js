// Procedural 3D for garage/race: driver id "takumi" (display 拓水) and kart id "ae86" (display EE88).
// Ported from GitHub main js/nds-graphics.js builders. No official commercial model or .glb was published.

import * as THREE from '../vendor/three/three.module.js';

let tofuDoorTex = null;
let plateEe88Tex = null;

function getTofuDoorTexture() {
  if (tofuDoorTex) return tofuDoorTex;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 96);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 44px "PingFang HK", "Hiragino Kaku Gothic ProN", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('藤原とうふ店 (自家用)', 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tofuDoorTex = tex;
  return tex;
}

function getPlateEe88Texture() {
  if (plateEe88Tex) return plateEe88Tex;
  const c = document.createElement('canvas');
  c.width = 192; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, 192, 96);
  ctx.strokeStyle = '#166534'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 184, 88);
  ctx.fillStyle = '#14532d'; ctx.font = '900 42px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EE88', 96, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  plateEe88Tex = tex;
  return tex;
}

export function addTakumiDriverFigure(driverGroup) {
  if (!driverGroup) return;
  const whiteTeeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 });
  const darkCollarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf3c69f, roughness: 0.52 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5c3a24, roughness: 0.62 });
  const hairDarkMat = new THREE.MeshStandardMaterial({ color: 0x3f2617, roughness: 0.68 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x29170e, roughness: 0.22 });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x27170e, roughness: 0.7 });

  const jeansBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.38), jeansMat);
  jeansBase.position.set(0, 0.08, 0);
  driverGroup.add(jeansBase);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.40, 0.42), whiteTeeMat);
  torso.position.set(0, 0.30, 0.01);
  torso.castShadow = true;
  driverGroup.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.032, 8, 16), darkCollarMat);
  collar.rotation.x = Math.PI / 2.2;
  collar.position.set(0, 0.50, 0.05);
  driverGroup.add(collar);

  for (const s of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.20, 10), whiteTeeMat);
    sleeve.position.set(s * 0.35, 0.38, 0.08);
    sleeve.rotation.set(0.55, 0, s * 0.35);
    driverGroup.add(sleeve);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.28, 10), skinMat);
    arm.position.set(s * 0.28, 0.34, 0.25);
    arm.rotation.set(1.15, 0, -s * 0.28);
    driverGroup.add(arm);
  }

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.026, 8, 20), darkCollarMat);
  wheelRim.position.set(0, 0.36, 0.40);
  wheelRim.rotation.x = -0.35;
  driverGroup.add(wheelRim);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), skinMat);
  head.position.set(0, 0.70, 0);
  head.castShadow = true;
  driverGroup.add(head);

  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.365, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  crown.position.set(0, 0.74, -0.02);
  crown.castShadow = true;
  driverGroup.add(crown);

  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), hairDarkMat);
  backHair.scale.set(1.02, 0.95, 0.85);
  backHair.position.set(0, 0.66, -0.10);
  driverGroup.add(backHair);

  for (const s of [-1, 1]) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), hairMat);
    bang.position.set(s * 0.14, 0.86, 0.25);
    bang.rotation.set(2.55, 0, s * 0.52);
    driverGroup.add(bang);

    const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.36, 8), hairDarkMat);
    sideLock.position.set(s * 0.29, 0.72, 0.14);
    sideLock.rotation.set(2.85, 0, s * 0.18);
    driverGroup.add(sideLock);

    const white = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), eyeWhiteMat);
    white.scale.set(0.068, 0.044, 0.026);
    white.position.set(s * 0.13, 0.73, 0.305);
    driverGroup.add(white);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 8), irisMat);
    iris.scale.set(0.040, 0.036, 0.022);
    iris.position.set(s * 0.13, 0.728, 0.322);
    driverGroup.add(iris);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.035), browMat);
    lid.position.set(s * 0.13, 0.758, 0.312);
    lid.rotation.z = s * -0.06;
    driverGroup.add(lid);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.03), browMat);
    brow.position.set(s * 0.13, 0.795, 0.305);
    brow.rotation.z = s * -0.14;
    driverGroup.add(brow);
  }

  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.015, 0.02), browMat);
  mouth.position.set(0, 0.59, 0.315);
  driverGroup.add(mouth);
}

export function addAe86Body(bodyGroup, paintMat) {
  const pandaWhiteMat = paintMat || new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc, roughness: 0.24, metalness: 0.12, clearcoat: 0.85
  });
  const pandaBlackMat = new THREE.MeshStandardMaterial({ color: 0x141821, roughness: 0.58, metalness: 0.18 });
  const carbonHoodMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.36, metalness: 0.24 });
  const glassTintMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, side: THREE.DoubleSide
  });
  const popLampMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef08a, emissiveIntensity: 1.2, roughness: 0.15 });
  const yellowFogMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.95, roughness: 0.2 });
  const amberSignalMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.75, roughness: 0.25 });
  const tailRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.85, roughness: 0.25 });
  const chromePipeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 });

  const addBox = (w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    bodyGroup.add(m);
    return m;
  };

  addBox(1.58, 0.26, 2.86, 0, 0.31, 0.01, pandaBlackMat);
  addBox(1.62, 0.22, 0.26, 0, 0.28, 1.44, pandaBlackMat);
  addBox(1.60, 0.22, 0.24, 0, 0.30, -1.44, pandaBlackMat);

  addBox(1.56, 0.30, 2.74, 0, 0.58, -0.02, pandaWhiteMat);
  addBox(1.52, 0.18, 0.72, 0, 0.62, 1.04, pandaWhiteMat, 0.14, 0, 0);
  for (const s of [-1, 1]) {
    addBox(0.03, 0.045, 2.66, s * 0.785, 0.46, -0.01, pandaBlackMat);
    addBox(0.12, 0.09, 0.09, s * 0.83, 0.78, 0.34, pandaBlackMat);
  }

  addBox(1.38, 0.05, 0.96, 0, 0.74, 0.88, carbonHoodMat, 0.10, 0, 0);

  for (const s of [-1, 1]) {
    addBox(0.30, 0.16, 0.24, s * 0.50, 0.76, 1.30, pandaBlackMat, -0.08, 0, 0);
    addBox(0.24, 0.11, 0.04, s * 0.50, 0.75, 1.425, popLampMat);
    addBox(0.24, 0.06, 0.05, s * 0.54, 0.32, 1.575, amberSignalMat);
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14), yellowFogMat);
    fog.rotation.x = Math.PI / 2;
    fog.position.set(s * 0.28, 0.28, 1.565);
    bodyGroup.add(fog);
  }
  addBox(0.76, 0.08, 0.05, 0, 0.44, 1.42, pandaBlackMat);

  addBox(1.30, 0.07, 0.98, 0, 1.18, -0.22, pandaWhiteMat);
  for (const s of [-1, 1]) {
    addBox(0.06, 0.48, 0.07, s * 0.64, 0.95, 0.36, pandaWhiteMat, -0.58, 0, s * 0.08);
    addBox(0.05, 0.44, 0.07, s * 0.65, 0.96, -0.18, pandaBlackMat, 0, 0, s * 0.06);
    addBox(0.08, 0.48, 0.14, s * 0.63, 0.95, -0.92, pandaWhiteMat, 0.62, 0, s * 0.08);

    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.36), glassTintMat);
    sideWin.position.set(s * 0.68, 0.95, -0.26);
    sideWin.rotation.y = s * Math.PI / 2;
    bodyGroup.add(sideWin);
  }

  const frontWindshield = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.52), glassTintMat);
  frontWindshield.position.set(0, 0.96, 0.38);
  frontWindshield.rotation.x = -0.58;
  bodyGroup.add(frontWindshield);

  const rearHatchGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.58), glassTintMat);
  rearHatchGlass.position.set(0, 0.94, -0.96);
  rearHatchGlass.rotation.x = 0.62;
  bodyGroup.add(rearHatchGlass);

  addBox(1.48, 0.11, 0.18, 0, 0.79, -1.36, pandaBlackMat, -0.18, 0, 0);
  for (const s of [-1, 1]) {
    addBox(0.42, 0.11, 0.05, s * 0.48, 0.58, -1.40, tailRedMat);
    addBox(0.38, 0.055, 0.055, s * 0.48, 0.645, -1.40, amberSignalMat);
  }
  addBox(0.50, 0.16, 0.04, 0, 0.58, -1.40, pandaBlackMat);

  const plateMat = new THREE.MeshBasicMaterial({ map: getPlateEe88Texture() });
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), plateMat);
  fPlate.position.set(0, 0.25, 1.58);
  bodyGroup.add(fPlate);
  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), plateMat);
  rPlate.position.set(0, 0.56, -1.43);
  rPlate.rotation.y = Math.PI;
  bodyGroup.add(rPlate);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.36, 12), chromePipeMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(-0.46, 0.21, -1.52);
  bodyGroup.add(exhaust);

  const doorDecalMat = new THREE.MeshBasicMaterial({ map: getTofuDoorTexture(), transparent: true, depthWrite: false });
  for (const s of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.22), doorDecalMat);
    decal.position.set(s * 0.792, 0.60, -0.02);
    decal.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(decal);
  }
}
