/** Each touch surface may be controlled by only one pointer at a time. */
export function claimPointer(currentOwner: number | null, candidate: number): number {
  return currentOwner === null ? candidate : currentOwner;
}

export function isPointerOwner(owner: number | null, candidate: number): boolean {
  return owner !== null && owner === candidate;
}
