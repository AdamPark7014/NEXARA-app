import { buildApprovalChain } from '../common/rbac/hierarchical-approval';
import { apartadoPorOtro, errorDeExtension, estaEnTaller, firmaDe, inicioAlAprobar, lecturaDeSolicitud, seEnciman } from './prestamos-reglas';

const h = (hora: number) => new Date(Date.UTC(2026, 11, 24, hora));

describe('choque de fechas entre préstamos', () => {
  it('se enciman si comparten aunque sea una hora; uno detrás del otro no', () => {
    expect(seEnciman({ desde: h(8), hasta: h(12) }, { desde: h(11), hasta: h(15) })).toBe(true);
    expect(seEnciman({ desde: h(8), hasta: h(12) }, { desde: h(12), hasta: h(15) })).toBe(false);
  });

  it('sin fecha de regreso cuenta como ocupado hasta nuevo aviso', () => {
    expect(seEnciman({ desde: h(8), hasta: null }, { desde: h(20), hasta: h(22) })).toBe(true);
    expect(seEnciman({ desde: h(8), hasta: null }, { desde: h(2), hasta: h(4) })).toBe(false);
  });
});

describe('quién firma una solicitud de vehículo', () => {
  const cadena = buildApprovalChain('vehicles', 0); // gestora, luego dirección
  const quien = (roleKey: string, id = 1, isSuperAdmin = false) => ({ id, roleKey, isSuperAdmin });

  it('la gestora firma primero y después le toca a dirección', () => {
    expect(firmaDe(cadena, 0, 9, quien('coord_admin'))).toEqual({ puedeDecidir: true, faltaDe: 'la gestora de vehículos', despues: 'dirección' });
  });

  it('quien ya firmó deja de ver «Aprobar»: el paso es de dirección', () => {
    expect(firmaDe(cadena, 1, 9, quien('coord_admin'))).toEqual({ puedeDecidir: false, faltaDe: 'dirección', despues: null });
    expect(firmaDe(cadena, 1, 9, quien('ceo')).puedeDecidir).toBe(true);
  });

  it('nadie decide su propia solicitud, salvo dirección', () => {
    expect(firmaDe(cadena, 0, 1, quien('coord_admin', 1)).puedeDecidir).toBe(false);
    expect(firmaDe(cadena, 0, 1, quien('ceo', 1)).puedeDecidir).toBe(true);
    expect(firmaDe(cadena, 0, 1, quien('dir_admin', 1, true)).puedeDecidir).toBe(true);
  });

  it('un mando que no está en la cadena la ve, pero no la firma', () => {
    expect(firmaDe(cadena, 0, 9, quien('coord_operaciones')).puedeDecidir).toBe(false);
  });
});

describe('lo que se lee bajo la solicitud', () => {
  const libre = { tieneUnidad: true, activa: true, taller: null, choque: null, papelVencido: null, papelesConFecha: 2 } as const;

  it('libre y con papeles al día', () => {
    expect(lecturaDeSolicitud(libre)).toEqual({ tono: 'ok', texto: 'Está libre en esas fechas y sus papeles están al día.' });
  });

  it('sin papeles registrados no presume que están al día', () => {
    expect(lecturaDeSolicitud({ ...libre, papelesConFecha: 0 }).texto).toBe('Está libre en esas fechas.');
  });

  it('el choque gana a todo lo demás y dice quién lo trae y hasta cuándo', () => {
    const r = lecturaDeSolicitud({ ...libre, taller: 'frenos', choque: { persona: 'Ana', hasta: h(23) } });
    expect(r.tono).toBe('aviso');
    expect(r.texto).toMatch(/^En esas fechas lo trae Ana, hasta el 24 dic, 17:00\.$/);
  });

  it('avisa del seguro que vence antes de regresar', () => {
    expect(lecturaDeSolicitud({ ...libre, papelVencido: 'POLIZA' }).texto).toContain('el seguro vence');
  });
});

describe('apartada por otra persona', () => {
  const p = (over: Record<string, unknown> = {}) => ({ id: 1, solicitanteId: 9, estatusAprobacion: 'Aprobado', entregaEstatus: 'Pendiente', fechaInicioAprobada: h(14), fechaFinAprobada: h(20), ...over });

  it('cuenta la que sale en las próximas horas, no la de otro día ni la mía', () => {
    expect(apartadoPorOtro([p()], 5, h(8))?.id).toBe(1);
    expect(apartadoPorOtro([p()], 9, h(8))).toBeNull();
    expect(apartadoPorOtro([p({ encargadoId: 5 })], 5, h(8))).toBeNull();
    expect(apartadoPorOtro([p({ fechaInicioAprobada: h(8 + 30), fechaFinAprobada: h(8 + 40) })], 5, h(8))).toBeNull();
  });

  it('una que se venció sin salir ya no aparta', () => {
    expect(apartadoPorOtro([p({ fechaInicioAprobada: h(1), fechaFinAprobada: h(6) })], 5, h(8))).toBeNull();
  });
});

describe('extender', () => {
  it('pide una hora futura y posterior al regreso que ya tenía', () => {
    expect(errorDeExtension(null, null, h(8))).toMatch(/hasta cuándo/);
    expect(errorDeExtension(h(7), null, h(8))).toMatch(/ya pasó/);
    expect(errorDeExtension(h(10), h(12), h(8))).toMatch(/después del regreso/);
    expect(errorDeExtension(h(14), h(12), h(8))).toBeNull();
  });
});

it('reconoce una unidad en el taller por su estatus', () => {
  expect(['En taller', 'Mantenimiento', 'En revisión', 'En reparación'].every(estaEnTaller)).toBe(true);
  expect(['Disponible', 'Asignado', null].some(estaEnTaller)).toBe(false);
});

describe('inicioAlAprobar', () => {
  const [a, b, c] = ['2026-12-27T15:00:00Z', '2026-12-27T16:00:00Z', '2026-12-28T00:30:00Z'].map((x) => new Date(x));
  it('a su hora si falta; desde ahora si ya pasó; igual si ya pasó hasta el regreso', () => {
    expect(inicioAlAprobar(b, c, a)).toBe(b);
    expect(inicioAlAprobar(a, c, b)).toBe(b);
    expect(inicioAlAprobar(a, null, b)).toBe(b);
    expect(inicioAlAprobar(a, b, c)).toBe(a);
    expect(inicioAlAprobar(null, c, b)).toBeNull();
  });
});
