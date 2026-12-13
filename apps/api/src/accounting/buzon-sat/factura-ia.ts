/**
 * Borrador de factura emitida armado por IA: todo editable; nada se timbra aquí.
 */
export type CampoIa<T> = { valor: T; fuente: string; confianza: 'alta' | 'media' | 'baja'; tocado?: boolean };

export type ConceptoBorrador = {
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitario: number;
  claveProdServ: string;
  claveUnidad: string;
  ivaTasa: number;
  atipico?: boolean;
  notaCantidad?: string;
  fuente: string;
};

export type BorradorFacturaIa = {
  cliente: {
    id: number | null;
    nombre: string;
    rfc: string | null;
    regimen: string | null;
    cp: string | null;
    altaPropuesta: boolean;
    fuente: string;
    confianza: 'alta' | 'media' | 'baja';
  };
  usoCfdi: CampoIa<string>;
  formaPago: CampoIa<string>;
  metodoPago: CampoIa<string>;
  conceptos: ConceptoBorrador[];
  notas: string | null;
};

const ATIPICO_RATIO = 20;

export function marcarCantidadesAtipicas(conceptos: ConceptoBorrador[]): ConceptoBorrador[] {
  if (conceptos.length < 2) return conceptos;
  const cantidades = conceptos.map((c) => c.cantidad).filter((n) => n > 0);
  const mediana = [...cantidades].sort((a, b) => a - b)[Math.floor(cantidades.length / 2)] || 1;
  return conceptos.map((c) => {
    if (c.cantidad >= mediana * ATIPICO_RATIO) {
      return {
        ...c,
        atipico: true,
        notaCantidad: `${c.descripcion} — ${c.cantidad.toLocaleString('es-MX')} piezas`,
        descripcion: c.notaCantidad || `${c.descripcion} — ${c.cantidad.toLocaleString('es-MX')} piezas`,
      };
    }
    return c;
  });
}

export function limpiarBorrador(raw: Partial<BorradorFacturaIa> | null | undefined): BorradorFacturaIa {
  const conceptos = marcarCantidadesAtipicas(
    (raw?.conceptos ?? []).map((c) => ({
      descripcion: String(c.descripcion ?? '').slice(0, 300),
      cantidad: Number(c.cantidad) || 1,
      unidad: String(c.unidad ?? 'Pieza').slice(0, 50),
      precioUnitario: Number(c.precioUnitario) || 0,
      claveProdServ: String(c.claveProdServ ?? '80101500').slice(0, 10),
      claveUnidad: String(c.claveUnidad ?? 'H87').slice(0, 5),
      // Tasa 0 es válida (exentos, tasa cero): antes `|| 16` la volvía 16.
      ivaTasa: c.ivaTasa != null && Number.isFinite(Number(c.ivaTasa)) ? Number(c.ivaTasa) : 16,
      fuente: String(c.fuente ?? 'ia'),
      atipico: Boolean(c.atipico),
      notaCantidad: c.notaCantidad,
    })),
  );
  return {
    cliente: {
      id: raw?.cliente?.id ?? null,
      nombre: String(raw?.cliente?.nombre ?? '').slice(0, 220),
      rfc: raw?.cliente?.rfc ?? null,
      regimen: raw?.cliente?.regimen ?? null,
      cp: raw?.cliente?.cp ?? null,
      altaPropuesta: Boolean(raw?.cliente?.altaPropuesta),
      fuente: String(raw?.cliente?.fuente ?? 'ia'),
      confianza: raw?.cliente?.confianza ?? 'media',
    },
    usoCfdi: raw?.usoCfdi ?? { valor: 'G03', fuente: 'ia', confianza: 'media' },
    formaPago: raw?.formaPago ?? { valor: '99', fuente: 'ia', confianza: 'media' },
    metodoPago: raw?.metodoPago ?? { valor: 'PUE', fuente: 'ia', confianza: 'media' },
    conceptos,
    notas: raw?.notas ?? null,
  };
}

// ── Lo que se le pide a la IA (auditoría IA-06, 13-12-2026) ─────────────
// Antes el esquema traía `additionalProperties: true` y objetos sin propiedades: la salida estructurada exige
// `additionalProperties: false` en cada objeto, así que la API lo rechazaba y la persona veía «La IA no respondió».

const campoIa = (valor: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: ['valor', 'fuente', 'confianza'],
  properties: { valor, fuente: { type: 'string' }, confianza: { type: 'string', enum: ['alta', 'media', 'baja'] } },
});

