// node --test "tests/*.test.mjs"
// Recorre el WhatsApp real de punta a punta con un Meta simulado: firma, webhook,
// guardado, envío de mensajes, subida del QR y descarga de fotos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { POST, GET } from '../api/whatsapp.mjs';
import * as publico from '../servidor/publico.mjs';
import { olvidarLocal, memoria } from '../servidor/datos.mjs';
import { nucleo } from '../servidor/nucleo.mjs';

const COORD = '51900000009';
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
let enviados; let subidas; let caido; let redis; let n = 0; let vista = null; let voz = 'Vendí dos collares por ochenta soles.';

/** Los límites de Meta: si un mensaje los pasa, la API real lo rechazaría. */
function revisar(m) {
  assert.ok(Boolean(m.to) !== Boolean(m.recipient), 'un solo destino');
  const largo = (t, max) => assert.ok(t && Array.from(t).length <= max, `pasa de ${max}: ${t}`);
  if (m.type === 'text') largo(m.text.body, 4096);
  if (m.type === 'image') largo(m.image.caption, 1024);
  if (m.type !== 'interactive') return;
  largo(m.interactive.body.text, 1024);
  const a = m.interactive.action;
  if (m.interactive.type === 'button') {
    assert.ok(a.buttons.length >= 1 && a.buttons.length <= 3);
    a.buttons.forEach((b) => { largo(b.reply.title, 20); largo(b.reply.id, 256); });
    assert.equal(new Set(a.buttons.map((b) => b.reply.title)).size, a.buttons.length);
  }
  if (m.interactive.type === 'list') {
    largo(a.button, 20);
    const filas = a.sections.flatMap((s) => s.rows);
    assert.ok(filas.length >= 1 && filas.length <= 10);
    filas.forEach((f) => { largo(f.title, 24); if (f.description) largo(f.description, 72); });
  }
}

globalThis.fetch = async (url, op = {}) => {
  const u = String(url);
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
  if (u === 'https://redis.ejemplo') {
    assert.equal(op.headers.Authorization, 'Bearer clave');
    try { return json({ result: await redis(...JSON.parse(op.body)) }); } catch (e) { return json({ error: e.message }, 400); }
  }
  if (caido && /\/messages$/.test(u)) return json({ error: { message: 'caído', code: 1 } }, 500);
  if (u.endsWith('/TEL/messages')) {
    assert.equal(op.headers.Authorization, 'Bearer token');
    const m = JSON.parse(op.body);
    if (m.status !== 'read') { revisar(m); enviados.push(m); }
    return json({ messages: [{ id: 'x' }] });
  }
  if (u.endsWith('/TEL/media')) { subidas.push(Buffer.from(await op.body.get('file').arrayBuffer())); return json({ id: 'MEDIA' }); }
  if (u.endsWith('/FOTO')) return json({ url: 'https://lookaside.example/foto', mime_type: 'image/jpeg', file_size: 7 });
  if (u.endsWith('/GRANDE')) return json({ url: 'https://lookaside.example/foto', mime_type: 'image/jpeg', file_size: 9e6 });
  if (u.endsWith('/VOZ')) return json({ url: 'https://lookaside.example/foto', mime_type: 'audio/ogg; codecs=opus', file_size: 7 });
  if (u.startsWith('https://lookaside.example/')) return new Response(JPG);
  if (u.endsWith('/audio/transcriptions')) return json({ text: voz });
  if (u.endsWith('/chat/completions')) {
    const q = JSON.parse(op.body);
    assert.match(q.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
    if (vista === 'falla') return json({ error: 'caído' }, 500);
    return json({ choices: [{ message: { content: JSON.stringify(vista) } }] });
  }
  throw new Error('petición no prevista: ' + u);
};

function limpio(extra = {}) {
  for (const k of Object.keys(process.env)) if (/^(WHATSAPP|META|KV_|UPSTASH|TRANSCRIPCION|COORDINADORA|GRAPH|URL_PUBLICA|PEDIDOS)/.test(k)) delete process.env[k];
  Object.assign(process.env, {
    SENIA_LOCAL: '1', WHATSAPP_TOKEN: 'token', WHATSAPP_PHONE_NUMBER_ID: 'TEL', META_APP_SECRET: 'secreto',
    WHATSAPP_VERIFY_TOKEN: 'verifica', WHATSAPP_NUMERO: '51999888777', URL_PUBLICA: 'https://selia.ejemplo', ...extra,
  });
  olvidarLocal(); enviados = []; subidas = []; caido = false; vista = null; voz = 'Vendí dos collares por ochenta soles.';
}

const pedir = (cuerpo, firma) => POST(new Request('https://selia.ejemplo/api/whatsapp', {
  method: 'POST', body: cuerpo, headers: { 'x-hub-signature-256': firma ?? 'sha256=' + createHmac('sha256', 'secreto').update(cuerpo).digest('hex') },
}));
function aviso(de, mensaje, id = 'wamid.' + (n += 1)) {
  const q = typeof de === 'string' ? { tel: de } : de;
  const contacto = { profile: { name: q.perfil || 'Perfil' }, ...(q.tel && { wa_id: q.tel }), ...(q.bsuid && { user_id: q.bsuid }) };
  const m = { id, timestamp: '1', ...(q.tel && { from: q.tel }), ...(q.bsuid && { from_user_id: q.bsuid }), ...mensaje };
  return JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'TEL' }, contacts: [contacto], messages: [m] } }] }] });
}
async function manda(de, mensaje) {
  const antes = enviados.length;
  assert.equal((await pedir(aviso(de, mensaje))).status, 200);
  return enviados.slice(antes);
}
const di = (de, body) => manda(de, { type: 'text', text: { body } });
const toca = (de, id) => manda(de, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: 't' } } });
const foto = (de, id = 'FOTO', caption) => manda(de, { type: 'image', image: { id, caption } });
const texto = (m) => (m.text ? m.text.body : m.image ? m.image.caption : m.interactive.body.text);
const botones = (m) => (m.interactive.action.buttons || []).map((b) => b.reply.id);

