import { calculaKpisPersona } from './kpis-equipo.js';
import { decideExtraDe, extraPorDecidirDe } from './kpis-equipo.service.js';

const dia = (over: Record<string, unknown>) =>
  ({ fecha: '2026-12-21', minutosExtra: 90, extraEstado: null, abierta: false, entrada: 'e', salida: 's', ...over }) as any;

describe('tiempo extra por decidir', () => {
  it('cuenta lo que nadie ha visto y lo que se regresó a pendiente; no lo decidido ni una jornada abierta', () => {
    const lista = extraPorDecidirDe([
      dia({ fecha: '2026-12-18' }),
      dia({ fecha: '2026-12-21', extraEstado: 'PENDIENTE' }),
      dia({ fecha: '2026-12-19', extraEstado: 'APROBADO' }),
      dia({ fecha: '2026-12-20', extraEstado: 'RECHAZADO' }),
      dia({ fecha: '2026-12-22', abierta: true }),
      dia({ fecha: '2026-12-23', minutosExtra: 0 }),
      dia({ fecha: '2026-12-24', minutosExtra: null }),
    ]);
    expect(lista.map((d) => d.fecha)).toEqual(['2026-12-21', '2026-12-18']);
    expect(lista[0]).toEqual({ fecha: '2026-12-21', minutos: 90, entrada: 'e', salida: 's' });
  });

  it('nadie decide el suyo, y Recursos Humanos solo el de quien le reporta', () => {
    const p = (id: number, managerId: number | null) => ({ id, managerId, nombre: '', email: '', avatarUrl: null, puesto: null });
    const gente = [p(8, 7), p(27, 8), p(40, 23), p(41, 40)];
    const jefe = { id: 8, roleKey: 'coord_operaciones' };
    const rh = { id: 23, roleKey: 'rh' };
    expect(decideExtraDe(jefe, gente[0]!, gente)).toBe(false);
    expect(decideExtraDe(jefe, gente[1]!, gente)).toBe(true);
    expect(decideExtraDe(rh, gente[1]!, gente)).toBe(false);
    expect(decideExtraDe(rh, gente[2]!, gente)).toBe(true);
    expect(decideExtraDe(rh, gente[3]!, gente)).toBe(true);
  });

  it('un día regresado a pendiente vuelve a contar en los totales', () => {
    const total = (estado?: 'PENDIENTE' | 'RECHAZADO') =>
      calculaKpisPersona({
        desde: '2026-12-21',
        hasta: '2026-12-21',
        ahora: new Date('2026-12-22T18:00:00Z'),
        horario: { clave: 'x', entrada: '10:00', salida: '18:00', graciaMin: 0, jornadaOrdinariaMin: 480, diasLaborables: [1, 2, 3, 4, 5], personalizado: false } as any,
        checadas: [
          { id: 1, tipo: 'entrada', at: new Date('2026-12-21T16:00:00Z'), cierreAutomatico: false, uniformeOk: null },
          { id: 2, tipo: 'salida', at: new Date('2026-12-22T02:00:00Z'), cierreAutomatico: false, uniformeOk: null },
        ],
        comidas: [],
        actividades: [],
        aprobacionesExtra: estado ? [{ fecha: '2026-12-21', minutos: 120, estado, nota: null }] : [],
      }).totales;
    expect(total().diasExtraPendientes).toBe(1);
    expect(total('PENDIENTE').diasExtraPendientes).toBe(1);
    expect(total('PENDIENTE').minutosExtraPendientes).toBe(total().minutosExtraPendientes);
    expect(total('RECHAZADO').diasExtraPendientes).toBe(0);
  });
});
