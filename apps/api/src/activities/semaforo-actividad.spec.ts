import { decisionAvisoAtraso, etiquetaSemaforo, evaluarSemaforo, horasRecordatorioDe } from './semaforo-actividad';
import { destinatariosDeAtraso, textoAvisoAtraso } from './activity-overdue-recipients';

const AHORA = new Date('2026-09-18T18:00:00.000Z');
const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000);
const en = (min: number) => new Date(AHORA.getTime() + min * 60_000);

describe('semáforo por el reloj', () => {
  it('rojo si pasó la hora de inicio y no ha empezado, con los minutos', () => {
    const luz = evaluarSemaforo({ fechaInicio: hace(75), estatus: 'Pendiente', ahora: AHORA });
    expect(luz.semaforo).toBe('rojo');
    expect(luz.motivo).toBe('inicio');
    expect(luz.minutosAtraso).toBe(75);
    expect(etiquetaSemaforo(luz)).toBe('Atrasada · 1 h 15 min');
  });

  it('rojo si pasó el tope (fecha máxima o entrega, la que sea antes) y sigue abierta', () => {
    const porMaxima = evaluarSemaforo({
      fechaInicio: hace(600),
      inicioRealAt: hace(500),
      fechaMaxima: hace(40),
      fechaEntregaEsperada: en(120),
      estatus: 'En Proceso',
      ahora: AHORA,
    });
    expect(porMaxima.motivo).toBe('tope');
    expect(porMaxima.minutosAtraso).toBe(40);
    const porEntrega = evaluarSemaforo({
      inicioRealAt: hace(30),
      fechaEntregaEsperada: hace(15),
      estatus: 'En Proceso',
      ahora: AHORA,
    });
    expect(porEntrega.semaforo).toBe('rojo');
    expect(porEntrega.minutosAtraso).toBe(15);
  });

  it('la hora citada del formulario no es un tope: iniciada a tiempo sigue en tiempo ese día', () => {
    // Así llega del formulario: inicio = fecha máxima = entrega (AN-0074, 05-10 10:20).
    const citada = new Date('2026-10-05T16:20:00.000Z');
    const iniciada = evaluarSemaforo({
      fechaInicio: citada,
      fechaMaxima: citada,
      fechaEntregaEsperada: citada,
      inicioRealAt: new Date('2026-10-05T16:21:00.000Z'),
      estatus: 'En Proceso',
      ahora: new Date('2026-10-05T16:29:00.000Z'),
    });
    expect(iniciada.semaforo).toBe('verde');

    const sinIniciar = evaluarSemaforo({
      fechaInicio: citada,
      fechaMaxima: citada,
      fechaEntregaEsperada: citada,
      estatus: 'Pendiente',
      ahora: new Date('2026-10-05T16:29:00.000Z'),
    });
    expect(sinIniciar).toMatchObject({ semaforo: 'rojo', motivo: 'inicio', minutosAtraso: 9 });

    const otroDia = evaluarSemaforo({
      fechaInicio: citada,
      fechaMaxima: citada,
      fechaEntregaEsperada: citada,
      inicioRealAt: new Date('2026-10-05T16:21:00.000Z'),
      estatus: 'En Proceso',
      ahora: new Date('2026-10-06T15:00:00.000Z'),
    });
    expect(otroDia).toMatchObject({ semaforo: 'rojo', motivo: 'tope' });
  });

  it('la prioridad alta o media, sin hora vencida, no la pone roja ni naranja', () => {
    expect(evaluarSemaforo({ estatus: 'Pendiente', ahora: AHORA }).semaforo).toBe('verde');
    expect(
      evaluarSemaforo({ fechaInicio: en(180), fechaMaxima: en(400), estatus: 'Pendiente', ahora: AHORA }).semaforo,
    ).toBe('verde');
  });

  it('una corta no nace «Por vencer»: avisa a la mitad de su rato', () => {
    const corta = (pasados: number) =>
      evaluarSemaforo({ fechaInicio: hace(pasados), inicioRealAt: hace(pasados), fechaMaxima: en(30 - pasados), estatus: 'En Proceso', ahora: AHORA });
    expect(corta(1).semaforo).toBe('verde');
    expect(etiquetaSemaforo(corta(16))).toBe('Por vencer · 14 min');
  });

  it('naranja solo cuando faltan 30 min o menos', () => {
    const inicio = evaluarSemaforo({ fechaInicio: en(12), estatus: 'Pendiente', ahora: AHORA });
    expect(inicio.semaforo).toBe('amarillo');
    expect(inicio.motivo).toBe('inicio');
    expect(etiquetaSemaforo(inicio)).toBe('Atención · 12 min');
    const tope = evaluarSemaforo({
      inicioRealAt: hace(20),
      fechaMaxima: en(20),
      estatus: 'En Proceso',
      ahora: AHORA,
    });
    expect(tope.semaforo).toBe('amarillo');
    expect(etiquetaSemaforo(tope)).toBe('Por vencer · 20 min');
    expect(
      evaluarSemaforo({ fechaInicio: en(31), estatus: 'Pendiente', ahora: AHORA }).semaforo,
    ).toBe('verde');
  });

  it('en curso y dentro del tope está en tiempo, aunque se le haya acabado el plan', () => {
    expect(
      evaluarSemaforo({
        fechaInicio: hace(200),
        inicioRealAt: hace(180),
        fechaMaxima: en(90),
        estatus: 'En Proceso',
        ahora: AHORA,
      }).semaforo,
    ).toBe('verde');
  });

  it('cerrada o cancelada no se queda roja', () => {
    expect(
      evaluarSemaforo({ fechaMaxima: hace(10), estatus: 'Finalizada', ahora: AHORA }).semaforo,
    ).toBe('verde');
    expect(evaluarSemaforo({ fechaInicio: hace(10), cancelada: true, ahora: AHORA }).semaforo).toBe('verde');
  });

  it('un periodo futuro está en tiempo; pasado el último día, roja', () => {
    expect(
      evaluarSemaforo({
        periodoInicio: '2026-09-21',
        periodoFin: '2026-09-30',
        fechaInicio: new Date('2026-09-21T15:00:00.000Z'),
        estatus: 'Pendiente',
        ahora: AHORA,
      }).semaforo,
    ).toBe('verde');
    const vencida = evaluarSemaforo({
      periodoInicio: '2026-09-10',
      periodoFin: '2026-09-17',
      inicioRealAt: hace(60),
      estatus: 'En Proceso',
      ahora: AHORA,
    });
    expect(vencida.semaforo).toBe('rojo');
    expect(vencida.motivo).toBe('tope');
  });

  it('en un periodo vigente, pasar la hora de inicio sin arrancar sigue en tiempo', () => {
    // AN-0639 y hermanas: periodo de varios días; la hora citada del primer día no atrasa.
    const luz = evaluarSemaforo({
      periodoInicio: '2026-09-16',
      periodoFin: '2026-09-25',
      fechaInicio: hace(90),
      estatus: 'Pendiente',
      ahora: AHORA,
    });
    expect(luz.semaforo).toBe('verde');
    expect(luz.motivo).toBeNull();
  });

  it('caso AN-0639: periodo 19–23, inicio ayer, 60 min de plan, pendiente → no atrasada', () => {
    const ahora = new Date('2026-11-20T20:00:00.000Z');
    const luz = evaluarSemaforo({
      periodoInicio: '2026-11-19',
      periodoFin: '2026-11-23',
      fechaInicio: new Date('2026-11-19T16:00:00.000Z'),
      fechaMaxima: new Date('2026-11-24T05:59:59.999Z'),
      minutosPlan: 60,
      minutosReales: 0,
      estatus: 'Pendiente',
      ahora,
    });
    expect(luz.semaforo).toBe('verde');
  });

  it('rojo si ya lleva más tiempo real del planeado, aunque siga dentro del tope', () => {
    const luz = evaluarSemaforo({
      inicioRealAt: hace(155),
      fechaMaxima: en(200),
      estatus: 'En Proceso',
      minutosPlan: 120,
      minutosReales: 155,
      ahora: AHORA,
    });
    expect(luz.semaforo).toBe('rojo');
    expect(luz.motivo).toBe('plan');
    expect(luz.minutosAtraso).toBe(35);
    expect(etiquetaSemaforo(luz)).toBe('Atrasada · 35 min');
  });

  it('dentro del plan, o sin plan, no pinta roja por eso', () => {
    expect(
      evaluarSemaforo({ estatus: 'En Proceso', minutosPlan: 120, minutosReales: 90, ahora: AHORA }).semaforo,
    ).toBe('verde');
    expect(
      evaluarSemaforo({ estatus: 'En Proceso', minutosPlan: null, minutosReales: 500, ahora: AHORA }).semaforo,
    ).toBe('verde');
  });

  it('en una actividad de varios días, pasar el plan no la pone roja (el plan es de una jornada)', () => {
    const luz = evaluarSemaforo({
      periodoInicio: '2026-09-16',
      periodoFin: '2026-09-25',
      inicioRealAt: hace(3000),
      estatus: 'En Proceso',
      minutosPlan: 120,
      minutosReales: 3000,
      ahora: AHORA,
    });
    expect(luz.semaforo).toBe('verde');
  });

  it('el peor atraso gana: si el plan lleva más tiempo excedido que el tope, se reporta el del plan', () => {
    const luz = evaluarSemaforo({
      inicioRealAt: hace(500),
      fechaMaxima: hace(10),
      estatus: 'En Proceso',
      minutosPlan: 120,
      minutosReales: 500,
      ahora: AHORA,
    });
    expect(luz.motivo).toBe('plan');
    expect(luz.minutosAtraso).toBe(380);
  });
});

