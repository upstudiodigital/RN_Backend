import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { PrismaService } from "../shared/infrastructure/prisma.service";
import { ScryptPasswords } from "../modules/identity/infrastructure/scrypt-passwords";
import { ROLES } from "../modules/identity/domain/permissions";
import { calculate } from "../modules/quotations/domain/quotation";

const accountsFile = resolve(".local", "seed-access.txt");
const localSettingsFile = resolve(
  "../RN_Frontend/.local/postgres/backend-local.env",
);
const databaseNames = ["rn_admin_local", "rn_admin_test", "rn_admin"];

function fixtureId(key: string) {
  const hash = createHash("sha256")
    .update("rn-demo-seed:" + key)
    .digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    "4" + hash.slice(13, 16),
    "8" + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join("-");
}

async function localDatabaseUrl() {
  if (process.env.NODE_ENV === "production")
    throw new Error("A seed é exclusiva para desenvolvimento.");
  const localSettings = await readFile(localSettingsFile).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    },
  );
  const value =
    process.env.RN_SEED_DATABASE_URL ??
    (localSettings && parse(localSettings).DATABASE_URL) ??
    process.env.DATABASE_URL;
  const url = new URL(value ?? "");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    !databaseNames.includes(url.pathname.slice(1)) ||
    [...url.searchParams.keys()].some((key) => key !== "schema")
  )
    throw new Error(
      "Configure RN_SEED_DATABASE_URL para um banco de desenvolvimento em localhost.",
    );
  return url.href;
}

async function seedPassword() {
  await mkdir(resolve(".local"), { recursive: true });
  const password = randomBytes(12).toString("base64url");
  const emails = ROLES.map((role) => role.toLowerCase() + "@seed.rn.test");
  try {
    await writeFile(
      accountsFile,
      [
        ...emails.map((email) => "E-mail: " + email),
        "Senha temporária: " + password,
        "",
      ].join("\n"),
      { flag: "wx", mode: 0o600 },
    );
    return password;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const saved = (await readFile(accountsFile, "utf8")).match(
      /^Senha temporária: ([\w-]{16})$/m,
    )?.[1];
    if (!saved)
      throw new Error(
        "O arquivo local da seed não contém uma senha temporária válida.",
      );
    return saved;
  }
}

const customers = [
  {
    id: fixtureId("party:residential"),
    name: "[Teste] Residencial Horizonte",
    personType: "COMPANY",
    customer: true,
    supplier: false,
    city: "Palhoça",
    state: "SC",
    email: "residencial@example.test",
  },
  {
    id: fixtureId("party:works"),
    name: "[Teste] Obras Vale do Sol",
    personType: "COMPANY",
    customer: true,
    supplier: false,
    city: "São José",
    state: "SC",
    email: "obras@example.test",
  },
  {
    id: fixtureId("party:supplier"),
    name: "[Teste] Fornecedor de Agregados",
    personType: "COMPANY",
    customer: false,
    supplier: true,
    city: "Biguaçu",
    state: "SC",
    email: "agregados@example.test",
  },
] as const;

const items = [
  {
    id: fixtureId("catalog:paver"),
    name: "[Teste] Paver de concreto",
    kind: "PRODUCT",
    unit: "M2",
    price: "59.90",
    cost: "38.40",
  },
  {
    id: fixtureId("catalog:earthwork"),
    name: "[Teste] Regularização de terreno",
    kind: "SERVICE",
    unit: "M3",
    price: "38.00",
    cost: "25.00",
  },
  {
    id: fixtureId("catalog:curb"),
    name: "[Teste] Meio-fio de concreto",
    kind: "PRODUCT",
    unit: "M",
    price: "32.00",
    cost: "21.50",
  },
  {
    id: fixtureId("catalog:paving"),
    name: "[Teste] Assentamento de pavers",
    kind: "SERVICE",
    unit: "M2",
    price: "48.00",
    cost: "31.00",
  },
  {
    id: fixtureId("catalog:transport"),
    name: "[Teste] Transporte de agregados",
    kind: "SERVICE",
    unit: "H",
    price: "180.00",
    cost: "120.00",
  },
  {
    id: fixtureId("catalog:debris"),
    name: "[Teste] Retirada de entulho",
    kind: "SERVICE",
    unit: "M3",
    price: "92.00",
    cost: "64.00",
  },
] as const;

