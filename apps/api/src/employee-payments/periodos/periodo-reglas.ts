/** Pago de nómina de cuándo a cuándo: reglas puras (Adam, 24-12-2026). */
import { domingoDe, fechaValida, lunesDe, sumarAsistencia, type AsistenciaNomina } from '../control-nomina.js';
import { diasDelRango, sumaDias } from '../../me/kpis-equipo.js';
import type { FilaRespuesta } from '../control-nomina.service.js';
import { roundMoney } from '../prenomina-amount.js';

export const MAX_DIAS_PERIODO = 92;
export const FORMAS_PAGO_PERIODO = ['transferencia', 'deposito', 'efectivo'] as const;
export type FormaPagoPeriodo = (typeof FORMAS_PAGO_PERIODO)[number];

export type ParteDePeriodo = { lunes: string; desde: string; hasta: string; completa: boolean };
export type Renglon = { concepto: string; detalle: string | null; importe: number };

export function validarPeriodo(desde: unknown, hasta: unknown, hoy: string): string | null {
  if (!fechaValida(desde) || !fechaValida(hasta)) return 'Elige desde qué día y hasta qué día';
  if (String(desde) > String(hasta)) return 'El primer día va antes que el último';
  if (diasDelRango(String(desde), String(hasta)).length > MAX_DIAS_PERIODO) return `El periodo puede ser de hasta ${MAX_DIAS_PERIODO} días`;
  if (String(hasta) > sumaDias(hoy, 31)) return 'El periodo termina demasiado adelante';
  return null;
}

/** El rango en trozos de lunes a domingo: los descuentos, la extra al triple y el cierre viven por semana. */
export function partirEnSemanas(desde: string, hasta: string): ParteDePeriodo[] {
  const out: ParteDePeriodo[] = [];
  for (let lunes = lunesDe(desde); lunes <= hasta; lunes = sumaDias(lunes, 7)) {
    const d = lunes < desde ? desde : lunes;
    const domingo = domingoDe(lunes);
    const h = domingo > hasta ? hasta : domingo;
    out.push({ lunes, desde: d, hasta: h, completa: d === lunes && h === domingo });
  }
  return out;
}

export const horasTexto = (min: number) => (min > 0 && min < 60 ? `${Math.round(min)} min` : min % 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.floor(min / 60)} h`);
const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;

export type CuentaDePeriodo = {
  renglones: Renglon[];
  total: number;
  asistencia: AsistenciaNomina | null;
  sugeridos: Array<{ fecha: string; concepto: string; monto: number }>;
};

/** «Falta injustificada · LUNES 28/09» viene en mayúsculas del Excel semanal; aquí y en el recibo se lee «lunes 28/09». */
export function diaEnMinusculas(concepto: string): string {
  return concepto.replace(/· (LUNES|MARTES|MIÉRCOLES|JUEVES|VIERNES|SÁBADO|DOMINGO)(?= )/, (t) => t.toLowerCase());
}

/**
 * Suma las semanas del periodo en renglones que cuadran al centavo con el total. `descontar`: las fechas de los descuentos
 * sugeridos (faltas, permisos sin goce) que dirección aceptó al pagar.
 */
export function cuentaDePeriodo(e: {
  desde: string;
  hasta: string;
  hoy: string;
  filas: ReadonlyArray<FilaRespuesta>;
  ajustes: ReadonlyArray<{ monto: number; motivo: string }>;
  descontar?: readonly string[];
}): CuentaDePeriodo {
  const suma = (f: (x: FilaRespuesta) => number | null) => roundMoney(e.filas.reduce((s, x) => s + (f(x) ?? 0), 0));
  const asistencia = sumarAsistencia(e.filas.map((f) => f.asistencia));
  const sugeridos = e.filas.flatMap((f) => f.descuentosSugeridos.map((s) => ({ ...s, concepto: diaEnMinusculas(s.concepto) })));
  const elegidos = new Set(e.descontar ?? []);
  const adelantados = diasDelRango(e.desde, e.hasta).filter((f) => f >= e.hoy).length;
  // La asistencia sí cuenta el día de hoy y el pago lo da completo: sin decirlo, «3 de 3 días» y «5 por adelantado» no sumaban 7.
  const conHoy = e.desde <= e.hoy && e.hoy <= e.hasta;
  const renglones: Renglon[] = [
    {
      concepto: 'Sueldo del periodo',
      detalle: [
        // «7 días · … · 5 días por adelantado» parecían doce: los adelantados son parte de los siete.
        [dias(diasDelRango(e.desde, e.hasta).length), adelantados ? `${adelantados} por adelantado${conHoy ? ' contando hoy' : ''}` : null].filter(Boolean).join(', '),
        asistencia && asistencia.minutosEsperados > 0 ? `${horasTexto(asistencia.minutosTrabajados)} de ${horasTexto(asistencia.minutosEsperados)} esperadas${conHoy ? ' hasta ayer' : ''}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      importe: suma((f) => f.sueldoPeriodo),
    },
  ];
  const extra = suma((f) => f.extrasMonto);
  if (extra) {
    const min = e.filas.reduce((s, f) => s + f.extrasMinutosAprobados, 0);
    renglones.push({ concepto: 'Horas extra autorizadas', detalle: `${horasTexto(min)}. Las primeras 9 h de cada semana al doble, las demás al triple`, importe: extra });
  }
  const festivos = suma((f) => f.festivosMonto);
  if (festivos) renglones.push({ concepto: 'Festivo trabajado', detalle: e.filas.flatMap((f) => f.festivosTrabajados.map((x) => x.nombre)).join(', ') || null, importe: festivos });
  const viaticos = suma((f) => f.viaticos);
  if (viaticos) {
    const n = e.filas.reduce((s, f) => s + (f.viaticosDetalle?.length ?? 0), 0);
    renglones.push({ concepto: 'Viáticos', detalle: `${n} ${n === 1 ? 'comprobante' : 'comprobantes'} del periodo`, importe: viaticos });
  }
  for (const d of e.filas.flatMap((f) => f.descuentos)) {
    if (d.aceptado) renglones.push({ concepto: diaEnMinusculas(d.concepto), detalle: 'Descuento', importe: -Math.abs(roundMoney(d.monto)) });
  }
  for (const s of sugeridos) if (elegidos.has(s.fecha)) renglones.push({ concepto: s.concepto, detalle: 'Un día de sueldo', importe: -Math.abs(roundMoney(s.monto)) });
  for (const a of e.ajustes) renglones.push({ concepto: a.monto >= 0 ? 'Ajuste a favor' : 'Ajuste', detalle: a.motivo, importe: roundMoney(a.monto) });
  return { renglones, total: roundMoney(renglones.reduce((s, r) => s + r.importe, 0)), asistencia, sugeridos };
}
