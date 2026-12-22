import { describe, expect, it } from 'vitest';
import {
  EMPTY_ACTIVITY_FORM,
  buildActivityPayload,
  formFromActivityRecord,
  horaDeEntrada,
  periodoDelFormulario,
  toDateInputValue,
  type OperationalProjectOption,
} from './ops-activity-form';

const project: OperationalProjectOption = {
  id: 11,
  title: 'Mantenimiento CFE',
  status: 'ACTIVE',
  client: { id: 77, name: 'CFE' },
};

// `vitest.config.mts` fija TZ=America/Mexico_City: UTC-6 todo el año. Las horas
// esperadas van en UTC con ese desfase escrito a mano, no calculadas con Date.
describe('zona horaria de las pruebas', () => {
  it('corre en hora de Ciudad de Mexico, UTC-6', () => {
    expect(new Date('2026-04-15T12:00:00.000Z').getTimezoneOffset()).toBe(360);
    expect(new Date('2026-12-15T12:00:00.000Z').getTimezoneOffset()).toBe(360);
  });
});

describe('toDateInputValue', () => {
  it('convierte un ISO a valor de <input type="date">', () => {
    // 15:30Z son las 09:30 del mismo dia en CDMX.
    expect(toDateInputValue('2026-03-09T15:30:00.000Z')).toBe('2026-03-09');
  });

  it('usa el dia local: las 03:00Z todavia son la noche anterior en CDMX', () => {
    expect(toDateInputValue('2026-03-10T03:00:00.000Z')).toBe('2026-03-09');
  });

  it('devuelve cadena vacía ante nulo o fecha inválida', () => {
    expect(toDateInputValue(null)).toBe('');
    expect(toDateInputValue(undefined)).toBe('');
    expect(toDateInputValue('no-es-fecha')).toBe('');
  });
});

describe('formFromActivityRecord · cargar una OT existente en el formulario', () => {
  it('rellena el formulario desde el registro del API', () => {
    const form = formFromActivityRecord({
      titulo: 'Revisión de UPS',
      indicaciones: 'Sitio 4',
      prioridad: 'Alta',
      responsableId: 8,
      tiempoEstimadoMin: 90,
      projectId: 11,
      clientId: 77,
      ticketType: 'CORRECTIVO',
      branchName: 'Sucursal Centro',
    });
    expect(form.titulo).toBe('Revisión de UPS');
    expect(form.prioridad).toBe('Alta');
    // Todo campo de <input> tiene que salir como string o React avisa de que
    // el componente pasa de no-controlado a controlado.
    expect(form.responsableId).toBe('8');
    expect(form.tiempoEstimadoMin).toBe('90');
    expect(form.projectId).toBe('11');
    expect(form.ticketType).toBe('CORRECTIVO');
  });

  it('nunca deja campos undefined en un registro vacío', () => {
    const form = formFromActivityRecord({});
    for (const [key, value] of Object.entries(form)) {
      // `estandar` no es un input: es el tiempo estándar ya armado, o null si no hay.
      if (key === 'estandar') {
        expect(value, `campo ${key}`).toBeNull();
        continue;
      }
      expect(typeof value, `campo ${key}`).toBe('string');
    }
    expect(form.prioridad).toBe('Media');
    expect(form.workType).toBe('ISSUE');
  });

  it('toma el cliente de la relación cuando no viene clientId suelto', () => {
    expect(formFromActivityRecord({ client: { id: 77, name: 'CFE' } }).clientId).toBe('77');
  });
});

