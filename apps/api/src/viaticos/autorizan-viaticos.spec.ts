import {
  CADENA_ASIGNADO_POR_ADMIN,
  esAsignadoPorAdministracion,
  firmaPosible,
  loCubreDireccion,
  montoQueVa,
  pasoSiguiente,
  pasoVigente,
  rolDelTurno,
  rolQueFirma,
} from './autorizan-viaticos.js';

const CADENA = [
  { role: 'coord_operaciones', label: 'Project manager' },
  { role: 'ceo', label: 'Dueño', isFinal: true },
] as any[];
/** La regla que hoy está guardada en producción: administración, project manager y dirección. */
const CADENA_VIEJA = [{ role: 'coord_admin', label: 'Gestión de viáticos' }, ...CADENA] as any[];

const pm = { id: 2, roleKey: 'coord_operaciones' };
const otroPm = { id: 3, roleKey: 'coord_operaciones' };
const dueno = { id: 1, roleKey: 'ceo', isSuperAdmin: true };
const otraDireccion = { id: 9, roleKey: 'ceo', isSuperAdmin: true };
const admin = { id: 7, roleKey: 'coord_admin' };
const pedido = (x: object = {}) => ({ usuarioId: 20, origen: 'SOLICITUD', asignadoPorId: null, estatus: 'Pendiente', approvalStep: 0, ...x });
const NADIE = { rolDelBeneficiario: 'ing_campo' };