async function registrada(de, nombre = 'Rosa Chamik', comunidad = 'Urakusa') {
  await di(de, 'hola'); await di(de, 'Me llamo ' + nombre); await di(de, comunidad);
}
async function conPieza(de, nombre = 'Collar rojo') {
  await foto(de); await toca(de, 'tipo:collar'); await di(de, nombre);
  await di(de, 'Lo hice con semillas del bosque.'); await di(de, '40'); await di(de, '3 horas');
  const r = await toca(de, 'publicar');
  return /w=([A-Z0-9]{6})/.exec(r.map(texto).join(' '))[1];
}
const api = async (id, extra = '') => publico.pieza(new Request('https://selia.ejemplo/api/pieza?id=' + id + extra));

test('Meta comprueba la dirección solo con la clave correcta', async () => {
  limpio();
  const url = (t) => new Request(`https://selia.ejemplo/api/whatsapp?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=123`);
  assert.equal(await (await GET(url('verifica'))).text(), '123');
  assert.equal((await GET(url('otra'))).status, 403);
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  assert.equal((await GET(url(''))).status, 403);
});

test('rechaza mensajes sin firma o con firma ajena', async () => {
  limpio();
  const c = aviso('51911111111', { type: 'text', text: { body: 'hola' } });
  for (const f of ['', 'sha256=00', 'sha256=' + 'a'.repeat(64)]) assert.equal((await pedir(c, f)).status, 401);
  assert.equal(enviados.length, 0);
});

test('sin configurar no pierde mensajes: pide a Meta que reintente', async () => {
  limpio(); delete process.env.WHATSAPP_TOKEN;
  assert.equal((await pedir(aviso('51911111111', { type: 'text', text: { body: 'hola' } }))).status, 503);
  assert.deepEqual(await (await publico.estado()).json(), { whatsapp: false, numero: null, pedidos: null, audio: false, guardado: true });
});

