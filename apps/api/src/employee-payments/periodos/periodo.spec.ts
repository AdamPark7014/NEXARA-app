import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { filaControl, minutosDeSueldo, diasDeLaSemana, type EntradaDia, type EntradaFila } from '../control-nomina';
import { dentroDeJornada } from '../control-nomina.service';
import { cuentaDePeriodo, diaEnMinusculas, partirEnSemanas, validarPeriodo } from './periodo-reglas';
import { PagosPeriodoService } from './pagos-periodo.service';

const LUNES = '2026-11-16';
const HOY = '2026-12-20';

const dia = (fecha: string, extra: Partial<EntradaDia> = {}): EntradaDia => {
  const laborable = ![0, 6].includes(new Date(`${fecha}T00:00:00Z`).getUTCDay());
  return {
    fecha,
    laborable,
    pasado: true,
    checadas: laborable ? [{ tipo: 'CHECK_IN', sitioNombre: 'Oficina', fueraDeSitio: false }] : [],
    oficina: 'Oficina',
    guardia: false,
    justificada: false,
    permiso: null,
    actividadForanea: false,
    hospedaje: false,
    entrada: laborable ? `${fecha}T16:00:00.000Z` : null,
    salida: laborable ? new Date(Date.parse(`${fecha}T16:00:00.000Z`) + 8 * 3_600_000).toISOString() : null,
    minutosLaborados: laborable ? 480 : 0,
    ...extra,
  } as EntradaDia;
};
const falta: Partial<EntradaDia> = { checadas: [], entrada: null, salida: null, minutosLaborados: 0 };

/** Fila de Efraín: $2,800 a la semana ($400 por día), de 10 a 18, lunes a viernes. */
const fila = (desde: string, hasta: string, cambios: Record<string, Partial<EntradaDia>> = {}, extra: Partial<EntradaFila> = {}) => ({
  ...filaControl({
    userId: 5,
    nombre: 'Efraín Quiroz',
    puesto: 'Instalador',
    area: 'INGENIERIAS',
    semana: { inicio: desde, fin: hasta },
    hoy: HOY,
    adelantar: true,
    horario: { etiqueta: '10:00 a 18:00', entrada: '10:00', salida: '18:00', jornadaOrdinariaMin: 480, dias: [1, 2, 3, 4, 5], personalizado: false },
    sueldoSemanal: 2800,
    dias: diasDeLaSemana(partirEnSemanas(desde, hasta)[0].lunes)
      .map((d) => d.fecha)
      .filter((f) => f >= desde && f <= hasta)
      .map((f) => dia(f, cambios[f])),
    viaticos: [],
    extrasMinutosAprobados: 0,
    extrasMinutosPendientes: 0,
    extrasDiasPendientes: 0,
    descuentos: [],
    ...extra,
  } as EntradaFila),
  pago: null,
});

describe('minutos que cuentan para el sueldo', () => {
  it('la extra aprobada no se paga dos veces', () => {
    expect(minutosDeSueldo({ fecha: LUNES, lugar: null, minutos: 600, extra: 120 }, 480)).toBe(480);
  });
  it('un permiso con goce completa la jornada, sin pasarse', () => {
    expect(minutosDeSueldo({ fecha: LUNES, lugar: null, minutos: 300, permiso: 120 }, 480)).toBe(420);
    expect(minutosDeSueldo({ fecha: LUNES, lugar: null, minutos: 450, permiso: 120 }, 480)).toBe(480);
  });
  it('citado a las 12 se le esperan 6 h; citado a las 6, las mismas 8', () => {
    expect(dentroDeJornada('12:00', '18:00')).toBe(360);
    expect(dentroDeJornada('06:00', '18:00')).toBe(480);
    expect(dentroDeJornada('20:00', '06:00')).toBe(0);
    expect(minutosDeSueldo({ fecha: LUNES, lugar: null, minutos: 500, esperado: 360 }, 480)).toBe(360);
  });
  it('un permiso sin goce de todo el día se sugiere descontar; con goce no', () => {
    const conGoce = fila(LUNES, '2026-11-22', { '2026-11-18': { ...falta, permiso: 'Permiso' } });
    const sinGoce = fila(LUNES, '2026-11-22', { '2026-11-18': { ...falta, permiso: 'Permiso', sinGoce: true } });
    expect(conGoce.total).toBe(2800);
    expect(conGoce.descuentosSugeridos).toEqual([]);
    expect(sinGoce.descuentosSugeridos).toEqual([{ fecha: '2026-11-18', concepto: 'Permiso sin goce · MIÉRCOLES 18/11', monto: 400 }]);
  });
});

