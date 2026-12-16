import {
  claseDeActividad,
  conversion,
  cotizacionesDelProyecto,
  asistenciasDelProyecto,
  conEntradaYSalida,
  facturasDelProyecto,
  genteDelProyecto,
  puedeVerFacturas,
  resumenFacturas,
} from './proyecto-expediente';

const cot = (id: number, status: string) => ({
  id, status, folioEnviado: null, projectName: `P${id}`, subtotal: '100.00', total: '116.00', currency: 'MXN',
  createdAt: new Date(0), updatedAt: new Date(0), createdById: 7,
});

describe('expediente del proyecto', () => {
  it('marca la cotización que originó el proyecto y las que trabaja una actividad', () => {
    const out = cotizacionesDelProyecto([cot(1, 'APPROVED'), cot(2, 'DRAFT'), cot(3, 'REJECTED')], 1, new Set([2]), new Map([[7, 'Daniela']]));
    expect(out.map((c) => [c.id, c.origen, c.ligada])).toEqual([[1, true, true], [2, false, true], [3, false, false]]);
    expect(out[0]).toMatchObject({ folio: 'COT-1', total: 116, hechaPor: 'Daniela', aprobada: true });
  });

  it('una cotización mandada a este proyecto es suya; la mandada a otro lado no se ofrece', () => {
    const out = cotizacionesDelProyecto(
      [{ ...cot(4, 'DRAFT'), proyectoId: 9, destino: 'PROYECTO' }, { ...cot(5, 'DRAFT'), proyectoId: 2, destino: 'PROYECTO' }, { ...cot(6, 'DRAFT'), destino: 'OPERATIVO' }],
      null, new Set(), new Map(), 9,
    );
    expect(out.map((c) => [c.id, c.ligada, c.enOtroLado])).toEqual([[4, true, false], [5, false, true], [6, false, true]]);
  });

  it('la conversión solo cuenta las cotizaciones con respuesta', () => {
    expect(conversion([cot(1, 'APPROVED'), cot(2, 'DRAFT'), cot(3, 'REJECTED'), cot(4, 'EXPIRED')])).toEqual({
      total: 4, aprobadas: 1, rechazadas: 2, abiertas: 1, porcentaje: 33,
    });
    expect(conversion([cot(1, 'DRAFT')]).porcentaje).toBeNull();
  });

  it('cotizar es administrativa; lo demás es campo', () => {
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: null })).toBe('campo');
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: 5 })).toBe('administrativa');
    expect(claseDeActividad({ coreKind: 'comercial', cotizacionId: null })).toBe('administrativa');
  });

  it('armar un plano también es administrativa (3.16, 8.6)', () => {
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: null, cctvDisenoId: 12 })).toBe('administrativa');
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: null, cctvDisenoId: null })).toBe('campo');
  });

  it('suma gente y horas sin contar dos veces a quien es responsable y asignado', () => {
    const gente = genteDelProyecto(
      [
        { id: 1, titulo: 'a', estatus: 'En Proceso', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 120,
          assignees: [{ userId: 1, horasPlan: '4', horasReales: '5' }, { userId: 2, horasPlan: '4', horasReales: null }] },
        { id: 2, titulo: 'b', estatus: 'Finalizada', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 90, assignees: [] },
      ],
      new Map([[1, 'Luis'], [2, 'Iván']]),
    );
    expect(gente).toEqual([
      { userId: 1, nombre: 'Luis', actividades: 2, abiertas: 1, horasPlan: 5.5, horasReales: 5 },
      { userId: 2, nombre: 'Iván', actividades: 1, abiertas: 1, horasPlan: 4, horasReales: 0 },
    ]);
  });
});