describe('aviso de atraso, una vez', () => {
  it('avisa al entrar en rojo y no repite si el recordatorio está apagado', () => {
    expect(decisionAvisoAtraso({ enRojo: true, ahora: AHORA, horasRecordatorio: 0 })).toEqual({
      avisar: true,
      limpiar: false,
    });
    expect(
      decisionAvisoAtraso({ enRojo: true, overdueAlertedAt: hace(30), ahora: AHORA, horasRecordatorio: 0 }),
    ).toEqual({ avisar: false, limpiar: false });
  });

  it('el recordatorio sale pasado el plazo y se limpia al salir de rojo', () => {
    expect(
      decisionAvisoAtraso({ enRojo: true, overdueAlertedAt: hace(5 * 60), ahora: AHORA, horasRecordatorio: 4 }),
    ).toEqual({ avisar: true, limpiar: false });
    expect(
      decisionAvisoAtraso({ enRojo: true, overdueAlertedAt: hace(60), ahora: AHORA, horasRecordatorio: 4 }),
    ).toEqual({ avisar: false, limpiar: false });
    expect(
      decisionAvisoAtraso({ enRojo: false, overdueAlertedAt: hace(10), ahora: AHORA, horasRecordatorio: 4 }),
    ).toEqual({ avisar: false, limpiar: true });
  });

  it('el ajuste vacío o inválido deja el recordatorio apagado', () => {
    expect(horasRecordatorioDe(null)).toBe(0);
    expect(horasRecordatorioDe('no')).toBe(0);
    expect(horasRecordatorioDe('4')).toBe(4);
    expect(horasRecordatorioDe('9999')).toBe(24 * 7);
  });
});