test('registro, venta, gasto y cuentas', async () => {
  limpio(); const R = '51911111111';
  assert.match(texto((await di(R, 'hola'))[0]), /¿Cómo te llamas\?/);
  assert.match(texto((await di(R, 'Me llamo Rosa Chamik'))[0]), /Mucho gusto, Rosa/);
  assert.match(texto((await di(R, 'Soy de Urakusa'))[0]), /Listo, Rosa/);
  assert.match(texto((await di(R, 'hoy vendí dos collares por 80 soles'))[0]), /\*2 collares\* por \*S\/80\*/);
  const g = (await di(R, 'compré mostacilla por 25 soles'))[0];
  assert.match(texto((await toca(R, botones(g)[0]))[1]), /Te queda: \*S\/55\*/);
  const g2 = (await di(R, 'gasté 60 soles en hilo'))[0];
  assert.match(texto(g2), /\*hilo\* por \*S\/60\*/);
  assert.match(texto((await toca(R, botones(g2)[1]))[1]), /Te queda: \*S\/55\*\nMaterial para después: S\/60/);
  const v = (await di(R, 'vendí un bolso'))[0];
  assert.match(texto(v), /¿Por cuánto/);
  const v2 = (await di(R, '120'))[0];
  assert.match(texto(v2), /Hoy llevas S\/200/);
  assert.match(texto((await toca(R, botones(v2)[2]))[1]), /Ventas: S\/80/);
});

test('lo primero que cuenta no se pierde por el registro', async () => {
  limpio(); const R = '51911111111';
  await di(R, 'vendí 3 canastas por 90 soles'); await di(R, 'Ana');
  assert.match(texto((await toca(R, 'sin-comunidad')).at(-1)), /3 canastas/);
});

test('si cuando le preguntan la comunidad cuenta una venta, se anota igual', async () => {
  limpio(); const R = '51911111111';
  await di(R, 'hola'); await di(R, 'Rosa');
  const r = await di(R, 'vendí un collar en 45 soles');
  assert.match(texto(r[0]), /Listo, Rosa/);
  assert.match(texto(r[1]), /\*1 collar\* por \*S\/45\*/);
  assert.match(texto((await di(R, 'soy de Nazareth'))[0]), /\*Nazareth\*/);
  assert.match(texto((await di(R, 'cuentas'))[0]), /Ventas: S\/45/);
  limpio(); await di(R, 'hola'); await di(R, 'Ana');
  assert.match(texto((await foto(R)).at(-1)), /Ya tengo la foto/);
});

test('la comunidad dicha sola, justo después de cerrar el registro', async () => {
  limpio(); const R = '51911111111';
  await di(R, 'hola'); await di(R, 'Rosa'); await di(R, 'vendí 2 collares por 80');
  assert.match(texto((await di(R, 'Urakusa'))[0]), /Anoté tu comunidad: \*Urakusa\*/);
  // Solo vale para el mensaje siguiente: más tarde una palabra suelta no cambia la comunidad.
  assert.match(texto((await di(R, 'Nazareth'))[0]), /No entendí/);
  limpio(); await di(R, 'hola'); await di(R, 'Ana'); await di(R, 'vendí un bolso en 50');
  assert.match(texto((await di(R, 'ok'))[0]), /De nada|No entendí|¿Qué quieres hacer/);
});

test('si escribe el nombre en vez de mandar la foto, sigue sin foto', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  await di(R, 'quiero crear una pieza');
  const r = await di(R, 'Collar de huayruro');
  assert.match(texto(r[0]), /Sigo sin foto con \*Collar de huayruro\*/);
  assert.match(texto(r[1]), /Cuéntame su historia/);
  await di(R, 'Semillas que recogí con mis hijas'); await di(R, '45'); await di(R, '3');
  assert.match((await toca(R, 'publicar')).map(texto).join(' '), /w=[A-Z0-9]{6}/);
  // Sin tipo reconocible, pregunta qué es; y «mis piezas» lo saca del paso.
  await di(R, 'quiero crear una pieza');
  assert.match(texto((await di(R, 'Regalo para mamá'))[0]), /¿Qué es la pieza\?/);
  await di(R, 'quiero crear una pieza');
  assert.match(texto((await di(R, 'mis piezas'))[0]), /Elige una pieza/);
});

