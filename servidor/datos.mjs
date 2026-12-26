/* Guardado. En producción usa Redis (Upstash) por HTTP, sin dependencias.
 * En local (SENIA_LOCAL=1) guarda en memoria y, si se pide, en un archivo. */
import fs from 'node:fs';
import { config } from './config.mjs';

/* --- memoria: solo los comandos que SelIA usa ------------------------------ */
export function memoria(archivo) {
  let m = new Map();
  if (archivo && fs.existsSync(archivo)) m = new Map(JSON.parse(fs.readFileSync(archivo, 'utf8')));
  const vivo = (k) => { const x = m.get(k); if (x && x.vence && x.vence < Date.now()) { m.delete(k); return undefined; } return x; };
  const val = (k, def) => { const x = vivo(k); return x ? x.v : def; };
  const pon = (k, v, vence) => m.set(k, { v, vence });
  const C = {
    GET: (k) => val(k, null),
    MGET: (...ks) => ks.map((k) => val(k, null)),
    SET: (k, v, ...op) => {
      if (op.includes('NX') && vivo(k)) return null;
      const i = op.indexOf('EX');
      pon(k, String(v), i >= 0 ? Date.now() + op[i + 1] * 1000 : undefined);
      return 'OK';
    },
    DEL: (...ks) => ks.filter((k) => m.delete(k)).length,
    INCR: (k) => { const x = vivo(k); const n = Number(x ? x.v : 0) + 1; pon(k, String(n), x && x.vence); return n; },
    EXPIRE: (k, s) => { const x = vivo(k); if (x) x.vence = Date.now() + s * 1000; return x ? 1 : 0; },
    RPUSH: (k, ...vs) => { const l = val(k, []).concat(vs.map(String)); pon(k, l); return l.length; },
    LRANGE: (k, a, b) => { const l = val(k, []); return l.slice(a, b === -1 ? undefined : b + 1); },
    LTRIM: (k, a, b) => { pon(k, C.LRANGE(k, a, b)); return 'OK'; },
    ZADD: (k, s, x) => { const z = { ...val(k, {}) }; z[x] = Number(s); pon(k, z); return 1; },
    ZREM: (k, x) => { const z = { ...val(k, {}) }; const habia = x in z; delete z[x]; pon(k, z); return habia ? 1 : 0; },
    ZREVRANGE: (k, a, b) => Object.entries(val(k, {})).sort((p, q) => q[1] - p[1]).map(([x]) => x).slice(a, b === -1 ? undefined : b + 1),
  };
  return async (nombre, ...args) => {
    if (!C[nombre]) throw new Error('comando no previsto: ' + nombre);
    const r = C[nombre](...args);
    if (archivo && !/^(M?GET|LRANGE|ZREVRANGE)$/.test(nombre)) fs.writeFileSync(archivo, JSON.stringify([...m]));
    return r;
  };
}

