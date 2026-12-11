import * as THREE from 'three';
import type { MapId, QualityPreset } from '../types/game';

export const ATMOSPHERE_BEACON_COUNT = 28;
export const ATMOSPHERE_FRAGMENT_COUNT = 18;

export function getAtmosphereBudget(quality: QualityPreset) {
  return quality === 'LOW'
    ? { beacons: 10, fragments: 4 }
    : quality === 'HIGH'
      ? { beacons: 18, fragments: 10 }
      : { beacons: ATMOSPHERE_BEACON_COUNT, fragments: ATMOSPHERE_FRAGMENT_COUNT };
}

/** Two instanced draw calls per environment, no timers, textures or moving
 * lights. All geometry and materials belong to the returned group.
 */
export function buildSectorAtmosphere(mapId: MapId, accentColor: number): THREE.Group {
  const root = new THREE.Group();
  root.name = `AMBIENT_${mapId}`;
  const beaconGeometry = mapId === 'CRYO_GLACIER'
    ? new THREE.OctahedronGeometry(1, 0)
    : mapId === 'SOLAR_CORONA'
      ? new THREE.TorusGeometry(1.4, 0.11, 5, 10)
      : new THREE.BoxGeometry(0.45, 4.6, 0.45);
  const fragmentGeometry = mapId === 'QUANTUM_VOID'
    ? new THREE.IcosahedronGeometry(1.3, 0)
    : new THREE.TetrahedronGeometry(1.1, 0);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: accentColor, transparent: true, opacity: 0.52, depthWrite: false,
  });
  const fragmentMat = new THREE.MeshBasicMaterial({
    color: accentColor, transparent: true, opacity: 0.18, wireframe: mapId === 'QUANTUM_VOID',
    depthWrite: false,
  });
  const beacons = new THREE.InstancedMesh(beaconGeometry, beaconMat, ATMOSPHERE_BEACON_COUNT);
  const fragments = new THREE.InstancedMesh(fragmentGeometry, fragmentMat, ATMOSPHERE_FRAGMENT_COUNT);
  beacons.name = 'ATMOSPHERE_BEACONS';
  fragments.name = 'ATMOSPHERE_FRAGMENTS';
  const proxy = new THREE.Object3D();
  for (let i = 0; i < ATMOSPHERE_BEACON_COUNT; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const phase = i * 1.6180339887;
    const radius = 31 + (i % 4) * 4.3;
    proxy.position.set(
      side * radius,
      (mapId === 'SOLAR_CORONA' ? 19 : 9) + Math.sin(phase) * 4,
      -24 - i * 13.4,
    );
    proxy.rotation.set(0, phase, mapId === 'SOLAR_CORONA' ? phase * 0.17 : 0);
    proxy.scale.setScalar(1.05 + (i % 4) * 0.24);
    proxy.updateMatrix();
    beacons.setMatrixAt(i, proxy.matrix);
  }
  for (let i = 0; i < ATMOSPHERE_FRAGMENT_COUNT; i++) {
    const phase = i * 2.399963229728653;
    const side = i % 2 === 0 ? -1 : 1;
    proxy.position.set(side * (37 + (i % 3) * 6), 17 + (i % 5) * 5, -30 - i * 20);
    proxy.rotation.set(phase * 0.4, phase, phase * 0.2);
    proxy.scale.setScalar(0.85 + (i % 4) * 0.37);
    proxy.updateMatrix();
    fragments.setMatrixAt(i, proxy.matrix);
  }
  beacons.instanceMatrix.needsUpdate = true;
  fragments.instanceMatrix.needsUpdate = true;
  // Static broadphase bounds reflect all instance matrices.
  beacons.computeBoundingSphere();
  fragments.computeBoundingSphere();
  root.add(beacons, fragments);
  return root;
}

export function applyAtmosphereQuality(group: THREE.Group, preset: QualityPreset): void {
  const budget = getAtmosphereBudget(preset);
  group.traverse((obj) => {
    if (!(obj instanceof THREE.InstancedMesh)) return;
    if (obj.name === 'ATMOSPHERE_BEACONS') obj.count = budget.beacons;
    if (obj.name === 'ATMOSPHERE_FRAGMENTS') obj.count = budget.fragments;
  });
}
