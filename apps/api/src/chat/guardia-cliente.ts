/**
 * Guardia de envío al cliente (16-12-2026). Antes de que el personal mande algo a un carril que ve el cliente
 * («Cliente directo» o el hilo de una sucursal), el texto pasa por estas reglas. Si alguna salta, la API no lo envía
 * hasta que quien escribe confirme («Enviar así») o lo corrija. Reglas fijas, sin IA: rápidas, sin costo y con el mismo
 * resultado siempre. Adam (16-12 06:56 UTC): lo que es interno no le llega al cliente.
 *
 * No busca ser perfecto: es un segundo par de ojos contra el error más caro (mandarle al cliente un precio de compra,
 * un margen o una contraseña por chat). Las contraseñas del cliente viven en su caja fuerte.
 */

export type MotivoGuardia = { clave: 'dinero' | 'margen' | 'contrasena' | 'interno'; texto: string; fragmento: string };

const REGLAS: Array<{ clave: MotivoGuardia['clave']; texto: string; re: RegExp }> = [
  {
    clave: 'margen',
    texto: 'Habla de margen, utilidad o costo interno.',
    re: /\b(m[aá]rgen(es)?|utilidad|ganancia|costo (interno|nuestro|real)|precio de (compra|proveedor|lista)|nos cuesta|nos sale en)\b/i,
  },
  {
    clave: 'dinero',
    texto: 'Lleva un monto. Los precios al cliente van en la cotización, no en el chat.',
    re: /(\$\s?\d[\d,.]*|\b\d[\d,.]*\s?(mxn|pesos|usd|d[oó]lares|dlls)\b)/i,
  },
  {
    clave: 'contrasena',
    texto: 'Parece una contraseña. Las contraseñas del cliente van en su caja fuerte.',
    re: /(\b(contrase[ñn]a|password|passwd|pwd|pass|clave de acceso|pin)\b\s*(es|:|=)\s*\S+|\b[\w.-]+:[^\s@:]{4,}@[\w.-]+)/i,
  },
  {
    clave: 'interno',
    texto: 'Parece una nota interna.',
    re: /\b(nota interna|no le (digas|digan|comentes)|entre nosotros|solo para nosotros|sólo para nosotros|no se lo (digas|digan)|confidencial)\b/i,
  },
];

/** Lo que el guardia encontró en el texto; vacío si puede salir tal cual. */
export function revisarParaCliente(texto: string): MotivoGuardia[] {
  const t = String(texto ?? '');
  const motivos: MotivoGuardia[] = [];
  for (const r of REGLAS) {
    const m = t.match(r.re);
    if (m) motivos.push({ clave: r.clave, texto: r.texto, fragmento: m[0].trim().replace(/[.,;:]+$/, '').slice(0, 60) });
  }
  return motivos;
}
