import { medirAtencion, type SolicitudConCadena } from './atencion.js';

const LIZ = 26;
const AHORA = new Date('2026-12-17T20:00:00Z');
const h = (iso: string) => new Date(iso);

const sol = (over: Partial<SolicitudConCadena>): SolicitudConCadena => ({
  tipo: 'viatico',
  id: 1,
  solicitadoAt: h('2026-12-17T14:00:00Z'),
  estatus: 'Pendiente',
  approvalStep: 0,
  trail: [],
  ...over,
});

describe('medirAtencion (Liz se califica por qué tan rápido atiende, Adam 17-12-2026)', () => {
  it('mide desde que llega a su paso hasta que aprueba o rechaza', () => {
    const r = medirAtencion(
      [
        sol({ id: 1, trail: [{ role: 'coord_admin', userId: LIZ, action: 'approve', at: '2026-12-17T15:00:00Z' }] }),
        sol({ id: 2, tipo: 'vehiculo', trail: [{ role: 'coord_admin', userId: LIZ, action: 'reject', at: '2026-12-17T20:00:00Z' }] }),
      ],
      { userId: LIZ, ahora: AHORA, metaHoras: 4 },
    );
    expect(r.atendidas).toBe(2);
    expect(r.aprobadas).toBe(1);
    expect(r.rechazadas).toBe(1);
    expect(r.medianaHoras).toBe(3.5);
    expect(r.dentroDeMetaPct).toBe(50);
  });

  it('si otro aprobó antes, cuenta desde esa aprobación', () => {
    const r = medirAtencion(
      [
        sol({
          trail: [
            { role: 'coord_operaciones', userId: 8, action: 'approve', at: '2026-12-17T18:00:00Z' },
            { role: 'coord_admin', userId: LIZ, action: 'approve', at: '2026-12-17T19:00:00Z' },
          ],
        }),
      ],
      { userId: LIZ, ahora: AHORA, metaHoras: 4 },
    );
    expect(r.medianaHoras).toBe(1);
  });

  it('lo que espera en su paso cuenta como pendiente, con la más antigua', () => {
    const r = medirAtencion(
      [
        sol({ id: 1, tipo: 'vehiculo', solicitadoAt: h('2026-12-16T20:00:00Z') }),
        sol({ id: 2, tipo: 'vehiculo', solicitadoAt: h('2026-12-17T18:00:00Z') }),
        sol({ id: 3, estatus: 'Aprobado', approvalStep: 2 }),
        sol({ id: 4, tipo: 'vehiculo' }), // pedida a las 8:00: 6 h esperando
        sol({ id: 5 }), // un viático: lo firma el project manager, no ella
      ],
      { userId: LIZ, ahora: AHORA, metaHoras: 4 },
    );
    expect(r.pendientes).toBe(3);
    expect(r.masAntiguaHoras).toBe(24);
    expect(r.pendientesFueraDeMeta).toBe(2);
    expect(r.atendidas).toBe(0);
    expect(r.medianaHoras).toBeNull();
    expect(r.dentroDeMetaPct).toBeNull();
  });

  it('entregar tickets (comprobar) no es atender', () => {
    const r = medirAtencion(
      [sol({ estatus: 'Aprobado', approvalStep: 2, trail: [{ role: 'coord_admin', userId: LIZ, action: 'comprobar', at: '2026-12-17T15:00:00Z' }] })],
      { userId: LIZ, ahora: AHORA, metaHoras: 4 },
    );
    expect(r.atendidas).toBe(0);
  });
});

describe('AtencionService: quién la ve', () => {
  const { AtencionService } = require('./atencion.service.js');
  const liz = { id: LIZ, nombre: 'Lizeth Antonio Herrera', avatarUrl: null, puesto: null };
  const prisma: any = {
    user: { findMany: jest.fn(async () => [liz]) },
    viatico: {
      findMany: jest.fn(async () => [
        { id: 1, fechaSolicitud: h('2026-12-17T14:00:00Z'), estatus: 'Aprobado', approvalStep: 1, approvalTrail: [{ userId: LIZ, action: 'approve', at: '2026-12-17T16:00:00Z' }] },
      ]),
    },
    vehicleControl: { findMany: jest.fn(async () => [{ id: 7, fechaSolicitud: h('2026-12-17T12:00:00Z'), estatusAprobacion: 'Pendiente', approvalStep: 0, approvalTrail: [] }]) },
  };
  const svc = new AtencionService(prisma);

  it('Liz ve la suya; dirección y Tere también', async () => {
    for (const v of [
      { id: LIZ, email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' },
      { id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo' },
      { id: 30, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' },
    ]) {
      const [r] = await svc.atencion(v, 2, {}, AHORA);
      expect(r).toMatchObject({ userId: LIZ, atendidas: 1, medianaHoras: 2, pendientes: 1, masAntiguaHoras: 8 });
    }
  });

  it('un técnico no la ve', async () => {
    expect(await svc.atencion({ id: 9, email: 'ivan@nexara.com.mx', roleKey: 'ing_campo' }, 2, {}, AHORA)).toEqual([]);
  });
});
