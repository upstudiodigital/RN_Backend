import type { Quotation } from "./quotation.repository";
import { QuoteError } from "../domain/quotation";
const units: Record<string, string> = {
  UN: "unidade",
  M: "m",
  M2: "m²",
  M3: "m³",
  H: "h",
  DIA: "dia",
  SERV: "serviço",
};
const qty = (s: string) => {
  const [a, b = ""] = s.split(".");
  const f = b.replace(/0+$/, "");
  return a + (f ? "," + f : "");
};
const money = (s: string) => {
  const [a, b = "00"] = s.split(".");
  return (
    "R$ " + a.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + b.padEnd(2, "0")
  );
};
const date = (s: string) => s.split("-").reverse().join("/");
interface CompanyDetails {
  legalName?: string;
  tradeName?: string;
  document?: string;
  address?: string;
}

export function contractDraft(quote: Quotation, company: CompanyDetails = {}) {
  const revision = quote.revisions.find(
    (r) => r.revision === quote.currentRevision,
  );
  if (
    !revision?.approvedAt ||
    !["APPROVED", "SENT", "ACCEPTED"].includes(quote.status)
  )
    throw new QuoteError(
      "INVALID",
      "O contrato exige a aprovação interna da revisão atual e um orçamento não cancelado ou recusado.",
    );
  const p = revision.payload;
  const missing: string[] = [];
  const required = (value: string | null | undefined, label: string) => {
    if (value?.trim()) return value.trim();
    missing.push(label);
    return `[PREENCHER: ${label}]`;
  };
  const legalName = company.legalName?.trim() || undefined;
  const tradeName = company.tradeName?.trim() || undefined;
  const document = company.document?.trim() || undefined;
  const address = company.address?.trim() || undefined;
  const contractor = required(legalName, "razão social da contratada");
  const companyDocument = required(document, "CNPJ da contratada");
  const companyAddress = required(address, "endereço da contratada");
  const customer = required(p.customer.name, "nome do contratante");
  const customerDocument = required(
    p.customer.document,
    "CPF/CNPJ do contratante",
  );
  const customerAddress = required(
    [p.customer.street, p.customer.number, p.customer.city, p.customer.state]
      .filter(Boolean)
      .join(", "),
    "endereço do contratante",
  );
  const terms = required(p.terms, "condições de pagamento e execução");
  const planning = p.planning;
  const schedule = planning?.deliveryDate
    ? `Entrega prevista: ${date(planning.deliveryDate)}.`
    : planning?.startDate && planning.endDate
      ? `Período previsto: ${date(planning.startDate)} a ${date(planning.endDate)}.`
      : required(null, "prazo de entrega ou execução");
  const site = required(null, "local de execução e área de intervenção");
  const inclusions = required(
    null,
    "materiais e serviços incluídos, responsabilidades de fornecimento e destinação de resíduos",
  );
  const exclusions = required(
    null,
    "exclusões do escopo e serviços de terceiros",
  );
  const payment = required(
    null,
    "forma de pagamento, parcelas, vencimentos e dados de recebimento da RN",
  );
  const acceptance = required(
    null,
    "critérios de medição, recebimento e prazo de conferência",
  );
  const penalties = required(
    null,
    "condições de atraso, suspensão, rescisão e penalidades acordadas",
  );
  const warranty = required(null, "condições de garantia aplicáveis ao objeto");
  const sections = [
    {
      title: "1. Das partes",
      text: `CONTRATADA: ${contractor}${tradeName ? ", nome fantasia " + tradeName : ""}, CNPJ ${companyDocument}, endereço ${companyAddress}.\nCONTRATANTE: ${customer}, CPF/CNPJ ${customerDocument}, endereço ${customerAddress}.\nRepresentantes e contatos autorizados: [PREENCHER antes da assinatura].`,
    },
    {
      title: "2. Do objeto e detalhamento do serviço",
      text:
        `Objeto: ${p.title}.\nO presente instrumento tem por referência o orçamento nº ${quote.number}, revisão ${revision.revision}, aprovado internamente, e seu detalhamento abaixo.\n` +
        p.items
          .map(
            (item, index) =>
              `${index + 1}. ${item.description} — ${qty(item.quantity)} ${units[item.unit] ?? item.unit}; valor da unidade: ${money(item.unitPrice)}; total: ${money(item.lineTotal)}.${item.dimensions ? ` Medidas: ${qty(item.dimensions.length)} m de comprimento × ${qty(item.dimensions.width)} m de largura${item.dimensions.depth ? " × " + qty(item.dimensions.depth) + " m de profundidade" : ""}.` : ""}`,
          )
          .join("\n"),
    },
    {
      title: "3. Do local, materiais e limites do escopo",
      text: `${site}.\n${inclusions}.\n${exclusions}.\nA definição de espessuras, acabamento, preparo de base, compactação, drenagem, acessos, transporte e descarte deve constar do detalhamento aprovado quando aplicável. As quantidades e unidades acima integram a delimitação do objeto.`,
    },
    {
      title: "4. Dos prazos e programação",
      text: `${schedule}\nA data de mobilização, as etapas e as condições necessárias ao início devem ser confirmadas pelas partes. Impedimentos de acesso, condições climáticas e interferências identificadas deverão ser comunicados e seus efeitos sobre a programação documentados, sem alteração unilateral do escopo ou do preço.`,
    },
    {
      title: "5. Das obrigações do contratante",
      text: "Disponibilizar acesso autorizado e informações necessárias sobre a área e interferências conhecidas; indicar representante para acompanhar as medições; cumprir as condições de pagamento pactuadas; providenciar os materiais, autorizações e serviços expressamente atribuídos a si no escopo. A divisão de responsabilidades deve ser confirmada antes da mobilização.",
    },
    {
      title: "6. Das obrigações da contratada",
      text: "Executar os itens conforme o escopo aprovado e as especificações acordadas; organizar a equipe e os recursos sob sua responsabilidade; observar os requisitos de segurança aplicáveis; comunicar interferências e serviços adicionais identificados; submeter alterações de preço ou escopo à concordância expressa das partes e registrar as entregas e medições.",
    },
    ...(p.resourceEstimates?.length
      ? [
          {
            title: "7. Da utilização de veículos, máquinas e equipamentos",
            text:
              p.resourceEstimates
                .map(
                  (r) =>
                    `${r.name}${r.identifier ? " · " + r.identifier : ""}: ${qty(r.hours)} h previstas; valor da hora: ${r.hourlyRate === null ? "não cadastrado, sem cobrança de uso acrescida" : money(r.hourlyRate)}; valor previsto de utilização: ${money(r.amount)}.${r.fuelLiters !== null ? " Combustível estimado: " + qty(r.fuelLiters) + " L." : ""}${r.meters !== null ? " Rendimento estimado: " + qty(r.meters) + " m." : ""}`,
                )
                .join("\n") +
              "\nAs horas acima são previstas. A forma de medição e eventual utilização adicional devem ser acordadas por escrito; a estimativa de combustível não cria cobrança adicional não prevista.",
          },
        ]
      : []),
    {
      title: "Dos valores",
      text: `Subtotal: ${money(p.subtotal)}. Desconto: ${money(p.discount)}. Frete cobrado: ${money(p.freight)}.\nVALOR TOTAL DO CONTRATO: ${money(p.total)}.\nO valor considera os itens e condições expressamente descritos. Serviços ou quantidades adicionais dependem de ajuste documentado.`,
    },
    {
      title: "Das formas de pagamento",
      text: `Condições comerciais registradas no orçamento: ${terms}\n${payment}.`,
    },
    {
      title: "Das medições, entrega e recebimento",
      text: `${acceptance}.\nAs partes registrarão a conferência dos serviços e materiais e as eventuais pendências, identificando os itens medidos e a data. A aprovação interna do orçamento não equivale ao recebimento pelo contratante.`,
    },
    {
      title: "Das alterações e serviços não previstos",
      text: "Alterações de quantidades, especificações, materiais, locais ou prazos serão descritas em documento adicional, com os valores e impactos correspondentes e a concordância das partes antes da execução. Não se presumem incluídos serviços distintos dos itens contratados.",
    },
    {
      title: "Da suspensão e rescisão",
      text: `${penalties}.\nA comunicação de descumprimentos, interrupções ou intenção de rescisão deverá identificar os fatos e permitir a formalização das medidas cabíveis e a apuração dos serviços efetivamente executados e pagamentos realizados.`,
    },
    {
      title: "Da garantia e comunicação de ocorrências",
      text: `${warranty}.\nAs condições contratuais de garantia e assistência devem corresponder aos materiais e serviços efetivamente contratados e não afastam direitos legais aplicáveis. Ocorrências e intervenções posteriores devem ser comunicadas e documentadas para avaliação.`,
    },
    {
      title: "Da confidencialidade e dos documentos",
      text: "As informações e documentos compartilhados serão utilizados para a execução, acompanhamento e comprovação do objeto e tratados pelas pessoas autorizadas. Documentos assinados e comprovantes anexados são mantidos em sua forma original. A identificação das assinaturas e a conferência das versões anexadas deverão ser realizadas pelas partes.",
    },
    {
      title: "Das disposições finais e assinaturas",
      text: "Conferir o texto, completar os campos pendentes e confirmar as condições antes da assinatura. O orçamento e os adicionais expressamente aprovados integram a descrição comercial deste instrumento. Local e data de assinatura, representantes, meio de assinatura e testemunhas, quando aplicável: [PREENCHER]. As assinaturas deverão corresponder à versão final conferida pelas partes.",
    },
  ];
  const numberedSections = sections.map((section, index) => ({
    ...section,
    title: `${index + 1}. ${section.title.replace(/^\d+\.\s*/, "")}`,
  }));
  const text =
    `MINUTA DE CONTRATO — ORÇAMENTO Nº ${quote.number} / REVISÃO ${revision.revision}\n\n` +
    numberedSections.map((s) => s.title + "\n" + s.text).join("\n\n");
  const formDefaults = {
    number: String(quote.number),
    object: p.title,
    startDate: planning?.startDate ?? undefined,
    endDate: planning?.endDate ?? planning?.deliveryDate ?? undefined,
    customerName: p.customer.name ?? undefined,
    customerDocument: p.customer.document ?? undefined,
    customerAddress: [
      p.customer.street,
      p.customer.number,
      p.customer.city,
      p.customer.state,
    ]
      .filter(Boolean)
      .join(", "),
    contractorName: legalName,
    contractorDocument: document,
    contractorAddress: address,
    total: p.total,
    paymentTerms: p.terms,
    services: p.items
      .map(
        ({ description, quantity, unit }) =>
          `${description} · ${qty(quantity)} ${units[unit] ?? unit}`,
      )
      .join("\n")
      .slice(0, 6000),
  };
  return {
    formDefaults,
    dueDate: planning?.deliveryDate ?? planning?.endDate ?? null,
    total: p.total,
    quotationId: quote.id,
    number: quote.number,
    revision: revision.revision,
    title: p.title,
    contractor,
    customer,
    missing,
    sections: numberedSections,
    text,
  };
}
export type ContractDraft = ReturnType<typeof contractDraft>;
