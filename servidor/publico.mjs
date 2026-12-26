/* Lo que la web puede pedir: si WhatsApp está conectado, una pieza, su foto y el
 * Mercado. De aquí nunca sale el teléfono ni el identificador de una artesana. */
import { config, faltantes } from './config.mjs';
import { datos } from './datos.mjs';

const json = (d, estado = 200) => new Response(JSON.stringify(d), { status: estado, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const hayDatos = () => { const c = config(); return Boolean(c.redisUrl && c.redisToken) || process.env.SENIA_LOCAL === '1'; };
const numero = () => (faltantes().length ? null : config().numero);
const ver = (z) => ({ id: z.id, h: z.h, foto: z.foto });

export function estado() {
  const n = numero(); const c = config();
  // Pedidos: el número del equipo si se configuró; si no, el del bot; si no, el de la coordinadora.
  const pedidos = [c.pedidos, n, c.coordinadora].find((x) => /^\d{8,15}$/.test(x || '')) || null;
  return json({ whatsapp: Boolean(n), numero: n, pedidos, audio: Boolean(c.vozClave), guardado: hayDatos() });
}

export async function pieza(peticion) {
  const q = new URL(peticion.url).searchParams;
  const id = (q.get('id') || '').toUpperCase();
  if (!/^[2-9A-HJ-NP-Z]{6}$/.test(id)) return json({ error: 'código no válido' }, 400);
  if (!hayDatos()) return json({ error: 'sin conexión' }, 503);
  try {
    const db = datos();
    const z = await db.pieza(id); // la foto de una pieza sin publicar no se ve
    if (!z) return json({ error: 'no existe' }, 404);
    if (!q.has('foto')) return json({ ...ver(z), whatsapp: numero() });
    const f = z.foto && await db.foto(id);
    if (!f) return json({ error: 'sin foto' }, 404);
    return new Response(Buffer.from(f.b64, 'base64'), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=300' } });
  } catch (e) { console.error('[SelIA] pieza:', e.message); return json({ error: 'sin conexión' }, 503); }
}

export async function piezas() {
  if (!hayDatos()) return json({ piezas: [], whatsapp: null });
  try {
    const db = datos();
    return json({ piezas: (await db.piezas(await db.mercado())).map(ver), whatsapp: numero() });
  } catch (e) { console.error('[SelIA] mercado:', e.message); return json({ error: 'sin conexión' }, 503); }
}
