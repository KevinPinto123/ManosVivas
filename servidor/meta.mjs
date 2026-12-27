/* Conversación con la API oficial de WhatsApp (Cloud API de Meta). */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.mjs';
import { qrPng } from './nucleo.mjs';

export function firmaValida(cuerpo, firma, secreto) {
  if (!secreto || !/^sha256=[0-9a-f]{64}$/.test(firma || '')) return false;
  const esperada = createHmac('sha256', secreto).update(cuerpo, 'utf8').digest();
  return timingSafeEqual(esperada, Buffer.from(firma.slice(7), 'hex'));
}

/** Convierte el aviso de Meta en una lista simple de mensajes. */
export function leerAviso(aviso, telefonoId) {
  const salida = [];
  for (const en of aviso.entry || []) for (const cambio of en.changes || []) {
    const v = cambio.value || {};
    if (cambio.field !== 'messages' || !v.metadata || String(v.metadata.phone_number_id) !== telefonoId) continue;
    for (const s of v.statuses || []) {
      if (s.status === 'failed') console.error('[SelIA] WhatsApp no entregó un mensaje, código', (s.errors || []).map((x) => x.code).join(','));
    }
    for (const m of v.messages || []) {
      const c = (v.contacts || []).find((x) => (m.from_user_id && x.user_id === m.from_user_id) || (m.from && x.wa_id === m.from)) || (v.contacts || [])[0] || {};
      const quien = { tel: m.from || c.wa_id || null, bsuid: m.from_user_id || c.user_id || null, perfil: (c.profile && c.profile.name) || '' };
      if (!quien.tel && !quien.bsuid) continue;
      salida.push({ id: m.id, quien, e: entrada(m, quien) });
    }
  }
  return salida;
}

function entrada(m, quien) {
  switch (m.type) {
    case 'text': return { tipo: 'texto', texto: String((m.text && m.text.body) || '').slice(0, 2000) };
    case 'button': return { tipo: 'texto', texto: String((m.button && m.button.text) || '') };
    case 'interactive': {
      const r = (m.interactive && (m.interactive.button_reply || m.interactive.list_reply)) || {};
      return { tipo: 'boton', id: String(r.id || ''), texto: String(r.title || '') };
    }
    case 'image': return { tipo: 'imagen', media: m.image.id, pie: String(m.image.caption || '') };
    case 'audio': return { tipo: 'audio', media: m.audio.id };
    case 'contacts': {
      const c = (m.contacts || [])[0] || {};
      const tel = c.origin === 'contact_request' && c.phones && c.phones[0] && String(c.phones[0].wa_id || c.phones[0].phone || '').replace(/\D/g, '');
      if (tel) quien.tel = tel;
      return { tipo: tel ? 'telefono' : 'otro' };
    }
    case 'system': {
      const s = m.system || {};
      quien.previo = s.previous_user_id || (s.wa_id && m.from !== s.wa_id ? m.from : null);
      quien.tel = s.wa_id || quien.tel;
      quien.bsuid = s.user_id || quien.bsuid;
      return { tipo: 'cambio' };
    }
    case 'reaction': return { tipo: 'nada' };
    default: return { tipo: 'otro' };
  }
}

async function graph(ruta, opciones = {}) {
  const c = config();
  const r = await fetch(/^https?:/.test(ruta) ? ruta : c.graph + '/' + ruta, {
    signal: AbortSignal.timeout(12000), ...opciones,
    headers: { Authorization: 'Bearer ' + c.token, ...opciones.headers },
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    const e = new Error('Meta respondió ' + r.status + ': ' + ((d.error && d.error.message) || 'sin detalle'));
    e.codigo = d.error && d.error.code; e.estado = r.status;
    throw e;
  }
  return r;
}

const corta = (t, n) => { const a = Array.from(t); return a.length > n ? a.slice(0, n - 1).join('') + '…' : t; };

/** De respuesta de SelIA a mensaje de WhatsApp, dentro de los límites de Meta. */
export function armar(r) {
  if (r.pedirTelefono) return { type: 'interactive', interactive: { type: 'request_contact_info', body: { text: corta(r.texto, 1024) }, action: { name: 'request_contact_info' } } };
  if (r.plantilla) return { type: 'template', template: { name: r.plantilla, language: { code: 'es' }, components: [{ type: 'body', parameters: r.datos.map((text) => ({ type: 'text', text })) }] } };
  if (r.lista) {
    return { type: 'interactive', interactive: {
      type: 'list', body: { text: corta(r.texto, 1024) },
      action: { button: corta(r.abrir || 'Elegir', 20), sections: [{ rows: r.lista.slice(0, 10).map((x) => ({ id: x.id, title: corta(x.t, 24), ...(x.d ? { description: corta(x.d, 72) } : {}) })) }] },
    } };
  }
  if (r.botones) return { type: 'interactive', interactive: { type: 'button', body: { text: corta(r.texto, 1024) }, action: { buttons: r.botones.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: corta(b.t, 20) } })) } } };
  return { type: 'text', text: { preview_url: Boolean(r.vista), body: corta(r.texto, 4096) } };
}

