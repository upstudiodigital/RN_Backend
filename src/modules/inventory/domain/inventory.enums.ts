export enum InventoryAssetKind { Vehicle = 'vehicle', Machine = 'machine', Equipment = 'equipment' }
export enum InventoryFuelType { Diesel = 'diesel', Gasoline = 'gasoline', None = 'none' }
export type AssetKind = `${InventoryAssetKind}`;
export type FuelType = `${InventoryFuelType}`;