describe('destinatarios del aviso', () => {
  const equipo = [
    { id: 13, managerId: 7, departmentId: 30, companyId: 1 },
    { id: 14, managerId: 7, departmentId: 30, companyId: 1 },
  ];

  it('avisa al equipo, a su jefe y a la coordinación del mismo departamento', () => {
    const ids = destinatariosDeAtraso(1, equipo, [
      { id: 7, managerId: 1, departmentId: 30, roleKey: 'coord_operaciones', companyId: 1 },
      { id: 8, managerId: null, departmentId: 31, roleKey: 'coord_operaciones', companyId: 1 },
      { id: 9, managerId: null, departmentId: 30, roleKey: 'ing_campo', companyId: 1 },
    ]);
    expect(ids.sort((a, b) => a - b)).toEqual([7, 13, 14]);
  });

  it('no cruza de empresa', () => {
    const ids = destinatariosDeAtraso(1, [{ id: 13, managerId: 70, departmentId: 30, companyId: 2 }], [
      { id: 7, managerId: null, departmentId: 30, roleKey: 'coord_operaciones', companyId: 2 },
    ]);
    expect(ids).toEqual([]);
  });

  it('Antonio cuenta como coordinación de su departamento', () => {
    const ids = destinatariosDeAtraso(1, equipo, [
      {
        id: 4,
        managerId: null,
        departmentId: 30,
        roleKey: 'ing_soporte',
        email: 'jose.ramirez@nexara.com.mx',
        companyId: 1,
      },
    ]);
    expect(ids).toContain(4);
  });
});

describe('texto del aviso', () => {
  it('al responsable le pide cumplirla, con el folio y el título', () => {
    expect(
      textoAvisoAtraso({
        anNumber: 'AN-1042',
        titulo: 'Actualizar archivo SLA',
        nombreResponsable: 'Carolina Juárez',
        paraQuienLaTiene: true,
      }),
    ).toEqual({
      title: 'Actividad atrasada',
      message:
        'Tu actividad AN-1042 · Actualizar archivo SLA está atrasada: asegúrate de cumplirla en tiempo y forma.',
    });
  });

  it('al jefe le dice de quién es', () => {
    expect(
      textoAvisoAtraso({
        anNumber: 'AN-1042',
        titulo: 'Actualizar archivo SLA',
        nombreResponsable: 'Carolina Juárez',
        paraQuienLaTiene: false,
      }),
    ).toEqual({
      title: 'Actividad atrasada',
      message: 'La actividad AN-1042 · Actualizar archivo SLA de Carolina Juárez está atrasada.',
    });
  });
});