export async function enviar(p, r) {
  const c = config();
  let cuerpo;
  if (r.qr) {
    const f = new FormData();
    f.append('messaging_product', 'whatsapp'); f.append('type', 'image/png');
    f.append('file', new Blob([qrPng(r.qr)], { type: 'image/png' }), 'qr-selia.png');
    const { id } = await (await graph(c.telefonoId + '/media', { method: 'POST', body: f })).json();
    cuerpo = { type: 'image', image: { id, caption: corta(r.texto, 1024) } };
  } else cuerpo = armar(r);
  // Con teléfono se usa "to"; si la persona lo oculta, su ID va en "recipient".
  const destino = p.tel ? { to: p.tel } : { recipient: p.bsuid };
  await graph(c.telefonoId + '/messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...destino, ...cuerpo }),
  });
}

/** Doble check azul y «escribiendo…». Si falla, no importa. */
export async function leido(id) {
  try {
    await graph(config().telefonoId + '/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: id, typing_indicator: { type: 'text' } }),
    });
  } catch (e) { /* solo es cortesía */ }
}

export async function bajar(media, maximo) {
  const { url, mime_type: mime, file_size: peso } = await (await graph(encodeURIComponent(media))).json();
  if (Number(peso) > maximo) throw Object.assign(new Error('archivo muy pesado'), { pesado: true });
  const datos = Buffer.from(await (await graph(url)).arrayBuffer());
  if (datos.length > maximo) throw Object.assign(new Error('archivo muy pesado'), { pesado: true });
  return { datos, mime: String(mime || '').split(';')[0] };
}

const TIPOS_VISTA = ['collar', 'aretes', 'tejido', 'bolso', 'canasta', 'ceramica', 'otro'];
/** Mira la foto de una pieza: qué tipo es y un nombre corto. Servicio compatible con /chat/completions. */
export async function mirar(foto) {
  const c = config();
  // Groq acepta imágenes de hasta 4 MB en base64; una foto más pesada se pregunta como siempre.
  if (foto.datos.length > 3 * 1024 * 1024) throw new Error('foto muy pesada para la visión');
  const pedido = {
    model: c.vistaModelo, temperature: 0.2, max_completion_tokens: 200, response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'Eres asistente de artesanas de la Amazonía peruana. Mira la foto y responde solo JSON: ' +
        '{"artesania": true|false, "tipo": uno de ' + JSON.stringify(TIPOS_VISTA) + ', "nombre": nombre corto en castellano para venderla, máximo 40 letras, ' +
        'por ejemplo "Collar de semillas rojas", "veo": qué se ve, máximo 80 letras}. «aretes» incluye pulseras. «tejido» incluye fajas, mantas y telares. ' +
        'No inventes la comunidad ni el material si no se nota.' },
      { type: 'image_url', image_url: { url: 'data:' + (foto.mime || 'image/jpeg') + ';base64,' + foto.datos.toString('base64') } },
    ] }],
  };
  const r = await fetch(c.vozUrl + '/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + c.vozClave, 'Content-Type': 'application/json' },
    body: JSON.stringify(pedido), signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error('La visión respondió ' + r.status);
  const d = JSON.parse((await r.json()).choices[0].message.content);
  const tipo = TIPOS_VISTA.includes(d.tipo) ? d.tipo : 'otro';
  const limpia = (t, n) => Array.from(String(t || '').replace(/[*_~`"«»]/g, '').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
  return { artesania: d.artesania !== false, tipo, nombre: limpia(d.nombre, 40), veo: limpia(d.veo, 80) };
}

/** Audio a texto, con cualquier servicio compatible con /audio/transcriptions. */
export async function transcribir(audio) {
  const c = config();
  const f = new FormData();
  f.append('file', new Blob([audio.datos], { type: audio.mime || 'audio/ogg' }), 'audio.ogg');
  f.append('model', c.vozModelo); f.append('language', 'es'); f.append('response_format', 'json');
  const r = await fetch(c.vozUrl + '/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + c.vozClave }, body: f, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('La transcripción respondió ' + r.status);
  return String((await r.json()).text || '').trim();
}