describe('periodo libre', () => {
  it('se parte de lunes a domingo', () => {
    expect(partirEnSemanas('2026-12-01', '2026-12-15')).toEqual([
      { lunes: '2026-11-30', desde: '2026-12-01', hasta: '2026-12-06', completa: false },
      { lunes: '2026-12-07', desde: '2026-12-07', hasta: '2026-12-13', completa: true },
      { lunes: '2026-12-14', desde: '2026-12-14', hasta: '2026-12-15', completa: false },
    ]);
  });
  it('rechaza rangos al revés, larguísimos o muy adelante', () => {
    expect(validarPeriodo('2026-12-15', '2026-12-01', HOY)).toMatch(/antes/);
    expect(validarPeriodo('2026-01-01', '2026-12-01', HOY)).toMatch(/92/);
    expect(validarPeriodo('2026-12-01', '2027-02-15', HOY)).toMatch(/adelante/);
    expect(validarPeriodo('2026-12-01', '2026-12-15', HOY)).toBeNull();
  });
  it('dos medias semanas suman lo mismo que la semana', () => {
    const a = fila(LUNES, '2026-11-18');
    const b = fila('2026-11-19', '2026-11-22');
    expect((a.total ?? 0) + (b.total ?? 0)).toBeCloseTo(fila(LUNES, '2026-11-22').total ?? 0, 2);
  });
  it('los días por adelantado se pagan completos aunque antes haya faltado tiempo', () => {
    // Hoy es miércoles: lunes trabajó la mitad, martes completo; el resto va por adelantado.
    const f = fila(LUNES, '2026-11-22', { [LUNES]: { minutosLaborados: 240, salida: `${LUNES}T20:00:00.000Z` } }, { hoy: '2026-11-18' });
    expect(f.sueldoPeriodo).toBe(400 * (2 * 0.75 + 5));
  });
  it('los renglones suman el total y solo descuenta lo que dirección eligió', () => {
    const filas = [fila(LUNES, '2026-11-22', { '2026-11-17': falta }), fila('2026-11-23', '2026-11-29')] as any;
    const base = { desde: LUNES, hasta: '2026-11-29', hoy: HOY, filas, ajustes: [{ monto: -50, motivo: 'Uniforme' }] };
    const sin = cuentaDePeriodo(base);
    const con = cuentaDePeriodo({ ...base, descontar: ['2026-11-17'] });
    expect(sin.total).toBe(5550);
    expect(con.total).toBe(5150);
    expect(con.renglones.reduce((s, r) => s + r.importe, 0)).toBeCloseTo(con.total, 2);
    expect(con.asistencia).toMatchObject({ diasEsperados: 10, diasTrabajados: 9, faltasInjustificadas: 1 });
  });
});

const CEO = { id: 1, email: 'gerencia@nexara.com.mx' };
const ACTOR = { id: 1 };
const columna = (f: string) => new Date(`${f}T00:00:00.000Z`);

function armar(op: { periodos?: any[]; registros?: any[]; lista?: any[]; markPagado?: any; recibo?: any } = {}) {
  const prisma: any = {
    nominaPagoPeriodo: {
      findMany: jest.fn(async () => op.periodos ?? []),
      findFirst: jest.fn(async () => ({ id: 7, anuladoAt: null, employeePayment: { id: 50, status: 'Pagado', deletedAt: null } })),
      create: jest.fn(async () => ({ id: 7 })),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    nominaPagoRegistro: { findMany: jest.fn(async () => op.registros ?? []) },
    nominaPagoAjuste: { findMany: jest.fn(async () => []) },
    nominaRecibo: { updateMany: jest.fn(async () => ({ count: 1 })) },
    employeePayment: { findMany: jest.fn(async () => op.lista ?? []), updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({ id: 50 })) },
    $executeRaw: jest.fn(async () => 1),
  };
  prisma.$transaction = jest.fn(async (fn: any) => fn(prisma));
  const control: any = { filasDePeriodo: jest.fn(async () => new Map([[5, [fila(LUNES, '2026-11-22', { '2026-11-17': falta })]]])) };
  const semanal: any = { guardarComprobante: jest.fn(async () => 'x.pdf'), borrarComprobante: jest.fn(async () => undefined) };
  const lista: any = { markPagado: op.markPagado ?? jest.fn(async () => ({})), update: jest.fn(async () => ({})) };
  const recibos: any = { emitirDePeriodo: op.recibo ?? jest.fn(async () => ({ id: 90 })) };
  return { s: new PagosPeriodoService(prisma, control, semanal, lista, recibos), prisma, semanal, lista, recibos };
}
const pago = { userId: 5, desde: LUNES, hasta: '2026-11-22', forma: 'efectivo', total: 2800 };
const PDF = { buffer: Buffer.from('%PDF-1.4 comprobante') };