describe('buildActivityPayload · lo que se manda al API', () => {
  it('el tipo INVENTARIO se traduce a PREVENTIVO + workType de inventario', () => {
    const payload = buildActivityPayload(
      { ...EMPTY_ACTIVITY_FORM, titulo: 'Conteo', projectId: '11', responsableId: '8', ticketType: 'INVENTARIO' },
      project,
      { userId: 3 },
    );
    expect(payload.ticketType).toBe('PREVENTIVO');
    expect(payload.workType).toBe('PREVENTIVE_INVENTORY');
  });

  it('el tiempo estándar viaja con la actividad; sin estándar no manda esos campos', () => {
    const estandar = {
      unidades: { clave: 'dispositivos', cantidad: 8 },
      destino: null,
      trasladoMin: null,
      trasladoModo: null,
      tiempoEstandarMin: 390,
      estandarDesglose: [
        { concepto: 'Base de instalación', minutos: 30 },
        { concepto: '8 dispositivos × 45 min', minutos: 360 },
      ],
      estandarCambiadoMotivo: null,
    };
    const base = { ...EMPTY_ACTIVITY_FORM, responsableId: '8', projectMode: 'without_project' as const };
    const con = buildActivityPayload({ ...base, estandar, tiempoEstimadoMin: '390' }, undefined, {});
    expect(con).toMatchObject({ unidades: { clave: 'dispositivos', cantidad: 8 }, tiempoEstandarMin: 390, tiempoEstimadoMin: 390 });
    const sin = buildActivityPayload(base, undefined, {});
    expect('tiempoEstandarMin' in sin).toBe(false);
    expect('unidades' in sin).toBe(false);
  });

  it('el texto libre del tipo solo viaja cuando el tipo es OTRO', () => {
    const base = { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', ticketTypeCustom: 'Peritaje' };
    expect(buildActivityPayload({ ...base, ticketType: 'OTRO' }, project, {}).ticketTypeCustom).toBe('Peritaje');
    expect(buildActivityPayload({ ...base, ticketType: 'PREVENTIVO' }, project, {}).ticketTypeCustom).toBeUndefined();
  });

  it('convierte los campos numéricos y omite los vacíos', () => {
    const payload = buildActivityPayload(
      { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', tiempoEstimadoMin: '45', tiempoMaximoMin: '' },
      project,
      {},
    );
    expect(payload.projectId).toBe(11);
    expect(payload.responsableId).toBe(8);
    expect(payload.tiempoEstimadoMin).toBe(45);
    expect(payload.tiempoMaximoMin).toBeUndefined();
  });

  it('el cliente lo pone el proyecto, no el formulario', () => {
    const payload = buildActivityPayload(
      { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', clientId: '999' },
      project,
      {},
    );
    expect(payload.clientId).toBe(77);
  });

  it('al crear fija el estatus y el autor; al editar no los toca', () => {
    const form = { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8' };
    const creado = buildActivityPayload(form, project, { userId: 3 });
    expect(creado.estatus).toBe('Pendiente');
    expect(creado.creadoPorId).toBe(3);

    const editado = buildActivityPayload(form, project, { userId: 3, isEdit: true });
    expect(editado).not.toHaveProperty('estatus');
    expect(editado).not.toHaveProperty('creadoPorId');
  });

  it('sin hora elegida, la fecha se ancla a la entrada de la oficina (10:00 locales), no a medianoche UTC', () => {
    // El formulario arranca en la entrada de quien ejecuta; sin saberla, la de la oficina.
    const payload = buildActivityPayload(
      { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', fecha: '2026-04-15' },
      project,
      {},
    );
    // 10:00 en CDMX (UTC-6) = 16:00Z.
    expect(payload.fechaInicio).toBe('2026-04-15T16:00:00.000Z');
    expect(payload.fechaEntregaEsperada).toBe('2026-04-15T16:00:00.000Z');
    expect(payload.fechaMaxima).toBe('2026-04-15T16:00:00.000Z');
  });

  it('la hora por omisión es la entrada de quien ejecuta', () => {
    expect(horaDeEntrada('08:00')).toBe('08:00');
    expect(horaDeEntrada(null)).toBe('10:00');
    expect(horaDeEntrada('8:00')).toBe('10:00');
  });

  it('la hora elegida viaja tal cual, en hora local', () => {
    const payload = buildActivityPayload(
      { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', fecha: '2026-04-15', hora: '19:30' },
      project,
      {},
    );
    // 19:30 en CDMX = 01:30Z del dia siguiente: el API recibe el instante correcto.
    expect(payload.fechaInicio).toBe('2026-04-16T01:30:00.000Z');
  });

  it('al reabrir la actividad el formulario recupera la misma fecha y hora local', () => {
    const form = formFromActivityRecord({ fechaInicio: '2026-04-16T01:30:00.000Z' });
    expect(form.fecha).toBe('2026-04-15');
    expect(form.hora).toBe('19:30');
  });

  it('sin fecha no manda fechaInicio', () => {
    const payload = buildActivityPayload({ ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8' }, project, {});
    expect(payload.fechaInicio).toBeUndefined();
  });
});

describe('periodo de la actividad', () => {
  const base = { ...EMPTY_ACTIVITY_FORM, projectId: '11', responsableId: '8', fecha: '2026-09-16' };

  it('periodo multi-día ya no viaja: solo mismo día o desglose', () => {
    const multi = buildActivityPayload({ ...base, periodoFin: '2026-09-25', projectMilestoneId: '101' }, project, {});
    expect(multi).not.toHaveProperty('periodoInicio');
    expect(multi.projectMilestoneId).toBe(101);
    const mismo = buildActivityPayload({ ...base, periodoFin: '2026-09-16', projectMilestoneId: '101' }, project, {});
    expect(mismo.periodoInicio).toBe('2026-09-16');
    expect(mismo.periodoFin).toBe('2026-09-16');
  });

  it('sin día de fin es de un solo momento: al crear no manda periodo', () => {
    const payload = buildActivityPayload(base, project, {});
    expect(payload).not.toHaveProperty('periodoInicio');
    expect(payload).not.toHaveProperty('projectMilestoneId');
  });

  it('al editar sin día de fin lo quita (null)', () => {
    const payload = buildActivityPayload(base, project, { isEdit: true });
    expect(payload.periodoInicio).toBeNull();
    expect(payload.periodoFin).toBeNull();
  });

  it('un fin anterior al inicio no es periodo', () => {
    expect(periodoDelFormulario({ fecha: '2026-09-16', periodoFin: '2026-09-10' })).toBeNull();
    expect(periodoDelFormulario({ fecha: '', periodoFin: '2026-09-10' })).toBeNull();
    expect(periodoDelFormulario({ fecha: '2026-09-16', periodoFin: '2026-09-16' })).toEqual({
      inicio: '2026-09-16',
      fin: '2026-09-16',
    });
  });

  it('la etapa sin proyecto no viaja', () => {
    const payload = buildActivityPayload(
      { ...base, projectMode: 'without_project', projectId: '', projectMilestoneId: '101' },
      undefined,
      {},
    );
    expect(payload).not.toHaveProperty('projectMilestoneId');
  });

  it('al abrir una actividad con periodo, los días salen sin correrse por la zona', () => {
    const form = formFromActivityRecord({
      fechaInicio: '2026-09-17T16:00:00.000Z',
      periodoInicio: '2026-09-16T00:00:00.000Z',
      periodoFin: '2026-09-25T00:00:00.000Z',
      projectMilestoneId: 101,
    });
    expect(form.fecha).toBe('2026-09-16');
    expect(form.periodoFin).toBe('2026-09-25');
    expect(form.projectMilestoneId).toBe('101');
  });
});

describe("hora en 24 h y «¿Quisiste decir p. m.?» (18-11-2026)", () => {
  it("se teclea en 24 h y se completa al salir", async () => {
    const { teclearHora24, completarHora24 } = await import("./ops-activity-form");
    expect(teclearHora24("1211")).toBe("12:11");
    expect(teclearHora24("12:1")).toBe("12:1");
    expect(teclearHora24("9a")).toBe("9");
    expect(completarHora24("9")).toBe("09:00");
    expect(completarHora24("930")).toBe("09:30");
    expect(completarHora24("1646")).toBe("16:46");
    expect(completarHora24("25:00")).toBe("25:00");
    expect(completarHora24("")).toBe("");
  });

  it("a medio borrar se completa con lo que se ve", async () => {
    const { completarHora24 } = await import("./ops-activity-form");
    expect(completarHora24("10:0")).toBe("10:00");
    expect(completarHora24("14:3")).toBe("14:30");
    expect(completarHora24("14:7")).toBe("14:07");
    // Tecleado sin dos puntos se ve «93:0»: sigue siendo 9:30.
    expect(completarHora24("93:0")).toBe("09:30");
  });

  it("una hora a medias no lanza: no hay instante hasta que esté completa (22-12-2026)", async () => {
    const { instanteIso } = await import("./ops-activity-form");
    for (const hora of ["1", "14", "14:3", "10:0", "25:70"]) expect(instanteIso("2026-12-22", hora)).toBeNull();
    expect(instanteIso("2026-12-22", "14:30")).toBe("2026-12-22T20:30:00.000Z");
    expect(instanteIso("2026-12-22", "")).toBe("2026-12-22T16:00:00.000Z");
    expect(instanteIso("", "14:30")).toBeNull();
    expect(instanteIso("202612-12-22", "14:30")).toBeNull();
  });

  it("dice la hora como se dice en la calle", async () => {
    const { hora12Texto } = await import("./ops-activity-form");
    expect(hora12Texto("12:11")).toBe("12:11 p. m.");
    expect(hora12Texto("16:46")).toBe("4:46 p. m.");
    expect(hora12Texto("00:11")).toBe("12:11 a. m.");
  });

  it("pregunta solo con madrugada, para hoy y capturando de día (casos reales AN-0590 y AN-0586)", async () => {
    const { horaQuizaPm } = await import("./ops-activity-form");
    const mediodia = new Date(2026, 10, 18, 12, 12);
    expect(horaQuizaPm("00:11", "2026-11-18", mediodia)).toBe("12:11");
    expect(horaQuizaPm("04:46", "2026-11-18", mediodia)).toBe("16:46");
    expect(horaQuizaPm("00:00", "2026-11-18", new Date(2026, 10, 18, 11, 30))).toBe("12:00");
    // Tarde o mañana normal: nada que preguntar.
    expect(horaQuizaPm("12:11", "2026-11-18", mediodia)).toBeNull();
    expect(horaQuizaPm("06:30", "2026-11-18", mediodia)).toBeNull();
    // Otro día, o capturando de noche (turno nocturno): no se pregunta.
    expect(horaQuizaPm("02:00", "2026-11-19", mediodia)).toBeNull();
    expect(horaQuizaPm("02:00", "2026-11-18", new Date(2026, 10, 18, 1, 30))).toBeNull();
  });
});

describe('«Sistema» de la actividad (20-12-2026)', () => {
  const base = { ...EMPTY_ACTIVITY_FORM, titulo: 'Cámaras', projectId: '11', responsableId: '8' };

  it('viaja con la actividad: el de la lista tal cual y «Otro» limpio', () => {
    expect(buildActivityPayload(base, project, { userId: 3, sistema: 'Control de acceso' }).sistema).toBe('Control de acceso');
    expect(buildActivityPayload(base, project, { userId: 3, sistema: 'Otro:  Cercas   eléctricas ' }).sistema).toBe('Otro: Cercas eléctricas');
  });

  it('sin sistema, al crear no manda la llave; al editar, vacío lo quita', () => {
    expect('sistema' in buildActivityPayload(base, project, { userId: 3 })).toBe(false);
    expect('sistema' in buildActivityPayload(base, project, { userId: 3, sistema: '' })).toBe(false);
    expect(buildActivityPayload(base, project, { isEdit: true, sistema: '' }).sistema).toBeNull();
    expect('sistema' in buildActivityPayload(base, project, { isEdit: true })).toBe(false);
  });
});
