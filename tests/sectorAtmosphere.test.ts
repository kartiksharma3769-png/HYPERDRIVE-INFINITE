import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyAtmosphereQuality, buildSectorAtmosphere, getAtmosphereBudget } from '../src/engine/sectorAtmosphere';
import { disposeSceneResources } from '../src/engine/sceneDisposal';
import type { MapId, QualityPreset } from '../src/types/game';

const maps: MapId[] = ['CYBER_GRID', 'CRIMSON_FOUNDRY', 'CRYO_GLACIER',
  'SOLAR_CORONA', 'QUANTUM_VOID'];
test('all five biomes create exactly two owned instanced drawables', () => {
  for (const map of maps) {
    const group = buildSectorAtmosphere(map, 0x00f3ff);
    const drawables = group.children.filter(x => x instanceof THREE.InstancedMesh) as THREE.InstancedMesh[];
    assert.equal(drawables.length, 2);
    assert.ok(drawables.every(mesh => mesh.count > 0));
    for (const m of drawables) {
      assert.ok(Array.from(m.instanceMatrix.array).every(Number.isFinite));
      assert.ok(m.boundingSphere && m.boundingSphere.radius > 0);
    }
    assert.deepEqual(disposeSceneResources(group), { geometries: 2, materials: 2 });
  }
});
test('quality tiers reduce visible instance budget without new geometry', () => {
  const root = buildSectorAtmosphere('QUANTUM_VOID', 0xaabbcc);
  const meshes = root.children as THREE.InstancedMesh[];
  for (const preset of ['LOW','HIGH','ULTRA'] as QualityPreset[]) {
    applyAtmosphereQuality(root, preset);
    assert.equal(meshes[0].count, getAtmosphereBudget(preset).beacons);
    assert.equal(meshes[1].count, getAtmosphereBudget(preset).fragments);
  }
  disposeSceneResources(root);
});
