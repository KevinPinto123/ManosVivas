# Conectar SelIA con WhatsApp

El programa ya está hecho. Para encenderlo hacen falta tres claves de Meta y una base de datos.
Las claves se escriben en `.env.local`, que no se sube al repositorio. La contraseña de Facebook no
se usa en ningún paso de este proyecto.

## Lo rápido: un solo comando

En una terminal de esta carpeta (PowerShell o la de VS Code):

```bash
node herramientas/conectar.mjs --todo
```

Te pide las 3 claves (no se ven al pegarlas y se guardan solo en `.env.local`), las revisa con Meta,
las sube a Vercel, vuelve a publicar el sitio y conecta el número con SelIA. También pregunta si los
pedidos del Mercado van al agente y quién aprueba las piezas. Al terminar, escribe «hola» al número.

Si escribiste mal una clave: `node herramientas/conectar.mjs --claves` y luego `--todo` otra vez.

### Dónde está cada clave

| Clave | Dónde |
|---|---|
| Identificador de la app | developers.facebook.com → la app → **Configuración → Básica** |
| Clave secreta de la app | En la misma página → **Clave secreta** → Mostrar |
| Token permanente | business.facebook.com → **Configuración → Usuarios del sistema** → Generar token, sin vencimiento, con `whatsapp_business_messaging` y `whatsapp_business_management` |

SelIA usa la app y el número que antes atendía Traza Link (decidido el 26 de diciembre de 2026).
Desde que se conecta, **Traza Link deja de recibir esos mensajes**. El nombre que ve la gente en
WhatsApp se cambia en WhatsApp Manager → Números de teléfono → Perfil, y Meta lo revisa.

La base de datos (Upstash Redis) ya está conectada al proyecto en Vercel.

## Paso a paso, si prefieres

```bash
node herramientas/conectar.mjs                          # revisa las claves y muestra la cuenta y el número
node herramientas/conectar.mjs --vercel                 # sube las claves a Vercel
vercel redeploy selia-amazonia.vercel.app --target production --scope kevin-pinto-s-projects   # publica con las claves
node herramientas/conectar.mjs --activar --reemplazar   # Meta manda los mensajes a SelIA
```

Si avisa que el número no está activo, corre `--registrar` con un PIN de seis números que tú elijas.
La app debe estar **publicada** en el panel de Meta; si no, Meta no entrega los mensajes reales.

## Opcional

| Variable | Para qué |
|---|---|
| `COORDINADORA_TELEFONO` | Esa persona aprueba por WhatsApp qué piezas se ven en el Mercado (escribe *pendientes*). Sin ella, cada pieza sale en el Mercado apenas se publica. |
| `TRANSCRIPCION_CLAVE` | Clave de Groq (console.groq.com/keys). Con ella el agente entiende audios en castellano y mira las fotos para reconocer la pieza y proponer su nombre. Audios y fotos se envían a Groq. |
| `WHATSAPP_PLANTILLA_PEDIDO` | Avisar un pedido aunque la artesana lleve más de 24 horas sin escribir. La crea `conectar.mjs --plantilla`; Meta debe aprobarla y la cobra según su tarifa. |

Después de cambiar alguna: `conectar.mjs --vercel` y vuelve a publicar.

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