async function seed() {
  if (process.argv.includes("--calculator")) {
    if (process.env.NODE_ENV === "production")
      throw new Error("A seed é exclusiva para desenvolvimento.");
    if (!process.env.DATABASE_URL)
      throw new Error("Configure DATABASE_URL no backend.");
    const prisma = new PrismaService();
    try {
      const target = new URL(process.env.DATABASE_URL);
      const db = prisma.getClient();
      await db.$transaction([
        db.commercialItem.createMany({
          data: [...items],
          skipDuplicates: true,
        }),
        db.party.createMany({
          data: customers.filter((party) => party.customer),
          skipDuplicates: true,
        }),
      ]);
      const [catalog, clients] = await Promise.all([
        db.commercialItem.count({
          where: { id: { in: items.map(({ id }) => id) }, active: true },
        }),
        db.party.count({
          where: {
            id: { in: customers.map(({ id }) => id) },
            active: true,
            customer: true,
          },
        }),
      ]);
      console.log("Banco da seed: " + target.host + target.pathname);
      console.log(
        "Calculadora: " +
          catalog +
          " itens ativos e " +
          clients +
          " clientes de teste.",
      );
    } finally {
      await prisma.onModuleDestroy();
    }
    return;
  }
  process.env.DATABASE_URL = await localDatabaseUrl();
  const target = new URL(process.env.DATABASE_URL);
  console.log("Banco da seed: " + target.host + target.pathname);
  const passwordHash = await new ScryptPasswords().hash(await seedPassword());
  const now = new Date();
  const nextWeek = new Date(now);
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
  const validUntil = nextWeek.toISOString().slice(0, 10);
  const users = ROLES.map((role) => ({
    id: fixtureId("user:" + role),
    email: role.toLowerCase() + "@seed.rn.test",
    name: "[Teste] " + role,
    role,
    passwordHash,
    mustChangePassword: true,
  }));
  const admin = users[0];
  const commercial = users.find(({ role }) => role === "COMMERCIAL")!;
  const opportunities = [
    {
      id: fixtureId("crm:paving"),
      title: "[Teste] Pavimentação do pátio",
      stage: "PROPOSAL",
      interest: "PAVING",
      source: "SITE",
      estimatedAmount: "7500.00",
      version: 2,
      partyId: customers[0].id,
      customerName: customers[0].name,
    },
    {
      id: fixtureId("crm:earthwork"),
      title: "[Teste] Preparação de terreno",
      stage: "NEW",
      interest: "EARTHWORK",
      source: "INDICATION",
      estimatedAmount: "11200.00",
      version: 0,
      partyId: customers[1].id,
      customerName: customers[1].name,
    },
  ] as const;
  const quotes = [
    {
      customer: customers[0],
      opportunity: opportunities[0],
      item: items[0],
      quantity: "120",
      status: "APPROVED",
    },
    {
      customer: customers[1],
      opportunity: opportunities[1],
      item: items[1],
      quantity: "280",
      status: "DRAFT",
    },
  ] as const;
  const prisma = new PrismaService();

  try {
    await prisma.getClient().$transaction(async (db) => {
      await db.$queryRaw`SELECT pg_advisory_xact_lock(726017)::text`;
      await db.user.createMany({ data: users, skipDuplicates: true });
      await db.session.createMany({
        data: users.map((user) => ({
          id: fixtureId("expired-session:" + user.role),
          userId: user.id,
          tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
          expiresAt: new Date(now.getTime() - 86400000),
          revokedAt: now,
        })),
        skipDuplicates: true,
      });
      await db.auditEvent.createMany({
        data: users.map((user) => ({
          id: fixtureId("audit:" + user.role),
          userId: admin.id,
          targetUserId: user.id,
          action: "identity.user.created",
          details: { source: "seed", role: user.role },
        })),
        skipDuplicates: true,
      });

      await db.party.createMany({ data: [...customers], skipDuplicates: true });
      await db.partyEvent.createMany({
        data: customers.map((party) => ({
          id: fixtureId("party-event:" + party.id),
          partyId: party.id,
          actorId: commercial.id,
          actorName: commercial.name,
          action: "created",
          version: 0,
          fields: ["name", "customer", "supplier"],
        })),
        skipDuplicates: true,
      });

      await db.opportunity.createMany({
        data: opportunities.map((opportunity) => ({
          ...opportunity,
          ownerId: commercial.id,
          ownerName: commercial.name,
        })),
        skipDuplicates: true,
      });
      for (const [index, opportunity] of opportunities.entries()) {
        await db.crmActivity.createMany({
          data: [
            {
              id: fixtureId("activity:" + opportunity.id),
              opportunityId: opportunity.id,
              title:
                index === 0
                  ? "[Teste] Enviar proposta"
                  : "[Teste] Agendar visita",
              kind: index === 0 ? "EMAIL" : "VISIT",
              dueDate: nextWeek,
              ownerId: commercial.id,
              ownerName: commercial.name,
            },
          ],
          skipDuplicates: true,
        });
        await db.crmEvent.createMany({
          data: [
            {
              id: fixtureId("crm-created:" + opportunity.id),
              opportunityId: opportunity.id,
              actorId: commercial.id,
              actorName: commercial.name,
              action: "created",
              fields: ["title", "interest"],
              toStage: "NEW",
            },
          ],
          skipDuplicates: true,
        });
        if (opportunity.stage === "PROPOSAL") {
          await db.crmEvent.createMany({
            data: [
              {
                id: fixtureId("crm-qualified:" + opportunity.id),
                opportunityId: opportunity.id,
                actorId: commercial.id,
                actorName: commercial.name,
                action: "stage.changed",
                fields: ["stage"],
                fromStage: "NEW",
                toStage: "QUALIFIED",
              },
              {
                id: fixtureId("crm-proposal:" + opportunity.id),
                opportunityId: opportunity.id,
                actorId: commercial.id,
                actorName: commercial.name,
                action: "stage.changed",
                fields: ["stage"],
                fromStage: "QUALIFIED",
                toStage: "PROPOSAL",
              },
            ],
            skipDuplicates: true,
          });
        }
      }

      await db.commercialItem.createMany({
        data: [...items],
        skipDuplicates: true,
      });
      await db.commercialItemEvent.createMany({
        data: items.map((item) => ({
          id: fixtureId("catalog-event:" + item.id),
          itemId: item.id,
          actorId: commercial.id,
          actorName: commercial.name,
          version: 0,
        })),
        skipDuplicates: true,
      });

      for (const quote of quotes) {
        const { customer, opportunity, item, status } = quote;
        const id = fixtureId("quotation:" + opportunity.id);
        if (
          await db.quotation.findUnique({ where: { id }, select: { id: true } })
        )
          continue;
        const actor = { actorId: commercial.id, actorName: commercial.name };
        const snapshot = {
          ...calculate({
            title: opportunity.title,
            partyId: customer.id,
            opportunityId: opportunity.id,
            validUntil,
            terms:
              "Proposta fictícia para demonstração, sem validade comercial.",
            items: [
              {
                catalogId: item.id,
                description: item.name,
                unit: item.unit,
                quantity: quote.quantity,
                unitPrice: item.price,
                unitCost: item.cost,
              },
            ],
          }),
          customer: {
            id: customer.id,
            name: customer.name,
            email: customer.email,
            city: customer.city,
            state: customer.state,
          },
          opportunityTitle: opportunity.title,
        };
        await db.quotation.create({
          data: {
            id,
            title: snapshot.title,
            partyId: customer.id,
            customerName: customer.name,
            opportunityId: opportunity.id,
            status,
            version: status === "APPROVED" ? 2 : 0,
          },
        });
        await db.quoteRevision.create({
          data: {
            id: fixtureId("revision:" + id),
            quotationId: id,
            revision: 1,
            payload: JSON.parse(JSON.stringify(snapshot)),
            validUntil: new Date(snapshot.validUntil + "T00:00:00Z"),
            total: snapshot.total,
            totalCost: snapshot.totalCost,
            ...actor,
            approvedAt: status === "APPROVED" ? now : null,
            approvedBy: status === "APPROVED" ? admin.id : null,
          },
        });
        await db.quoteEvent.create({
          data: {
            id: fixtureId("quote-created:" + id),
            quotationId: id,
            revision: 1,
            action: "created",
            ...actor,
          },
        });
        if (status === "APPROVED") {
          await db.quoteEvent.createMany({
            data: [
              {
                id: fixtureId("quote-review:" + id),
                quotationId: id,
                revision: 1,
                action: "status.REVIEW",
                ...actor,
              },
              {
                id: fixtureId("quote-approved:" + id),
                quotationId: id,
                revision: 1,
                action: "status.APPROVED",
                actorId: admin.id,
                actorName: admin.name,
              },
            ],
          });
        }
      }
    });
    console.log(
      "Seed concluída. Usuário de teste: admin@seed.rn.test. Senhas iniciais em .local/seed-access.txt.",
    );
  } finally {
    await prisma.onModuleDestroy();
  }
}

void seed().catch((error: unknown) => {
  console.error(
    "Seed não concluída. Verifique o banco local e se as migrações foram aplicadas.",
  );
  if (error instanceof Error && !error.message.includes("postgres")) {
    console.error(error.message.split("\n").at(-1));
  }
  process.exitCode = 1;
});
