/* SelIA por WhatsApp, con personas de verdad.
 * Recibe una ficha `p` y una entrada `e`, cambia la ficha y devuelve respuestas.
 * No habla con Meta ni guarda la ficha: de eso se encarga webhook.mjs, que
 * primero guarda y después responde. Así un reintento no anota dos veces.
 *
 * Respuestas: { texto, botones?, lista?, qr?, pedirTelefono?, vista? }
 */
import { config } from './config.mjs';
import { nuevoId } from './datos.mjs';
import { nucleo } from './nucleo.mjs';

const soles = (n) => 'S/' + (Math.round(n * 100) / 100).toLocaleString('es-PE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const corto = (n) => String(n || '').split(' ')[0];
const recorta = (t, n) => Array.from(String(t || '').replace(/\s+/g, ' ').trim()).slice(0, n).join('').trim();
const diaLima = (ts) => new Date(ts - 5 * 3600000).toISOString().slice(0, 10); // Perú no cambia de hora
const b = (id, t) => ({ id, t });
const FOTO_MAX = 4 * 1024 * 1024;

const MENU = {
  texto: '¿Qué quieres hacer?', abrir: 'Ver opciones',
  lista: [
    { id: 'pieza', t: 'Crear QR de una pieza', d: 'Con foto, historia y precio' },
    { id: 'venta', t: 'Anotar una venta', d: 'Ejemplo: vendí 2 collares por 80 soles' },
    { id: 'gasto', t: 'Anotar un gasto', d: 'Ejemplo: compré hilo por 25 soles' },
    { id: 'resumen', t: 'Ver mis cuentas', d: 'Lo de hoy y lo del mes' },
    { id: 'piezas', t: 'Mis piezas', d: 'Ver el QR, corregir o borrar' },
    { id: 'pedidos', t: 'Mis pedidos', d: 'Quién quiere comprarte' },
    { id: 'ayuda', t: 'Hablar con una persona' },
    { id: 'borrar', t: 'Borrar mis datos' },
  ],
};

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** «mis piezas», «ver piezas», «piezas». */
export function pidePiezas(t) { return /^(?:mis|ver mis|ver) piezas$|^piezas$/.test(sinTildes(t).trim().replace(/[.!¡¿?]/g, '')); }
/** El tipo de pieza por su nombre, si se nota: «Collar de huayruro» → collar. */
export function tipoDe(t) {
  const s = sinTildes(t);
  if (/collar|gargantilla|chaquira/.test(s)) return 'collar';
  if (/arete|pulsera|brazalete|anillo|tobillera/.test(s)) return 'aretes';
  if (/bolso|bolsa|mochila|cartera|morral|shigra/.test(s)) return 'bolso';
  if (/canast|cesta|cesto|abanico|pantalla/.test(s)) return 'canasta';
  if (/ceramic|vasija|cantaro|olla|cuenco|plato|tinaja|mocahua/.test(s)) return 'ceramica';
  if (/tejid|faja|chumbe|manta|telar|hamaca|chal|poncho|cushma|tela/.test(s)) return 'tejido';
  return null;
}
/** Una o pocas palabras que pueden ser un lugar («Urakusa», «Santa María de Nieva»). */
export function pareceLugar(t) {
  const s = String(t || '').trim().replace(/[.!]+$/, '');
  if (!s || s.length > 40 || /\d/.test(s) || s.split(/\s+/).length > 4 || !/^\p{L}/u.test(s)) return false;
  return !/^(si|no|ok|okey|ya|bueno|vale|listo|claro|gracias|hola|nada|que|como|y|eh|ah|jaja+|ja|uhm|mmm+)$/.test(sinTildes(s));
}

export function fichaNueva(quien) {
  return {
    uid: nuevoId(12), tel: quien.tel || null, bsuid: quien.bsuid || null, perfil: recorta(quien.perfil, 40),
    nombre: '', comunidad: '', paso: null, oido: null, movs: [], piezas: [], vistos: [], ultimo: 0, creado: Date.now(),
  };
}

/** "2 collares por 80 soles" → { que: 'collares', cantidad: 2, monto: 80 } */
export function leerCompra(frase, U) {
  let monto = U.montoDe(frase);
  const t = frase.trim().replace(/[.!]+$/, '');
  // El precio empieza donde hay "por 80", "a cuarenta", "S/80" o "80 soles".
  const marcas = /(?:^|\s+)(?:(?:por|a|en)\s+(?:s\/\s*)?([\p{L}\d.,]+)|s\/\s*[\d.,]+|[\p{L}\d.,]+\s+soles(?![\p{L}]))/giu;
  let que = t;
  for (const m of t.matchAll(marcas)) {
    if (m[1] && U.numeroDe(U.limpiar(m[1])) == null) continue; // "a Juan" no es un precio
    que = t.slice(0, m.index);
    if (!que.trim()) que = (/soles\s+(?:en|de)\s+(.+)$/iu.exec(t) || [])[1] || ''; // "25 soles en hilo"
    break;
  }
  que = que.replace(/(?:^|\s+)(?:hoy|ayer|cada un[oa])(?![\p{L}])/giu, ' ').replace(/^\s*(?:en|de)\s+/iu, '').trim();
  let cantidad = 1;
  const [primera, ...resto] = que.split(/\s+/);
  const n = U.numeroDe(U.limpiar(primera || ''));
  if (n > 0 && Number.isInteger(n) && n < 1000) { cantidad = n; que = resto.join(' '); }
  if (monto != null && /(?:\bcada un[oa]|\bc\/u)(?![a-z])/.test(U.limpiar(t))) monto *= cantidad;
  return { que: recorta(que, 60), cantidad, monto };
}

/** «crear un QR», «pieza nueva», «quiero subir un producto»: empezar una pieza. */
export function crearPieza(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /\b(crear|crea|hacer|haz|nueva|nuevo|agregar|registrar|subir)\b.*\b(pieza|qr|producto|etiqueta)\b/.test(t)
    || /\b(pieza|producto|qr|etiqueta) nuev[oa]\b/.test(t);
}

/** srv: { db, bajar, transcribir (o null), avisar(uid, respuesta, datosPlantilla?) } */
export async function atender(p, e, srv) {
  let faltaba = null; // lo pendiente del mensaje anterior (ver principal)
  const { db } = srv;
  const c = config();
  const U = nucleo().util;
  const H = nucleo().historia;
  const enlace = (z) => H.enlaceGuardada(z.id, z.h);
  const esCoordinadora = Boolean(c.coordinadora) && p.tel === c.coordinadora;
  const enPaso = (id) => Boolean(p.paso) && p.paso.id === id;
  const vencido = () => [{ ...MENU, texto: 'Ese botón ya no sirve. ¿Qué quieres hacer?' }];
  const sinPieza = () => [{ texto: 'No encuentro esa pieza.' }];

  if (e.tipo === 'nada' || e.tipo === 'cambio') return [];
  if (e.tipo === 'audio') return audio();
  if (e.tipo === 'otro') return [{ texto: 'Eso todavía no lo puedo abrir. Mándame un texto, un audio o una foto.' }];
  return principal(e);

  /* --- audios: siempre se confirma lo entendido antes de anotarlo --- */
  async function audio() {
    if (!srv.transcribir) return [{ texto: 'Todavía no puedo escuchar audios. Escríbemelo, por favor.' }];
    let texto;
    try { texto = await srv.transcribir(await srv.bajar(e.media, 16 * 1024 * 1024)); } catch (x) {
      console.error('[SelIA] audio:', x.message);
      return [{ texto: 'No pude escuchar bien ese audio. Mándalo otra vez o escríbemelo.' }];
    }
    if (!texto) return [{ texto: 'El audio llegó sin voz. Mándalo otra vez, cerca del micrófono.' }];
    // El transcriptor junta «vendí dos» en «vendidos» y «compré dos» en «compredos».
    texto = texto.replace(/\bvend[ií]dos\s+(?=\p{L})/giu, 'vendí dos ').replace(/\bcompr[eé]dos\s+(?=\p{L})/giu, 'compré dos ');
    p.oido = texto.slice(0, 2000);
    return [{ texto: `Entendí:\n\n“${recorta(texto, 900)}”\n\n¿Está bien?`, botones: [b('oido:si', 'Sí, está bien'), b('oido:no', 'No, corregir')] }];
  }

  async function principal(x) {
    if (x.tipo === 'boton' && x.id.startsWith('oido:')) {
      const dicho = p.oido; p.oido = null;
      if (x.id === 'oido:no' || !dicho) return [{ texto: 'Mándalo otra vez, por audio o escrito.' }];
      return principal({ tipo: 'texto', texto: dicho });
    }
    p.oido = null;
    // Lo que quedó pendiente del mensaje anterior vale solo para este.
    faltaba = p.falta; delete p.falta;
    const texto = x.tipo === 'texto' ? x.texto.trim() : '';
    const limpio = U.limpiar(texto).replace(/[.!¡¿?]/g, '');
    const toca = x.tipo === 'boton' ? x.id : '';

    /* --- lo que siempre funciona, aunque haya una pregunta abierta --- */
    if (toca === 'cancelar' || toca === 'menu' || /^(cancelar|salir|menu|opciones)$/.test(limpio)) {
      const registrando = enPaso('nombre');
      await soltar();
      if (p.nombre) return [MENU];
      return registrando ? [pedirNombre()] : [{ texto: 'Está bien. Aquí estoy cuando me necesites.' }];
    }
    if (toca === 'borrar' || /^(borrar|eliminar|elimina|borra) (todos )?mis datos$/.test(limpio)) {
      return [{ texto: 'Voy a borrar tu nombre, tus cuentas, tus piezas con sus fotos y tus pedidos. No se puede deshacer.\n\nLas etiquetas ya impresas seguirán mostrando el texto que llevan dentro, sin la foto.', botones: [b('borrar:si', 'Borrar todo'), b('cancelar', 'No borrar')] }];
    }
    if (toca === 'borrar:si') { p.borrar = true; return [{ texto: 'Listo, borré todo. Si algún día quieres volver, escríbeme.' }]; }

    // Un pedido desde la bolsa del Mercado trae un código por pieza: se ofrece cada una.
    const pedidas = [...new Set([...texto.matchAll(/#([2-9A-HJ-NP-Z]{6})(?![A-Z0-9])/gi)].map((m) => m[1].toUpperCase()))].slice(0, 5);
    if (pedidas.length) {
      let r = [];
      for (const id of pedidas) r = r.concat(await verPieza(id, pedidas.length > 1));
      return r;
    }
    if (/#P\d{1,2}(?![0-9])/i.test(texto)) {
      return [{ texto: `Esas piezas son del catálogo de muestra, así que no hay una artesana detrás para atender el pedido. Las piezas reales que publiquen las artesanas aparecen primero en ${c.url}` }];
    }
    if (toca.startsWith('pedir:')) return pedir(toca.slice(6));
    if (x.tipo === 'telefono') return enPaso('telefono') ? pedir(p.paso.datos.pieza) : [{ texto: 'Gracias, ya tengo tu número.' }];

    /* --- registro --- */
    if (!p.nombre && enPaso('nombre')) return registrar(x, texto);
    if (!p.nombre) {
      if (p.compro && limpio !== 'empezar') return comprador();
      const util = x.tipo === 'imagen' || (texto && /^(venta|gasto)$/.test(U.intencion(texto).id));
      p.paso = { id: 'nombre', datos: { luego: util ? x : null } };
      return [{ texto: 'Hola, soy *SelIA*. Te ayudo a llevar tus cuentas y a poner un QR con la historia de cada pieza que haces.\n\nPara eso guardo lo que me cuentas. Puedes borrarlo cuando quieras escribiendo *borrar mis datos*.\n\n¿Cómo te llamas?' }];
    }

    if (toca) return boton(toca);
    if (x.tipo === 'imagen') return foto(x);
    if (p.paso) { const r = await seguir(texto, limpio); if (r) return r; }
    return libre(texto);
  }

  function pedirNombre() { p.paso = { id: 'nombre', datos: {} }; return { texto: '¿Cómo te llamas?' }; }

  async function soltar() {
    // Una pieza a medio crear deja una foto que nadie usaría.
    if (p.paso && p.paso.datos.nueva) await db.borrarFoto(p.paso.datos.id);
    p.paso = null;
  }

  async function registrar(x, texto) {
    const d = p.paso.datos;
    const comunidad = { texto: '¿De qué comunidad eres?', botones: [b('sin-comunidad', 'Prefiero no decir')] };
    if (!d.nombre) {
      const n = recorta(texto.replace(/^\s*(?:(?:hola|buenas|buenos d[ií]as)[\s,.]+)?(?:me llamo|mi nombre es|soy)\s+/i, '').replace(/[.!]+$/, ''), H.MAX.autora);
      if (n.length < 2 || !/\p{L}/u.test(n) || /^(hola|buenas|buenos dias|buenas tardes|empezar|si|no|ok)$/.test(U.limpiar(n))) return [{ texto: 'Escríbeme tu nombre, como quieres que aparezca junto a tus piezas.' }];
      d.nombre = n;
      return [{ ...comunidad, texto: `Mucho gusto, ${corto(n)}. ${comunidad.texto}` }];
    }
    // Si en vez de la comunidad cuenta una venta o manda una foto, eso no se pierde.
    if (x.tipo === 'imagen' || (texto && (crearPieza(texto) || /^(venta|gasto|marca|qr|pedidos|menu)$/.test(U.intencion(texto).id)))) {
      p.nombre = d.nombre; p.paso = null;
      const antes = d.luego ? await principal(d.luego) : [];
      const r = [{ texto: `Listo, ${corto(p.nombre)}. Tu comunidad me la puedes decir cuando quieras: *soy de Nazareth*.` }].concat(antes, await principal(x));
      p.falta = 'comunidad';
      return r;
    }
    if (texto) p.comunidad = recorta(texto.replace(/^\s*(?:soy\s+)?de\s+/i, '').replace(/[.!]+$/, ''), H.MAX.comunidad);
    else if (!(x.tipo === 'boton' && x.id === 'sin-comunidad')) return [comunidad];
    p.nombre = d.nombre; p.paso = null;
    if (d.luego) return [{ texto: `Listo, ${corto(p.nombre)}.` }].concat(await principal(d.luego));
    return [{ ...MENU, texto: `Listo, ${corto(p.nombre)}. ¿Qué quieres hacer?` }];
  }

  /* --- texto libre --- */
  async function libre(texto) {
    if (esCoordinadora && U.limpiar(texto) === 'pendientes') return revisar();
    const falta = faltaba;
    const lugar = /^\s*(?:mi comunidad es|soy de(?: la comunidad(?: de)?)?)\s+(.+)$/iu.exec(texto);
    if (lugar) return anotarComunidad(lugar[1]);
    if (crearPieza(texto)) return boton('pieza');
    if (pidePiezas(texto)) return boton('piezas');
    const { id, numero } = U.intencion(texto);
    // Justo después de «tu comunidad me la puedes decir cuando quieras», una palabra suelta es la comunidad.
    if (falta === 'comunidad' && !p.comunidad && id === 'nada' && pareceLugar(texto)) return anotarComunidad(texto);
    const mapa = { resumen: 'resumen', qr: 'piezas', marca: 'pieza', mercado: 'mercado', pedidos: 'pedidos', avance: 'pedidos', humano: 'ayuda' };
    if (id === 'menu-numero') return boton(MENU.lista[numero - 1].id);
    if (id === 'venta') return venta(texto);
    if (id === 'gasto') return gasto(texto);
    if (mapa[id]) return boton(mapa[id]);
    if (id === 'gracias') return [{ texto: 'De nada. Aquí estoy cuando me necesites.' }];
    if (id === 'menu') return [MENU];
    if (id === 'saludo') return [{ ...MENU, texto: `Hola, ${corto(p.nombre)}. ¿Qué quieres hacer?` }];
    return [{ ...MENU, texto: 'No entendí eso. Puedes decirlo así: *vendí 2 collares por 80 soles*, mandarme la foto de una pieza o elegir una opción.' }];
  }

  function anotarComunidad(t) {
    p.comunidad = recorta(String(t).replace(/^\s*(?:soy\s+)?de\s+/i, '').replace(/[.!]+$/, ''), H.MAX.comunidad);
    return [{ texto: `Anoté tu comunidad: *${p.comunidad}*. Saldrá en las piezas que publiques desde ahora.` }];
  }

  async function boton(id) {
    const [accion, x, y] = id.split(':');
    switch (accion) {
      case 'venta': await soltar(); return [{ texto: 'Cuéntame qué vendiste y por cuánto. Por ejemplo: *vendí 2 collares por 80 soles*.' }];
      case 'gasto': await soltar(); return [{ texto: 'Cuéntame qué compraste y cuánto pagaste. Por ejemplo: *compré hilo por 25 soles*.' }];
      case 'resumen': return [cuentas()];
      case 'mercado': return [{ texto: `Este es el Mercado de SelIA. Puedes mandarlo a quien quieras:\n${c.url}`, vista: true }];
      case 'ayuda': return [{ texto: c.coordinadora && !esCoordinadora ? `Escríbele a la coordinadora aquí: https://wa.me/${c.coordinadora}` : 'Todavía no hay otra persona conectada a este chat. Escribe *menú* para ver en qué te puedo ayudar.' }];
      case 'deshacer': {
        const i = p.movs.findIndex((m) => m.id === x);
        if (i < 0) return [{ texto: 'Eso ya no está anotado.' }];
        const [m] = p.movs.splice(i, 1);
        return [{ texto: `Borré *${m.que}* (${soles(m.monto)}).` }, cuentas()];
      }
      case 'uso': {
        const m = p.movs.find((z) => z.id === x);
        if (!m) return [{ texto: 'Ese gasto ya no está anotado.' }];
        m.tipo = y === 'hoy' ? 'gasto' : 'compra';
        return [{ texto: y === 'hoy' ? 'Lo descuento de lo que vendiste.' : 'Lo guardo aparte: es material para después y no baja lo que ganaste.' }, cuentas()];
      }

      case 'pieza': await soltar(); p.paso = { id: 'foto', datos: {} }; return [{ texto: 'Mándame una foto de la pieza. Que se vea entera y con buena luz.', botones: [b('sin-foto', 'Seguir sin foto'), b('cancelar', 'Cancelar')] }];
      case 'sin-foto': return enPaso('foto') ? elegirTipo({ id: await idLibre(), nueva: true }) : vencido();
      case 'tipo': if (!enPaso('tipo')) return vencido(); p.paso.datos.tipo = H.TIPOS[x] ? x : 'otro'; return pedirDato();
      case 'sugerido': {
        if (!enPaso('nombre-pieza') || !p.paso.datos.sugerido) return vencido();
        const d = p.paso.datos; d.nombre = d.sugerido; delete d.sugerido; return pedirDato();
      }
      case 'otro-tipo': {
        if (!p.paso || !['nombre-pieza', 'historia', 'precio', 'horas'].includes(p.paso.id) || !p.paso.datos.nueva) return vencido();
        const d = p.paso.datos; delete d.sugerido; delete d.tipo; return elegirTipo(d);
      }
      case 'saltar': if (!p.paso || p.paso.id !== x) return vencido(); p.paso.datos[x] = ''; return pedirDato();
      case 'publicar': return enPaso('revisar') ? publicar() : vencido();
      case 'corregir':
        if (!enPaso('revisar')) return vencido();
        if (['nombre', 'historia', 'precio', 'horas'].includes(x)) { delete p.paso.datos[x]; return pedirDato(); }
        return [{ texto: '¿Qué corregimos?', abrir: 'Elegir', lista: [b('corregir:nombre', 'El nombre'), b('corregir:historia', 'La historia'), b('corregir:precio', 'El precio'), b('corregir:horas', 'Las horas')] }];

      case 'piezas': return misPiezas();
      case 'ver': {
        const z = await propia(x); if (!z) return sinPieza();
        return [{ texto: `*${z.h.nombre}*${z.h.precio ? ' · ' + soles(z.h.precio) : ''}\nCódigo #${z.id}`, botones: [b('qr:' + z.id, 'Ver el QR'), b('editar:' + z.id, 'Corregir'), b('quitar:' + z.id, 'Borrar')] }];
      }
      case 'qr': { const z = await propia(x); return z ? [mandarQr(z)] : sinPieza(); }
      case 'editar': {
        const z = await propia(x); if (!z) return sinPieza();
        await soltar(); p.paso = { id: 'revisar', datos: { ...z.h, id: z.id, precio: z.h.precio || '', horas: z.h.horas || '', foto: z.foto } };
        return boton('corregir');
      }
      case 'quitar': {
        const z = await propia(x); if (!z) return sinPieza();
        return [{ texto: `¿Borro *${z.h.nombre}* y su foto? Las etiquetas impresas seguirán mostrando el texto.`, botones: [b('quitarya:' + z.id, 'Sí, borrar'), b('menu', 'No')] }];
      }
      case 'quitarya': {
        const z = await propia(x); if (!z) return sinPieza();
        if (p.paso && p.paso.datos.id === z.id) p.paso = null;
        await db.borrarPieza(z.id); p.piezas = p.piezas.filter((i) => i !== z.id);
        return [{ texto: `Borré *${z.h.nombre}*.` }];
      }

      case 'pedidos': return misPedidos();
      case 'pedido': return responderPedido(x, y);
      case 'mostrar': case 'ocultar': {
        if (!esCoordinadora) return [MENU];
        const z = await db.pieza(x); if (!z) return sinPieza();
        await db[accion](x);
        return [{ texto: accion === 'mostrar' ? `*${z.h.nombre}* ya se ve en el Mercado.` : `*${z.h.nombre}* no se mostrará en el Mercado. Su QR sigue funcionando.` }];
      }
      default: return [MENU];
    }
  }

  /* --- respuestas a una pregunta abierta --- */
  async function seguir(texto, limpio) {
    const { id, datos: d } = p.paso;
    const n = U.montoDe(texto) ?? U.numeroDe(limpio.replace(/^(?:son|s\/)\s*/, '').split(' ')[0]);
    switch (id) {
      case 'venta-monto': case 'gasto-monto':
        p.paso = null;
        if (!(n > 0)) return null;
        return id === 'venta-monto' ? anotarVenta(d.que, d.cantidad, n) : anotarGasto(d.que, n);
      case 'venta-que': p.paso = null; return venta('vendí ' + texto.replace(/^\s*vend[ií]\s+/i, ''), d.monto);
      case 'foto': {
        // Si cambia de tema se le sigue, en vez de insistir con la foto.
        const tema = U.intencion(texto).id;
        if (pidePiezas(texto) || /^\s*(?:mi comunidad es|soy de)\s/i.test(texto) || !/^(nada|marca)$/.test(tema)) { p.paso = null; return null; }
        if (tema === 'marca' || crearPieza(texto) || !/\p{L}{2}/u.test(texto)) return [{ texto: 'Mándame la foto de la pieza, o escríbeme cómo se llama y sigo sin foto.', botones: [b('sin-foto', 'Seguir sin foto'), b('cancelar', 'Cancelar')] }];
        // Escribió el nombre en vez de mandar la foto: se sigue sin foto.
        const nueva = { id: await idLibre(), nueva: true, nombre: recorta(texto.replace(/[.!]+$/, ''), H.MAX.nombre) };
        const tipo = tipoDe(texto);
        if (!tipo) return elegirTipo(nueva);
        p.paso = { id: 'tipo', datos: { ...nueva, tipo } };
        const r = pedirDato();
        r.unshift({ texto: `Sigo sin foto con *${nueva.nombre}*. Si después quieres foto, mándala y la creamos de nuevo.` });
        return r;
      }
      case 'tipo': {
        // Puede escribir el tipo en vez de tocar la lista, o cambiar de tema.
        const t = tipoDe(texto) || (/^otr[oa]\b/.test(limpio) ? 'otro' : null);
        if (t) { d.tipo = t; return pedirDato(); }
        if (pidePiezas(texto) || crearPieza(texto) || U.intencion(texto).id !== 'nada') { await soltar(); return null; }
        return elegirTipo(d);
      }
      case 'nombre-pieza':
        // «sí», «ok», «ese»: acepta el nombre que propuso la visión.
        d.nombre = d.sugerido && /^(si|ok|okey|dale|ese|esta bien|me gusta|perfecto|listo|bien|claro)( .*)?$/.test(limpio) ? d.sugerido : recorta(texto, H.MAX.nombre);
        delete d.sugerido; return pedirDato();
      case 'historia': {
        d.historia = recorta(texto, H.MAX.historia);
        const largo = Array.from(texto).length > H.MAX.historia;
        const r = await pedirDato();
        if (largo) r.unshift({ texto: `En el QR caben ${H.MAX.historia} letras, así que guardé hasta aquí:\n\n“${d.historia}”\n\nAl final la puedes corregir.` });
        return r;
      }
      case 'precio': case 'horas':
        if (!(n > 0)) return [{ texto: id === 'precio' ? 'Dime solo el precio en soles. Por ejemplo: *40*.' : 'Dime solo cuántas horas. Por ejemplo: *6*.', botones: [b('saltar:' + id, 'Saltar')] }];
        d[id] = n; return pedirDato();
      case 'revisar': return [vistaPrevia()];
      default: p.paso = null; return null;
    }
  }

  /* --- cuentas --- */
  /** Monto sin «soles» ni «por»: «gasté 12 en hilo», «compré hilo 25». */
  function montoSuelto(resto, gastoPrimero) {
    const s = resto.trim().replace(/[.!]+$/, '');
    let m = gastoPrimero && /^(?:s\/\s*)?([\p{L}\d.,]+)\s+(?:soles?\s+)?(?:en|de|por|para)\s+(.+)$/iu.exec(s);
    if (m && U.numeroDe(U.limpiar(m[1])) > 0) return { ...leerCompra(m[2], U), monto: U.numeroDe(U.limpiar(m[1])) };
    m = /^(.*\p{L}.*?)\s+(?:s\/\s*)?(\d+(?:[.,]\d+)?)$/u.exec(s);
    if (m) return { ...leerCompra(m[1], U), monto: U.numeroDe(m[2]) };
    return null;
  }
  function venta(texto, montoPrevio) {
    const m = /(?:vend[ií](?:mos)?|me compraron|se llevaron|venta(?:\s+de)?)(?![\p{L}])\s*(.*)$/isu.exec(texto);
    let v = leerCompra(m ? m[1] : texto, U);
    if (v.monto == null) v = montoSuelto(m ? m[1] : texto, false) || v;
    const monto = v.monto ?? montoPrevio ?? null;
    if (!v.que) { p.paso = { id: 'venta-que', datos: { monto } }; return [{ texto: '¿Qué vendiste y cuántas piezas? Por ejemplo: *2 collares*.' }]; }
    if (monto == null) { p.paso = { id: 'venta-monto', datos: { que: v.que, cantidad: v.cantidad } }; return [{ texto: `¿Por cuánto vendiste ${v.cantidad} ${v.que} en total?` }]; }
    return anotarVenta(v.que, v.cantidad, monto);
  }
  function anotar(tipo, que, monto) {
    const m = { id: nuevoId(5), ts: Date.now(), tipo, que, monto: Math.round(monto * 100) / 100 };
    p.movs = p.movs.concat(m).slice(-3000);
    return m;
  }
  function raro(monto) { return monto > 0 && monto <= 100000 ? null : [{ texto: 'Ese monto no me cuadra. Escríbelo otra vez, por favor.' }]; }
  function anotarVenta(que, cantidad, monto) {
    if (raro(monto)) return raro(monto);
    const m = anotar('venta', `${cantidad} ${que}`, monto);
    return [{ texto: `Anoté tu venta: *${m.que}* por *${soles(m.monto)}*.\nHoy llevas ${soles(sumas(diaLima(m.ts)).venta)} en ventas.`, botones: [b('gasto', 'Anotar un gasto'), b('resumen', 'Ver mis cuentas'), b('deshacer:' + m.id, 'Está mal, borrar')] }];
  }
  function gasto(texto) {
    const m = /(?:compr[eé]|compramos|gast[eé]|gasto(?:\s+de)?|pagu[eé]|invert[ií]|cost[oó])(?![\p{L}])\s*(.*)$/isu.exec(texto);
    let g = leerCompra(m ? m[1] : texto, U);
    // Con «gasté», «pagué» o «invertí» el primer número es lo que pagó, no cuántas cosas.
    if (g.monto == null) g = montoSuelto(m ? m[1] : texto, !m || !/^compr/i.test(m[0])) || g;
    const que = g.que ? (g.cantidad > 1 ? g.cantidad + ' ' : '') + g.que : 'gasto';
    if (g.monto == null) { p.paso = { id: 'gasto-monto', datos: { que } }; return [{ texto: '¿Cuánto pagaste? Dime solo el número.' }]; }
    return anotarGasto(que, g.monto);
  }
  function anotarGasto(que, monto) {
    if (raro(monto)) return raro(monto);
    const m = anotar('compra', que, monto);
    return [{ texto: `Anoté *${que}* por *${soles(m.monto)}*.\n\n¿Lo usaste en lo que vendiste o es para después?`, botones: [b('uso:' + m.id + ':hoy', 'Ya lo usé'), b('uso:' + m.id + ':luego', 'Es para después'), b('deshacer:' + m.id, 'Está mal, borrar')] }];
  }
  function sumas(prefijo) {
    const s = { venta: 0, gasto: 0, compra: 0 };
    p.movs.forEach((m) => { if (diaLima(m.ts).startsWith(prefijo)) s[m.tipo] += m.monto; });
    return s;
  }
  function cuentas() {
    const hoy = diaLima(Date.now());
    const d = sumas(hoy); const m = sumas(hoy.slice(0, 7));
    if (!(m.venta + m.gasto + m.compra)) return { texto: 'Este mes todavía no has anotado nada. Cuéntame tu primera venta: *vendí 2 collares por 80 soles*.' };
    const bloque = (t, s) => `*${t}*\nVentas: ${soles(s.venta)}\nGastos: ${soles(s.gasto)}\nTe queda: *${soles(s.venta - s.gasto)}*` + (s.compra ? `\nMaterial para después: ${soles(s.compra)}` : '');
    return { texto: bloque('Hoy', d) + '\n\n' + bloque('Este mes', m) + '\n\nNo descuento tus horas de trabajo ni el material para después.' };
  }

  /* --- piezas --- */
  async function idLibre() {
    for (let i = 0; i < 5; i += 1) { const id = nuevoId(6); if (!(await db.pieza(id))) return id; }
    throw new Error('sin códigos libres');
  }
  async function propia(id) { return p.piezas.includes(id) ? db.pieza(id) : null; }

  async function foto(x) {
    let f;
    try { f = await srv.bajar(x.media, FOTO_MAX); } catch (err) {
      if (err.pesado) return [{ texto: 'Esa foto pesa demasiado. Prueba con una más liviana.' }];
      console.error('[SelIA] foto:', err.message);
      return [{ texto: 'No pude abrir la foto. Mándala otra vez, por favor.' }];
    }
    if (!/^image\/(jpeg|png|webp)$/.test(f.mime)) return [{ texto: 'Ese formato no lo puedo abrir. Mándame una foto normal.' }];
    await soltar();
    const d = { id: await idLibre(), nueva: true, foto: true };
    await db.guardarFoto(d.id, { mime: f.mime, b64: f.datos.toString('base64') });
    const pie = recorta(x.pie, H.MAX.nombre);
    if (pie) d.nombre = pie;
    // Si hay visión, mira la foto: adivina el tipo y propone un nombre. Si falla, se pregunta como siempre.
    let v = null;
    if (srv.mirar) { try { v = await srv.mirar(f); } catch (err) { console.error('[SelIA] visión:', err.message); } }
    if (!v || !v.artesania || v.tipo === 'otro') {
      const r = elegirTipo(d);
      if (v && !v.artesania) r.unshift({ texto: 'Guardé la foto. No estoy segura de que sea una pieza hecha a mano; si lo es, sigamos.' });
      return r;
    }
    d.tipo = v.tipo;
    const veo = v.veo ? `Veo ${v.veo.replace(/^veo\s+/i, '').replace(/[.]+$/, '')}. ` : '';
    if (d.nombre || !v.nombre) {
      p.paso = { id: 'tipo', datos: d };
      const r = pedirDato();
      r.unshift({ texto: `Ya tengo la foto. ${veo}La guardo como *${H.TIPOS[v.tipo].t.toLowerCase()}*.`, botones: [b('otro-tipo', 'Es otra cosa')] });
      return r;
    }
    d.sugerido = recorta(v.nombre, H.MAX.nombre);
    p.paso = { id: 'nombre-pieza', datos: d };
    return [{ texto: `Ya tengo la foto. ${veo}\n\n¿Cómo se llama? Escríbelo, o si te gusta este nombre tócalo:\n*${d.sugerido}*`, botones: [b('sugerido', 'Usar este nombre'), b('otro-tipo', 'Es otra cosa')] }];
  }
  function elegirTipo(d) {
    p.paso = { id: 'tipo', datos: d };
    return [{ texto: (d.foto ? 'Ya tengo la foto. ' : '') + '¿Qué es la pieza?', abrir: 'Elegir', lista: Object.keys(H.TIPOS).map((k) => b('tipo:' + k, H.TIPOS[k].t)) }];
  }
  /** Pregunta lo primero que falte; si no falta nada, muestra cómo quedó. */
  function pedirDato() {
    const d = p.paso.datos;
    const pon = (id, r) => { p.paso = { id, datos: d }; return [r || vistaPrevia()]; };
    if (!d.nombre) return pon('nombre-pieza', { texto: '¿Cómo se llama? Por ejemplo: *Collar de huayruro*.' });
    if (d.historia === undefined) return pon('historia', { texto: `Cuéntame su historia${srv.transcribir ? ', escrita o en un audio' : ''}. ¿Quién te enseñó? ¿De dónde sale el material? ¿Qué la hace especial?`, botones: [b('saltar:historia', 'Saltar')] });
    if (d.precio === undefined) return pon('precio', { texto: '¿A cuánto la vendes, en soles?', botones: [b('saltar:precio', 'No poner precio')] });
    if (d.horas === undefined) return pon('horas', { texto: '¿Cuántas horas de trabajo lleva?', botones: [b('saltar:horas', 'No lo sé')] });
    return pon('revisar');
  }
  function vistaPrevia() {
    const d = p.paso.datos;
    const lineas = [`*${d.nombre}*`, `De las manos de ${p.nombre}${p.comunidad ? ', ' + p.comunidad : ''}`];
    if (d.historia) lineas.push('', `“${d.historia}”`);
    if (d.precio || d.horas) lineas.push('', [d.precio && soles(d.precio), d.horas && `${d.horas} h de trabajo`].filter(Boolean).join(' · '));
    return { texto: lineas.join('\n') + '\n\nCualquiera que escanee el QR podrá ver esto. ¿Lo publico?', botones: [b('publicar', 'Sí, publicar'), b('corregir', 'Corregir'), b('cancelar', 'Cancelar')] };
  }
  function mandarQr(z) {
    return { qr: enlace(z), texto: `QR de *${z.h.nombre}*. Para imprimirlo en una etiqueta con su foto, abre:\n${c.url}pieza.html?w=${z.id}&etiqueta=1` };
  }
  async function publicar() {
    const d = p.paso.datos;
    const previa = d.nueva ? null : await propia(d.id);
    if (!d.nueva && !previa) { p.paso = null; return sinPieza(); }
    const h = { ...H.normalizar({ tipo: d.tipo, nombre: d.nombre, autora: p.nombre, comunidad: p.comunidad, historia: d.historia, horas: d.horas, precio: d.precio }) };
    const z = { id: d.id, uid: p.uid, h, foto: Boolean(d.foto), creado: previa ? previa.creado : Date.now() };
    await db.guardarPieza(z);
    if (!previa) p.piezas.unshift(z.id);
    p.paso = null;
    const r = [{ texto: previa ? 'Listo, ya está corregida. Las etiquetas que imprimiste antes también mostrarán el cambio.' : 'Ya está publicada. Este es su QR:' }, mandarQr(z)];
    if (esCoordinadora) await db.mostrar(z.id);
    else if (c.coordinadora) {
      // Corregir saca la pieza del Mercado hasta que la vuelvan a mirar.
      await db.ocultar(z.id); await db.porRevisar(z.id);
      const coord = await db.uidDe(c.coordinadora);
      if (coord) await srv.avisar(coord, porMirar(z));
      r.push({ texto: 'La coordinadora la revisa antes de mostrarla en el Mercado. El QR ya funciona.' });
    } else {
      // Sin coordinadora nadie la revisaría: sale en el Mercado de una vez.
      await db.mostrar(z.id);
      if (!previa) r.push({ texto: `También ya sale en el Mercado: ${c.url}producto.html?id=${z.id}` });
    }
    return r;
  }
  function porMirar(z) {
    return { texto: `*${z.h.nombre}*, de ${z.h.autora}\n${c.url}pieza.html?w=${z.id}\n\n¿La muestro en el Mercado?`, botones: [b('mostrar:' + z.id, 'Mostrar'), b('ocultar:' + z.id, 'No mostrar')] };
  }
  async function revisar() {
    const l = await db.piezas(await db.listaRevisar());
    return l.length ? l.slice(0, 5).map(porMirar) : [{ texto: 'No hay piezas por revisar.' }];
  }
  async function misPiezas() {
    const l = await db.piezas(p.piezas.slice(0, 9));
    if (!l.length) return [{ texto: 'Todavía no tienes piezas. Mándame una foto y hacemos la primera.', botones: [b('pieza', 'Crear una pieza')] }];
    return [{ texto: p.piezas.length > 9 ? `Tienes ${p.piezas.length} piezas. Estas son las más nuevas:` : 'Elige una pieza:', abrir: 'Mis piezas', lista: l.map((z) => ({ id: 'ver:' + z.id, t: z.h.nombre, d: z.h.precio ? soles(z.h.precio) : '' })).concat(b('pieza', 'Crear otra pieza')) }];
  }

  /* --- pedidos --- */
  async function verPieza(id, varias) {
    const z = await db.pieza(id);
    if (!z) return [{ texto: `La pieza #${id} ya no está disponible. Mira otras aquí:\n` + c.url }];
    if (z.uid === p.uid) return boton('ver:' + id);
    await soltar();
    return [{ texto: `*${z.h.nombre}*, de las manos de ${z.h.autora}${z.h.precio ? ', ' + soles(z.h.precio) : ''}.\n\nSi la pides, le paso a ${corto(z.h.autora)} tu nombre y tu número para que se pongan de acuerdo. SelIA no cobra ni hace el envío.`, botones: [b('pedir:' + id, 'Sí, la quiero'), b('cancelar', varias ? 'Esta no' : 'No, gracias')] }];
  }
  async function pedir(id) {
    const z = await db.pieza(id);
    if (!z) { if (enPaso('telefono')) p.paso = null; return [{ texto: 'Esa pieza ya no está disponible.' }]; }
    if (z.uid === p.uid) return boton('ver:' + id);
    if (!p.tel) { await soltar(); p.paso = { id: 'telefono', datos: { pieza: id } }; return [{ pedirTelefono: true, texto: `WhatsApp no me muestra tu número. Compártelo para que ${corto(z.h.autora)} pueda escribirte.` }]; }
    if (enPaso('telefono')) p.paso = null;
    p.compro = true;
    const abierto = (await db.pedidosDe(p.uid)).find((x) => x.pieza === id && x.estado === 'nuevo' && x.comprador === p.uid);
    if (abierto) return [{ texto: `Ya tengo tu pedido. Te escribo cuando ${corto(z.h.autora)} responda.` }];
    const ped = { id: nuevoId(6), pieza: id, nombre: z.h.nombre, precio: z.h.precio, artesana: z.uid, autora: z.h.autora, comprador: p.uid, quien: p.nombre || p.perfil || 'Una persona', estado: 'nuevo', ts: Date.now() };
    await db.crearPedido(ped);
    const ya = await srv.avisar(z.uid, avisoPedido(ped), [ped.quien, ped.nombre]);
    return [{ texto: ya ? `Listo, ya le avisé a ${corto(z.h.autora)}. Te escribo cuando responda.` : `Listo. Le aviso a ${corto(z.h.autora)} apenas abra este chat y te escribo cuando responda.` }];
  }
  function avisoPedido(x) {
    return { texto: `*Pedido nuevo*\n${x.quien} quiere *${x.nombre}*${x.precio ? ' (' + soles(x.precio) + ')' : ''}.\n\nSi aceptas, te doy su número y le paso el tuyo.`, botones: [b(`pedido:${x.id}:si`, 'Aceptar'), b(`pedido:${x.id}:no`, 'No puedo')] };
  }
  async function responderPedido(id, que) {
    const x = await db.pedido(id);
    if (!x || x.artesana !== p.uid) return [{ texto: 'No encuentro ese pedido.' }];
    if (x.estado !== 'nuevo') return [{ texto: 'Ese pedido ya lo respondiste.' }];
    const compra = await db.persona(x.comprador);
    if (!compra) { await db.guardarPedido({ ...x, estado: 'rechazado' }); return [{ texto: 'Esa persona borró sus datos, así que el pedido quedó cerrado.' }]; }
    if (que === 'si' && !p.tel) return [{ pedirTelefono: true, texto: 'Para pasarle tu número a quien compra, compártelo aquí. Después toca *Aceptar* otra vez.' }];
    await db.guardarPedido({ ...x, estado: que === 'si' ? 'aceptado' : 'rechazado' });
    await srv.avisar(x.comprador, que === 'si'
      ? { texto: `${corto(x.autora)} aceptó tu pedido de *${x.nombre}*. Escríbele aquí: https://wa.me/${p.tel}` }
      : { texto: `${corto(x.autora)} no puede atender tu pedido de *${x.nombre}* por ahora. Mira otras piezas: ${c.url}` });
    return [{ texto: que === 'si' ? `Aceptado. Escríbele a ${x.quien}: https://wa.me/${compra.tel}\n\nCuando te pague, cuéntame la venta y la anoto.` : 'Listo, le avisé que por ahora no puedes.' }];
  }
  async function misPedidos() {
    const l = (await db.pedidosDe(p.uid)).filter((x) => x.artesana === p.uid);
    if (!l.length) return [{ texto: 'Todavía no tienes pedidos. Llegan cuando alguien escanea tu QR y pide la pieza.' }];
    const nuevos = l.filter((x) => x.estado === 'nuevo');
    if (nuevos.length) return nuevos.slice(0, 5).map(avisoPedido);
    return [{ texto: '*Tus pedidos*\n' + l.slice(0, 10).map((x) => `• ${x.nombre}, de ${x.quien}: ${x.estado === 'aceptado' ? 'aceptado' : 'cerrado'}`).join('\n') }];
  }
  async function comprador() {
    const l = (await db.pedidosDe(p.uid)).filter((x) => x.comprador === p.uid);
    const estados = { nuevo: 'esperando respuesta', aceptado: 'aceptado', rechazado: 'no disponible' };
    return [{ texto: (l.length ? '*Lo que pediste*\n' + l.slice(0, 10).map((x) => `• ${x.nombre}, de ${corto(x.autora)}: ${estados[x.estado]}`).join('\n') + '\n\n' : '') + 'Si tú también haces piezas a mano, escribe *empezar*.' }];
  }
}
