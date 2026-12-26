import type { Asset, AssetInput } from "../domain/inventory";
export const INVENTORY_REPOSITORY = Symbol("INVENTORY_REPOSITORY");

export interface AssetEvent {
  id: string;
  actorName: string;
  version: number;
  createdAt: Date;
}

export interface InventoryRepository {
  list(
    page: number,
    search: string,
    category: string,
  ): Promise<{ items: Asset[]; total: number }>;
  options(): Promise<Asset[]>;
  find(ids: string[]): Promise<Asset[]>;
  save(
    id: string | null,
    version: number,
    input: AssetInput,
    actor: { id: string; name: string },
  ): Promise<Asset>;
  history(id: string): Promise<AssetEvent[]>;
}
