import { comprobar, recibir } from '../servidor/webhook.mjs';

export const GET = (peticion) => comprobar(peticion.url);
export const POST = recibir;
