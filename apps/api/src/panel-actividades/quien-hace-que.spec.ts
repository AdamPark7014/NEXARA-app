import { claseDe, deQuienEs, dondeVive, fraseDe, lugarDe, panel, vertienteDe, type ActividadEnCurso } from './quien-hace-que';

const act = (x: Partial<ActividadEnCurso>): ActividadEnCurso => ({
  id: 1, titulo: 'Instalar cámaras', coreKind: 'obra', cotizacionId: null, projectId: null, proyecto: null, cliente: null, tiempoEstimadoMin: null, ...x,
});

describe('quién hace qué', () => {
  it('dice la frase como la pidió Adam', () => {
    expect(fraseDe('Daniela Pérez', act({ cotizacionId: 9, projectId: 4, proyecto: 'IPADE' }))).toBe('Daniela está haciendo una cotización del proyecto IPADE');
    expect(fraseDe('Luis', act({ cliente: 'La Comer' }))).toBe('Luis está en «Instalar cámaras» de La Comer');
  });

  it('separa vertiente y campo de administrativa', () => {
    expect(vertienteDe(act({ projectId: 3 }))).toBe('PROYECTO');
    expect(vertienteDe(act({ coreKind: 'servicio' }))).toBe('SERVICIO');
    expect(vertienteDe(act({ coreKind: 'tarea' }))).toBe('OPERATIVO');
    expect(claseDe(act({}))).toBe('campo');
    expect(claseDe(act({ coreKind: 'tarea' }))).toBe('administrativa');
  });

  it('suma el tiempo de hoy y avisa si ya se pasó del estimado con la holgura de 10 %', () => {
    const ahora = new Date('2026-12-14T18:00:00Z');
    const r = panel(
      [{ userId: 1, activityId: 1, startedAt: new Date('2026-12-14T17:00:00Z') }, { userId: 2, activityId: 99, startedAt: ahora }],
      new Map([[1, act({ tiempoEstimadoMin: 90 })]]),
      new Map([[1, 'Iván']]),
      new Map([['1:1', 45]]),
      ahora,
    );
    expect(r.enCurso).toHaveLength(1);
    expect(r.enCurso[0]).toMatchObject({ minutos: 105, pasada: true, clase: 'campo', vertiente: 'OPERATIVO' });
    expect(r.cuenta).toEqual({ personas: 1, campo: 1, administrativas: 0 });
  });

  /**
   * Puntos 6.2 y 6.3 (Adam, 13-12-2026): «así como son las actividades de tipo de campo… pues están las comerciales
   * o las que son de oficina. Hay que separar esto, pero por proyecto, por servicio».
   */
  describe('dónde vive cada actividad (6.2, 6.3)', () => {
    it('la de un cliente de servicio es de Servicios aunque su tipo no diga «servicio»', () => {
      expect(vertienteDe({ projectId: null, clientId: 5, coreKind: 'obra' })).toBe('SERVICIO');
    });

    it('con proyecto es de Proyectos aunque también tenga cliente', () => {
      expect(vertienteDe({ projectId: 3, clientId: 5, coreKind: 'servicio' })).toBe('PROYECTO');
    });

    it('sin proyecto ni cliente de servicio es de Operativo', () => {
      expect(vertienteDe({ projectId: null, clientId: null, coreKind: 'obra' })).toBe('OPERATIVO');
    });

    it('armar un plano es administrativa, igual que cotizar', () => {
      expect(claseDe({ coreKind: 'obra', cotizacionId: null, cctvDisenoId: 12 })).toBe('administrativa');
      expect(claseDe({ coreKind: 'obra', cotizacionId: 4 })).toBe('administrativa');
      expect(claseDe({ coreKind: 'obra', cotizacionId: null, cctvDisenoId: null })).toBe('campo');
    });

    it('la de un cliente de proyecto sin su proyecto ligado no se dice «cliente de servicio» (22-12-2026)', () => {
      const a = { projectId: null, clientId: 5, coreKind: 'administrativa', tipoClave: 'proyectos.documentacion', client: { name: 'Escuela Alameda' } };
      expect(dondeVive(a)).toEqual({ clase: 'administrativa', vertiente: 'PROYECTO', deQueEs: 'PROYECTO', lugar: 'Proyectos de Escuela Alameda, falta decir cuál' });
      expect(dondeVive({ ...a, tipoClave: 'comercial.cotizacion' })).toMatchObject({ vertiente: 'OPERATIVO', deQueEs: 'COMERCIAL', lugar: 'Cliente comercial Escuela Alameda' });
      expect(dondeVive({ ...a, tipoClave: 'servicios.documentacion' })).toMatchObject({ vertiente: 'SERVICIO', deQueEs: 'SERVICIO' });
    });

    it('dice el lugar en palabras', () => {
      expect(lugarDe('PROYECTO', 'IPADE', 'La Comer')).toBe('Proyecto IPADE');
      expect(lugarDe('PROYECTO', null, null)).toBe('Proyecto');
      expect(lugarDe('SERVICIO', null, 'TaskUs')).toBe('Servicio de TaskUs');
      expect(lugarDe('SERVICIO', null, null)).toBe('Servicio');
      expect(lugarDe('OPERATIVO', null, null)).toBe('Operativo');
    });

    it('junta clase, vertiente y lugar de una actividad tal como sale de la base', () => {
      expect(
        dondeVive({ projectId: 3, clientId: 5, coreKind: 'obra', cotizacionId: 9, project: { title: ' IPADE ' }, client: { name: 'IPADE AC' } }),
      ).toEqual({ clase: 'administrativa', vertiente: 'PROYECTO', deQueEs: 'PROYECTO', lugar: 'Proyecto IPADE' });
      expect(dondeVive({ projectId: null, clientId: null, coreKind: 'tarea' })).toEqual({ clase: 'administrativa', vertiente: 'OPERATIVO', deQueEs: 'TAREA', lugar: 'Operativo' });
      expect(dondeVive({ projectId: null, clientId: 5, coreKind: 'servicio', client: { name: 'TaskUs' } })).toEqual({
        clase: 'campo', vertiente: 'SERVICIO', deQueEs: 'SERVICIO', lugar: 'Servicio de TaskUs',
      });
    });

    // Adam (17-12-2026): clientes comerciales, «por temas de levantamientos o de entregas de equipo masivas… que se documente por cliente».
    it('lo de un cliente comercial se cuenta como comercial y dice de quién', () => {
      expect(dondeVive({ projectId: null, clientId: null, clienteFinalId: 8, coreKind: 'comercial', clienteFinal: { nombre: ' Hotel Centro ' } })).toEqual({
        clase: 'administrativa', vertiente: 'OPERATIVO', deQueEs: 'COMERCIAL', lugar: 'Cliente comercial Hotel Centro',
      });
      expect(dondeVive({ clienteFinalId: 8, coreKind: 'comercial' })).toMatchObject({ deQueEs: 'COMERCIAL', lugar: 'Cliente comercial' });
    });

    // Adam (17-12-2026): filtrar por proyecto o por cliente («que salgan proyectos o clientes o ninguno»).
    it('dice de qué proyecto y de qué cliente es, con una clave por cliente', () => {
      expect(deQuienEs({ projectId: 3, clientId: 5, project: { title: ' Planta ', client: { id: 5, name: 'ANFORA' } } })).toEqual({
        proyectoId: 3, proyecto: 'Planta', clienteClave: 'op:5', cliente: 'ANFORA',
      });
      expect(deQuienEs({ projectId: null, clientId: 5, client: { name: 'TaskUs' } })).toEqual({ proyectoId: null, proyecto: null, clienteClave: 'op:5', cliente: 'TaskUs' });
      expect(deQuienEs({ clienteFinalId: 8, clienteFinal: { nombre: 'Hotel Centro' } })).toEqual({ proyectoId: null, proyecto: null, clienteClave: 'cf:8', cliente: 'Hotel Centro' });
      expect(deQuienEs({ projectId: null, clientId: null })).toEqual({ proyectoId: null, proyecto: null, clienteClave: null, cliente: null });
    });

    // Adam (16-12-2026): «que si se desglosen por proyecto o servicio o traslados o tareas».
    it('un traslado se cuenta como traslado aunque viva en su proyecto, y dice de cuál', () => {
      expect(dondeVive({ titulo: 'Traslado Tlaxcala', projectId: 3, coreKind: 'tarea', project: { title: 'Planta Tlaxcala' } })).toEqual({
        clase: 'campo', vertiente: 'PROYECTO', deQueEs: 'TRASLADO', lugar: 'Traslado del proyecto Planta Tlaxcala',
      });
      expect(dondeVive({ titulo: 'Traslado a oficina', projectId: null, coreKind: 'tarea' })).toMatchObject({ clase: 'campo', deQueEs: 'TRASLADO', lugar: 'Traslado' });
      expect(dondeVive({ titulo: 'Traslado IPADE', projectId: null, clientId: 5, client: { name: 'IPADE' } })).toMatchObject({ deQueEs: 'TRASLADO', lugar: 'Traslado de IPADE' });
    });
  });
});
