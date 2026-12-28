import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
let logo: Buffer | undefined;
export function rnPdfLogo(): Buffer {
  if (logo) return logo;
  const candidates = [
    resolve(process.cwd(), "assets/rn-logo.png"),
    resolve(__dirname, "../../../assets/rn-logo.png"),
  ];
  const path = candidates.find((candidate) => existsSync(candidate));
  if (!path)
    throw new Error("Arquivo da marca RN não encontrado no pacote de PDF.");
  logo = readFileSync(path);
  return logo;
}
