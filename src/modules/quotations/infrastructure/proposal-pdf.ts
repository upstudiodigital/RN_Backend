import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import PDFDocument from "pdfkit";
import type { Quotation, Revision } from "../application/quotation.repository";

const colors = {
  ink: "#26272e",
  surface: "#363741",
  muted: "#656773",
  line: "#daddE3",
  light: "#f2f2f5",
  red: "#a92339",
};
const logo = readFileSync(resolve(__dirname, "../../../../assets/rn-logo.png"));
const units: Record<string, string> = {
  UN: "unidade",
  M: "metro linear",
  M2: "metro quadrado / m²",
  M3: "metro cúbico / m³",
  H: "hora",
  DIA: "dia",
  SERV: "serviço",
};
const money = (value: string) => {
  const [whole, fraction = "00"] = value.split(".");
  return "R$ " + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + fraction;
};
const shortUnits: Record<string, string> = {
  UN: "un.",
  M: "m",
  M2: "m²",
  M3: "m³",
  H: "h",
  DIA: "dia",
  SERV: "serviço",
};
const quantity = (value: string) => {
  const [a, b = ""] = value.split(".");
  const f = b.replace(/0+$/, "");
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (f ? "," + f : "");
};
const date = (value: string) => value.split("-").reverse().join("/");
const timestamp = (value: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(value);

export function proposalRecords(quote: Quotation, revision: Revision) {
  const records =
    quote.approvalRecords?.filter(
      (event) => event.revision === revision.revision,
    ) ?? [];
  return {
    approval: records.find((event) => event.action === "status.APPROVED"),
    acceptance: records.find((event) => event.action === "status.ACCEPTED"),
  };
}

export function proposalPdf(
  quote: Quotation,
  revision: Revision,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 24, bottom: 64, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: `RN - Orçamento ${quote.number} revisão ${revision.revision}`,
        Author: "RN Pavimentações e Terraplanagem",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    const data = revision.payload;
    const width = 499;
    const heading = () => {
      doc.roundedRect(48, 24, width, 52, 8).fill(colors.ink);
      doc.save().rect(62, 34, 39, 32).clip();
      doc.image(logo, 62, 34, { height: 32 });
      doc.restore();
      doc
        .font("Helvetica-Bold")
        .fontSize(18)
        .fillColor("#ffffff")
        .text("Pavimentações", 110, 35, { width: 225 });
      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#d4e5ee")
        .text("TERRAPLANAGEM", 110, 58, { width: 225, characterSpacing: 1 });
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#d4e5ee")
        .text("PROPOSTA COMERCIAL", 357, 46, { width: 174, align: "right" });
      doc.y = 90;
      doc.x = 48;
    };
    const ensure = (height: number) => {
      if (doc.y + height > 764) {
        doc.addPage();
        heading();
      }
    };
    heading();
    const records = proposalRecords(quote, revision);
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(colors.red)
      .text(
        `ORÇAMENTO Nº ${String(quote.number).padStart(5, "0")}  /  REVISÃO ${revision.revision}`,
        { width },
      );
    doc.moveDown(0.6);
    if (!revision.approvedAt)
      doc
        .fontSize(9)
        .fillColor(colors.muted)
        .text("PENDENTE DE APROVAÇÃO INTERNA", { width })
        .moveDown(0.5);
    doc.fontSize(17).fillColor(colors.ink).text(data.title, { width });
    doc.moveDown(0.6);
    if (revision.revision !== quote.currentRevision) {
      doc
        .fontSize(9)
        .fillColor(colors.red)
        .text("REVISÃO HISTÓRICA — confira a proposta atual com a RN.", {
          width,
        })
        .moveDown(0.6);
    }
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(colors.ink)
      .text(data.customer.name ?? quote.customerName, { width });
    doc.font("Helvetica").fontSize(9).fillColor(colors.muted);
    for (const line of [
      data.customer.document ? `CPF/CNPJ: ${data.customer.document}` : "",
      [
        data.customer.street,
        data.customer.number,
        data.customer.city,
        data.customer.state,
      ]
        .filter(Boolean)
        .join(" - "),
      [data.customer.email, data.customer.phone].filter(Boolean).join("  |  "),
      `Proposta válida até ${date(data.validUntil)}`,
    ]) {
      if (line) doc.text(line, { width, lineGap: 1 });
    }
    if (data.planning?.deliveryDate)
      doc.text(`Entrega prevista: ${date(data.planning.deliveryDate)}`, {
        width,
      });
    if (data.planning?.startDate && data.planning.endDate)
      doc.text(
        `${data.planning.scheduleType === "product" ? "Entrega prevista" : "Execução prevista"}: ${date(data.planning.startDate)} a ${date(data.planning.endDate)}`,
        { width },
      );
    doc.moveDown(0.8);
    const tableHeader = (resource = false) => {
      const y = doc.y;
      doc.rect(48, y, width, 26).fill(colors.surface);
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#fff");
      for (const [label, x, w] of [
        [
          resource
            ? "Veículo, máquina ou equipamento"
            : "Descrição do material ou serviço",
          58,
          212,
        ],
        [resource ? "Horas previstas" : "Quantidade", 274, 78],
        [resource ? "Valor da hora" : "Valor da unidade", 358, 94],
        ["Valor total", 458, 79],
      ] as const)
        doc.text(label, x, y + 9, {
          width: w,
          align: x === 58 ? "left" : "right",
        });
      doc.y = y + 34;
    };
    const row = (
      description: string,
      qty: string,
      unitValue: string,
      total: string,
      resource = false,
    ) => {
      doc.font("Helvetica").fontSize(9);
      const h =
        Math.max(doc.heightOfString(description, { width: 212 }), 22) + 14;
      if (doc.y + h > 754) {
        doc.addPage();
        heading();
        tableHeader(resource);
      }
      const y = doc.y;
      doc.font('Helvetica').fontSize(9).fillColor(colors.ink).text(description, 58, y, { width: 212 });
      doc.text(qty, 274, y, { width: 78, align: "right" });
      doc.text(unitValue, 358, y, { width: 94, align: "right" });
      doc
        .font("Helvetica-Bold")
        .text(total, 458, y, { width: 79, align: "right" });
      doc
        .moveTo(48, y + h - 5)
        .lineTo(547, y + h - 5)
        .strokeColor(colors.line)
        .stroke();
      doc.y = y + h;
      doc.x = 48;
    };
    ensure(64);
    tableHeader();
    for (const item of data.items) {
      const d = item.dimensions;
      const measurements = d
        ? `\nMedidas: ${quantity(d.length)} m (comprimento) × ${quantity(d.width)} m (largura)${d.depth ? ` × ${quantity(d.depth)} m (profundidade)` : ""}`
        : "";
      row(
        `${item.description}\nUnidade: ${units[item.unit] ?? item.unit}${measurements}`,
        `${quantity(item.quantity)} ${shortUnits[item.unit] ?? item.unit}`,
        money(item.unitPrice),
        money(item.lineTotal),
      );
    }
    if (data.resourceEstimates?.length) {
      doc.moveDown();
      ensure(92);
      doc
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor(colors.ink)
        .text("Utilização de veículos, máquinas e equipamentos", 48, doc.y, {
          width,
        });
      doc.moveDown(0.6);
      tableHeader(true);
      for (const r of data.resourceEstimates) {
        const fuel =
          r.fuelType === "none"
            ? "Não utiliza combustível"
            : r.fuelLiters === null
              ? "Combustível: rendimento não cadastrado"
              : `Combustível estimado: ${quantity(r.fuelLiters)} L de ${r.fuelType === "diesel" ? "diesel" : "gasolina"}`;
        const meters =
          r.meters !== null
            ? `\nRendimento estimado: ${quantity(r.meters)} m`
            : "";
        row(
          `${r.name}${r.identifier ? " · " + r.identifier : ""}\n${fuel}${meters}${r.hourlyRate === null ? "\nValor/h não cadastrado; sem acréscimo de uso." : ""}`,
          `${quantity(r.hours)} h`,
          r.hourlyRate === null ? "Não informado" : money(r.hourlyRate),
          money(r.amount),
          true,
        );
      }
    }
    ensure(175);
    doc.moveDown(0.6);
    const itemsSubtotal = data.items.reduce(
      (sum, i) => sum + BigInt(i.lineTotal.replace(".", "")),
      0n,
    );
    const dec = (n: bigint) =>
      `${n / 100n}.${(n % 100n).toString().padStart(2, "0")}`;
    const summary = [
      ["Materiais e serviços", dec(itemsSubtotal)],
      ...(data.resourceEstimates?.length
        ? [["Veículos, máquinas e equipamentos", data.resourceTotal ?? "0.00"]]
        : []),
      ["Subtotal", data.subtotal],
      ["Desconto", data.discount],
      ["Frete cobrado", data.freight],
    ];
    for (const [label, value] of summary) {
      const y = doc.y;
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor(colors.muted)
        .text(label, 60, y, { width: 330 });
      doc
        .fillColor(colors.ink)
        .text(money(value), 395, y, { width: 140, align: "right" });
      doc
        .moveTo(48, y + 17)
        .lineTo(547, y + 17)
        .strokeColor(colors.line)
        .stroke();
      doc.y = y + 21;
    }
    const totalY = doc.y + 3;
    doc.roundedRect(48, totalY, width, 38, 6).fill(colors.light);
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(colors.ink)
      .text("VALOR TOTAL DO ORÇAMENTO", 60, totalY + 13, { width: 310 });
    doc
      .fontSize(14)
      .text(money(data.total), 365, totalY + 10, {
        width: 170,
        align: "right",
      });
    doc.y = totalY + 49;
    doc.x = 48;
    doc.font('Helvetica').fontSize(10);
    const terms = data.terms || 'Condições comerciais a combinar.';
    const termsHeight = doc.heightOfString(terms, { width, lineGap: 4 });
    ensure(termsHeight < 300 ? termsHeight + 155 : 60);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(colors.ink).text('Condições comerciais', 48, doc.y, { width }).moveDown(.5);
    for (const paragraph of terms.split(/\r?\n/)) {
      const words = paragraph.split(/\s+/).flatMap((word) => word.length > 60 ? word.match(/.{1,50}/g) ?? [] : [word]);
      let line = '';
      const renderLine = () => { ensure(16); doc.font('Helvetica').fontSize(10).fillColor(colors.muted).text(line || ' ', 48, doc.y, { width, lineGap: 1 }); };
      for (const word of words) {
        doc.font('Helvetica').fontSize(10);
        if (line && doc.widthOfString(line + ' ' + word) > width) { renderLine(); line = word; }
        else line += (line ? ' ' : '') + word;
      }
      if (line) renderLine();
      doc.y += 4;
    }
    doc.moveDown(0.7);
    ensure(130);
    const sy = doc.y;
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(colors.ink)
      .text("Aprovação e aceite", 48, sy, { width });
    const signature = (
      x: number,
      name: string,
      role: string,
      record?: { createdAt: Date; actorName: string },
      company = false,
    ) => {
      if (record) {
        doc
          .font("Helvetica-Bold")
          .fontSize(10)
          .fillColor(colors.ink)
          .text(
            company
              ? "Aprovação registrada pela RN"
              : "Aceite registrado pela RN",
            x,
            sy + 22,
            { width: 235, align: "center" },
          );
        doc
          .font("Helvetica")
          .fontSize(8)
          .fillColor(colors.muted)
          .text(`${timestamp(record.createdAt)} (Brasília)`, x, sy + 37, {
            width: 235,
            align: "center",
          });
      }
      doc
        .moveTo(x, sy + 58)
        .lineTo(x + 235, sy + 58)
        .strokeColor(colors.ink)
        .stroke();
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(colors.ink)
        .text(name, x, sy + 65, { width: 235, align: "center" });
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(colors.muted)
        .text(role, x, doc.y + 4, { width: 235, align: "center" });
    };
    signature(
      48,
      "RN Pavimentações e Terraplanagem",
      "Contratada",
      records.approval,
      true,
    );
    signature(
      312,
      data.customer.name ?? quote.customerName,
      "Cliente / contratante",
      records.acceptance,
    );
    doc.y = sy + 104;
    doc.x = 48;
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(colors.muted)
      .text(
        "Os registros acima refletem a aprovação interna e o aceite informado à RN. Não constituem assinatura digital do cliente. Este documento não é nota fiscal.",
        { width, lineGap: 2 },
      );
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.moveTo(48, 781).lineTo(547, 781).strokeColor(colors.line).stroke();
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(colors.muted)
        .text(
          `RN | Orçamento ${quote.number} - revisão ${revision.revision}`,
          48,
          792,
          { width: 370, lineBreak: false },
        );
      doc.text(`${i + 1} / ${pages.count}`, 460, 792, {
        width: 87,
        align: "right",
        lineBreak: false,
      });
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}
