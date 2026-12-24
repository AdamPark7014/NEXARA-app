import {
  decisionInicial,
  enNombreDe,
  faltantesDelExpediente,
  hechoDeHerramienta,
  hechosDeActividades,
  hechosDeAsistencia,
  limpiarVersion,
  papelEnIncidencias,
  porQueNoSeDescuenta,
  sePuedeEscribirVersion,
  situacionDe,
} from './incidencias-reglas.js';

const dia = (d: Partial<Parameters<typeof hechosDeAsistencia>[1]> = {}) => ({
  fecha: '2026-12-23', sinChecada: false, faltaJustificada: false, conJornada: true, retardo: false, minutosTarde: 0, uniformeOk: null, ...d,
});

describe('lo que llega solo', () => {
  it('un día sin checar es una sola incidencia, y justificado no es ninguna', () => {
    expect(hechosDeAsistencia(5, dia({ sinChecada: true, conJornada: false }))).toMatchObject([{ asunto: 'SIN_CHECADA', clave: 'SIN_CHECADA:5:2026-12-23', tipo: 'OTRO' }]);
    expect(hechosDeAsistencia(5, dia({ sinChecada: true, faltaJustificada: true, conJornada: false }))).toEqual([]);
  });

  it('retardo y uniforme el mismo día son dos hechos distintos', () => {
    expect(hechosDeAsistencia(5, dia({ retardo: true, minutosTarde: 28, uniformeOk: false })).map((h) => h.concepto)).toEqual(['Retardo de 28 minutos', 'Uniforme incompleto']);
    expect(hechosDeAsistencia(5, dia({ retardo: true, minutosTarde: 75 }))[0]!.concepto).toBe('Retardo de 1 h 15 min');
    expect(hechosDeAsistencia(5, dia({ uniformeOk: null }))).toEqual([]);
  });

  it('la herramienta cuenta desde el día siguiente, una por plazo', () => {
    const p = { id: 9, usuarioId: 5, toolName: 'Rotomartillo', vencio: '2026-12-23' };
    expect(hechoDeHerramienta(p, '2026-12-23')).toBeNull();
    expect(hechoDeHerramienta(p, '2026-12-24')).toMatchObject({ clave: 'HERRAMIENTA_TARDE:9:2026-12-23', referenciaId: 9, origen: 'ALMACEN' });
  });

  it('varias actividades sin cumplir el mismo día son una incidencia por persona', () => {
    const h = hechosDeActividades([
      { activityId: 1, fecha: '2026-12-23', pendientesIds: [5, 6] },
      { activityId: 2, fecha: '2026-12-23', pendientesIds: [5, 5] },
      { activityId: 1, fecha: '2026-12-23', pendientesIds: [5] },
    ]);
    expect(h.map((x) => [x.userId, x.concepto])).toEqual([[5, '2 actividades no cumplidas'], [6, '1 actividad no cumplida']]);
  });

  it('lo leve queda como registro y a la tercera en 30 días alguien decide', () => {
    expect(decisionInicial('RETARDO', 0)).toBe('SOLO_REGISTRO');
    expect(decisionInicial('RETARDO', 1)).toBe('SOLO_REGISTRO');
    expect(decisionInicial('RETARDO', 2)).toBeNull();
    expect(decisionInicial('SIN_CHECADA', 0)).toBeNull();
    expect(decisionInicial('HERRAMIENTA_TARDE', 0)).toBeNull();
  });
});

describe('cómo se lee', () => {
  it.each([
    [{ estado: 'REGISTRADA' }, 'POR_DECIDIR', 'Por decidir'],
    [{ estado: 'REGISTRADA', decision: 'DESCUENTO', direccion: 'PENDIENTE' }, 'CON_DIRECCION', 'Con Dirección'],
    [{ estado: 'REGISTRADA', decision: 'SOLO_REGISTRO' }, 'CERRADA', 'Solo registro'],
    [{ estado: 'REGISTRADA', decision: 'SOLO_REGISTRO', tipo: 'PRESTAMO', monto: 300 }, 'CON_DIRECCION', 'Por pasar a nómina'],
    [{ estado: 'CANCELADA' }, 'CERRADA', 'Sin efecto'],
    [{ estado: 'APLICADA', conDescuento: true }, 'CERRADA', 'En la nómina'],
    [{ estado: 'APLICADA', conDescuento: false }, 'CERRADA', 'Quitada de la nómina'],
    [{ estado: 'REGISTRADA', cargo: 'BORRADOR' }, 'POR_DECIDIR', 'Falta su conformidad'],
    [{ estado: 'REGISTRADA', cargo: 'PENDIENTE_DIRECCION' }, 'CON_DIRECCION', 'Con Dirección'],
    [{ estado: 'REGISTRADA', cargo: 'EN_COBRO' }, 'CERRADA', 'Cargo por pérdida'],
    [{ estado: 'REGISTRADA', cargo: 'RECHAZADO' }, 'POR_DECIDIR', 'Por decidir'],
  ] as const)('%j → %s', (fila, clave, texto) => {
    expect(situacionDe(fila)).toMatchObject({ clave, texto });
  });

  it('dice quién la levantó', () => {
    expect(enNombreDe('ALMACEN')).toBe('la levantó Almacén');
    expect(enNombreDe('RH', 'Rosa Prueba')).toBe('la registró Rosa Prueba');
    expect(enNombreDe('RH')).toBe('la registró Recursos Humanos');
  });
});

