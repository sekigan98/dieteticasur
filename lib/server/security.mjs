import { createHash, createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
export class HttpError extends Error { constructor(status, message, code,details) { super(message); this.status = status;this.code=code;this.details=details; } }
const env = name => process.env[name] || '';
export function json(data, status = 200, extra = {}) { return Response.json(data, {status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra}}); }
export function configured() { return env('ADMIN_PASSWORD').length >= 16 && env('ADMIN_SESSION_SECRET').length >= 32; }
function sign(value) { return createHmac('sha256', env('ADMIN_SESSION_SECRET')).update(value).digest('base64url'); }
function safeEqual(a, b) { const aa = createHash('sha256').update(a).digest(), bb = createHash('sha256').update(b).digest(); return timingSafeEqual(aa, bb); }
export function passwordMatches(password) { return safeEqual(String(password), env('ADMIN_PASSWORD')); }
function secure(req) { return new URL(req.url).protocol === 'https:'; }
export function sessionCookie(req, clear = false) {
  const payload = Buffer.from(JSON.stringify({exp: Date.now() + 8 * 3600000, nonce: randomBytes(16).toString('hex')})).toString('base64url');
  return `sur_admin=${clear ? '' : `${payload}.${sign(payload)}`}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${clear ? 0 : 28800}${secure(req) ? '; Secure' : ''}`;
}
export function authenticated(req) {
  if (!configured()) return false;
  const token = (req.headers.get('cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith('sur_admin='))?.slice(10);
  if (!token || token.length > 1000) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !safeEqual(signature, sign(payload))) return false;
  try { const data = JSON.parse(Buffer.from(payload, 'base64url').toString()); return Number.isFinite(data.exp) && data.exp > Date.now(); } catch { return false; }
}
export function requireAdmin(req) { if (!configured()) throw new HttpError(503, 'Falta configurar la clave del panel en el servidor. Consultá la guía de instalación.'); if (!authenticated(req)) throw new HttpError(401, 'Tu sesión venció. Ingresá nuevamente.'); }
export async function bodyJSON(req, max = 1000000) {
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, 'Origen no permitido.');
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(415, 'Se requiere JSON.');
  if (Number(req.headers.get('content-length') || 0) > max) throw new HttpError(413, 'Archivo demasiado grande.');
  const reader = req.body?.getReader(); if (!reader) throw new HttpError(400, 'Faltan datos.');
  let length = 0; const chunks = [];
  while (true) { const {done, value} = await reader.read(); if (done) break; length += value.length; if (length > max) { await reader.cancel(); throw new HttpError(413, 'Datos demasiado grandes.'); } chunks.push(value); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'JSON inválido.'); }
}
export async function rateLimit(store, scope, identity, limit = 10, windowMs = 900000) {
  const key = `${scope}/${createHash('sha256').update(identity).digest('hex')}`;
  for (let retry = 0; retry < 8; retry++) {
    const old = await store.getWithMetadata(key, {type: 'json'});
    const now = Date.now(); const data = old?.data && old.data.until > now ? old.data : {count: 0, until: now + windowMs};
    if (data.count >= limit) throw new HttpError(429, 'Demasiados intentos. Esperá unos minutos y volvé a probar.');
    const result = await store.setJSON(key, {...data, count: data.count + 1}, old ? {onlyIfMatch: old.etag} : {onlyIfNew: true});
    if (result.modified) return;
  }
  throw new HttpError(429, 'Hay muchas solicitudes. Volvé a intentar.');
}
export function errorResponse(error) { if (error instanceof HttpError) return json({error:error.message,...(error.code?{code:error.code}:{}),...(error.details?{details:error.details}:{})},error.status); console.error('Dietética Sur API:', error?.message); return json({error: 'El servicio no está disponible temporalmente. Intentá nuevamente.'}, 503); }
