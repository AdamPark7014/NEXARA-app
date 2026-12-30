import { cambiosEntre, completarRegistro, filaDeRegistro, guardarRegistro, ocultarSecretos, paraJson } from './registro-ia';
import { cambiosDeAcuerdos, cierreDeAsignacion, cierreDeCotizacion } from './cierres';
import type { ActividadCreada, PropuestaGuardada } from '../asistente/aprendizaje';

const base = { proceso: 'asistente-actividades', companyId: 1, usuario: 'CATÁLOGO…\nMENSAJE: manda a Juan', userId: 7 };

describe('registro de lo dicho y lo interpretado', () => {
  it('guarda lo dicho tal cual, sin el mensaje armado por el sistema', () => {
    const f = filaDeRegistro({ ...base, registro: { dicho: 'manda a Juan', origen: 'voz' }, interpretado: { responsable: 'Juan' } })!;
    expect(f).toMatchObject({ dicho: 'manda a Juan', origen: 'voz', interpretado: { responsable: 'Juan' }, veredicto: 'SIN_REVISAR', userId: 7, deCliente: false });
    expect(f.entrada).toBeUndefined();
  });

  it('una función nueva que no dice qué es lo dicho guarda el mensaje completo y lo avisa', () => {
    const f = filaDeRegistro({ ...base, proceso: 'funcion-nueva' })!;
    expect(f).toMatchObject({ dicho: base.usuario, origen: 'sistema', entrada: { mensajeCompleto: true } });
  });

  it('lo que ya vive en otra tabla se apunta, no se copia', () => {
    const f = filaDeRegistro({ ...base, proceso: 'reunion-minuta', registro: { dicho: 'x', dichoEn: 'meeting_recording_parts', entidad: 'OperationalMeeting', entidadId: 9 } })!;
    expect(f).toMatchObject({ dicho: null, dichoEn: 'meeting_recording_parts', entidadId: 9 });
  });

  it.each(['chat-asistente', 'chat-asistente-privado', 'justificacion-aviso', 'servicio-boveda-alta', 'dictado', 'nexi-informe', 'chat-pasar-carril'])('«%s» no guarda contenido', (proceso) => {
    const f = filaDeRegistro({ ...base, proceso, registro: { dicho: 'algo privado' }, interpretado: { r: 'algo privado' } })!;
    expect(JSON.stringify(f)).not.toContain('algo privado');
    expect(JSON.stringify(f)).not.toContain('CATÁLOGO');
  });

  it('asignar desde el chat privado no guarda contenido', () => {
    const f = filaDeRegistro({ ...base, registro: { dicho: 'algo privado', privado: true, entrada: { conversacion: 'algo privado' } }, interpretado: 'algo privado' })!;
    expect(JSON.stringify(f)).not.toContain('algo privado');
  });

  it.each(['la contraseña es admin 1 2 3 4 5', 'la clave del DVR es Nx2026', 'usuario admin clave 12345', 'contraseña, Nx2026', 'contraseña del NVR Nx2026', 'contraseña Hikvision', 'NIP: 4521'])('tapa «%s»', (t) => {
    const r = ocultarSecretos(t);
    expect(r).toContain('[oculto]');
    expect(r).not.toMatch(/\d|Hikvision/);
  });

  it('un fallo también queda, con lo que se dijo', () => {
    const f = filaDeRegistro({ ...base, registro: { dicho: 'hola' }, error: new Error('se cayó') })!;
    expect(f).toMatchObject({ veredicto: 'FALLO', error: 'se cayó', dicho: 'hola' });
  });

  it('sin empresa no hay renglón', () => expect(filaDeRegistro({ ...base, companyId: 0 })).toBeNull());

  it('las contraseñas dictadas no se guardan, ni dentro del JSON', () => {
    expect(ocultarSecretos('la contraseña del DVR es Nx2026! y ya')).toBe('la contraseña del DVR es [oculto] y ya');
    expect(paraJson({ a: ['password: abc123'] })).toEqual({ a: ['password: [oculto]'] });
    expect(paraJson({ password: 'abc', nip: 4521, clave: 'X' })).toEqual({ password: '[oculto]', nip: '[oculto]', clave: 'X' });
    expect(ocultarSecretos('usa la contraseña Nx2026 en el NVR')).toBe('usa la contraseña [oculto] en el NVR');
    expect(ocultarSecretos('hay que pintar el muro')).toBe('hay que pintar el muro');
  });

  it('nunca lanza: sin tabla, con la base caída o sin renglón', async () => {
    const caida = { iaInterpretacion: { create: () => Promise.reject(new Error('x')), updateMany: () => Promise.reject(new Error('x')) } };
    await expect(guardarRegistro({}, filaDeRegistro(base))).resolves.toBeNull();
    await expect(guardarRegistro(caida, filaDeRegistro(base))).resolves.toBeNull();
    await expect(completarRegistro(caida, 4, { resultado: {} })).resolves.toBeUndefined();
    await expect(completarRegistro(caida, Promise.resolve(null), { resultado: {} })).resolves.toBeUndefined();
  });

  it('dice qué campos cambiaron, sin su contenido', () => {
    expect(cambiosEntre({ temas: [{ resumen: 'a' }], editadaAt: 1 }, { temas: [{ resumen: 'b' }], editadaAt: 2 }, ['editadaAt'])).toEqual(['temas[0].resumen']);
    expect(cambiosEntre({ a: '' }, { a: null })).toEqual([]);
    expect(cambiosEntre({ l: [1] }, { l: [1, 2] })).toEqual(['l']);
  });
});

