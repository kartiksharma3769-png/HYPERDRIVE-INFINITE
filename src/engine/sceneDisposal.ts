import type * as THREE from 'three';

/**
 * Dispose GPU resources owned by a static scene subtree, including Lines and
 * Points (not only Mesh). Shared assets are released exactly once.
 *
 * Caller must remove dynamic world entities / bespoke materials first.
 */
export function disposeSceneResources(root: THREE.Object3D): { geometries: number; materials: number } {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((node) => {
    const drawable = node as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (drawable.geometry) geometries.add(drawable.geometry);
    if (drawable.material) {
      const list = Array.isArray(drawable.material) ? drawable.material : [drawable.material];
      for (const material of list) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  return { geometries: geometries.size, materials: materials.size };
}
