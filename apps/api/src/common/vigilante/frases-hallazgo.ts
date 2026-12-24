/**
 * Cómo se cuenta un hallazgo del vigilante. `debe` dice lo que tendría que ser cierto («Nadie es su propio jefe.»): leído
 * en una lista de problemas se entiende al revés. Aquí va lo que pasa de verdad, en singular y en plural.
 * Una regla nueva del catálogo trae su renglón (lo exige `frases-hallazgo.spec.ts`).
 */
export const FRASES_HALLAZGO: Record<string, readonly [una: string, varias: string]> = {
  R1: ['actividad abierta dura más de un día o no cabe en una jornada', 'actividades abiertas duran más de un día o no caben en una jornada'],
  R2: ['actividad finalizada con evidencia sin aprobar', 'actividades finalizadas con evidencia sin aprobar'],
  R3: ['actividad finalizada sin fecha de término', 'actividades finalizadas sin fecha de término'],
  R4: ['actividad no cumplida volvió a abrirse sin reprogramarse', 'actividades no cumplidas volvieron a abrirse sin reprogramarse'],
  R5: ['folio de actividad repetido', 'folios de actividad repetidos'],
  R6: ['actividad con responsable distinto a su líder', 'actividades con responsable distinto a su líder'],
  R7: ['actividad abierta a cargo de alguien dado de baja', 'actividades abiertas a cargo de alguien dado de baja'],
  R8: ['actividad abierta sin tiempo o sin fecha de entrega', 'actividades abiertas sin tiempo o sin fecha de entrega'],
  R10: ['checada guardada en otro día', 'checadas guardadas en otro día'],
  R11: ['jornada de días pasados sigue abierta', 'jornadas de días pasados siguen abiertas'],
  R12: ['jornada no coincide con sus checadas', 'jornadas no coinciden con sus checadas'],
  R13: ['salida anterior a su entrada', 'salidas anteriores a su entrada'],
  R14: ['serie salió dos veces sin regresar al almacén', 'series salieron dos veces sin regresar al almacén'],
  R15: ['serie recibida dos veces sin haber salido', 'series recibidas dos veces sin haber salido'],
  R16: ['serie salió de un almacén que no la tenía', 'series salieron de un almacén que no las tenía'],
  R17: ['existencia negativa o con más apartado de lo que hay', 'existencias negativas o con más apartado de lo que hay'],
  R18: ['producto con existencias duplicadas en un almacén', 'productos con existencias duplicadas en un almacén'],
  R19: ['partida de compra con más recibido que pedido', 'partidas de compra con más recibido que pedido'],
  R20: ['recepción de mercancía sin su póliza', 'recepciones de mercancía sin su póliza'],
  R21: ['cotización con un total que no cuadra', 'cotizaciones con un total que no cuadra'],
  R22: ['cotización cambió después de que el cliente la aprobó', 'cotizaciones cambiaron después de que el cliente las aprobó'],
  R23: ['cotización ganada sin proyecto o con más de uno', 'cotizaciones ganadas sin proyecto o con más de uno'],
  R24: ['cotización enviada ya pasó su vigencia', 'cotizaciones enviadas ya pasaron su vigencia'],
  R25: ['pago de nómina repetido en el mismo periodo', 'pagos de nómina repetidos en el mismo periodo'],
  R26a: ['pago de nómina pagado sin póliza', 'pagos de nómina pagados sin póliza'],
  R26b: ['viático pagado sin póliza', 'viáticos pagados sin póliza'],
  R26c: ['gasto pagado sin póliza', 'gastos pagados sin póliza'],
  R27a: ['póliza no cuadra', 'pólizas no cuadran'],
  R27b: ['póliza contabilizada en un mes ya cerrado', 'pólizas contabilizadas en un mes ya cerrado'],
  R27c: ['cuenta contable con saldo distinto a sus movimientos', 'cuentas contables con saldo distinto a sus movimientos'],
  R28a: ['factura con más pagado que su total', 'facturas con más pagado que su total'],
  R28b: ['factura con pagos que no suman lo pagado', 'facturas con pagos que no suman lo pagado'],
  R30: ['viático con un reparto que no suma lo autorizado', 'viáticos con un reparto que no suma lo autorizado'],
  R31a: ['ticket subido dos veces en el mismo viático', 'tickets subidos dos veces en el mismo viático'],
  R31b: ['viático con comprobado distinto a sus tickets', 'viáticos con comprobado distinto a sus tickets'],
  R32: ['vehículo con dos usos abiertos o dos personas a cargo', 'vehículos con dos usos abiertos o dos personas a cargo'],
  R33: ['uso de vehículo que termina antes de empezar', 'usos de vehículo que terminan antes de empezar'],
  R34: ['cliente repetido con el mismo nombre', 'clientes repetidos con el mismo nombre'],
  R35: ['cliente comercial sin su cliente de operación', 'clientes comerciales sin su cliente de operación'],
  R36: ['persona con acceso que no coincide con su estado en RH', 'personas con acceso que no coincide con su estado en RH'],
  R37: ['persona con un rol que no coincide con su puesto', 'personas con un rol que no coincide con su puesto'],
  R38: ['persona es su propio jefe', 'personas son su propio jefe'],
  R39: ['persona dada de baja con la sesión abierta', 'personas dadas de baja con la sesión abierta'],
};

/** «12 cotizaciones con un total que no cuadra», «Más de 50 …». Sin renglón propio cae a lo que debe cumplirse. */
export function fraseDeHallazgo(id: string, cuantos: number, hayMas: boolean, debe: string): string {
  const frase = FRASES_HALLAZGO[id];
  if (!frase) return debe.replace(/\.$/, '');
  if (cuantos === 1 && !hayMas) return `1 ${frase[0]}`;
  return `${hayMas ? 'Más de ' : ''}${cuantos} ${frase[1]}`;
}
