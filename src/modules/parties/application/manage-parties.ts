import type { Actor, PartySearch } from '../domain/party';
import { PartyError } from '../domain/party';
import { normalizeParty } from '../domain/normalize-party';
import type { PartiesRepository } from './parties.repository';
export class ManageParties {
  constructor(private readonly repository: PartiesRepository) {}
  list(query: PartySearch) { return this.repository.list(query); }
  async get(id: string) { const party = await this.repository.find(id); if (!party) throw new PartyError('NOT_FOUND', 'Cadastro não encontrado'); return party; }
  create(body: unknown, actor: Actor) { return this.repository.create(normalizeParty(body), actor); }
  update(id: string, version: number, body: unknown, actor: Actor) { return this.repository.update(id, version, normalizeParty(body), actor); }
  async history(id: string, page: number) { await this.get(id); return this.repository.history(id, page); }
}