describe('pagar un periodo', () => {
  it('solo dirección', async () => {
    const { s } = armar();
    await expect(s.pagar({ id: 2, email: 'rh@ejemplo.test', roleKey: 'rh' }, ACTOR, 1, pago)).rejects.toThrow(ForbiddenException);
    await expect(s.equipo({ id: 2, email: 'rh@ejemplo.test' }, 1, LUNES, '2026-11-22')).rejects.toThrow(ForbiddenException);
  });
  it('efectivo sin comprobante; transferencia y depósito con él', async () => {
    const { s } = armar();
    await expect(s.pagar(CEO, ACTOR, 1, { ...pago, forma: 'transferencia' })).rejects.toThrow(BadRequestException);
    await expect(s.pagar(CEO, ACTOR, 1, { ...pago, forma: 'deposito' }, PDF)).resolves.toMatchObject({ ok: true, reciboId: 90 });
    await expect(s.pagar(CEO, ACTOR, 1, pago)).resolves.toMatchObject({ ok: true, pagoId: 50, aviso: null });
  });
  it('si el total ya no es el que vio, no paga', async () => {
    const { s, prisma } = armar();
    await expect(s.pagar(CEO, ACTOR, 1, { ...pago, descontar: ['2026-11-17'] })).rejects.toThrow(/ahora son \$2400\.00/);
    expect(prisma.employeePayment.create).not.toHaveBeenCalled();
    await expect(s.pagar(CEO, ACTOR, 1, { ...pago, descontar: ['2026-11-17'], total: 2400 })).resolves.toMatchObject({ ok: true });
  });
  it.each([
    ['otro periodo', { periodos: [{ id: 3, userId: 5, desde: columna('2026-11-20'), hasta: columna('2026-11-30'), employeePaymentId: 9 }] }],
    ['la semana', { registros: [{ userId: 5, semana: { id: 1, inicio: columna(LUNES), fin: columna('2026-11-22') } }] }],
    ['la lista', { lista: [{ id: 8, userId: 5, periodFrom: columna(LUNES), periodTo: columna('2026-11-22') }] }],
  ])('no paga un día ya pagado en %s, y tira el comprobante', async (_n, op) => {
    const { s, prisma, semanal } = armar(op as any);
    await expect(s.pagar(CEO, ACTOR, 1, { ...pago, forma: 'transferencia' }, PDF)).rejects.toThrow(ConflictException);
    expect(prisma.employeePayment.create).not.toHaveBeenCalled();
    expect(semanal.borrarComprobante).toHaveBeenCalled();
  });
  it('si la póliza o el recibo fallan, el pago queda y se avisa', async () => {
    const falla = jest.fn(async () => Promise.reject(new Error('x')));
    const { s } = armar({ markPagado: falla, recibo: falla });
    const r = await s.pagar(CEO, ACTOR, 1, pago);
    expect(r).toMatchObject({ ok: true, reciboId: null });
    expect(r.aviso).toMatch(/póliza.*recibo no salió/);
  });
  it('anular revierte la lista, el pago y el recibo', async () => {
    const { s, prisma, lista } = armar();
    await expect(s.anular(CEO, ACTOR, 1, 7, 'no')).rejects.toThrow(BadRequestException);
    await s.anular(CEO, ACTOR, 1, 7, 'Monto equivocado');
    expect(lista.update).toHaveBeenCalledWith(50, { status: 'Anulado' }, undefined, 1, 1);
    expect(prisma.nominaPagoPeriodo.updateMany).toHaveBeenCalled();
    expect(prisma.nominaRecibo.updateMany).toHaveBeenCalled();
  });
});

it('el día del descuento no se lee en mayúsculas', () => {
  expect(diaEnMinusculas('Falta injustificada · MIÉRCOLES 18/11')).toBe('Falta injustificada · miércoles 18/11');
  expect(diaEnMinusculas('Préstamo IMSS')).toBe('Préstamo IMSS');
});
