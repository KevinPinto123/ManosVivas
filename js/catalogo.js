/* SelIA · Catálogo del Mercado
 * Junta en una sola lista las piezas de muestra (artesanas ficticias de la demo)
 * y las piezas reales que las artesanas publican por WhatsApp (api/piezas).
 * Las piezas reales van primero. Los textos de las reales los escriben otras
 * personas: quien los pinte debe usar textContent, nunca innerHTML.
 */
window.MV = window.MV || {};

(function (MV) {
  'use strict';

  const H = MV.historia;
  const S = MV.crearSemilla();

  const CATEGORIAS = [
    { id: 'Collares', t: 'Collares', img: 'collar' },
    { id: 'Pulseras y aretes', t: 'Pulseras y aretes', img: 'collar-detalle' },
    { id: 'Tejidos', t: 'Tejidos', img: 'bolso' },
    { id: 'Cestería', t: 'Cestería', img: 'canasta' },
    { id: 'Cerámica', t: 'Cerámica', img: 'cantaro' },
  ];
  const TIPO_A_CATEGORIA = { collar: 'Collares', aretes: 'Pulseras y aretes', tejido: 'Tejidos', bolso: 'Tejidos', canasta: 'Cestería', ceramica: 'Cerámica' };

  // Más piezas de muestra, de las mismas artesanas ficticias de la demo.
  const EXTRA = [
    {
      id: 'p8', img: 'cuenco', tipo: 'ceramica', artesanaId: 'a3', nombre: 'Cuenco de barro de ribera', categoria: 'Cerámica', precio: 65, horas: 5,
      materiales: ['Arcilla de orilla', 'Tierras de color'],
      descripcion: 'Cuenco modelado por rollos, pulido con piedra de río y cocido con leña.',
      historia: 'Dolores lo pule con una piedra que encontró en el Cenepa cuando era niña. Dice que esa piedra ya sabe cómo dejar el barro.',
    },
    {
      id: 'p9', img: 'cesta', tipo: 'canasta', artesanaId: 'a4', nombre: 'Panera tejida en tamshi', categoria: 'Cestería', precio: 60, horas: 4,
      materiales: ['Tamshi'],
      descripcion: 'Panera baja de tejido apretado, para la mesa o para guardar frutas.',
      historia: 'Esther aprendió este tejido apretado de su abuela, que lo usaba para cargar yuca sin que se cayera la tierra.',
    },
    {
      id: 'p10', img: 'collar-detalle', tipo: 'aretes', artesanaId: 'a2', nombre: 'Pulsera de huayruro', categoria: 'Pulseras y aretes', precio: 25, horas: 1,
      materiales: ['Semillas de huayruro', 'Semillas de achira', 'Hilo encerado'],
      descripcion: 'Pulsera de semillas rojas y negras, con nudo corredizo para ajustarla.',
      historia: 'En Urakusa se regala huayruro para la buena suerte. Rosa elige las semillas más parejas para las pulseras.',
    },
    {
      id: 'p11', img: 'tejido-hebra', tipo: 'tejido', artesanaId: 'a1', nombre: 'Monedero de chambira', categoria: 'Tejidos', precio: 35, horas: 3,
      materiales: ['Fibra de palmera chambira'],
      descripcion: 'Monedero pequeño, tejido punto por punto en fibra natural.',
      historia: 'Yanua lo teje con la fibra que sobra de los bolsos grandes. Nada de la chambira se bota.',
    },
    {
      id: 'p12', img: 'telar', tipo: 'tejido', artesanaId: 'a5', nombre: 'Camino de mesa en telar de cintura', categoria: 'Tejidos', precio: 150, horas: 12,
      materiales: ['Algodón nativo pardo', 'Algodón nativo crema', 'Hilo verde'],
      descripcion: 'Camino de mesa de 1,6 m tejido en telar de cintura, en franjas.',
      historia: 'Marina tarda tres tardes en terminarlo. Las franjas verdes son el único hilo teñido: le recuerdan el monte después de la lluvia.',
    },
  ];

  const artesanas = S.artesanas.map((a) => ({
    ...a, tecnicaT: S.tecnicas[a.tecnica], lugar: S.comunidades[a.comunidad], muestra: true,
  }));
  const porId = Object.fromEntries(artesanas.map((a) => [a.id, a]));

  function deMuestra(p, extra) {
    const a = porId[p.artesanaId];
    return {
      id: p.id, codigo: p.id.toUpperCase(), muestra: true,
      nombre: p.nombre, categoria: p.categoria, precio: p.precio, horas: p.horas,
      materiales: p.materiales || [], descripcion: p.descripcion, historia: p.historia,
      img: H.ruta(p.img), mini: 'img/web/t/' + p.img + '.webp', imgClave: p.img,
      artesanaId: a.id, autora: a.nombre, comunidad: a.comunidad,
      enlace: extra ? H.enlaceHistoria(H.deProducto(p, a)) : H.enlaceProducto(p, a),
      h: H.deProducto(p, a),
    };
  }

  const muestra = S.productos.filter((p) => p.estado === 'publicado').map((p) => deMuestra(p, false))
    .concat(EXTRA.map((p) => deMuestra(p, true)));

  /** Una pieza publicada por WhatsApp, tal como la entrega api/piezas. */
  function deWhatsApp(x) {
    const h = H.normalizar(x.h);
    const t = H.TIPOS[h.tipo] || H.TIPOS.otro;
    const foto = x.foto ? 'api/pieza?id=' + encodeURIComponent(x.id) + '&foto=1' : null;
    return {
      id: x.id, codigo: x.id, muestra: false,
      nombre: h.nombre, categoria: TIPO_A_CATEGORIA[h.tipo] || 'Otras piezas', precio: h.precio || null, horas: h.horas || null,
      materiales: h.materiales ? [h.materiales] : [], descripcion: '', historia: h.historia,
      img: foto || H.ruta(t.img), mini: foto || H.ruta(t.img), respaldo: H.ruta(t.img), imgClave: t.img,
      artesanaId: null, autora: h.autora, comunidad: h.comunidad,
      enlace: H.enlaceGuardada(x.id, h), h, foto,
    };
  }

  let piezas = muestra.slice();
  let numero = null;
  let listo = null;

  /** Carga las piezas reales y el número de pedidos. Sin servidor, queda la muestra. */
  function cargar() {
    if (listo) return listo;
    const enLinea = /^http/.test(location.protocol);
    const reales = enLinea ? fetch('api/piezas').then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null);
    const estado = enLinea ? fetch('api/estado').then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null);
    listo = Promise.all([reales, estado]).then(([d, e]) => {
      if (d && Array.isArray(d.piezas)) piezas = d.piezas.map(deWhatsApp).concat(muestra);
      if (e && /^\d{8,15}$/.test(e.pedidos || '')) numero = e.pedidos;
      return api;
    });
    return listo;
  }

  const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const api = {
    CATEGORIAS,
    cargar,
    get piezas() { return piezas; },
    get numero() { return numero; },
    artesanas,
    artesana: (id) => porId[id] || null,
    pieza: (id) => piezas.find((p) => p.id === id || p.codigo === String(id).toUpperCase()) || null,
    deArtesana: (id) => piezas.filter((p) => p.artesanaId === id),
    hayReales: () => piezas.some((p) => !p.muestra),
    /** Busca en nombre, autora, comunidad, categoría y materiales. */
    buscar(q, categoria) {
      const palabras = sinTildes(q).split(/\s+/).filter(Boolean);
      return piezas.filter((p) => {
        if (categoria && p.categoria !== categoria) return false;
        const texto = sinTildes([p.nombre, p.autora, p.comunidad, p.categoria, p.materiales.join(' '), p.descripcion].join(' '));
        return palabras.every((w) => texto.includes(w));
      });
    },
    soles: (n) => 'S/' + (Math.round(n * 100) / 100).toLocaleString('es-PE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }),
  };

  MV.catalogo = api;
}(window.MV));
