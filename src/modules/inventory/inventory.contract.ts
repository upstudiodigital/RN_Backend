import type { Asset } from './domain/inventory';
export const INVENTORY_DIRECTORY=Symbol('INVENTORY_DIRECTORY');
export interface InventoryDirectory { find(ids:string[]):Promise<Asset[]>; }
