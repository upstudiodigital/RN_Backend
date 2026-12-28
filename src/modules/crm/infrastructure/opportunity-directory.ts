import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type { OpportunityDirectory } from "../crm.contract";
@Injectable()
export class PrismaOpportunityDirectory implements OpportunityDirectory {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  find(id: string) {
    return this.prisma
      .getClient()
      .opportunity.findUnique({
        where: { id },
        select: { id: true, title: true, partyId: true },
      });
  }
  search(partyId: string) {
    return this.prisma
      .getClient()
      .opportunity.findMany({
        where: { partyId },
        select: { id: true, title: true },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 100,
      });
  }
}
