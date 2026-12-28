export const HEALTH_PROBE = Symbol("HEALTH_PROBE");
export interface HealthProbe {
  isReady(): Promise<boolean>;
}