test('audio: «vendidos collares» se entiende como «vendí dos collares»', async () => {
  limpio({ TRANSCRIPCION_CLAVE: 'k' }); const R = '51911111111'; await registrada(R);
  voz = 'Hoy vendidos collares por 80 soles.';
  assert.match(texto((await manda(R, { type: 'audio', audio: { id: 'VOZ' } }))[0]), /Hoy vendí dos collares por 80 soles/);
  assert.match(texto((await toca(R, 'oido:si'))[0]), /\*2 collares\* por \*S\/80\*/);
});

test('con visión mira la foto: adivina el tipo y propone el nombre', async () => {
  limpio({ TRANSCRIPCION_CLAVE: 'k' }); const R = '51911111111'; await registrada(R);
  vista = { artesania: true, tipo: 'collar', nombre: 'Collar de semillas **rojas**', veo: 'un collar de semillas rojas y negras' };
  const r = await foto(R);
  assert.match(texto(r[0]), /Veo un collar de semillas rojas y negras/);
  assert.match(texto(r[0]), /\*Collar de semillas rojas\*/);
  assert.deepEqual(botones(r[0]), ['sugerido', 'otro-tipo']);
  assert.match(texto((await toca(R, 'sugerido'))[0]), /Cuéntame su historia/);
  await di(R, 'La hice con mi abuela'); await di(R, '40'); await di(R, '2');
  assert.match(texto((await toca(R, 'publicar'))[0]), /Ya está publicada/);
  // «sí» acepta la propuesta; «Es otra cosa» vuelve a preguntar el tipo.
  await foto(R); assert.match(texto((await di(R, 'sí'))[0]), /Cuéntame su historia/);
  await foto(R); assert.match(texto((await toca(R, 'otro-tipo'))[0]), /¿Qué es la pieza\?/);
  // Si la visión falla o no ve artesanía, sigue como siempre.
  vista = 'falla'; assert.match(texto((await foto(R))[0]), /Ya tengo la foto. ¿Qué es la pieza\?/);
  vista = { artesania: false, tipo: 'otro', nombre: '', veo: 'un recibo' };
  assert.match(texto((await foto(R))[0]), /No estoy segura/);
  // Con el nombre en el pie de foto, solo confirma el tipo.
  vista = { artesania: true, tipo: 'canasta', nombre: 'Canasta', veo: 'una canasta' };
  const c = await foto(R, 'FOTO', 'Panera de tamshi');
  assert.match(texto(c[0]), /La guardo como \*canasta\*/);
  assert.match(texto(c[1]), /Cuéntame su historia/);
});

test('montos dichos de forma natural', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  assert.match(texto((await di(R, 'gasté 12 en hilo'))[0]), /\*hilo\* por \*S\/12\*/);
  assert.match(texto((await di(R, 'pagué doce por el pasaje'))[0]), /\*el pasaje\* por \*S\/12\*/);
  assert.match(texto((await di(R, 'gasto de 15 en movilidad'))[0]), /\*movilidad\* por \*S\/15\*/);
  assert.match(texto((await di(R, 'compré hilo 25'))[0]), /\*hilo\* por \*S\/25\*/);
  assert.match(texto((await di(R, 'compré 3 ovillos'))[0]), /¿Cuánto pagaste/);
  assert.match(texto((await di(R, 'vendí 2 collares 80'))[0]), /\*2 collares\* por \*S\/80\*/);
  assert.match(texto((await di(R, 'vendí 2 aretes'))[0]), /¿Por cuánto/);
});

test('crear una pieza escribiendo, sin tocar el menú', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  for (const f of ['pieza nueva', 'quiero crear un QR', 'nuevo producto', 'Hacer una etiqueta']) {
    assert.match(texto((await di(R, f))[0]), /Mándame una foto de la pieza/, f);
    await di(R, 'cancelar');
  }
  assert.match(texto((await di(R, 'mis piezas'))[0]), /Todavía no tienes piezas/);
});

