import { ResumenHerramientasService } from './resumen-herramientas.service.js';
import { estadoDelKit, estorboParaEntregar, paraQue, poseedores, type PrestamoVivo } from './resumen-herramientas.js';

const HOY = '2026-12-16';
/** 16 de diciembre, 9:00 de la mañana en México. */
const AHORA = new Date('2026-12-16T15:00:00.000Z');
const ISRAEL = { id: 16, nombre: 'Israel Ramos', avatarUrl: null };
const CAROLINA = { id: 17, nombre: 'Carolina Juárez', avatarUrl: null };

const vivo = (over: Partial<PrestamoVivo> = {}): PrestamoVivo => ({
  id: 5,
  inventoryItemId: 31,
  status: 'IN_USE',
  expectedReturnDate: new Date('2026-12-15T18:00:00.000Z'),
  usuario: ISRAEL,
  destino: 'PROYECTO',
  proyecto: { title: 'Centro de monitoreo' },
  ...over,
});

describe('quién trae cada herramienta', () => {
  it('lo entregado manda sobre el kit, y dice cuándo vuelve y para qué es', () => {
    const mapa = poseedores([vivo()], [{ inventoryItemId: 31, user: CAROLINA }, { inventoryItemId: 40, user: CAROLINA }], HOY);
    expect(mapa.get(31)).toMatchObject({
      persona: ISRAEL,
      tipo: 'PRESTAMO',
      prestamoId: 5,
      vuelve: '2026-12-15',
      tarde: 1,
      para: { tipo: 'PROYECTO', nombre: 'Centro de monitoreo' },
    });
    expect(mapa.get(40)).toMatchObject({ persona: CAROLINA, tipo: 'KIT', vuelve: null, tarde: 0 });
  });

  it('lo aprobado que no han recogido queda apartado y no cuenta atraso', () => {
    expect(poseedores([vivo({ status: 'APPROVED' })], [], HOY).get(31)).toMatchObject({ tipo: 'APARTADA', tarde: 0 });
  });
});

it('para qué: el proyecto, el servicio, la actividad u operativo; sin nada, nulo', () => {
  expect(paraQue({ servicioCliente: { nombre: 'TASK US' } })).toEqual({ tipo: 'SERVICIO', nombre: 'TASK US' });
  expect(paraQue({ activity: { anNumber: 'AN-12', titulo: 'Cambio de cámara' } })).toEqual({ tipo: 'ACTIVIDAD', nombre: 'AN-12 · Cambio de cámara' });
  expect(paraQue({ destino: 'OPERATIVO' })).toEqual({ tipo: 'OPERATIVO', nombre: null });
  expect(paraQue({})).toBeNull();
});

it('qué estorba para entregar lo que se pide', () => {
  const mapa = poseedores([vivo(), vivo({ id: 6, inventoryItemId: 32, expectedReturnDate: new Date('2026-12-18T18:00:00.000Z') })], [], HOY);
  expect(estorboParaEntregar('ASSIGNED', mapa.get(31), HOY)).toBe('La trae Israel Ramos y debía regresarla el 15 dic');
  expect(estorboParaEntregar('ASSIGNED', mapa.get(32), HOY)).toBe('La trae Israel Ramos hasta el 18 dic');
  expect(estorboParaEntregar('ASSIGNED', mapa.get(32), '2026-12-18')).toBe('La trae Israel Ramos hasta hoy');
  expect(estorboParaEntregar('IN_REPAIR', undefined, HOY)).toBe('Está en reparación');
  expect(estorboParaEntregar('AVAILABLE', undefined, HOY)).toBeNull();
});

it('el kit dice lo más urgente: reportes, revisión vencida, revisión que viene', () => {
  expect(estadoDelKit({ reportes: 1, proximaInspeccion: '2026-12-01' }, HOY)).toEqual({ clase: 'REPORTES', cuantos: 1 });
  expect(estadoDelKit({ reportes: 0, proximaInspeccion: '2026-12-15' }, HOY)).toEqual({ clase: 'REVISION_VENCIDA', dia: '2026-12-15' });
  expect(estadoDelKit({ reportes: 0, proximaInspeccion: '2026-12-20' }, HOY)).toEqual({ clase: 'REVISION_PROXIMA', dia: '2026-12-20' });
  expect(estadoDelKit({ reportes: 0, proximaInspeccion: '2027-03-01' }, HOY)).toEqual({ clase: 'COMPLETO' });
  expect(estadoDelKit({ reportes: 0, proximaInspeccion: null }, HOY)).toEqual({ clase: 'COMPLETO' });
});