describe('qué se puede', () => {
  it('ni un retardo ni un uniforme se descuentan; una herramienta va por su cargo', () => {
    expect(porQueNoSeDescuenta({ asunto: 'RETARDO', causa: 'ADEUDO' })).toContain('art. 107');
    expect(porQueNoSeDescuenta({ asunto: 'UNIFORME', causa: 'DIA_NO_TRABAJADO' })).toContain('art. 107');
    expect(porQueNoSeDescuenta({ tipo: 'RETARDO', causa: 'ADEUDO' })).toContain('art. 107');
    expect(porQueNoSeDescuenta({ asunto: 'HERRAMIENTA_TARDE', causa: 'ADEUDO' })).toContain('Cargos por pérdida');
    expect(porQueNoSeDescuenta({ asunto: 'SIN_CHECADA', causa: 'DIA_NO_TRABAJADO' })).toBeNull();
    expect(porQueNoSeDescuenta({ tipo: 'OTRO', causa: 'DIA_NO_TRABAJADO' })).toContain('falta');
    expect(porQueNoSeDescuenta({ tipo: 'OTRO', causa: 'ADEUDO' })).toBeNull();
    expect(porQueNoSeDescuenta({ tipo: 'OTRO' })).toContain('Elige');
  });

  it('dirección autoriza, RH decide y los demás consultan', () => {
    expect(papelEnIncidencias({ roleKey: 'ceo' })).toBe('DIRECCION');
    expect(papelEnIncidencias({ roleKey: 'dir_admin' })).toBe('DIRECCION');
    expect(papelEnIncidencias({ roleKey: 'rh' })).toBe('RH');
    expect(papelEnIncidencias({ roleKey: 'dir_operaciones' })).toBeNull();
    expect(papelEnIncidencias({ roleKey: 'coord_admin' })).toBeNull();
  });

  it('la versión se escribe mientras no haya una medida', () => {
    expect(sePuedeEscribirVersion({ estado: 'REGISTRADA' })).toBe(true);
    expect(sePuedeEscribirVersion({ estado: 'REGISTRADA', decision: 'SOLO_REGISTRO' })).toBe(true);
    expect(sePuedeEscribirVersion({ estado: 'REGISTRADA', decision: 'DESCUENTO', direccion: 'PENDIENTE' })).toBe(true);
    expect(sePuedeEscribirVersion({ estado: 'REGISTRADA', decision: 'LLAMADA_ATENCION' })).toBe(false);
    expect(sePuedeEscribirVersion({ estado: 'APLICADA', decision: 'DESCUENTO' })).toBe(false);
  });

  it('una versión vacía o eterna no pasa', () => {
    expect(limpiarVersion('  no  ')).toHaveProperty('error');
    expect(limpiarVersion('a'.repeat(2001))).toHaveProperty('error');
    expect(limpiarVersion('  Se descompuso el camión ')).toEqual({ texto: 'Se descompuso el camión' });
  });

  it('dice qué le falta al expediente', () => {
    expect(faltantesDelExpediente({ employeeNumber: 'NEX-1', managerId: 2, perfil: { curp: 'x', rfc: 'x', nss: 'x', contactoEmergenciaTelefono: '1' } })).toEqual([]);
    expect(faltantesDelExpediente({ roleKey: 'ceo', employeeNumber: 'NEX-1', perfil: null })).toEqual(['CURP', 'RFC', 'número de seguro social', 'contacto de emergencia']);
  });
});
