export interface ContractImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}
/** En pixels de l'image de référence. */
export interface ContractZone {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ContractResult {
  same: boolean;
  reason: "size" | null;
  zones: ContractZone[];
}
export const TILE: number;
export function compareImages(reference: ContractImage, capture: ContractImage, ignore?: ContractZone[]): ContractResult;
