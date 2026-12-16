export function initialPasswordMinLength(environment: { nodeEnv?: string; allowShort?: string; databaseURL?: string }): number {
  if (environment.nodeEnv !== 'development' || environment.allowShort !== 'true') return 16;
  try {
    const url = new URL(environment.databaseURL ?? '');
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && ['/rn_admin_local', '/rn_admin_test'].includes(url.pathname) ? 6 : 16;
  } catch { return 16; }
}
