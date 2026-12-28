import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import type { HealthProbe } from "../../modules/health/application/health.port";

@Injectable()
export class PrismaService implements HealthProbe, OnModuleDestroy {
  private client?: PrismaClient;
  getClient(): PrismaClient {
    if (!this.client) {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error("DATABASE_URL obrigatória");
      this.client = new PrismaClient({
        adapter: new PrismaPg({
          connectionString,
          connectionTimeoutMillis: 2000,
          query_timeout: 2000,
        }),
      });
    }
    return this.client;
  }
  async isReady(): Promise<boolean> {
    await this.getClient().$queryRaw`SELECT 1`;
    return true;
  }
  async onModuleDestroy(): Promise<void> {
    await this.client?.$disconnect();
  }
}
