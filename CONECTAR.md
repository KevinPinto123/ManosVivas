# Conectar SenIA con WhatsApp

El programa ya está hecho. Para encenderlo hacen falta tres claves de Meta y una base de datos.
Las claves se escriben en `.env.local`, que no se sube al repositorio. La contraseña de Facebook no
se usa en ningún paso de este proyecto.

## 1. Crear la app en Meta

1. Entra a https://developers.facebook.com/apps con la cuenta de Facebook que administra Nexo.
2. **Crear app**, elige el caso de uso de **WhatsApp** y el portafolio comercial **Nexo**.
3. En **Configuración de la app → Básica** copia el **identificador** y la **clave secreta**.
4. En esa misma pantalla, como política de privacidad pon
   `https://manosvivas-liart.vercel.app/privacidad.html`.

**Crea una app nueva aunque Nexo ya tenga una.** Cada app manda sus mensajes a una sola dirección:
si usas la que ya atiende a otro sistema, ese sistema deja de recibirlos. El conector lo revisa y se
detiene antes de cambiarlo.

## 2. Número y token

1. En **WhatsApp → Configuración de la API** agrega el número de SenIA. Debe ser uno que no esté en
   uso en otra aplicación. Para probar sirve el número de prueba que da Meta.
2. En https://business.facebook.com/settings abre **Usuarios del sistema**, crea uno y asígnale la
   app y la cuenta de WhatsApp con control total.
3. Genera su **token** sin vencimiento, con los permisos `whatsapp_business_messaging` y
   `whatsapp_business_management`.

## 3. Base de datos

En Vercel, dentro del proyecto: **Storage → Create → Upstash for Redis** y conéctala al proyecto sin
cambiar el prefijo. Vercel agrega solo `KV_REST_API_URL` y `KV_REST_API_TOKEN`.

## 4. Encender

```bash
node herramientas/conectar.mjs              # la primera vez crea .env.local: complétalo y repite
vercel link                                 # solo la primera vez
node herramientas/conectar.mjs --vercel     # sube las claves a Vercel
vercel --prod                               # publica con las claves
node herramientas/conectar.mjs --activar    # Meta empieza a mandar los mensajes
```

El primer comando muestra el nombre de la cuenta y el número que encontró. Confirma ahí que sea
Nexo antes de seguir. Si avisa que el número no está activo, repítelo con `--registrar` y un PIN de
seis números que tú elijas.

Al final, **publica la app** en el panel de Meta. Mientras no esté publicada, Meta no entrega los
mensajes reales.

Para comprobarlo, escribe «hola» al número. El botón «Escribirle a SenIA» aparece solo en la web.

## Opcional

| Variable | Para qué |
|---|---|
| `COORDINADORA_TELEFONO` | Esa persona aprueba por WhatsApp qué piezas se ven en el Mercado. Sin ella, los QR funcionan pero el Mercado queda vacío. |
| `TRANSCRIPCION_CLAVE` | Entender audios en castellano, con Groq u otro servicio compatible. Los audios se envían a ese servicio. |
| `WHATSAPP_PLANTILLA_PEDIDO` | Avisar un pedido aunque la artesana lleve más de 24 horas sin escribir. La crea `conectar.mjs --plantilla`; Meta debe aprobarla y la cobra según su tarifa. |

Después de cambiar alguna: `conectar.mjs --vercel` y `vercel --prod`.

## Si algo falla

| Lo que pasa | Qué revisar |
|---|---|
| Escribes y no responde | Que la app esté publicada en Meta. Luego, `vercel logs` |
| «Firma no válida» en los registros | `META_APP_SECRET` es de otra app |
| Dejó de responder de un día para otro | El token venció: genera uno sin vencimiento |
| La web no muestra el botón de WhatsApp | Abre `/api/estado`: `guardado` es la base de datos y `whatsapp` es todo junto |

## Probar sin conectar nada

```bash
node herramientas/local.mjs
node --test "tests/*.test.mjs"
```
