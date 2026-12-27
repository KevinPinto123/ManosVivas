/* Conecta SelIA con WhatsApp. Guía completa en CONECTAR.md.
 *
 *   node herramientas/conectar.mjs --todo       TODO DE UNA VEZ: pide las 3 claves, las revisa, las sube a Vercel,
 *                                               vuelve a publicar y conecta el número con SelIA
 *   node herramientas/conectar.mjs --claves     vuelve a pedir las 3 claves (si escribiste alguna mal)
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
import readline from 'node:readline';

const ARCHIVO = '.env.local';
const args = process.argv.slice(2);
const todo = args.includes('--todo');
// --todo hace todos los pasos seguidos. Reemplaza la conexión anterior (Traza Link) porque así se decidió.
const pide = (n) => args.includes('--' + n) || (todo && ['vercel', 'desplegar', 'activar', 'reemplazar'].includes(n));
const bien = (t) => console.log('  ✓ ' + t);
const ojo = (t) => console.log('  ! ' + t);
function alto(t) { console.error('  ✗ ' + t + '\n'); process.exit(1); }

/* Pregunta en la terminal. Con «oculto» no se ve lo que se escribe ni lo que se pega. */
function preguntar(texto, oculto) {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(texto);
    if (oculto) rl._writeToOutput = () => {};
    rl.question('', (r) => { rl.close(); if (oculto) process.stdout.write('\n'); ok(String(r).trim().replace(/^(["'])(.*)\1$/, '$2')); });
  });
}

if (!fs.existsSync(ARCHIVO)) {
  fs.copyFileSync('.env.example', ARCHIVO);
  if (!todo && !args.includes('--claves')) alto('Creé ' + ARCHIVO + '. Corre «node herramientas/conectar.mjs --todo» y te pido las claves.');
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
const SITIO = (env.URL_PUBLICA || 'https://selia-amazonia.vercel.app').replace(/\/$/, '');
const tokenApp = env.META_APP_ID + '|' + env.META_APP_SECRET;
// Los comandos de Vercel van al equipo del proyecto enlazado, aunque la sesión esté en otro equipo.
let equipo = '';
try { equipo = JSON.parse(fs.readFileSync('.vercel/project.json', 'utf8')).orgId || ''; } catch {}
const vercel = (orden, op = {}) => spawnSync('vercel ' + orden + (equipo ? ' --scope ' + equipo : ''), { shell: true, encoding: 'utf8', ...op });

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
const CLAVES = [
  ['META_APP_ID', 'Identificador de la app', 'developers.facebook.com → tu app → Configuración → Básica → «Identificador de la app»', (v) => /^\d{6,20}$/.test(v), 'son solo números'],
  ['META_APP_SECRET', 'Clave secreta de la app', 'en la misma página → «Clave secreta de la app» → Mostrar', (v) => /^[a-f0-9]{32}$/i.test(v), 'son 32 letras y números'],
  ['WHATSAPP_TOKEN', 'Token permanente', 'business.facebook.com → Configuración → Usuarios del sistema → Generar token\n      (con whatsapp_business_messaging y whatsapp_business_management, sin vencimiento)', (v) => /^EA[A-Za-z0-9]{40,}$/.test(v), 'empieza con «EA» y es largo'],
];
if (args.includes('--claves') || (todo && CLAVES.some(([k]) => !env[k]))) {
  if (!process.stdin.isTTY) alto('Corre esto en una terminal tuya (PowerShell o la de VS Code) para que pueda pedirte las claves.');
  console.log('\nNecesito 3 claves de Meta. Se guardan solo en ' + ARCHIVO + ', en tu computadora. No se ven al pegarlas.\n');
  for (const [k, nombre, donde, valida, forma] of CLAVES) {
    if (env[k] && !args.includes('--claves')) { bien(nombre + ': ya estaba guardada.'); continue; }
    console.log('  ' + nombre + '\n      Dónde: ' + donde);
    for (;;) {
      const v = await preguntar('      Pégala y presiona Enter: ', k !== 'META_APP_ID');
      if (valida(v)) { anotar(k, v); bien('Guardada (' + v.length + ' caracteres).\n'); break; }
      ojo(v ? 'Eso no parece la ' + nombre.toLowerCase() + ' (' + forma + '). Prueba otra vez.' : 'No llegó nada. Prueba otra vez.');
    }
  }
}
console.log('\nClaves');
for (const k of ['META_APP_ID', 'META_APP_SECRET', 'WHATSAPP_TOKEN']) if (!env[k]) alto('Falta ' + k + ' en ' + ARCHIVO + '.');
let t;
try { t = (await meta('debug_token?input_token=' + encodeURIComponent(env.WHATSAPP_TOKEN), tokenApp)).data; } catch (e) { alto('META_APP_ID o META_APP_SECRET no son correctos: ' + e.message); }
if (!t || !t.is_valid) alto('WHATSAPP_TOKEN no sirve o ya venció. Genera uno nuevo y corre esto con --claves.');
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
let elegido = env.WHATSAPP_PHONE_NUMBER_ID ? numeros.find((x) => x.id === env.WHATSAPP_PHONE_NUMBER_ID) : numeros.length === 1 && numeros[0];
if (!elegido && numeros.length > 1 && process.stdin.isTTY) {
  // Varios números (por ejemplo, el de prueba de Meta y uno real): que elija.
  console.log('\n  ¿Qué número usará SelIA?');
  numeros.forEach((x, i) => console.log(`    ${i + 1}. ${x.display_phone_number}  ${x.verified_name || ''}`));
  for (;;) {
    const r = Number(await preguntar('  Escribe el número de la lista (1, 2…): '));
    if (numeros[r - 1]) { elegido = numeros[r - 1]; break; }
    ojo('Elige uno de la lista.');
  }
}
if (!elegido) alto(numeros.length ? 'Copia el id del número que usará SelIA en WHATSAPP_PHONE_NUMBER_ID.' : 'Esa cuenta no tiene ningún número. Agrega uno en WhatsApp Manager.');
anotar('WHATSAPP_PHONE_NUMBER_ID', elegido.id);
anotar('WHATSAPP_BUSINESS_ACCOUNT_ID', elegido.cuenta);
anotar('WHATSAPP_NUMERO', elegido.display_phone_number.replace(/\D/g, ''));
if (!env.WHATSAPP_VERIFY_TOKEN) anotar('WHATSAPP_VERIFY_TOKEN', randomBytes(24).toString('hex'));
bien('SelIA usará el ' + elegido.display_phone_number + '.');
const sinRegistrar = elegido.platform_type && elegido.platform_type !== 'CLOUD_API';

/* --- audios y fotos (Groq) --- */
if (env.TRANSCRIPCION_CLAVE) {
  console.log('\nAudios y fotos');
  const url = (env.TRANSCRIPCION_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  let modelos = null;
  try {
    const r = await fetch(url + '/models', { headers: { Authorization: 'Bearer ' + env.TRANSCRIPCION_CLAVE }, signal: AbortSignal.timeout(15000) });
    if (r.status === 401) alto('TRANSCRIPCION_CLAVE no es correcta. Copia otra vez la clave de console.groq.com/keys.');
    if (r.ok) modelos = ((await r.json()).data || []).map((m) => m.id);
  } catch (e) { ojo('No pude revisar la clave de Groq: ' + e.message); }
  if (modelos) {
    const voz = env.TRANSCRIPCION_MODELO || 'whisper-large-v3-turbo';
    if (modelos.includes(voz)) bien('Entiende audios (' + voz + ').');
    else {
      const otro = modelos.find((m) => /whisper/.test(m));
      otro ? (anotar('TRANSCRIPCION_MODELO', otro), bien('Entiende audios (' + otro + ').')) : ojo('Tu cuenta de Groq no tiene un modelo de voz.');
    }
    const vista = env.VISION_MODELO || 'meta-llama/llama-4-scout-17b-16e-instruct';
    if (modelos.includes(vista)) bien('Mira las fotos (' + vista + ').');
    else {
      const otro = modelos.find((m) => /scout|maverick|vision|vl/i.test(m));
      otro ? (anotar('VISION_MODELO', otro), bien('Mira las fotos (' + otro + ').')) : ojo('Tu cuenta de Groq no tiene un modelo de visión: las fotos se guardan pero no las mira.');
    }
  }
} else if (todo) ojo('\nSin TRANSCRIPCION_CLAVE el agente no entiende audios ni mira fotos. Ver CONECTAR.md.');

/* --- 3. acciones --- */
if (pide('registrar')) {
  const pin = args[args.indexOf('--registrar') + 1];
  if (!/^\d{6}$/.test(pin || '')) alto('El PIN son 6 números que eliges tú: --registrar 123456. Guárdalo.');
  try { await meta(elegido.id + '/register', undefined, { messaging_product: 'whatsapp', pin }); bien('Número activado.'); } catch (e) { alto('No se pudo activar el número: ' + e.message); }
} else if (sinRegistrar) ojo('El número todavía no está activo en la API. Corre esto con --registrar y un PIN de 6 números.');

if (todo && process.stdin.isTTY && !env.COORDINADORA_TELEFONO && env.COORDINADORA_PREGUNTADA !== 'si') {
  console.log('\nMercado');
  console.log('  Si das un número, esa persona aprueba por WhatsApp cada pieza antes de que salga en el Mercado.');
  for (;;) {
    const r = (await preguntar('  Número con código de país (ej. 51912345678), o Enter para que salgan solas: ')).replace(/\D/g, '');
    if (!r) { anotar('COORDINADORA_PREGUNTADA', 'si'); bien('Las piezas saldrán en el Mercado apenas se publiquen.'); break; }
    if (/^\d{10,15}$/.test(r)) { anotar('COORDINADORA_TELEFONO', r); anotar('COORDINADORA_PREGUNTADA', 'si'); bien('Las aprobará el +' + r + '. Desde ese número escribe *pendientes* para verlas.'); break; }
    ojo('Ese número no se ve completo. Pon el código de país: 51 y los 9 números.');
  }
}

if (pide('vercel')) {
  console.log('\nVercel');
  const lista = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_NUMERO', 'WHATSAPP_VERIFY_TOKEN', 'META_APP_SECRET',
    'COORDINADORA_TELEFONO', 'TRANSCRIPCION_CLAVE', 'TRANSCRIPCION_URL', 'TRANSCRIPCION_MODELO', 'VISION_MODELO', 'WHATSAPP_PLANTILLA_PEDIDO'].filter((k) => env[k]);
  for (const k of lista) {
    // El valor va por la entrada del programa, no por la línea de comandos.
    const r = vercel(`env add ${k} production --force`, { input: env[k] });
    if (r.status !== 0) alto('Vercel no aceptó ' + k + '. ¿Ya corriste «vercel link» e iniciaste sesión con «vercel login»?\n' + String(r.stderr || '').split(env[k]).join('***').trim());
    bien(k);
  }
  if (!pide('desplegar')) ojo('Las claves se usan desde el próximo despliegue: corre «vercel --prod» o haz git push.');
}

if (todo && process.stdin.isTTY && env.PEDIDOS_EN_MI_NUMERO !== 'si') {
  // Si los pedidos del Mercado siguen yendo a un número personal, el agente nunca los ve.
  const hay = vercel('env ls production');
  if (/PEDIDOS_WHATSAPP/.test(hay.stdout || '')) {
    console.log('\nPedidos del Mercado');
    console.log('  Hoy los pedidos del Mercado llegan a un número personal (PEDIDOS_WHATSAPP).');
    const r = await preguntar('  ¿Quieres que lleguen al agente de SelIA? [S/n]: ');
    if (!/^n/i.test(r)) {
      const q = vercel('env rm PEDIDOS_WHATSAPP production --yes');
      q.status === 0 ? bien('Los pedidos irán al ' + elegido.display_phone_number + '.') : ojo('No pude quitar PEDIDOS_WHATSAPP. Quítalo a mano en Vercel → Settings → Environment Variables.');
    } else { anotar('PEDIDOS_EN_MI_NUMERO', 'si'); bien('Se quedan en tu número.'); }
  }
}

if (pide('desplegar')) {
  console.log('\nPublicar');
  console.log('  Vuelvo a publicar el sitio para que use las claves (1 o 2 minutos)…');
  // redeploy reconstruye lo que ya está publicado: no sube los archivos de esta carpeta ni .env.local.
  const r = vercel('redeploy ' + SITIO.replace(/^https?:\/\//, '') + ' --target production');
  if (r.status !== 0) alto('Vercel no pudo volver a publicar. Haz «git push» o «vercel --prod» y luego corre esto con --activar --reemplazar.\n' + String(r.stderr || '').trim().split('\n').slice(-3).join('\n'));
  let listo = false;
  for (let i = 0; i < 24 && !listo; i += 1) {
    const e = await fetch(SITIO + '/api/estado?t=' + Date.now()).then((x) => x.json()).catch(() => null);
    listo = Boolean(e && e.whatsapp);
    if (!listo) await new Promise((ok) => setTimeout(ok, 5000));
  }
  if (!listo) alto('El sitio todavía no ve las claves. Espera un minuto y corre: node herramientas/conectar.mjs --activar --reemplazar');
  bien('Publicado con las claves.');
}

if (pide('activar')) {
  console.log('\nActivar');
  const destino = SITIO + '/api/whatsapp';
  const e = await fetch(SITIO + '/api/estado').then((r) => r.json()).catch(() => null);
  if (!e) alto('El sitio publicado todavía no tiene el servidor de SelIA. Publica los cambios primero.');
  if (!e.guardado) alto('Falta conectar la base de datos en Vercel (paso 3 de CONECTAR.md).');
  if (!e.whatsapp) alto('El sitio publicado todavía no tiene las claves. Corre esto con --vercel y vuelve a desplegar.');
  let actual;
  try { actual = ((await meta(env.META_APP_ID + '/subscriptions', tokenApp)).data || []).find((x) => x.object === 'whatsapp_business_account'); } catch (x) { alto(x.message); }
  if (actual && actual.callback_url !== destino && !pide('reemplazar')) {
    alto('Esta app ya manda sus mensajes a ' + actual.callback_url + '.\n    Si sigo, ese otro sistema deja de recibirlos. Lo recomendable es crear una app solo para SelIA.\n    Si de verdad quieres cambiarlo, agrega --reemplazar.');
  }
  try {
    await meta(env.META_APP_ID + '/subscriptions', tokenApp, { object: 'whatsapp_business_account', callback_url: destino, verify_token: env.WHATSAPP_VERIFY_TOKEN, fields: 'messages' });
    await meta(elegido.cuenta + '/subscribed_apps', undefined, {});
  } catch (x) { alto('Meta no aceptó la dirección: ' + x.message); }
  if (actual && actual.callback_url !== destino) ojo('Antes los mensajes iban a ' + actual.callback_url + '. Ahora van a SelIA.');
  bien('Listo. Escríbele «hola» al ' + elegido.display_phone_number + ' desde tu celular.');
  ojo('El nombre que ven en WhatsApp se cambia en WhatsApp Manager → Números de teléfono → Perfil (Meta lo revisa).');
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

if (!args.length) console.log('\nTodo en orden. Para terminar de una vez: node herramientas/conectar.mjs --todo');
console.log('');