test('el Mercado sabe a qué número mandar los pedidos', async () => {
  limpio({ PEDIDOS_WHATSAPP: '+51 987 654 321' });
  assert.equal((await (await publico.estado()).json()).pedidos, '51987654321');
  limpio(); assert.equal((await (await publico.estado()).json()).pedidos, '51999888777');
  limpio({ COORDINADORA_TELEFONO: COORD }); delete process.env.WHATSAPP_TOKEN;
  assert.equal((await (await publico.estado()).json()).pedidos, COORD);
});

test('pedido desde la bolsa: ofrece cada pieza; las de muestra se explican', async () => {
  limpio(); const R = '51911111111'; const Q = '51922222222';
  await registrada(R); const a = await conPieza(R, 'Collar rojo'); const b = await conPieza(R, 'Canasta chica');
  const r = await di(Q, `Hola SelIA, quiero hacer este pedido:\n1. Collar rojo · #${a}\n2. Canasta chica · #${b}\n3. Otra · #${a}`);
  assert.equal(r.length, 2);
  assert.deepEqual(r.map((m) => botones(m)[0]), ['pedir:' + a, 'pedir:' + b]);
  assert.match(texto((await di(Q, 'Hola SelIA, quiero hacer este pedido:\n1. Collar · #P1'))[0]), /catálogo de muestra/);
});

test('si Meta repite un mensaje, la venta se anota una sola vez', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  const c = aviso(R, { type: 'text', text: { body: 'vendí 1 collar por 40 soles' } });
  await Promise.all([pedir(c), pedir(c)]); await pedir(c);
  assert.match(texto((await di(R, 'resumen'))[0]), /Ventas: S\/40\n/);
});

test('si falla el envío, la venta queda anotada y no se repite', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  caido = true; await di(R, 'vendí 1 collar por 40 soles'); caido = false;
  assert.match(texto((await di(R, 'resumen'))[0]), /Ventas: S\/40\n/);
});

test('pieza con foto: QR enviado, foto visible y la historia también va en el enlace', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  const id = await conPieza(R);
  assert.deepEqual([...subidas[0].subarray(0, 4)], [137, 80, 78, 71]);
  const d = await (await api(id)).json();
  assert.deepEqual([d.h.nombre, d.h.autora, d.h.comunidad, d.h.precio, d.h.horas, d.foto], ['Collar rojo', 'Rosa Chamik', 'Urakusa', 40, 3, true]);
  assert.ok(!JSON.stringify(d).includes(R), 'no se filtra el teléfono');
  const f = await api(id, '&foto=1');
  assert.equal(f.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await f.arrayBuffer()), JPG);
  // corregir
  await toca(R, 'editar:' + id); await toca(R, 'corregir:historia'); await di(R, 'Me enseñó mi madre.');
  await toca(R, 'publicar');
  assert.equal((await (await api(id)).json()).h.historia, 'Me enseñó mi madre.');
  // borrar
  await toca(R, 'quitarya:' + id);
  assert.equal((await api(id)).status, 404);
});

test('nadie toca la pieza de otra persona', async () => {
  limpio(); const R = '51911111111'; const X = '51922222222';
  await registrada(R); const id = await conPieza(R); await registrada(X, 'Otra');
  for (const b of ['editar:', 'quitarya:', 'qr:', 'ocultar:']) await toca(X, b + id);
  assert.equal((await (await api(id)).json()).h.nombre, 'Collar rojo');
  // Sin coordinadora sale en el Mercado al publicarla, y otra persona no la puede ocultar.
  assert.equal((await (await publico.piezas()).json()).piezas.length, 1);
});

