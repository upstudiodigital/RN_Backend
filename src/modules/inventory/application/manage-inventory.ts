import { assetInput, InventoryError } from "../domain/inventory";
import type { InventoryRepository } from "./inventory.repository";

export class ManageInventory {
  constructor(private repo: InventoryRepository) {}
  list(page: number, search: string, category: string) {
    return this.repo.list(page, search, category);
  }
  options() {
    return this.repo.options();
  }
  history(id: string) {
    return this.repo.history(id);
  }
  save(
    id: string | null,
    version: number,
    body: unknown,
    actor: { id: string; name: string },
  ) {
    const input = assetInput(body);
    if (!id && !input.identifier) throw new InventoryError("INVALID", "Informe o código ou serial do item.");
    if (!id && input.kind === "equipment")
      throw new InventoryError(
        "INVALID",
        "Inclua cinco fotografias para cadastrar o equipamento.",
      );
    return this.repo.save(id, version, input, actor);
  }
}