describe('lo propuesto contra lo que quedó', () => {
  const en = new Date('2026-12-29T16:00:00Z');
  const p: PropuestaGuardada = { titulo: 'Revisar cámaras de Neto', coreKind: 'servicio', subtipo: null, responsableId: 5, responsableOrigen: null, clientId: 2, projectId: null, dia: '2026-12-30', tiempoEstimadoMin: 60, prioridad: 'MEDIA' };
  const creada = (x: Partial<ActividadCreada> = {}): ActividadCreada => ({ ...p, id: 11, creadaEn: new Date('2026-12-29T16:05:00Z'), ...x });

  it('asignar: igual, corregida, no usada y seguida', () => {
    expect(cierreDeAsignacion({ dicho: 'a', en, propuestas: [p] }, [creada()], new Set(), [])).toMatchObject({ veredicto: 'ACEPTADA', entidadId: 11 });
    expect(cierreDeAsignacion({ dicho: 'a', en, propuestas: [p] }, [creada({ responsableId: 6 })], new Set(), [])).toMatchObject({ veredicto: 'CORREGIDA', cambios: ['responsable'] });
    expect(cierreDeAsignacion({ dicho: 'a', en, propuestas: [p] }, [], new Set(), []).veredicto).toBe('DESCARTADA');
    expect(cierreDeAsignacion({ dicho: 'a', en, propuestas: [p] }, [creada()], new Set(), [{ dicho: 'a\nmañana' }]).veredicto).toBe('CONTINUADA');
  });

  it('dos pedidos iguales no se quedan con la misma actividad', () => {
    const usadas = new Set<number>();
    cierreDeAsignacion({ dicho: 'a', en, propuestas: [p] }, [creada()], usadas, []);
    expect(cierreDeAsignacion({ dicho: 'b', en, propuestas: [p] }, [creada()], usadas, []).veredicto).toBe('DESCARTADA');
  });

  const cot = (x: object = {}) => ({ id: 3, createdAt: new Date('2026-12-29T17:00:00Z'), salesClientId: 2, clientName: 'Neto', projectName: null, items: [{ name: 'Cámara bala', qty: 4 }], ...x });
  const resultado = { salesClientId: 2, partidas: [{ nombre: 'camara bala', cantidad: 4 }] };
  const v = 3 * 3_600_000;
  it('cotizar: igual, corregida y otra cotización', () => {
    expect(cierreDeCotizacion({ en, resultado }, [cot()], new Set(), v)).toMatchObject({ veredicto: 'ACEPTADA', entidadId: 3 });
    expect(cierreDeCotizacion({ en, resultado }, [cot({ items: [{ name: 'Cámara bala', qty: 6 }, { name: 'Cable', qty: 1 }] })], new Set(), v)).toMatchObject({ veredicto: 'CORREGIDA', cambios: ['partida agregada', 'cantidad'] });
    expect(cierreDeCotizacion({ en, resultado }, [cot({ salesClientId: 9, clientName: 'Otro', items: [{ name: 'Barrera', qty: 1 }] })], new Set(), v).veredicto).toBe('DESCARTADA');
  });

  it('acuerdos de la minuta', () => {
    const a = { descripcion: 'Mandar plano', responsable: { id: 5 }, fechaCompromiso: '2026-12-30', prioridad: 'ALTA' };
    const f = { tipo: 'ACUERDO', descripcion: 'Mandar plano', responsableId: 5, fechaCompromiso: '2026-12-30', prioridad: 'ALTA' };
    expect(cambiosDeAcuerdos([a], [f])).toEqual([]);
    expect(cambiosDeAcuerdos([a], [{ ...f, responsableId: 6 }, { ...f, descripcion: 'Firmar addendum' }])).toEqual(['acuerdos: responsable', 'acuerdos: agregado o reescrito']);
    expect(cambiosDeAcuerdos([a], [])).toEqual(['acuerdos: quitado o reescrito']);
  });
});
