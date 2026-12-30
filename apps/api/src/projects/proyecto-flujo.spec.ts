import { flujoDelProyecto, type EntradaFlujo } from './proyecto-flujo.js';

const base: EntradaFlujo = {
  status: 'PLANNED',
  prospecto: null,
  actividades: [],
  cotizaciones: [],
  planos: 0,
  disenos: 0,
  etapas: [],
  actas: 0,
};

const estados = (e: Partial<EntradaFlujo>) =>
  Object.fromEntries(flujoDelProyecto({ ...base, ...e }).pasos.map((p) => [p.clave, p.estado]));
const paso = (e: Partial<EntradaFlujo>, clave: string) => flujoDelProyecto({ ...base, ...e }).pasos.find((p) => p.clave === clave)!;

describe('flujoDelProyecto (3.1: del prospecto al cierre)', () => {
  it('lleva los siete pasos en el orden que pidió Adam', () => {
    expect(flujoDelProyecto(base).pasos.map((p) => p.clave)).toEqual([
      'prospecto',
      'levantamiento',
      'cotizacion',
      'aprobacion',
      'planos',
      'cronologia',
      'cierre',
    ]);
  });

  it('ya en curso (Renovación IPADE, 18-12-2026): lo previo sin registro queda como no registrado y toca la cronología', () => {
    const f = flujoDelProyecto({ ...base, trabajoIniciado: true, cotizaciones: [{ id: 1, status: 'DRAFT', folio: null }] });
    expect(f.actual).toBe('cronologia');
    expect(estados({ trabajoIniciado: true })).toMatchObject({
      levantamiento: 'saltado',
      cotizacion: 'saltado',
      aprobacion: 'saltado',
      planos: 'saltado',
      cronologia: 'actual',
      cierre: 'pendiente',
    });
  });

  it('ya en curso y con cronología completa, toca el cierre; cerrado no cambia', () => {
    expect(flujoDelProyecto({ ...base, trabajoIniciado: true, etapas: [{ plannedDate: '2026-12-20' }] }).actual).toBe('cierre');
    expect(flujoDelProyecto({ ...base, status: 'COMPLETED', trabajoIniciado: true }).actual).toBeNull();
  });

  it('un proyecto recién abierto sin nada: el paso que toca es el levantamiento', () => {
    const f = flujoDelProyecto(base);
    expect(f.actual).toBe('levantamiento');
    expect(estados({})).toEqual({
      prospecto: 'no_aplica',
      levantamiento: 'actual',
      cotizacion: 'pendiente',
      aprobacion: 'pendiente',
      planos: 'pendiente',
      cronologia: 'pendiente',
      cierre: 'pendiente',
    });
    expect(f.anterior).toBe(false);
  });

  it('si llegó como prospecto, lo dice con su nombre', () => {
    const p = paso({ prospecto: { id: 7, nombre: 'Ferretería El Tornillo' } }, 'prospecto');
    expect(p.estado).toBe('hecho');
    expect(p.detalle).toBe('Llegó como prospecto: Ferretería El Tornillo');
  });

  it('sin prospecto no queda como pendiente eterno: se abrió directo', () => {
    expect(paso({}, 'prospecto').detalle).toBe('Se abrió directo, sin prospecto');
  });

  it('el levantamiento cuenta cuando su actividad ya se terminó', () => {
    const e = { actividades: [{ titulo: 'Visita a bodega', estatus: 'Finalizada', subtipo: 'Levantamiento' }] };
    expect(estados(e).levantamiento).toBe('hecho');
    expect(flujoDelProyecto({ ...base, ...e }).actual).toBe('cotizacion');
  });

  it('también lo reconoce por el título cuando la actividad no trae subtipo', () => {
    expect(estados({ actividades: [{ titulo: 'Levantamiento IPADE edificio B', estatus: 'Finalizada' }] }).levantamiento).toBe('hecho');
  });

  it('un levantamiento programado y sin terminar sigue siendo el paso que toca, y lo avisa', () => {
    const p = paso({ actividades: [{ titulo: 'Levantamiento', estatus: 'Pendiente', subtipo: 'Levantamiento' }] }, 'levantamiento');
    expect(p.estado).toBe('actual');
    expect(p.detalle).toBe('Levantamiento programado, falta terminarlo');
  });

  it('un levantamiento cancelado no cuenta', () => {
    expect(estados({ actividades: [{ titulo: 'Levantamiento', estatus: 'Cancelada', subtipo: 'Levantamiento' }] }).levantamiento).toBe('actual');
  });

  it('con cotización enviada: la cotización está hecha y toca la aprobación del cliente', () => {
    const e = { cotizaciones: [{ id: 1, status: 'SENT', folio: 'NX-0101' }] };
    const f = flujoDelProyecto({ ...base, ...e });
    expect(f.actual).toBe('aprobacion');
    expect(paso(e, 'cotizacion').detalle).toBe('1 cotización: NX-0101');
    expect(paso(e, 'aprobacion').detalle).toBe('Enviada, falta la respuesta del cliente');
  });

  it('un borrador todavía no es una cotización hecha', () => {
    const e = { cotizaciones: [{ id: 1, status: 'DRAFT', folio: null }] };
    expect(estados(e).cotizacion).not.toBe('hecho');
    expect(paso(e, 'cotizacion').detalle).toBe('Hay un borrador, falta enviarlo');
  });

  it('lo que no quedó registrado antes de un paso hecho se marca como saltado, no como pendiente', () => {
    const e = { cotizaciones: [{ id: 3, status: 'APPROVED', folio: 'NX-0300' }] };
    expect(estados(e)).toMatchObject({ levantamiento: 'saltado', cotizacion: 'hecho', aprobacion: 'hecho', planos: 'actual' });
    expect(paso(e, 'levantamiento').detalle).toBe('No quedó registrado');
  });

  it('los planos cuentan con un plano subido o con un diseño de cámaras', () => {
    expect(paso({ planos: 2, disenos: 1 }, 'planos').detalle).toBe('2 planos y 1 diseño de cámaras');
    expect(estados({ disenos: 1 }).planos).toBe('hecho');
    expect(paso({ planos: 1 }, 'planos').detalle).toBe('1 plano');
  });

  it('la cronología está hecha cuando todas las etapas tienen fecha', () => {
    const fecha = new Date('2026-12-20T00:00:00Z');
    expect(estados({ etapas: [{ plannedDate: fecha }, { plannedDate: fecha }] }).cronologia).toBe('hecho');
    const incompleta = paso({ etapas: [{ plannedDate: fecha }, { plannedDate: null }, { plannedDate: null }] }, 'cronologia');
    expect(incompleta.estado).not.toBe('hecho');
    expect(incompleta.detalle).toBe('Faltan fechas en 2 de 3 etapas');
  });

  it('sin trabajo iniciado el cierre no pide cerrar: dice que falta hacer el trabajo', () => {
    const etapas = [{ plannedDate: '2026-12-20' }];
    expect(paso({ etapas }, 'cierre').detalle).toBe('Falta hacer el trabajo');
    // Y no se marca como el paso que toca: el proyecto sigue «Planeado».
    expect(paso({ status: 'PLANNED', etapas }, 'cierre').estado).toBe('pendiente');
    expect(paso({ etapas, trabajoIniciado: true }, 'cierre').detalle).toBe('Falta cerrar el proyecto');
  });

  it('proyecto cerrado: cierre hecho, pasa a proyectos anteriores y ya no hay paso que toque', () => {
    const f = flujoDelProyecto({ ...base, status: 'COMPLETED', actas: 1, cotizaciones: [{ id: 3, status: 'APPROVED', folio: 'NX-1' }] });
    expect(f.anterior).toBe(true);
    expect(f.actual).toBeNull();
    const cierre = f.pasos.find((p) => p.clave === 'cierre')!;
    expect(cierre.estado).toBe('hecho');
    expect(cierre.detalle).toBe('Cerrado, con acta de entrega');
    expect(f.pasos.filter((p) => p.estado === 'pendiente' || p.estado === 'actual')).toEqual([]);
  });

  it('cerrado sin acta lo dice', () => {
    expect(paso({ status: 'COMPLETED' }, 'cierre').detalle).toBe('Cerrado, sin acta de entrega');
  });

  it('cancelado: es proyecto anterior, no hay paso que toque y el cierre dice que se canceló', () => {
    const f = flujoDelProyecto({ ...base, status: 'CANCELLED', cotizaciones: [{ id: 1, status: 'SENT', folio: 'NX-2' }] });
    expect(f.anterior).toBe(true);
    expect(f.cancelado).toBe(true);
    expect(f.actual).toBeNull();
    expect(f.pasos.find((p) => p.clave === 'cierre')!.detalle).toBe('Se canceló');
    expect(f.pasos.some((p) => p.estado === 'actual')).toBe(false);
  });

  it('cada paso dice en qué parte del proyecto se resuelve', () => {
    const porClave = Object.fromEntries(flujoDelProyecto(base).pasos.map((p) => [p.clave, p.pestana]));
    expect(porClave).toEqual({
      prospecto: 'resumen',
      levantamiento: 'actividades',
      cotizacion: 'cotizaciones',
      aprobacion: 'cotizaciones',
      planos: 'planos',
      cronologia: 'cronograma',
      cierre: 'documentos',
    });
  });

  it('no lleva ningún monto', () => {
    const texto = JSON.stringify(flujoDelProyecto({ ...base, cotizaciones: [{ id: 1, status: 'APPROVED', folio: 'NX-9' }] }));
    expect(texto).not.toMatch(/total|monto|precio|\$/i);
  });
});