describe('resumen por perfil', () => {
  function build() {
    const asignacion = (user: typeof ISRAEL, inventoryItemId: number, events = 0, proxima: string | null = null) => ({
      inventoryItemId,
      user,
      proximaInspeccion: proxima ? new Date(`${proxima}T00:00:00.000Z`) : null,
      _count: { events },
    });
    const prisma = {
      toolInventoryItem: { count: jest.fn().mockResolvedValueOnce(86).mockResolvedValueOnce(2) },
      toolRequest: {
        findMany: jest.fn(async ({ where }: any) =>
          where.status === 'PENDING'
            ? [
                {
                  id: 9,
                  toolName: 'Rotomartillo',
                  model: 'GBH 2-26',
                  serialNumber: '3611B67',
                  generalPhotoUrl: '/uploads/tools/r.jpg',
                  reason: 'Canalización del andén',
                  startDate: new Date('2026-12-17T18:00:00.000Z'),
                  expectedReturnDate: new Date('2026-12-18T18:00:00.000Z'),
                  requestDate: new Date('2026-12-16T15:12:00.000Z'),
                  usuario: { id: 2, nombre: 'Encargado', avatarUrl: null },
                  inventoryItem: { id: 50, status: 'AVAILABLE' },
                  destino: 'PROYECTO',
                  proyecto: { title: 'Bodegas VDM' },
                },
              ]
            : [vivo(), vivo({ id: 6, inventoryItemId: 32, status: 'APPROVED' })],
        ),
      },
      toolRenewal: { count: jest.fn().mockResolvedValue(1) },
      toolKitAssignment: {
        findMany: jest.fn().mockResolvedValue([
          asignacion(ISRAEL, 40),
          asignacion(ISRAEL, 41),
          asignacion(CAROLINA, 42, 1),
        ]),
      },
      toolRequestNotification: { findMany: jest.fn().mockResolvedValue([{ toolRequestId: 5, sentAt: AHORA }]) },
    };
    return new ResumenHerramientasService(prisma as any);
  }

  it('cuenta lo que hay fuera, lo que espera respuesta y quién va tarde', async () => {
    const r = await build().resumen({ id: 1, email: 'gerencia@nexara.com.mx' }, 7, AHORA);
    expect(r.cifras).toEqual({
      total: 86,
      enReparacion: 2,
      prestadas: 1,
      porEntregar: 1,
      porAprobar: 1,
      renovaciones: 1,
      tarde: 1,
      personasConKit: 2,
    });
    expect(r.porAprobar[0]).toMatchObject({ desde: '2026-12-17', hasta: '2026-12-18', estorbo: null, para: { nombre: 'Bodegas VDM' } });
    expect(r.tarde[0]).toMatchObject({ id: 5, dias: 1, vuelve: '2026-12-15', avisadoEl: AHORA.toISOString() });
    expect(r.kits.map((k) => [k.persona.nombre, k.piezas, k.estado.clase])).toEqual([
      ['Carolina Juárez', 1, 'REPORTES'],
      ['Israel Ramos', 2, 'COMPLETO'],
    ]);
    expect(r.puede.administrar).toBe(true);
  });

  it('el encargado administra, pero lo que pidió él lo aprueba dirección', async () => {
    const r = await build().resumen({ id: 2, email: 'administracion.ventas@nexara.com.mx' }, 7, AHORA);
    expect(r.puede.administrar).toBe(true);
    expect(r.porAprobar[0].esMia).toBe(true);
  });

  it('quien solo consulta el inventario ve lo mismo, sin botones', async () => {
    const r = await build().resumen({ id: 3, email: 'infraestructura@nexara.com.mx' }, 7, AHORA);
    expect(r.puede.administrar).toBe(false);
    expect(r.cifras.total).toBe(86);
  });
});