/** «Factura de un proyecto se liga al proyecto» (Adam, lista del 14-12-2026, punto 3.15). */
describe('facturas del proyecto', () => {
  const fac = (id: number, over: Record<string, unknown> = {}) => ({
    id, invoiceNumber: `FAC-${id}`, status: 'SENT', issueDate: new Date('2026-12-01T00:00:00Z'),
    totalAmount: '1160.00', paidAmount: '0', currency: 'MXN', esAnticipo: false, cfdiUuid: null,
    proyectoId: null, cotizacionId: null, activityId: null, ...over,
  });
  const liga = { proyectoId: 9, cotizacionIds: new Set([3]), actividadIds: new Set([4]) };

  it('dice por qué cada factura es del proyecto: directa, por su cotización o por su actividad', () => {
    const filas = facturasDelProyecto(
      [fac(1, { proyectoId: 9 }), fac(2, { cotizacionId: 3 }), fac(3, { activityId: 4 }), fac(4, { proyectoId: 9, cotizacionId: 3 })],
      liga,
    );
    expect(filas.map((f) => [f.id, f.liga])).toEqual([[1, 'directa'], [2, 'cotizacion'], [3, 'actividad'], [4, 'directa']]);
  });

  it('cada renglón trae folio, total, pagado y lo que falta por cobrar', () => {
    const [f] = facturasDelProyecto([fac(1, { proyectoId: 9, status: 'PARTIALLY_PAID', paidAmount: '500', esAnticipo: true, cfdiUuid: 'ABC' })], liga);
    expect(f).toMatchObject({ folio: 'FAC-1', status: 'PARTIALLY_PAID', total: 1160, pagado: 500, saldo: 660, currency: 'MXN', esAnticipo: true, timbrada: true });
  });

  it('el resumen cuenta lo emitido: ni borradores ni canceladas ni acreditadas', () => {
    const filas = facturasDelProyecto(
      [
        fac(1, { proyectoId: 9, status: 'PAID', paidAmount: '1160' }),
        fac(2, { proyectoId: 9, status: 'PARTIALLY_PAID', paidAmount: '160' }),
        fac(3, { proyectoId: 9, status: 'DRAFT' }),
        fac(4, { proyectoId: 9, status: 'CANCELLED' }),
        fac(5, { proyectoId: 9, status: 'CREDITED' }),
      ],
      liga,
    );
    expect(resumenFacturas(filas)).toEqual({ emitidas: 2, facturado: 2320, cobrado: 1320, porCobrar: 1000 });
  });

  it('una factura cancelada no deja saldo por cobrar', () => {
    const [f] = facturasDelProyecto([fac(1, { proyectoId: 9, status: 'CANCELLED' })], liga);
    expect(f.saldo).toBe(0);
  });

  it('solo las ve quien ya puede ver facturas en Contabilidad', () => {
    expect(puedeVerFacturas({ isSuperAdmin: true })).toBe(true);
    expect(puedeVerFacturas({ permissions: ['invoicing.view'] })).toBe(true);
    expect(puedeVerFacturas({ permissions: ['console.access'] })).toBe(false);
    expect(puedeVerFacturas(null)).toBe(false);
  });
});

/** «Dentro del proyecto… quién participa y quién entró o salió… asistencias» (Adam, lista del 14-12-2026, punto 3.12). */
describe('asistencias del proyecto', () => {
  const nombres = new Map([[1, 'Antonio'], [2, 'Oscar']]);
  const ahora = new Date('2026-12-16T20:00:00Z'); // 14:00 en México
  const ses = (userId: number, activityId: number, inicio: string, fin: string | null) => ({
    userId, activityId, startedAt: new Date(inicio), endedAt: fin ? new Date(fin) : null,
  });

  it('junta por día de México y por persona: desde cuándo, hasta cuándo y cuánto trabajó', () => {
    const filas = asistenciasDelProyecto(
      [
        ses(1, 4, '2026-12-15T15:00:00Z', '2026-12-15T17:30:00Z'), // 9:00 a 11:30
        ses(1, 5, '2026-12-15T19:00:00Z', '2026-12-15T22:00:00Z'), // 13:00 a 16:00
        ses(2, 4, '2026-12-15T16:00:00Z', '2026-12-15T18:00:00Z'),
      ],
      nombres,
      ahora,
    );
    expect(filas).toEqual([
      { dia: '2026-12-15', userId: 1, nombre: 'Antonio', desde: new Date('2026-12-15T15:00:00Z'), hasta: new Date('2026-12-15T22:00:00Z'), minutos: 330, actividades: 2, enCurso: false },
      { dia: '2026-12-15', userId: 2, nombre: 'Oscar', desde: new Date('2026-12-15T16:00:00Z'), hasta: new Date('2026-12-15T18:00:00Z'), minutos: 120, actividades: 1, enCurso: false },
    ]);
  });

  it('una sesión de la noche cuenta en su día de México, no en el de UTC', () => {
    // 19:00 de México del 15 ya es el 16 en UTC.
    const [f] = asistenciasDelProyecto([ses(1, 4, '2026-12-16T01:00:00Z', '2026-12-16T02:00:00Z')], nombres, ahora);
    expect(f.dia).toBe('2026-12-15');
  });

  it('quien sigue trabajando sale en curso, con el tiempo que lleva', () => {
    const [f] = asistenciasDelProyecto([ses(2, 4, '2026-12-16T19:00:00Z', null)], nombres, ahora);
    expect(f).toMatchObject({ dia: '2026-12-16', enCurso: true, hasta: null, minutos: 60 });
  });

  it('lo más reciente va primero', () => {
    const filas = asistenciasDelProyecto(
      [ses(1, 4, '2026-12-10T15:00:00Z', '2026-12-10T16:00:00Z'), ses(1, 4, '2026-12-15T15:00:00Z', '2026-12-15T16:00:00Z')],
      nombres,
      ahora,
    );
    expect(filas.map((f) => f.dia)).toEqual(['2026-12-15', '2026-12-10']);
  });
});

