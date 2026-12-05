/**
 * «Dinero» (FIN-11): una sola cuenta de cuánto hay, cuánto entra y cuánto sale, para que Hoy, el
 * tablero ejecutivo, el resumen de las 8:00 y el celular digan lo mismo. Puro, sin Nest ni Prisma.
 *
 * - Caja: saldo de las cuentas de banco (el que lleva la plataforma; el estado de cuenta subido
 *   enseña la diferencia contra el banco).
 * - Por cobrar: facturas emitidas abiertas (total − cobrado).
 * - Por pagar: facturas de proveedor abiertas, nómina en borrador, gastos aprobados sin pagar y
 *   viáticos aprobados sin pagar.
 * - Flujo a 13 semanas: lo que vence cada semana (por cobrar entra, por pagar sale) desde el lunes
 *   de esta semana; lo vencido entra en la primera.
 */

export type FacturaAbierta = { tipo: 'COBRAR' | 'PAGAR'; pendiente: number; vence: string };
export type EntradaDinero = {
  hoy: string; // AAAA-MM-DD de México
  cuentas: Array<{ id: number; nombre: string; saldo: number; moneda: string }>;
  facturas: FacturaAbierta[];
  nominaBorrador: number;
  gastosAprobados: number;
  viaticosAprobados: number;
};

export type SemanaFlujo = { desde: string; hasta: string; entra: number; sale: number; neto: number; acumulado: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

function lunesDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const dow = d.getUTCDay(); // 0 domingo
  d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function masDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function armarDinero(e: EntradaDinero) {
  const cajaMxn = r2(e.cuentas.filter((c) => (c.moneda || 'MXN') === 'MXN').reduce((a, c) => a + c.saldo, 0));
  const porCobrar = r2(e.facturas.filter((f) => f.tipo === 'COBRAR').reduce((a, f) => a + f.pendiente, 0));
  const cxp = r2(e.facturas.filter((f) => f.tipo === 'PAGAR').reduce((a, f) => a + f.pendiente, 0));
  const porPagar = {
    proveedores: cxp,
    nomina: r2(e.nominaBorrador),
    gastos: r2(e.gastosAprobados),
    viaticos: r2(e.viaticosAprobados),
    total: r2(cxp + e.nominaBorrador + e.gastosAprobados + e.viaticosAprobados),
  };

  const inicio = lunesDe(e.hoy);
  const semanas: SemanaFlujo[] = [];
  let acumulado = cajaMxn;
  for (let i = 0; i < 13; i += 1) {
    const desde = masDias(inicio, i * 7);
    const hasta = masDias(desde, 6);
    const dentro = (f: FacturaAbierta) => (i === 0 ? f.vence <= hasta : f.vence >= desde && f.vence <= hasta);
    let entra = r2(e.facturas.filter((f) => f.tipo === 'COBRAR' && dentro(f)).reduce((a, f) => a + f.pendiente, 0));
    let sale = r2(e.facturas.filter((f) => f.tipo === 'PAGAR' && dentro(f)).reduce((a, f) => a + f.pendiente, 0));
    // Lo comprometido sin fecha (nómina en borrador, gastos y viáticos aprobados) sale esta semana.
    if (i === 0) sale = r2(sale + porPagar.nomina + porPagar.gastos + porPagar.viaticos);
    entra = r2(entra);
    const neto = r2(entra - sale);
    acumulado = r2(acumulado + neto);
    semanas.push({ desde, hasta, entra, sale, neto, acumulado });
  }
  const semanaEnRojo = semanas.find((s) => s.acumulado < 0) ?? null;

  return {
    hoy: e.hoy,
    caja: { total: cajaMxn, cuentas: e.cuentas },
    porCobrar,
    porPagar,
    capitalDeTrabajo: r2(cajaMxn + porCobrar - porPagar.total),
    flujo13: semanas,
    alerta: semanaEnRojo ? `La caja no alcanza la semana del ${semanaEnRojo.desde}` : null,
  };
}
