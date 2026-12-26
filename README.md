# SelIA

Propuesta y prototipo para Impact Startup Competition 2027 · Amazonía Viva.
Cada pieza hecha a mano lleva un QR, y el QR abre la historia de quien la hizo.

En línea: https://selia-amazonia.vercel.app

El proyecto se llamaba ManosVivas y el repositorio conserva ese nombre. Las direcciones anteriores,
`manosvivas-liart.vercel.app` y `senia-amazonia.vercel.app`, redirigen a la actual para que los QR ya
creados sigan abriendo. Algunas claves internas (`senia.*` en el navegador, `senia:` en la base de datos)
conservan el nombre antiguo para no perder lo guardado.

| Página | Para quién | Qué hace |
|---|---|---|
| `index.html` | Comprador | Mercado: buscar, filtrar, favoritos y bolsa de pedido por WhatsApp |
| `producto.html?id=` | Comprador | Ficha de una pieza: precio fijado por la artesana, historia y pedido |
| `artesana.html?id=` | Comprador | Perfil de una artesana con todas sus piezas |
| `proyecto.html` | Jurado y público | Presenta el proyecto (la landing anterior) |
| `crear.html` | Artesana | Crea el QR de una pieza en cuatro pasos, sin registro |
| `pieza.html` | Comprador | Lo que se abre al escanear: historia, autora y reparto del precio |
| `demo.html` | Jurado | Recorrido simulado: WhatsApp, app de la coordinadora y Mercado |
| WhatsApp de SelIA | Artesana | Anota cuentas, crea el QR con foto y recibe pedidos |

`mercado.html` solo redirige a `index.html#explorar`, para los enlaces viejos.

## Cómo se compra

No hay pasarela de pagos: cada artesana es independiente y cobra por su cuenta. La persona arma su
bolsa con piezas de una o varias artesanas y la manda por WhatsApp **al número de SelIA**, con el
código y el precio publicado de cada pieza. La web nunca muestra el número de una artesana. SelIA
avisa a cada una; ella confirma y acuerdan pago (Yape, Plin, transferencia) y envío directamente.

El número que recibe los pedidos sale de `/api/estado` (`pedidos`): primero `PEDIDOS_WHATSAPP` (un
WhatsApp del equipo), si no el número del bot, si no `COORDINADORA_TELEFONO`. Sin ninguno, el botón
explica que los pedidos se activan pronto. Con el bot conectado, un mensaje con varios códigos
`#ABC123` ofrece cada pieza por separado.

Las artesanas y piezas `p1`…`p12` son de muestra (ficticias) y se rotulan así. Las piezas que se
publican por WhatsApp salen primero.

El WhatsApp real está programado y probado contra un Meta simulado, pero todavía no tiene un número
conectado. Para encenderlo, sigue [CONECTAR.md](CONECTAR.md).

## Cómo abrirlo

```bash
node herramientas/local.mjs
```

Luego abre http://localhost:8731. Antes de cada presentación, usa **Reiniciar** en la demo.

Los QR creados en local apuntan a la web publicada, porque un teléfono no puede abrir
`localhost`. Si cambiaste `pieza.html` o `js/historia.js`, publica antes de probar con el teléfono.

## Cómo funcionan los QR

La historia viaja comprimida dentro del propio enlace, así que el QR abre aunque el servidor falle.

- Piezas de ejemplo: `pieza.html?p=p1`
- Piezas creadas en la web: `pieza.html#h=1.…`
- Piezas creadas por WhatsApp: `pieza.html?w=CODIGO#h=1.…`. El código trae la foto y las correcciones.

**No cambies la tabla `PESOS`, el orden de `TIPOS` ni la dirección de la web.** Las etiquetas ya
impresas dependen de los tres. Para un formato nuevo, agrega una versión `2.` y deja la `1.` como
está. Si cambias de dominio, mantén el anterior redirigiendo y actualiza `PRODUCCION` en
`js/historia.js`.

Límites:

- La foto no cabe en un QR. En las piezas creadas en la web sale solo en la etiqueta impresa; quien
  escanea ve una imagen de referencia. En las creadas por WhatsApp sí se ve al escanear.
- Una historia creada en la web no se puede corregir después de imprimir. Por WhatsApp, sí.
- Cualquiera puede crear una historia. El QR cuenta lo que escribió su autora, no certifica el origen.

## Pruebas

```bash
node --test "tests/*.test.mjs"
```

Necesita Node 22 y nada más. Cubre el formato del QR, los enlaces dañados, la demo y el WhatsApp
real: firma de Meta, mensajes repetidos, cuentas, piezas, pedidos, privacidad y fallas de conexión.

## Desplegar en Vercel

La web es estática y `api/` son funciones de Vercel. No hay build ni dependencias.
Basta con `git push` a `main`: Vercel publica solo.

## Estructura

```
index.html, producto.html, artesana.html   el Mercado (js/catalogo.js, js/tienda.js, css/tienda.css)
proyecto.html, crear.html, pieza.html, demo.html, privacidad.html
api/                direcciones del servidor: whatsapp, pieza, piezas, estado
servidor/senia.mjs  el bot real: qué responde a cada mensaje
servidor/webhook.mjs recibe de Meta, guarda y responde
servidor/meta.mjs   envío y lectura con la API de WhatsApp
servidor/datos.mjs  guardado en Redis, o en un archivo si es local
herramientas/       conectar.mjs (claves de Meta) y local.mjs (abrir en tu computadora)
css/base.css        colores, botones y encabezado compartidos
css/landing.css     landing
css/historia.css    crear y pieza
css/estilos.css     demo
js/historia.js      formato del enlace, QR, etiqueta, descarga e impresión
js/crear.js         creador de QR en cuatro pasos
js/pieza.js         página que se abre al escanear
js/mercado.js       piezas publicadas por WhatsApp
js/conexion.js      muestra el botón de WhatsApp si está conectado
js/landing.js       animaciones de la landing
js/semilla.js       datos de demostración (ficticios)
js/almacen.js       estado único + API simulada
js/agente.js        bot de la demo; el real usa su lectura de montos
js/ui.js            piezas compartidas de interfaz de la demo
js/canal-*.js       WhatsApp, app de la coordinadora, Mercado
js/main.js          pestañas, inicio y demo guiada
js/tema.js          tema claro y oscuro
js/vendor/qrcode.js qrcode-generator 1.4.4 (licencia MIT)
img/                logo e imágenes originales
img/web/            versiones ligeras y recortes que usan las páginas
tests/              pruebas
```

## Honestidad

Lo que funciona de verdad: crear, descargar, imprimir y abrir los QR.

Lo que está listo pero sin encender: el WhatsApp real, los pedidos y el Mercado.

Todo lo que pasa dentro de la demo es simulado. SelIA no cobra ni hace envíos. Asociación, artesanas, compradores y pedidos son ficticios, y las imágenes son
referenciales. Las comunidades y distritos son reales y se usan solo como contexto geográfico;
ninguna ha sido consultada. No hay convenios ni pilotos firmados.
