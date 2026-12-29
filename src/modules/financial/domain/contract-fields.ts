import {
  date,
  object,
  scaled,
  text,
  QuoteError,
} from "../../quotations/domain/quotation";

const contractLimits = {
  number: 120,
  object: 2000,
  signedDate: 10,
  startDate: 10,
  endDate: 10,
  term: 160,
  customerName: 200,
  customerDocument: 30,
  customerAddress: 350,
  customerRepresentative: 160,
  customerContacts: 350,
  contractorName: 200,
  contractorDocument: 30,
  contractorAddress: 350,
  contractorRepresentative: 160,
  contractorContacts: 350,
  total: 16,
  monthly: 16,
  paymentTerms: 3000,
  financialNotes: 2000,
  services: 6000,
  site: 350,
  responsibilities: 6000,
  clauses: 8000,
  specialTerms: 4000,
  signatures: 2000,
} as const;

type Field = keyof typeof contractLimits;
export type ContractFields = Partial<Record<Field, string>>;

export function parseContractFields(input: unknown): ContractFields {
  const keys = Object.keys(contractLimits) as Field[];
  const raw = object(input, keys);
  const fields: ContractFields = {};
  for (const key of keys) {
    const value = text(raw[key], contractLimits[key], key);
    if (!value) continue;
    if (key === "signedDate" || key === "startDate" || key === "endDate")
      date(value);
    if (key === "total" || key === "monthly") scaled(value);
    fields[key] = value;
  }
  if (fields.startDate && fields.endDate && fields.startDate > fields.endDate) {
    throw new QuoteError(
      "INVALID",
      "A data final do contrato deve ser igual ou posterior ao início.",
    );
  }
  return fields;
}

export function formatContract(
  fields: ContractFields,
  context: {
    team: string | null;
    equipment: string[];
    attachments: string[];
    status: string;
  },
) {
  const section = (title: string, lines: [string, string | undefined][]) => ({
    title,
    text: lines
      .filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`)
      .join("\n"),
  });
  const localDate = (value?: string) => value?.split("-").reverse().join("/");
  const amount = (value?: string) => {
    if (!value) return undefined;
    const [whole, cents = ""] = value.split(".");
    return `R$ ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${cents.padEnd(2, "0")}`;
  };
  const sections = [
    section("Identificação", [
      ["Número", fields.number],
      ["Objeto", fields.object],
      ["Situação", context.status],
      ["Assinatura", localDate(fields.signedDate)],
      ["Início", localDate(fields.startDate)],
      ["Encerramento", localDate(fields.endDate)],
      ["Prazo", fields.term],
    ]),
    section("Contratante", [
      ["Razão social", fields.customerName],
      ["CPF/CNPJ", fields.customerDocument],
      ["Endereço", fields.customerAddress],
      ["Representante", fields.customerRepresentative],
      ["Contatos", fields.customerContacts],
    ]),
    section("Contratada", [
      ["Razão social", fields.contractorName],
      ["CNPJ", fields.contractorDocument],
      ["Endereço", fields.contractorAddress],
      ["Representante", fields.contractorRepresentative],
      ["Contatos", fields.contractorContacts],
    ]),
    section("Valores e pagamento", [
      ["Valor total", amount(fields.total)],
      ["Valor mensal", amount(fields.monthly)],
      ["Condições de pagamento", fields.paymentTerms],
      ["Informações adicionais", fields.financialNotes],
    ]),
    section("Execução", [
      ["Serviços", fields.services],
      ["Local", fields.site],
      ["Obrigações e responsabilidades", fields.responsibilities],
      ["Equipe", context.team ?? undefined],
      ["Equipamentos", context.equipment.join(", ")],
    ]),
    section("Documentação", [
      ["Cláusulas", fields.clauses],
      ["Condições especiais", fields.specialTerms],
      ["Anexos", context.attachments.join(", ")],
      ["Assinaturas", fields.signatures],
    ]),
  ].filter(({ text }) => text);
  return {
    sections,
    missing: (
      [
        ["number", "número"],
        ["object", "objeto"],
        ["customerName", "contratante"],
        ["contractorName", "contratada"],
        ["total", "valor total"],
      ] as const
    )
      .filter(([key]) => !fields[key])
      .map(([, label]) => label),
    contractor: fields.contractorName ?? "",
    customer: fields.customerName ?? "",
  };
}
