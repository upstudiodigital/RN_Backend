import type { HealthProbe } from './health.port';

export class CheckReadiness {
  constructor(private readonly probe: HealthProbe) {}
  async execute(): Promise<boolean> {
    try { return await this.probe.isReady(); } catch { return false; }
  }
}
