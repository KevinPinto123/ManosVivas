/* Configuración del servidor. Todo llega por variables de entorno: aquí no hay claves. */
const v = (n) => (process.env[n] || '').trim();
const digitos = (t) => t.replace(/\D/g, '');

export function config() {
  return {
    token: v('WHATSAPP_TOKEN'),
    telefonoId: v('WHATSAPP_PHONE_NUMBER_ID'),
    secreto: v('META_APP_SECRET'),
    verificacion: v('WHATSAPP_VERIFY_TOKEN'),
    numero: digitos(v('WHATSAPP_NUMERO')),
    graph: (v('GRAPH_URL') || 'https://graph.facebook.com/' + (v('GRAPH_VERSION') || 'v26.0')).replace(/\/$/, ''),
    plantilla: v('WHATSAPP_PLANTILLA_PEDIDO'),
    coordinadora: digitos(v('COORDINADORA_TELEFONO')),
    // A dónde llegan los pedidos del Mercado: un WhatsApp del equipo mientras el bot no esté conectado.
    pedidos: digitos(v('PEDIDOS_WHATSAPP')),
    redisUrl: v('KV_REST_API_URL') || v('UPSTASH_REDIS_REST_URL'),
    redisToken: v('KV_REST_API_TOKEN') || v('UPSTASH_REDIS_REST_TOKEN'),
    vozUrl: (v('TRANSCRIPCION_URL') || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
    vozClave: v('TRANSCRIPCION_CLAVE'),
    vozModelo: v('TRANSCRIPCION_MODELO') || 'whisper-large-v3-turbo',
    // Con la misma clave de Groq el agente también mira las fotos de las piezas.
    vistaModelo: v('VISION_MODELO') || 'meta-llama/llama-4-scout-17b-16e-instruct',
    url: (v('URL_PUBLICA') || 'https://selia-amazonia.vercel.app').replace(/\/$/, '') + '/',
  };
}

const NECESARIAS = {
  WHATSAPP_TOKEN: 'token', WHATSAPP_PHONE_NUMBER_ID: 'telefonoId', META_APP_SECRET: 'secreto',
  WHATSAPP_VERIFY_TOKEN: 'verificacion', WHATSAPP_NUMERO: 'numero',
};

/** Nombres de las variables que faltan; nunca sus valores. */
export function faltantes(c = config()) {
  const f = Object.keys(NECESARIAS).filter((n) => !c[NECESARIAS[n]]);
  if (!(c.redisUrl && c.redisToken) && process.env.SENIA_LOCAL !== '1') f.push('KV_REST_API_URL y KV_REST_API_TOKEN');
  return f;
}