export const ESQUEMA_FACTURA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['cliente', 'usoCfdi', 'formaPago', 'metodoPago', 'conceptos', 'notas'],
  properties: {
    cliente: {
      type: 'object',
      additionalProperties: false,
      required: ['nombre', 'rfc', 'regimen', 'cp'],
      // Cadena vacía = no aparece en el texto (así no se gastan los campos que admiten null).
      properties: { nombre: { type: 'string' }, rfc: { type: 'string' }, regimen: { type: 'string' }, cp: { type: 'string' } },
    },
    usoCfdi: campoIa({ type: 'string' }),
    formaPago: campoIa({ type: 'string' }),
    metodoPago: campoIa({ type: 'string', enum: ['PUE', 'PPD'] }),
    conceptos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['descripcion', 'cantidad', 'unidad', 'precioUnitario', 'claveProdServ', 'claveUnidad', 'ivaTasa', 'fuente'],
        properties: {
          descripcion: { type: 'string' },
          cantidad: { type: 'number' },
          unidad: { type: 'string' },
          precioUnitario: { type: 'number' },
          claveProdServ: { type: 'string' },
          claveUnidad: { type: 'string' },
          ivaTasa: { type: 'number' },
          fuente: { type: 'string' },
        },
      },
    },
    notas: { type: 'string' },
  },
};

export const PROMPT_FACTURA = `Armas el borrador de una factura CFDI 4.0 mexicana. No timbres.
- cliente: nombre, rfc, regimen (clave de 3 dígitos) y cp tal como aparecen; cadena vacía si no aparecen. No inventes RFC.
- usoCfdi, formaPago y metodoPago: claves del SAT (G03, 03, PUE…) con la fuente (la frase de donde salió, o «omisión») y la confianza.
- conceptos: descripción, cantidad y precio unitario SEPARADOS, tal como vienen; precio sin IVA. Si hay muchas piezas
  (ej. 1000 tarjetas) la descripción dice «Tarjeta… — 1,000 piezas». claveProdServ y claveUnidad del SAT si las sabes con
  certeza; si no, cadena vacía. ivaTasa 16 salvo que diga otra cosa. fuente = la línea del texto.
- notas: lo que la contadora deba revisar, o cadena vacía.`;

const vacioANulo = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** La salida del esquema estricto al borrador (cadenas vacías → null y claves vacías → las de respaldo). */
export function borradorDeIa(raw: Record<string, any> | null | undefined): BorradorFacturaIa {
  const conceptos = Array.isArray(raw?.conceptos)
    ? raw!.conceptos.map((c: Record<string, unknown>) => ({
        ...c,
        claveProdServ: vacioANulo(c.claveProdServ) ?? undefined,
        claveUnidad: vacioANulo(c.claveUnidad) ?? undefined,
      }))
    : [];
  return limpiarBorrador({
    ...raw,
    cliente: raw?.cliente
      ? {
          ...raw.cliente,
          nombre: raw.cliente.nombre ?? '',
          rfc: vacioANulo(raw.cliente.rfc)?.toUpperCase() ?? null,
          regimen: vacioANulo(raw.cliente.regimen),
          cp: vacioANulo(raw.cliente.cp),
        }
      : undefined,
    conceptos,
    notas: vacioANulo(raw?.notas),
  } as Partial<BorradorFacturaIa>);
}

/**
 * Factura desde una cotización, sin IA: partidas, cantidades, precios y cliente ya están en la base. Lo que la IA no
 * sabría mejor (claves SAT, uso y forma de pago) queda con su respaldo y confianza baja para que la contadora lo revise.
 */
export function borradorDeCotizacion(cot: {
  id: number;
  clientName?: string | null;
  clientCompany?: string | null;
  salesClient?: { name: string; taxId: string | null } | null;
  items?: Array<{ name: string; qty: unknown; unitPrice: unknown }> | null;
}): BorradorFacturaIa {
  const fuente = `cotizacion #${cot.id}`;
  const b = limpiarBorrador({
    cliente: {
      id: null,
      nombre: cot.salesClient?.name ?? cot.clientCompany ?? cot.clientName ?? '',
      rfc: cot.salesClient?.taxId?.trim().toUpperCase() || null,
      regimen: null,
      cp: null,
      altaPropuesta: false,
      fuente,
      confianza: cot.salesClient ? 'alta' : 'media',
    },
    usoCfdi: { valor: 'G03', fuente: 'omisión', confianza: 'baja' },
    formaPago: { valor: '99', fuente: 'omisión', confianza: 'baja' },
    metodoPago: { valor: 'PUE', fuente: 'omisión', confianza: 'baja' },
    conceptos: (cot.items ?? []).map((it) => ({
      descripcion: it.name,
      cantidad: Number(it.qty) || 1,
      unidad: 'Pieza',
      precioUnitario: Number(it.unitPrice) || 0,
      claveProdServ: '80101500',
      claveUnidad: 'H87',
      ivaTasa: 16,
      fuente,
    })),
    notas: 'Armada desde la cotización: revisa claves SAT, uso del CFDI y forma de pago.',
  });
  return b;
}
