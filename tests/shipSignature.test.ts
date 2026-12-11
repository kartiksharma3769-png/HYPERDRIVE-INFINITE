import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildPlayerHoverJet, type ShipMaterialSet } from '../src/engine/shipBuilder';
import type { ShipId } from '../src/types/game';

function materials(): ShipMaterialSet {
  return {
    hullPrimaryMat: new THREE.MeshPhysicalMaterial(),
    hullSecondaryMat: new THREE.MeshStandardMaterial(),
    hullTrimMat: new THREE.MeshBasicMaterial(),
    canopyGlassMat: new THREE.MeshPhysicalMaterial(),
    burnerGlowMat: new THREE.MeshBasicMaterial(),
    hullPanelTex: new THREE.CanvasTexture(),
  };
}

test('all five ships receive unique, finite, lightweight 3D signature geometry', () => {
  const ships: ShipId[] = ['VALKYRIE','PHANTOM','TITAN','SERAPHIM','OMEGA'];
  for (const shipId of ships) {
    const root = new THREE.Group();
    const props = materials();
    buildPlayerHoverJet(root, props, shipId);
    const signatures: THREE.Mesh[] = [];
    root.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.userData.signature === shipId) signatures.push(obj);
    });
    assert.ok(signatures.length >= 5, `No signature on ${shipId}`);
    assert.equal(signatures.filter(m => m.userData.detail === 'aero-vane').length, 2);
    assert.ok(signatures.some(m => m.userData.detail === 'dorsal-marker'));
    let triangles = 0;
    for (const mesh of signatures) {
      const positions = mesh.geometry.getAttribute('position');
      assert.ok(positions && positions.count > 0);
      assert.ok(Array.from(positions.array).every(Number.isFinite));
      triangles += mesh.geometry.index ? mesh.geometry.index.count / 3 : positions.count / 3;
    }
    assert.ok(triangles > 0 && triangles < 1500, `Over-budget accent geometry on ${shipId}`);
    root.traverse(obj => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    for (const m of Object.values(props)) {
      if (m && typeof m === 'object' && 'dispose' in m) (m as THREE.Material).dispose();
    }
  }
});

test('rebuilding a different ship replaces prior signature meshes rather than accumulating them', () => {
  const root = new THREE.Group();
  const props = materials();
  buildPlayerHoverJet(root, props, 'VALKYRIE');
  buildPlayerHoverJet(root, props, 'PHANTOM');
  const old: THREE.Mesh[] = [], current: THREE.Mesh[] = [];
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.signature === 'VALKYRIE') old.push(obj);
    if (obj.userData.signature === 'PHANTOM') current.push(obj);
  });
  assert.equal(old.length, 0);
  assert.ok(current.length >= 5);
});