function redis(c) {
  return async (...comando) => {
    const r = await fetch(c.redisUrl, {
      method: 'POST', headers: { Authorization: 'Bearer ' + c.redisToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(comando), signal: AbortSignal.timeout(8000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error('Redis ' + comando[0] + ': ' + (d.error || r.status));
    return d.result;
  };
}

let local = null;
function orden() {
  const c = config();
  if (c.redisUrl && c.redisToken) return redis(c);
  if (process.env.SENIA_LOCAL !== '1') throw new Error('Falta conectar la base de datos');
  if (!local) local = memoria(process.env.SENIA_ARCHIVO);
  return local;
}
export function olvidarLocal() { local = null; } // para las pruebas

/* --- lo que guarda SelIA ---------------------------------------------------- */
const P = 'senia:';
const LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin 0/O ni 1/I: se puede dictar
export function nuevoId(n = 6) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => LETRAS[b % 32]).join('');
}
const json = (t) => (t == null ? null : JSON.parse(t));

export function datos() {
  const r = orden();
  const leer = async (k) => json(await r('GET', P + k));
  const poner = (k, v) => r('SET', P + k, JSON.stringify(v));
  return {
    persona: (uid) => leer('u:' + uid),
    guardarPersona: (p) => poner('u:' + p.uid, p),

    /* WhatsApp identifica por teléfono, por ID de usuario o por los dos. Ambos
     * llevan a la misma ficha interna. */
    async identificar({ tel, bsuid, previo }) {
      for (const id of [bsuid, previo]) {
        const uid = id && await r('GET', P + 'id:' + id);
        const p = uid && await leer('u:' + uid);
        if (p) return p;
      }
      const uid = tel && await r('GET', P + 'id:' + tel);
      const p = uid && await leer('u:' + uid);
      // Mismo número con otro ID de usuario: la línea cambió de dueño. No se
      // le muestran las cuentas de la persona anterior.
      return p && !(p.bsuid && bsuid && p.bsuid !== bsuid) ? p : null;
    },
    async vincular(p) {
      for (const id of [p.bsuid, p.tel]) if (id) await r('SET', P + 'id:' + id, p.uid);
    },
    async uidDe(tel) { return r('GET', P + 'id:' + tel); },

    async bloquear(clave) {
      const ficha = nuevoId(12); const k = P + 'candado:' + clave;
      for (let i = 0; i < 40; i += 1) {
        if (await r('SET', k, ficha, 'NX', 'EX', 40)) return async () => { if (await r('GET', k) === ficha) await r('DEL', k); };
        await new Promise((ok) => setTimeout(ok, 200));
      }
      throw new Error('ocupado');
    },
    async exceso(uid, maximo = 150) {
      const k = P + 'lim:' + uid + ':' + Math.floor(Date.now() / 3600000);
      const n = await r('INCR', k);
      if (n === 1) await r('EXPIRE', k, 3700);
      return n > maximo;
    },

    pieza: (id) => leer('pieza:' + id),
    piezas: async (ids) => (ids.length ? (await r('MGET', ...ids.map((i) => P + 'pieza:' + i))).map(json).filter(Boolean) : []),
    guardarPieza: (x) => poner('pieza:' + x.id, x),
    foto: (id) => leer('foto:' + id),
    guardarFoto: (id, f) => poner('foto:' + id, f),
    async borrarPieza(id) {
      await r('DEL', P + 'pieza:' + id, P + 'foto:' + id);
      await r('ZREM', P + 'mercado', id); await r('ZREM', P + 'revisar', id);
    },
    borrarFoto: (id) => r('DEL', P + 'foto:' + id),

    mostrar: async (id) => { await r('ZREM', P + 'revisar', id); await r('ZADD', P + 'mercado', Date.now(), id); },
    ocultar: async (id) => { await r('ZREM', P + 'revisar', id); await r('ZREM', P + 'mercado', id); },
    porRevisar: (id) => r('ZADD', P + 'revisar', Date.now(), id),
    listaRevisar: () => r('ZREVRANGE', P + 'revisar', 0, 9),
    mercado: () => r('ZREVRANGE', P + 'mercado', 0, 59),

    pedido: (id) => leer('pedido:' + id),
    guardarPedido: (x) => poner('pedido:' + x.id, x),
    async crearPedido(x) {
      await poner('pedido:' + x.id, x);
      await r('RPUSH', P + 'pedidos:' + x.artesana, x.id); await r('RPUSH', P + 'pedidos:' + x.comprador, x.id);
    },
    async pedidosDe(uid) {
      const ids = (await r('LRANGE', P + 'pedidos:' + uid, -20, -1)).reverse();
      return ids.length ? (await r('MGET', ...ids.map((i) => P + 'pedido:' + i))).map(json).filter(Boolean) : [];
    },

    /* Avisos que esperan: fuera de las 24 h desde su último mensaje, WhatsApp
     * no deja escribirle libremente a una persona. */
    encolar: (uid, resp) => r('RPUSH', P + 'avisos:' + uid, JSON.stringify(resp)),
    avisos: async (uid) => (await r('LRANGE', P + 'avisos:' + uid, 0, -1)).map(json),
    quitarAvisos: (uid, n) => r('LTRIM', P + 'avisos:' + uid, n, -1),

    async borrarPersona(p) {
      for (const id of p.piezas) await this.borrarPieza(id);
      if (p.paso && p.paso.datos && p.paso.datos.id) await this.borrarFoto(p.paso.datos.id);
      for (const x of await this.pedidosDe(p.uid)) await r('DEL', P + 'pedido:' + x.id);
      const ids = [p.bsuid, p.tel].filter(Boolean).map((i) => P + 'id:' + i);
      await r('DEL', P + 'u:' + p.uid, P + 'pedidos:' + p.uid, P + 'avisos:' + p.uid, ...ids);
    },
  };
}
