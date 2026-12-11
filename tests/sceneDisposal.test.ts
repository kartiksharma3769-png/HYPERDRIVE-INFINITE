import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { disposeSceneResources } from '../src/engine/sceneDisposal';

test('shared mesh geometry and material are disposed only once', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial();
  let disposedGeometries = 0;
  let disposedMaterials = 0;
  geometry.addEventListener('dispose', () => { disposedGeometries++; });
  material.addEventListener('dispose', () => { disposedMaterials++; });
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  assert.deepEqual(disposeSceneResources(scene), { geometries: 1, materials: 1 });
  assert.equal(disposedGeometries, 1);
  assert.equal(disposedMaterials, 1);
});

test('lines, point clouds and material arrays are cleaned up', () => {
  const scene = new THREE.Scene();
  const lineGeometry = new THREE.BufferGeometry();
  const lineMaterial = new THREE.LineBasicMaterial();
  const pointGeometry = new THREE.BufferGeometry();
  const pointMaterial = new THREE.PointsMaterial();
  const meshGeometry = new THREE.BoxGeometry();
  const multiA = new THREE.MeshBasicMaterial();
  const multiB = new THREE.MeshBasicMaterial();
  const disposed: string[] = [];
  lineGeometry.addEventListener('dispose', () => disposed.push('line-geo'));
  lineMaterial.addEventListener('dispose', () => disposed.push('line-mat'));
  pointGeometry.addEventListener('dispose', () => disposed.push('point-geo'));
  pointMaterial.addEventListener('dispose', () => disposed.push('point-mat'));
  multiA.addEventListener('dispose', () => disposed.push('multi-a'));
  multiB.addEventListener('dispose', () => disposed.push('multi-b'));
  scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));
  scene.add(new THREE.Points(pointGeometry, pointMaterial));
  scene.add(new THREE.Mesh(meshGeometry, [multiA, multiB]));
  assert.deepEqual(disposeSceneResources(scene), { geometries: 3, materials: 4 });
  assert.equal(disposed.length, 6);
});

test('empty groups have no resources to free', () => {
  const scene = new THREE.Scene();
  scene.add(new THREE.Group());
  assert.deepEqual(disposeSceneResources(scene), { geometries: 0, materials: 0 });
});
