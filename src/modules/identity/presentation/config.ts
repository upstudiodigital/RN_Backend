export function allowedOrigins(): string[] {
  const origins = (process.env.APP_ORIGINS ?? (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:5173')).split(',').filter(Boolean);
  if (!origins.length) throw new Error('APP_ORIGINS obrigatório');
  for (const origin of origins) {
    const url = new URL(origin);
    if (url.origin !== origin || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) throw new Error('APP_ORIGINS inválido');
  }
  return origins;
}
export const cookieName = () => process.env.NODE_ENV === 'production' ? '__Secure-rn_session' : 'rn_session';
export const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' as const : 'strict' as const, path: '/api/v1' });
