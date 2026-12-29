import {
  InventoryAssetKind,
  InventoryFuelType,
  type AssetKind,
  type FuelType,
} from "./inventory.enums";
export type { AssetKind, FuelType } from "./inventory.enums";
export interface AssetInput {
  name: string;
  identifier: string | null;
  kind: AssetKind;
  fuelType: FuelType;
  hoursPerLiter: string | null;
  metersPerLiter: string | null;
  hourlyRate: string | null;
  available: boolean;
  unavailableReason?: string | null;
  notes?: string | null;
}
export interface Asset extends AssetInput {
  id: string;
  version: number;
  photoCount?: number;
}
export interface Usage {
  assetId: string;
  hours: string;
}
export interface UsageEstimate extends Usage {
  name: string;
  identifier: string | null;
  kind: AssetKind;
  fuelType: FuelType;
  hoursPerLiter: string | null;
  metersPerLiter: string | null;
  hourlyRate: string | null;
  amount: string;
  fuelLiters: string | null;
  meters: string | null;
}
export class InventoryError extends Error {
  constructor(
    public code: "INVALID" | "NOT_FOUND" | "STALE",
    message: string,
  ) {
    super(message);
  }
}
export const decimal = (value: bigint, digits: number) => {
  const s = value.toString().padStart(digits + 1, "0");
  return s.slice(0, -digits) + "." + s.slice(-digits);
};
const round = (n: bigint, d: bigint) => (n + d / 2n) / d;
export function scaled(value: unknown, digits: number, zero = false): bigint {
  if (
    typeof value !== "string" ||
    !new RegExp(`^(0|[1-9]\\d{0,8})(\\.\\d{1,${digits}})?$`).test(value)
  )
    throw new InventoryError("INVALID", "Informe um número decimal válido.");
  const [a, b = ""] = value.split(".");
  const n = BigInt(a + b.padEnd(digits, "0"));
  if (!zero && !n)
    throw new InventoryError(
      "INVALID",
      "O rendimento e as horas devem ser maiores que zero.",
    );
  return n;
}
export function assetInput(value: unknown): AssetInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new InventoryError("INVALID", "Dados do inventário inválidos.");
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some(
      (k) =>
        ![
          "name",
          "identifier",
          "kind",
          "fuelType",
          "hoursPerLiter",
          "metersPerLiter",
          "hourlyRate",
          "available",
          "unavailableReason",
          "notes",
          "version",
        ].includes(k),
    )
  )
    throw new InventoryError("INVALID", "Campos de inventário inválidos.");
  const name = typeof v.name === "string" ? v.name.trim() : "";
  const identifier =
    typeof v.identifier === "string" ? v.identifier.trim() : "";
  if (
    !name ||
    name.length > 160 ||
    identifier.length > 80 ||
    !["vehicle", "machine", "equipment"].includes(String(v.kind)) ||
    !["diesel", "gasoline", "none"].includes(String(v.fuelType)) ||
    typeof v.available !== "boolean"
  )
    throw new InventoryError(
      "INVALID",
      "Confira nome, tipo, combustível e disponibilidade.",
    );
  const optional = (input: unknown, digits: number, zero = false) =>
    input == null || input === ""
      ? null
      : decimal(scaled(input, digits, zero), digits);
  const hoursPerLiter =
    v.fuelType === "none" ? null : optional(v.hoursPerLiter, 3);
  const metersPerLiter =
    v.fuelType === "none" ? null : optional(v.metersPerLiter, 3);
  if (metersPerLiter && !hoursPerLiter)
    throw new InventoryError(
      "INVALID",
      "Informe horas por litro para estimar os metros percorridos.",
    );
  const optionalText = (value: unknown, max: number) => {
    if (value === undefined || value === null) return value;
    if (typeof value !== "string" || value.trim().length > max) {
      throw new InventoryError(
        "INVALID",
        "Confira o motivo e as observações do item.",
      );
    }
    return value.trim() || null;
  };
  return {
    name,
    identifier: identifier || null,
    kind: v.kind as AssetKind,
    fuelType: v.fuelType as FuelType,
    hoursPerLiter,
    metersPerLiter,
    hourlyRate: optional(v.hourlyRate, 2, true),
    available: v.available,
    unavailableReason: v.available
      ? null
      : optionalText(v.unavailableReason, 300),
    notes: optionalText(v.notes, 2000),
  };
}
export function parseUsage(value: unknown): Usage[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 50)
    throw new InventoryError(
      "INVALID",
      "Selecione até 50 itens do inventário.",
    );
  const used = new Set<string>();
  return value.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      Object.keys(row).some((k) => !["assetId", "hours"].includes(k))
    )
      throw new InventoryError("INVALID", "Uso de inventário inválido.");
    const { assetId, hours } = row as Record<string, unknown>;
    if (
      typeof assetId !== "string" ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(assetId) ||
      used.has(assetId)
    )
      throw new InventoryError(
        "INVALID",
        "Seleção de inventário inválida ou repetida.",
      );
    used.add(assetId);
    return { assetId, hours: decimal(scaled(hours, 3), 3) };
  });
}
export function estimateUsage(
  usage: Usage[],
  assets: Asset[],
): UsageEstimate[] {
  return usage.map((u) => {
    const a = assets.find((x) => x.id === u.assetId);
    if (!a || !a.available)
      throw new InventoryError(
        "INVALID",
        "Um veículo, máquina ou equipamento está indisponível. Atualize a seleção.",
      );
    const hours = scaled(u.hours, 3);
    const fuel = a.hoursPerLiter
      ? round(hours * 1000n, scaled(a.hoursPerLiter, 3))
      : null;
    return {
      ...u,
      name: a.name,
      identifier: a.identifier,
      kind: a.kind,
      fuelType: a.fuelType,
      hourlyRate: a.hourlyRate,
      hoursPerLiter: a.hoursPerLiter,
      metersPerLiter: a.metersPerLiter,
      amount: decimal(
        a.hourlyRate ? round(hours * scaled(a.hourlyRate, 2, true), 1000n) : 0n,
        2,
      ),
      fuelLiters: fuel === null ? null : decimal(fuel, 3),
      meters:
        a.metersPerLiter && a.hoursPerLiter
          ? decimal(
              round(
                hours * scaled(a.metersPerLiter, 3),
                scaled(a.hoursPerLiter, 3),
              ),
              3,
            )
          : null,
    };
  });
}
