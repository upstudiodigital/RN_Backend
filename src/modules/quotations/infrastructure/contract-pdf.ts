import { rnPdfLogo } from "../../../shared/infrastructure/pdf-assets";
type ContractPdfInput =
  | {
      reference: string;
      contractor: string;
      customer: string;
      missing: string[];
      sections: { title: string; text: string }[];
    }
  | import("../application/contract-draft").ContractDraft;
export async function contractPdf(draft: ContractPdfInput): Promise<Buffer> {
  const { default: PDFDocument } = await import("pdfkit");
  const logo = rnPdfLogo();
  const reference =
    "reference" in draft
      ? draft.reference
      : `Orçamento nº ${draft.number} · revisão ${draft.revision}`;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 96, bottom: 60, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: `RN - Minuta do contrato - ${reference}`,
        Author: "RN Pavimentações e Terraplanagem",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    const header = () => {
      doc.save();
      doc.roundedRect(48, 24, 499, 52, 8).fill("#26272e");
      doc.save().rect(62, 34, 39, 32).clip();
      doc.image(logo, 62, 34, { height: 32 });
      doc.restore();
      doc
        .font("Helvetica-Bold")
        .fontSize(18)
        .fillColor("white")
        .text("Pavimentações", 110, 35, { width: 240 });
      doc
        .fontSize(8)
        .text("TERRAPLANAGEM", 110, 58, { width: 220, characterSpacing: 1 });
      doc
        .font("Helvetica")
        .fontSize(9)
        .text("MINUTA DE CONTRATO", 365, 46, { width: 165, align: "right" });
      doc.restore();
      doc.x = 48;
      doc.y = 96;
    };
    header();
    doc.on("pageAdded", header);
    const line = (text: string) => {
      doc.font("Helvetica").fontSize(10).fillColor("#26272e");
      for (const paragraph of text.split("\n"))
        doc.text(paragraph, 48, doc.y, {
          width: 499,
          lineGap: 3,
          paragraphGap: 4,
        });
    };
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor("#a92339")
      .text(reference.toLocaleUpperCase("pt-BR"), 48, doc.y, { width: 499 });
    doc.moveDown(0.6);
    if (draft.missing.length) {
      line("PENDÊNCIAS: " + draft.missing.join("; ") + ".");
      doc.moveDown(0.5);
    }
    for (const section of draft.sections) {
      if (doc.y + 65 > 775) doc.addPage();
      doc
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor("#26272e")
        .text(section.title, 48, doc.y, { width: 499 });
      doc.moveDown(0.4);
      line(section.text);
      doc.moveDown(0.6);
    }
    if (doc.y + 112 > 775) doc.addPage();
    const y = doc.y + 42;
    for (const [x, name, role] of [
      [48, draft.contractor, "Contratada"],
      [312, draft.customer, "Contratante"],
    ] as const) {
      doc
        .moveTo(x, y)
        .lineTo(x + 235, y)
        .strokeColor("#656773")
        .stroke();
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor("#26272e")
        .text(name, x, y + 8, { width: 235, align: "center" });
      doc
        .font("Helvetica")
        .fontSize(8)
        .text(role, x, doc.y + 3, { width: 235, align: "center" });
    }
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      header();
      doc.page.margins.bottom = 0;
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#656773")
        .text(`RN | Minuta - ${reference}`, 48, 795, {
          width: 390,
          lineBreak: false,
        });
      doc.text(`${i + 1} / ${pages.count}`, 460, 795, {
        width: 87,
        align: "right",
        lineBreak: false,
      });
    }
    doc.end();
  });
}
