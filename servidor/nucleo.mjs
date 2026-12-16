/* Reutiliza en el servidor el mismo código del navegador: cómo entiende el bot
 * los montos y cómo se escribe el enlace del QR. Así nunca se desincronizan. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { config } from './config.mjs';

const carpeta = path.join(process.cwd(), 'js');
let MV = null;

export function nucleo() {
  if (MV) return MV;
  const ctx = { console, TextEncoder, TextDecoder, URL, location: new URL(config().url), setTimeout };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['vendor/qrcode.js', 'historia.js', 'agente.js']) vm.runInContext(fs.readFileSync(path.join(carpeta, f), 'utf8'), ctx, { filename: f });
  MV = ctx.window.MV;
  if (!ctx.window.qrcode && ctx.qrcode) ctx.window.qrcode = ctx.qrcode;
  MV.almacen = { estado: { productos: [], config: { moneda: 'S/' } } };
  return MV;
}

/* --- QR en PNG, sin dependencias -------------------------------------------- */
const TABLA = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function trozo(tipo, cuerpo) {
  const b = Buffer.concat([Buffer.from(tipo, 'latin1'), cuerpo]);
  let c = 0xffffffff;
  for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8);
  const largo = Buffer.alloc(4); largo.writeUInt32BE(cuerpo.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return Buffer.concat([largo, b, crc]);
}

export function qrPng(texto) {
  const m = nucleo().historia.matriz(texto);
  const n = m.length + 8;
  const e = Math.max(4, Math.floor(1080 / n));
  const lado = n * e;
  const filas = Buffer.alloc((lado + 1) * lado, 255);
  for (let y = 0; y < lado; y += 1) {
    const ini = y * (lado + 1);
    filas[ini] = 0;
    const fila = m[Math.floor(y / e) - 4];
    if (fila) fila.forEach((negro, x) => { if (negro) filas.fill(20, ini + 1 + (x + 4) * e, ini + 1 + (x + 5) * e); });
  }
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(lado, 0); cab.writeUInt32BE(lado, 4); cab[8] = 8; // 8 bits, gris
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(filas)), trozo('IEND', Buffer.alloc(0))]);
}