describe('viáticos: primero el project manager y después el dueño (21-12-2026)', () => {
  it('el project manager firma el primer paso y el dueño el segundo; ninguno el del otro', () => {
    expect(firmaPosible(CADENA, pedido(), pm, NADIE)).toEqual({ aprobar: true, rechazar: true });
    expect(firmaPosible(CADENA, pedido(), dueno, NADIE).aprobar).toBe(false);
    expect(firmaPosible(CADENA, pedido({ approvalStep: 1 }), dueno, NADIE)).toEqual({ aprobar: true, rechazar: true });
    expect(firmaPosible(CADENA, pedido({ approvalStep: 1 }), pm, NADIE)).toMatchObject({ aprobar: false, rechazar: false });
  });

  it('el dueño no se adelanta ni con su cuenta de super administrador, y se le dice a quién espera', () => {
    expect(rolQueFirma(dueno)).toBe('ceo');
    expect(firmaPosible(CADENA, pedido(), dueno, NADIE)).toEqual({ aprobar: false, rechazar: true, motivo: 'Primero lo autoriza Project manager.' });
  });

  it('administración no aprueba nunca, aunque una regla guardada la tenga de primer paso', () => {
    for (const cadena of [CADENA, CADENA_VIEJA]) {
      for (const approvalStep of [0, 1, 2]) {
        expect(firmaPosible(cadena, pedido({ approvalStep }), admin, NADIE)).toMatchObject({ aprobar: false, rechazar: false });
      }
    }
    // El paso de administración se salta: con la regla vieja también empieza el project manager y sigue el dueño.
    expect(pasoVigente(CADENA_VIEJA, 0)).toBe(1);
    expect(rolDelTurno(CADENA_VIEJA, 0, pedido(), NADIE)).toBe('coord_operaciones');
    expect(firmaPosible(CADENA_VIEJA, pedido(), pm, NADIE).aprobar).toBe(true);
    expect(pasoSiguiente(CADENA_VIEJA, 0, false)).toBe(2);
    expect(firmaPosible(CADENA_VIEJA, pedido({ approvalStep: 2 }), dueno, NADIE).aprobar).toBe(true);
  });

  it('un viático que ya iba a medio camino sigue donde estaba', () => {
    expect(firmaPosible(CADENA_VIEJA, pedido({ approvalStep: 1 }), pm, NADIE).aprobar).toBe(true);
    expect(firmaPosible(CADENA_VIEJA, pedido({ approvalStep: 1 }), dueno, NADIE).aprobar).toBe(false);
  });

  it('si el viático es del project manager, lo firma otro del mismo puesto; si no hay, lo cubre dirección con una sola firma', () => {
    const suyo = pedido({ usuarioId: pm.id });
    const conOtro = { rolDelBeneficiario: 'coord_operaciones', hayOtroDelPuesto: true };
    const solo = { rolDelBeneficiario: 'coord_operaciones', hayOtroDelPuesto: false };
    expect(firmaPosible(CADENA, suyo, pm, conOtro).aprobar).toBe(false);
    expect(firmaPosible(CADENA, suyo, otroPm, conOtro).aprobar).toBe(true);
    expect(firmaPosible(CADENA, suyo, dueno, conOtro).aprobar).toBe(false);
    expect(loCubreDireccion(CADENA, 0, suyo, solo)).toBe(true);
    expect(firmaPosible(CADENA, suyo, dueno, solo).aprobar).toBe(true);
    expect(firmaPosible(CADENA, suyo, pm, solo).aprobar).toBe(false);
    expect(pasoSiguiente(CADENA, 0, true)).toBe(2);
  });

  it('nadie autoriza el suyo, tampoco dirección: lo firma otra persona de dirección', () => {
    const delDueno = pedido({ usuarioId: dueno.id, approvalStep: 1 });
    const p = { rolDelBeneficiario: 'ceo' };
    expect(firmaPosible(CADENA, delDueno, dueno, p)).toMatchObject({ aprobar: false, rechazar: true, motivo: expect.stringContaining('tu propio') });
    expect(firmaPosible(CADENA, delDueno, otraDireccion, p).aprobar).toBe(true);
  });

  it('lo que asignó el project manager va directo a dirección; lo que asignó administración, por los dos', () => {
    const delPm = pedido({ origen: 'ASIGNACION', asignadoPorId: pm.id });
    const personasPm = { ...NADIE, rolDeQuienAsigno: 'coord_operaciones' };
    expect(rolDelTurno(CADENA, 0, delPm, personasPm)).toBe('ceo');
    expect(firmaPosible(CADENA, delPm, pm, personasPm).aprobar).toBe(false);
    expect(firmaPosible(CADENA, delPm, dueno, personasPm).aprobar).toBe(true);

    expect(CADENA_ASIGNADO_POR_ADMIN.map((x) => x.role)).toEqual(['coord_operaciones', 'ceo']);
    const deAdmin = pedido({ origen: 'ASIGNACION', asignadoPorId: admin.id });
    expect(esAsignadoPorAdministracion(deAdmin, 'coord_admin')).toBe(true);
    expect(esAsignadoPorAdministracion(delPm, 'coord_operaciones')).toBe(false);
    expect(esAsignadoPorAdministracion(pedido(), 'coord_admin')).toBe(false);
    const personasAdmin = { ...NADIE, rolDeQuienAsigno: 'coord_admin' };
    expect(rolDelTurno(CADENA, 0, deAdmin, personasAdmin)).toBe('coord_operaciones');
    expect(firmaPosible(CADENA, deAdmin, dueno, personasAdmin).aprobar).toBe(false);
  });

  it('uno cerrado no se decide; uno abierto con la cadena ya recorrida lo cierra dirección', () => {
    for (const estatus of ['Aprobado', 'Rechazado', 'Pagado']) {
      expect(firmaPosible(CADENA, pedido({ estatus, approvalStep: 1 }), dueno, NADIE)).toEqual({ aprobar: false, rechazar: false });
    }
    expect(firmaPosible(CADENA, pedido({ approvalStep: 2 }), dueno, NADIE).aprobar).toBe(true);
    expect(firmaPosible(CADENA, pedido({ approvalStep: 2 }), pm, NADIE).aprobar).toBe(false);
  });

  it('lo que recorta el project manager es lo que le llega al dueño', () => {
    const rastro = [{ role: 'coord_operaciones', userId: 2, action: 'approve', at: '', monto: 800 }];
    expect(montoQueVa(1200, rastro)).toBe(800);
    expect(montoQueVa(1200, null)).toBe(1200);
    expect(montoQueVa(1200, [...rastro, { action: 'revert', userId: 1, role: 'ceo', at: '' }])).toBe(1200);
  });
});