/**
 * «Tienen que documentar su entrada a trabajar, su salida de trabajar, pero al mismo tiempo su entrada y
 * salida del proyecto, porque pueden tener más actividades durante el día» (Adam, 13-12-2026, punto 3.14).
 */
describe('entrada y salida del proyecto, aparte de la asistencia del día', () => {
  const nombres = new Map([[1, 'Antonio'], [2, 'Oscar']]);
  const ahora = new Date('2026-12-16T20:00:00Z');
  const ses = (userId: number, activityId: number, inicio: string, fin: string | null) => ({
    userId, activityId, startedAt: new Date(inicio), endedAt: fin ? new Date(fin) : null,
  });
  const ida = (userId: number, fin: string | null, finMotivo: string | null, lat: number | null = null, lng: number | null = null) => ({
    userId, activityId: 4, tipo: 'IDA', endedAt: fin ? new Date(fin) : null, finMotivo, endLat: lat, endLng: lng,
  });
  const checada = (userId: number, type: string, cuando: string) => ({
    userId, type, timestamp: new Date(cuando), workDate: new Date(`${cuando.slice(0, 10)}T00:00:00Z`),
  });
  // Antonio trabajó en el proyecto de 10:00 a 16:00 de México el 15.
  const filas = () => asistenciasDelProyecto([ses(1, 4, '2026-12-15T16:00:00Z', '2026-12-15T22:00:00Z')], nombres, ahora);

  it('la llegada es cuando marcó que llegó al sitio, con su ubicación; la salida, cuando dejó de trabajar ahí', () => {
    const [f] = conEntradaYSalida(filas(), [ida(1, '2026-12-15T15:40:00Z', 'LLEGADA', 19.04, -98.2)], []);
    expect(f).toMatchObject({
      llegada: new Date('2026-12-15T15:40:00Z'),
      llegadaPor: 'trayecto',
      llegadaGps: { lat: 19.04, lng: -98.2 },
      salida: new Date('2026-12-15T22:00:00Z'),
      minutosEnSitio: 380,
      minutos: 360,
    });
  });

  it('sin trayecto, la llegada es el inicio de su primera actividad del proyecto', () => {
    const [f] = conEntradaYSalida(filas(), [], []);
    expect(f).toMatchObject({ llegada: new Date('2026-12-15T16:00:00Z'), llegadaPor: 'actividad', llegadaGps: null, minutosEnSitio: 360 });
  });

  it('un trayecto que sigue en camino, de otro día o de otra persona no cuenta como llegada', () => {
    const [f] = conEntradaYSalida(
      filas(),
      [ida(1, null, null), ida(1, '2026-12-14T15:00:00Z', 'LLEGADA', 1, 1), ida(2, '2026-12-15T15:00:00Z', 'LLEGADA', 2, 2)],
      [],
    );
    expect(f).toMatchObject({ llegada: new Date('2026-12-15T16:00:00Z'), llegadaPor: 'actividad', llegadaGps: null });
  });

  it('un trayecto cerrado porque checó salida o empezó otro tramo no es una llegada', () => {
    const [f] = conEntradaYSalida(filas(), [ida(1, '2026-12-15T15:00:00Z', 'SALIDA', 1, 1), ida(1, '2026-12-15T15:10:00Z', 'NUEVO', 1, 1)], []);
    expect(f.llegadaPor).toBe('actividad');
  });

  it('pone al lado la jornada del día: su entrada y su salida generales', () => {
    const [f] = conEntradaYSalida(filas(), [], [
      checada(1, 'entrada', '2026-12-15T15:02:00Z'),
      checada(1, 'salida', '2026-12-16T00:10:00Z'), // 18:10 de México, día de trabajo 15
      checada(2, 'entrada', '2026-12-15T14:00:00Z'),
    ].map((c, i) => (i === 1 ? { ...c, workDate: new Date('2026-12-15T00:00:00Z') } : c)));
    expect(f.jornada).toEqual({ entrada: new Date('2026-12-15T15:02:00Z'), salida: new Date('2026-12-16T00:10:00Z') });
  });

  it('sin checadas ese día la jornada sale vacía, y quien sigue en el proyecto no tiene salida', () => {
    const enCurso = asistenciasDelProyecto([ses(2, 4, '2026-12-16T19:00:00Z', null)], nombres, ahora);
    const [f] = conEntradaYSalida(enCurso, [], []);
    expect(f).toMatchObject({ salida: null, minutosEnSitio: null, jornada: { entrada: null, salida: null } });
  });
});
