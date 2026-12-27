/* Recibe los avisos de Meta, guarda y responde. */
import { config, faltantes } from './config.mjs';
import { datos } from './datos.mjs';
import { firmaValida, leerAviso, enviar, leido, bajar, transcribir, mirar } from './meta.mjs';
import { atender, fichaNueva } from './senia.mjs';

const DIA = 24 * 3600000;

/** Meta comprueba la dirección una vez, al conectar. */
export function comprobar(url) {
  const q = new URL(url).searchParams; const c = config();
  const ok = c.verificacion && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === c.verificacion;
  return ok ? new Response(q.get('hub.challenge') || '', { headers: { 'Content-Type': 'text/plain' } }) : new Response('No autorizado', { status: 403 });
}

export async function recibir(peticion) {
  const c = config();
  const cuerpo = await peticion.text();
  if (!firmaValida(cuerpo, peticion.headers.get('x-hub-signature-256'), c.secreto)) return new Response('Firma no válida', { status: 401 });
  if (faltantes(c).length) return new Response('Configuración incompleta', { status: 503 }); // Meta lo reintenta
  let aviso;
  try { aviso = JSON.parse(cuerpo); } catch (e) { return new Response('JSON no válido', { status: 400 }); }
  let fallo = false;
  for (const m of leerAviso(aviso, c.telefonoId)) {
    try { await uno(m); } catch (e) { fallo = true; console.error('[SelIA] mensaje sin atender:', e.message); }
  }
  // Con 500 Meta reintenta. Es seguro: lo ya anotado queda marcado en la ficha.
  return new Response(fallo ? 'Reintentar' : 'OK', { status: fallo ? 500 : 200 });
}

async function uno({ id, quien, e }) {
  if (e.tipo === 'nada') return;
  const db = datos(); const c = config();
  const soltar = await db.bloquear(quien.bsuid || quien.tel);
  const despues = [];
  let p; let salida;
  try {
    p = await db.identificar(quien);
    if (!p) { if (e.tipo === 'cambio') return; p = fichaNueva(quien); }
    if (p.vistos.includes(id)) return;
    if (e.tipo !== 'cambio' && await db.exceso(p.uid)) return;
    const vincular = !p.ultimo || (quien.tel && quien.tel !== p.tel) || (quien.bsuid && quien.bsuid !== p.bsuid);
    if (quien.tel) p.tel = quien.tel;
    if (quien.bsuid) p.bsuid = quien.bsuid;
    if (quien.perfil) p.perfil = Array.from(quien.perfil).slice(0, 40).join('');
    if (e.tipo !== 'cambio') leido(id);

    const srv = {
      db, bajar, transcribir: c.vozClave ? transcribir : null, mirar: c.vozClave ? mirar : null,
      /** true si le llega ahora; false si queda esperando a que escriba. */
      async avisar(uid, r, datosPlantilla) {
        const otra = await db.persona(uid);
        if (!otra) return false;
        if (Date.now() - otra.ultimo < DIA - 60000) { despues.push([otra, r]); return true; }
        await db.encolar(uid, r);
        if (!datosPlantilla || !c.plantilla) return false;
        despues.push([otra, { plantilla: c.plantilla, datos: datosPlantilla }]);
        return true;
      },
    };
    const espera = await db.avisos(p.uid);
    salida = await atender(p, e, srv);
    if (p.borrar) await db.borrarPersona(p);
    else {
      if (e.tipo !== 'cambio') { salida = salida.concat(espera); p.ultimo = Date.now(); }
      p.vistos = p.vistos.concat(id).slice(-40);
      await db.guardarPersona(p);
      if (vincular) await db.vincular(p);
      if (espera.length && e.tipo !== 'cambio') await db.quitarAvisos(p.uid, espera.length);
    }
  } finally { await soltar(); }

  for (const r of salida) await mandar(p, r);
  for (const [otra, r] of despues) await mandar(otra, r);
}

/** Lo anotado ya está guardado: si el envío falla se reintenta una vez y se sigue. */
async function mandar(p, r) {
  for (let i = 0; i < 2; i += 1) {
    try { await enviar(p, r); return; } catch (e) {
      if (i || (e.estado >= 400 && e.estado < 500 && e.estado !== 429)) { console.error('[SelIA] envío:', e.message); return; }
      await new Promise((ok) => setTimeout(ok, 700));
    }
  }
}
