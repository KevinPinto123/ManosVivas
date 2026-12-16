/* Conecta SenIA con WhatsApp. Guía completa en CONECTAR.md.
 *
 *   node herramientas/conectar.mjs              revisa las claves y busca el número; no cambia nada en Meta
 *   node herramientas/conectar.mjs --vercel     sube las claves al proyecto de Vercel
 *   node herramientas/conectar.mjs --activar    le dice a Meta a dónde mandar los mensajes
 *   node herramientas/conectar.mjs --registrar 123456   activa un número nuevo con ese PIN
 *   node herramientas/conectar.mjs --plantilla  pide a Meta la plantilla para avisar pedidos pasadas 24 h
 *
 * Las claves se leen de .env.local, que nunca se sube al repositorio. Nunca se imprimen.
 */
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ARCHIVO = '.env.local';
const args = process.argv.slice(2);
const pide = (n) => args.includes('--' + n);
const bien = (t) => console.log('  ✓ ' + t);
const ojo = (t) => console.log('  ! ' + t);
function alto(t) { console.error('  ✗ ' + t + '\n'); process.exit(1); }

if (!fs.existsSync(ARCHIVO)) {
  fs.copyFileSync('.env.example', ARCHIVO);
  alto('Creé ' + ARCHIVO + '. Ábrelo, completa META_APP_ID, META_APP_SECRET y WHATSAPP_TOKEN, y vuelve a correr esto.');
}
const env = {};
for (const l of fs.readFileSync(ARCHIVO, 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(l);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}
function anotar(k, v) {
  env[k] = v;
  const t = fs.readFileSync(ARCHIVO, 'utf8');
  const re = new RegExp('^\\s*' + k + '\\s*=.*$', 'm');
  fs.writeFileSync(ARCHIVO, re.test(t) ? t.replace(re, () => k + '=' + v) : t.replace(/\n*$/, '\n') + k + '=' + v + '\n');
}

const GRAPH = (env.GRAPH_URL || 'https://graph.facebook.com/' + (env.GRAPH_VERSION || 'v26.0')).replace(/\/$/, '');
const SITIO = (env.URL_PUBLICA || 'https://manosvivas-liart.vercel.app').replace(/\/$/, '');
const tokenApp = env.META_APP_ID + '|' + env.META_APP_SECRET;

async function meta(ruta, token = env.WHATSAPP_TOKEN, cuerpo) {
  let r;
  try {
    r = await fetch(GRAPH + '/' + ruta, {
      method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + token, ...(cuerpo && { 'Content-Type': 'application/json' }) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
  } catch (e) { alto('No pude llegar a Meta. Revisa tu conexión a internet.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d.error && (d.error.error_user_msg || d.error.message)) || 'Meta respondió ' + r.status);
  return d;
}

/* --- 1. claves --- */
console.log('\nClaves');
for (const k of ['META_APP_ID', 'META_APP_SECRET', 'WHATSAPP_TOKEN']) if (!env[k]) alto('Falta ' + k + ' en ' + ARCHIVO + '.');
let t;
try { t = (await meta('debug_token?input_token=' + encodeURIComponent(env.WHATSAPP_TOKEN), tokenApp)).data; } catch (e) { alto('META_APP_ID o META_APP_SECRET no son correctos: ' + e.message); }
if (!t || !t.is_valid) alto('WHATSAPP_TOKEN no sirve o ya venció. Genera uno nuevo.');
if (String(t.app_id) !== env.META_APP_ID) alto('WHATSAPP_TOKEN es de otra app de Meta, no de META_APP_ID.');
for (const s of ['whatsapp_business_messaging', 'whatsapp_business_management']) if (!(t.scopes || []).includes(s)) alto('Al token le falta el permiso ' + s + '.');
bien('Las claves son correctas.');
if (t.expires_at) ojo('El token vence el ' + new Date(t.expires_at * 1000).toLocaleString('es-PE') + '. Para dejarlo fijo usa el de un usuario del sistema.');

/* --- 2. cuenta y número --- */
console.log('\nCuenta de WhatsApp');
const permitidas = ((t.granular_scopes || []).find((x) => x.scope === 'whatsapp_business_management') || {}).target_ids || [];
const cuentas = env.WHATSAPP_BUSINESS_ACCOUNT_ID ? [env.WHATSAPP_BUSINESS_ACCOUNT_ID] : permitidas;
if (!cuentas.length) alto('No encontré la cuenta. Copia su identificador en WHATSAPP_BUSINESS_ACCOUNT_ID.');
const numeros = [];
for (const id of cuentas) {
  try {
    const w = await meta(id + '?fields=name');
    const l = (await meta(id + '/phone_numbers?fields=id,display_phone_number,verified_name,platform_type')).data || [];
    console.log('  Cuenta «' + w.name + '» (' + id + ')');
    l.forEach((x) => { console.log(`    ${x.display_phone_number}  ${x.verified_name || 'sin nombre'}  id ${x.id}`); numeros.push({ ...x, cuenta: id }); });
  } catch (e) { ojo('No pude abrir la cuenta ' + id + ': ' + e.message); }
}
const elegido = env.WHATSAPP_PHONE_NUMBER_ID ? numeros.find((x) => x.id === env.WHATSAPP_PHONE_NUMBER_ID) : numeros.length === 1 && numeros[0];
if (!elegido) alto(numeros.length ? 'Copia el id del número que usará SenIA en WHATSAPP_PHONE_NUMBER_ID.' : 'Esa cuenta no tiene ningún número. Agrega uno en WhatsApp Manager.');
anotar('WHATSAPP_PHONE_NUMBER_ID', elegido.id);
anotar('WHATSAPP_BUSINESS_ACCOUNT_ID', elegido.cuenta);
anotar('WHATSAPP_NUMERO', elegido.display_phone_number.replace(/\D/g, ''));
if (!env.WHATSAPP_VERIFY_TOKEN) anotar('WHATSAPP_VERIFY_TOKEN', randomBytes(24).toString('hex'));
bien('SenIA usará el ' + elegido.display_phone_number + '.');
const sinRegistrar = elegido.platform_type && elegido.platform_type !== 'CLOUD_API';

/* --- 3. acciones --- */
if (pide('registrar')) {
  const pin = args[args.indexOf('--registrar') + 1];
  if (!/^\d{6}$/.test(pin || '')) alto('El PIN son 6 números que eliges tú: --registrar 123456. Guárdalo.');
  try { await meta(elegido.id + '/register', undefined, { messaging_product: 'whatsapp', pin }); bien('Número activado.'); } catch (e) { alto('No se pudo activar el número: ' + e.message); }
} else if (sinRegistrar) ojo('El número todavía no está activo en la API. Corre esto con --registrar y un PIN de 6 números.');

if (pide('vercel')) {
  console.log('\nVercel');
  const lista = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_NUMERO', 'WHATSAPP_VERIFY_TOKEN', 'META_APP_SECRET',
    'COORDINADORA_TELEFONO', 'TRANSCRIPCION_CLAVE', 'TRANSCRIPCION_URL', 'TRANSCRIPCION_MODELO', 'WHATSAPP_PLANTILLA_PEDIDO'].filter((k) => env[k]);
  for (const k of lista) {
    // El valor va por la entrada del programa, no por la línea de comandos.
    const r = spawnSync(`vercel env add ${k} production --force`, { input: env[k], shell: true, encoding: 'utf8' });
    if (r.status !== 0) alto('Vercel no aceptó ' + k + '. ¿Ya corriste «vercel link»?\n' + String(r.stderr || '').split(env[k]).join('***').trim());
    bien(k);
  }
  ojo('Las claves se usan desde el próximo despliegue: corre «vercel --prod» o haz git push.');
}

if (pide('activar')) {
  console.log('\nActivar');
  const destino = SITIO + '/api/whatsapp';
  const e = await fetch(SITIO + '/api/estado').then((r) => r.json()).catch(() => null);
  if (!e) alto('El sitio publicado todavía no tiene el servidor de SenIA. Publica los cambios primero.');
  if (!e.guardado) alto('Falta conectar la base de datos en Vercel (paso 3 de CONECTAR.md).');
  if (!e.whatsapp) alto('El sitio publicado todavía no tiene las claves. Corre esto con --vercel y vuelve a desplegar.');
  let actual;
  try { actual = ((await meta(env.META_APP_ID + '/subscriptions', tokenApp)).data || []).find((x) => x.object === 'whatsapp_business_account'); } catch (x) { alto(x.message); }
  if (actual && actual.callback_url !== destino && !pide('reemplazar')) {
    alto('Esta app ya manda sus mensajes a ' + actual.callback_url + '.\n    Si sigo, ese otro sistema deja de recibirlos. Lo recomendable es crear una app solo para SenIA.\n    Si de verdad quieres cambiarlo, agrega --reemplazar.');
  }
  try {
    await meta(env.META_APP_ID + '/subscriptions', tokenApp, { object: 'whatsapp_business_account', callback_url: destino, verify_token: env.WHATSAPP_VERIFY_TOKEN, fields: 'messages' });
    await meta(elegido.cuenta + '/subscribed_apps', undefined, {});
  } catch (x) { alto('Meta no aceptó la dirección: ' + x.message); }
  bien('Listo. Escríbele «hola» al ' + elegido.display_phone_number + '.');
}

if (pide('plantilla')) {
  console.log('\nPlantilla');
  try {
    const r = await meta(elegido.cuenta + '/message_templates', undefined, {
      name: 'senia_pedido_nuevo', language: 'es', category: 'UTILITY',
      components: [
        { type: 'BODY', text: 'Tienes un pedido nuevo: {{1}} quiere tu pieza {{2}}. Toca el botón para responder.', example: { body_text: [['Luis', 'Collar de huayruro']] } },
        { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Ver pedidos' }] },
      ],
    });
    anotar('WHATSAPP_PLANTILLA_PEDIDO', 'senia_pedido_nuevo');
    bien('Enviada a Meta, estado: ' + r.status + '. Cuando la aprueben, sube las claves con --vercel.');
  } catch (x) { alto('Meta no aceptó la plantilla: ' + x.message); }
}

if (!args.length) console.log('\nTodo en orden. Sigue con: node herramientas/conectar.mjs --vercel');
console.log('');