test('foto muy pesada y botones viejos no rompen nada', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  assert.match(texto((await foto(R, 'GRANDE'))[0]), /pesa demasiado/);
  for (const b of ['publicar', 'tipo:collar', 'saltar:precio', 'corregir:nombre', 'uso:ZZ:hoy', 'deshacer:ZZ', 'ver:ZZ', 'pedido:ZZ:si', 'raro', 'oido:si']) assert.ok((await toca(R, b)).length, b);
  assert.ok((await manda(R, { type: 'sticker', sticker: {} })).length);
  assert.equal((await manda(R, { type: 'reaction', reaction: {} })).length, 0);
});

test('historia larga: avisa dónde cortó', async () => {
  limpio(); const R = '51911111111'; await registrada(R);
  await foto(R, 'FOTO', 'Canasta'); await toca(R, 'tipo:canasta');
  const r = await di(R, 'Tejida con mi madre. '.repeat(40));
  assert.match(texto(r[0]), /caben 280 letras/); assert.match(texto(r[1]), /¿A cuánto/);
});

test('audio: confirma lo entendido antes de anotar', async () => {
  limpio({ TRANSCRIPCION_CLAVE: 'k' }); const R = '51911111111'; await registrada(R);
  const r = await manda(R, { type: 'audio', audio: { id: 'VOZ' } });
  assert.match(texto(r[0]), /Vendí dos collares por ochenta soles/);
  assert.match(texto((await di(R, 'resumen'))[0]), /todavía no has anotado nada/);
  await manda(R, { type: 'audio', audio: { id: 'VOZ' } });
  assert.match(texto((await toca(R, 'oido:si'))[0]), /2 collares\* por \*S\/80/);
  delete process.env.TRANSCRIPCION_CLAVE;
  assert.match(texto((await manda(R, { type: 'audio', audio: { id: 'VOZ' } }))[0]), /Todavía no puedo escuchar/);
});

test('pedido: de la etiqueta al trato entre las dos personas', async () => {
  limpio(); const R = '51911111111'; const C = { tel: '51933333333', perfil: 'Luis' };
  await registrada(R); const id = await conPieza(R);
  const v = await di(C, `Hola, quiero la pieza #${id}`);
  assert.match(texto(v[0]), /S\/40/);
  const r = await toca(C, 'pedir:' + id);
  const aRosa = r.find((m) => m.to === R);
  assert.match(texto(aRosa), /Luis quiere \*Collar rojo\*/);
  assert.match(texto((await toca(C, 'pedir:' + id))[0]), /Ya tengo tu pedido/);
  const s = await toca(R, botones(aRosa)[0]);
  assert.match(texto(s.find((m) => m.to === R)), /wa\.me\/51933333333/);
  assert.match(texto(s.find((m) => m.to === C.tel)), /wa\.me\/51911111111/);
  assert.match(texto((await toca(R, botones(aRosa)[0]))[0]), /ya lo respondiste/);
  assert.match(texto((await di(C, 'hola'))[0]), /Lo que pediste/);
});

test('pasadas 24 h el aviso espera, y llega cuando la artesana escribe', async (t) => {
  limpio(); const R = '51911111111'; const C = '51933333333';
  await registrada(R); const id = await conPieza(R);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 25 * 3600000 });
  const r = await toca(C, 'pedir:' + id);
  assert.deepEqual(r.map((m) => m.to), [C]);
  assert.match(texto(r[0]), /apenas abra este chat/);
  const s = await di(R, 'hola');
  assert.match(texto(s.at(-1)), /Pedido nuevo/);
  assert.equal((await di(R, 'hola')).length, 1);
});

test('quien oculta su número: se responde a su ID y se pide el teléfono para comprar', async () => {
  limpio(); const R = '51911111111'; const C = { bsuid: 'PE.13491208655302741918', perfil: 'Eva' };
  await registrada(R); const id = await conPieza(R);
  await di(C, 'quiero la #' + id);
  const r = await toca(C, 'pedir:' + id);
  assert.equal(r[0].recipient, C.bsuid); assert.equal(r[0].interactive.type, 'request_contact_info');
  const s = await manda(C, { type: 'contacts', contacts: [{ origin: 'contact_request', phones: [{ phone: '+51 944 444 444', wa_id: '51944444444' }] }] });
  assert.ok(s.some((m) => m.to === R && /Eva quiere/.test(texto(m))));
  assert.ok(s.some((m) => m.to === '51944444444'));
});

