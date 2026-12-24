import { ACTIVITY_STATUS } from './activity-status.js';
import { canCancelActivity, canReassignFrom, esPersonaDeDireccion, type ActivityChain } from './activity-superiors.js';
import { puedeDejarActividadA } from './asignacion-departamento.js';
import { puedeGestionarActividades } from './puede-gestionar.js';

/** Tere (RH) asigna, cancela, reprograma y reasigna a todos menos a dirección (Adam, 24-12-2026). */
const TERE = { id: 23, email: 'rh@ejemplo.test', roleKey: 'rh', permissions: [] as string[] };
const TECNICO = 27;
const LUIS = 7;
const DIRECCION = 1;

const cadena = (responsableId: number): ActivityChain =>
  ({
    activityId: 5,
    companyId: 1,
    estatus: ACTIVITY_STATUS.PENDIENTE,
    assignmentCharge: 'ejecucion',
    responsableId,
    creadoPorId: LUIS,
    members: [],
    managersOf: new Map(),
    nombres: new Map(),
    direccion: new Set([DIRECCION]),
  }) as unknown as ActivityChain;

describe('Tere mueve las actividades', () => {
  it('cancela y reasigna la de un técnico y la de Luis', () => {
    for (const id of [TECNICO, LUIS]) {
      expect(canCancelActivity(TERE, cadena(id))).toBe(true);
      expect(canReassignFrom(TERE, cadena(id), id)).toBe(true);
    }
  });

  it('la de dirección no', () => {
    expect(canCancelActivity(TERE, cadena(DIRECCION))).toBe(false);
    expect(canReassignFrom(TERE, cadena(DIRECCION), DIRECCION)).toBe(false);
  });

  it('quien no es RH ni superior sigue sin poder', () => {
    expect(canCancelActivity({ id: 31, email: 'v@ejemplo.test', roleKey: 'vendedor' }, cadena(TECNICO))).toBe(false);
  });

  it('asigna a cualquiera menos a dirección', () => {
    expect(puedeGestionarActividades(TERE)).toBe(true);
    const tecnico = { id: TECNICO, email: 't@ejemplo.test', managerId: 8, roleKey: 'ing_campo' };
    const ceo = { id: DIRECCION, email: 'c@ejemplo.test', managerId: null, roleKey: 'ceo' };
    expect(puedeDejarActividadA(TERE, tecnico, [tecnico, ceo])).toBe(true);
    expect(puedeDejarActividadA(TERE, ceo, [tecnico, ceo])).toBe(false);
  });

  it('dirección se reconoce por rol o por correo', () => {
    expect(esPersonaDeDireccion({ roleKey: 'ceo' })).toBe(true);
    expect(esPersonaDeDireccion({ email: 'gerencia@nexara.com.mx' })).toBe(true);
    expect(esPersonaDeDireccion({ roleKey: 'dir_operaciones', email: 'x@ejemplo.test' })).toBe(false);
  });
});