test('cambio de número conserva las cuentas; una línea reciclada no las hereda', async () => {
  limpio(); const R = { tel: '51911111111', bsuid: 'PE.1' };
  await registrada(R); await di(R, 'vendí 1 collar por 40 soles');
  await pedir(aviso({ tel: '51911111111' }, { type: 'system', system: { type: 'user_changed_number', wa_id: '51955555555', user_id: 'PE.2', previous_user_id: 'PE.1' } }));
  assert.match(texto((await di({ tel: '51955555555', bsuid: 'PE.2' }, 'resumen'))[0]), /Ventas: S\/40\n/);
  assert.match(texto((await di({ tel: '51955555555', bsuid: 'PE.3' }, 'resumen'))[0]), /¿Cómo te llamas/);
});

test('la coordinadora decide qué se ve en el Mercado', async () => {
  limpio({ COORDINADORA_TELEFONO: '+51 900 000 009' }); const R = '51911111111';
  await registrada(COORD, 'Yanua'); await registrada(R); const id = await conPieza(R);
  const mercado = async () => (await (await publico.piezas()).json()).piezas.map((x) => x.id);
  assert.ok(enviados.some((m) => m.to === COORD && /¿La muestro/.test(texto(m))));
  assert.deepEqual(await mercado(), []);
  assert.match(texto((await di(COORD, 'pendientes'))[0]), /Collar rojo/);
  await toca(COORD, 'mostrar:' + id); assert.deepEqual(await mercado(), [id]);
  assert.match(texto((await di(COORD, 'pendientes'))[0]), /No hay piezas/);
  await toca(R, 'editar:' + id); await toca(R, 'corregir:nombre'); await di(R, 'Otro nombre'); await toca(R, 'publicar');
  assert.deepEqual(await mercado(), []);
});

test('borrar mis datos borra de verdad', async () => {
  limpio(); const R = '51911111111'; await registrada(R); const id = await conPieza(R);
  const r = await di(R, 'borrar mis datos'); await toca(R, botones(r[0])[0]);
  assert.equal((await api(id)).status, 404); assert.equal((await api(id, '&foto=1')).status, 404);
  assert.match(texto((await di(R, 'hola'))[0]), /¿Cómo te llamas/);
});

test('códigos inventados no pasan', async () => {
  limpio();
  for (const id of ['', '../x', 'ABC', 'AAAA00']) assert.equal((await api(encodeURIComponent(id))).status, 400);
  assert.equal((await api('ZZZZZZ')).status, 404);
});

test('en producción guarda en Redis, y sin Redis no acepta mensajes', async () => {
  limpio({ KV_REST_API_URL: 'https://redis.ejemplo', KV_REST_API_TOKEN: 'clave' });
  delete process.env.SENIA_LOCAL; redis = memoria();
  const R = '51911111111'; await registrada(R); const id = await conPieza(R);
  assert.equal((await (await api(id)).json()).h.nombre, 'Collar rojo');
  redis = async () => { throw new Error('caída'); };
  assert.equal((await pedir(aviso(R, { type: 'text', text: { body: 'hola' } }))).status, 500);
  assert.equal((await api(id)).status, 503);
  delete process.env.KV_REST_API_URL;
  assert.equal((await pedir(aviso(R, { type: 'text', text: { body: 'hola' } }))).status, 503);
});

test('el QR más largo hecho por WhatsApp sigue siendo imprimible', () => {
  limpio(); const H = nucleo().historia;
  const lado = H.matriz(H.enlaceGuardada('ABC234', { tipo: 'otro', nombre: 'Canasta grande de tamshi con tapa y asa larga', autora: 'María del Carmen Pujupat Kayap', comunidad: 'Santa María de Nieva', historia: 'Mi abuela me enseñó a tejer con fibra del monte. '.repeat(6), precio: 115, horas: 7 })).length;
  assert.ok(lado <= 69, String(lado));
});
