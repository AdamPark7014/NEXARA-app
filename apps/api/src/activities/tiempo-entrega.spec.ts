import { calcularEstandar, reglaDe } from '../ai/estandar/tabla-estandar.js';
import {
  cantidadCreible,
  cantidadDelTitulo,
  completarTiempos,
  entregaCalculada,
  estandarDeLectura,
  jornadaDeHorario,
  minutosDeJornadaRestantes,
  JORNADA_OFICINA,
  parametrosCambiados,
  tipoDelTitulo,
  TRASLADO_APROX,
} from './tiempo-entrega.js';

/** Hora de CDMX (UTC-6) del 29-10-2026. */
/** Una cotización de 1 partida según la tabla vigente (las tarifas las mueve Adam). */
const COTIZACION_1 = calcularEstandar(reglaDe({ coreKind: 'comercial' })!, { cantidad: 1 }).totalMin!;
const cdmx = (hhmm: string) => new Date(`2026-10-29T${hhmm}:00-06:00`);
const hora = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));

describe('tiempo y entrega de toda actividad', () => {
  it('lee la cantidad del título sin confundir horas, años ni porcentajes', () => {
    expect(cantidadDelTitulo('Instalar 4 cámaras en la nave')).toBe(4);
    expect(cantidadDelTitulo('Cotizar 50 partidas')).toBe(50);
    expect(cantidadDelTitulo('Junta a las 10:30 con 3 personas')).toBe(3);
    expect(cantidadDelTitulo('Mantenimientos 2026 Sephora')).toBeNull();
    expect(cantidadDelTitulo('Revisar 2 horas el NVR')).toBeNull();
    expect(cantidadDelTitulo('Apoyo Biblioteca Tlaxcala')).toBeNull();
    // El número de un lugar no es una cantidad.
    expect(cantidadDelTitulo('Tubería y canalización en nave 2')).toBeNull();
    expect(cantidadDelTitulo('Instalar cámaras en planta 1, piso 3')).toBeNull();
    expect(cantidadDelTitulo('Revisar sucursal #12 y local No. 4')).toBeNull();
    expect(cantidadDelTitulo('Cableado de 4 nodos en nave 2')).toBe(4);
  });

  it('la unidad es la que nombra el título: «120 m» son metros, no nodos', () => {
    const canal = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Cableado y canalización', titulo: 'Canalización de 120 m entre naves' }, { cantidad: 120 });
    expect(canal.totalMin).toBe(480);
    expect(canal.unidades).toEqual({ clave: 'metros', cantidad: 120 });
    // Obra: metros, nodos o dispositivos según el título; sin nombrar, la primera (dispositivos).
    expect(estandarDeLectura({ coreKind: 'obra', titulo: 'Tubería de 40 metros en nave 2' }, { cantidad: 40 }).totalMin).toBe(190);
    expect(estandarDeLectura({ coreKind: 'obra', titulo: 'Cableado de 6 nodos' }, { cantidad: 6 }).totalMin).toBe(300);
    expect(estandarDeLectura({ coreKind: 'obra', titulo: 'Instalar 3 cámaras' }, { cantidad: 3 }).unidades).toEqual({ clave: 'dispositivos', cantidad: 3 });
    // «2 jornadas»: días en sitio (topado a 12 h; más de un día va con periodo).
    expect(estandarDeLectura({ coreKind: 'obra', titulo: '2 jornadas de tubería' }, { cantidad: 2 }).totalMin).toBe(720);
  });

  it('el estándar sale de la tabla con lo leído; lo que falta se supone y se dice', () => {
    const instalacion = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Instalación' }, { cantidad: 4 });
    expect(instalacion.totalMin).toBe(30 + 4 * 45);
    expect(instalacion.unidades).toEqual({ clave: 'dispositivos', cantidad: 4 });
    expect(instalacion.supuestos).toEqual([]);

    const sinCantidad = estandarDeLectura({ coreKind: 'comercial' }, {});
    expect(sinCantidad.totalMin).toBe(COTIZACION_1);
    expect(sinCantidad.supuestos[0]).toBe('el título no dice cuántas partidas: se cuenta 1');

    const correctivo = estandarDeLectura({ coreKind: 'servicio', ticketType: 'CORRECTIVO' }, {});
    // Complejidad estándar (120) + traslado aproximado (30 + 30).
    expect(correctivo.totalMin).toBe(120 + TRASLADO_APROX.idaMin + TRASLADO_APROX.vueltaMin);
    expect(correctivo.complejidad).toBe('ESTANDAR');
    expect(correctivo.supuestos).toEqual(['complejidad estándar', 'traslado aproximado (30 min de ida y 30 de vuelta)']);
  });

  it('sin regla, en juntas o guardias: la mediana real del tipo, la agenda o 1 h; nunca sin tiempo', () => {
    expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Apoyo' }, {}).totalMin).toBe(60);
    expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Apoyo' }, {}, { tipicoMin: 132 }).totalMin).toBe(130);
    expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Junta' }, {}, { duracionAgendaMin: 90 }).totalMin).toBe(90);
    expect(estandarDeLectura({ coreKind: null }, {}).totalMin).toBe(60);
  });

  it('«Otro: …» usa el estándar de Otro (1 h) y no da 0', () => {
    expect(reglaDe({ coreKind: 'tarea', ticketTypeCustom: 'Otro: Pintar rack' })?.clave).toBe('tarea:Otro');
    expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Otro: Pintar rack' }, {}).totalMin).toBe(60);
    const alta = completarTiempos(
      {
        coreKind: 'tarea',
        ticketTypeCustom: 'Otro: Pintar rack',
        titulo: 'Pintar rack',
        creadoPorId: 1,
        responsableId: 1,
        fechaInicio: cdmx('10:00').toISOString(),
      },
      { lectura: {}, ahora: cdmx('09:00') },
    );
    expect(alta.error).toBeUndefined();
    expect(alta.cambios.tiempoEstandarMin).toBe(60);
    expect(alta.cambios.tiempoEstimadoMin).toBe(60);
  });

  it('la entrega es el inicio más el tiempo, cuenta la comida y no pasa de la salida', () => {
    expect(hora(entregaCalculada(cdmx('10:00'), 90))).toBe('11:30');
    // Cruza la comida de 15 a 16: una hora más.
    expect(hora(entregaCalculada(cdmx('14:30'), 60))).toBe('16:30');
    // Empieza en la comida: corre desde las 16.
    expect(hora(entregaCalculada(cdmx('15:20'), 30))).toBe('16:30');
    // No pasa de las 18.
    expect(hora(entregaCalculada(cdmx('16:00'), 300))).toBe('18:00');
    // Fuera de la jornada: el tiempo completo.
    expect(hora(entregaCalculada(cdmx('19:00'), 60))).toBe('20:00');
    // De noche no pasa a mañana: la entrega se queda en el mismo día.
    expect(hora(entregaCalculada(cdmx('23:18'), 60))).toBe('23:59');
    expect(hora(entregaCalculada(cdmx('23:57'), 60))).toBe('23:59');
  });

  it('la jornada es la de quien ejecuta: la cuadrilla come de 13 a 14 y sale a las 17', () => {
    const cuadrilla = jornadaDeHorario({ entrada: '08:00', salida: '17:00' });
    expect(cuadrilla).toEqual({ entrada: '08:00', salida: '17:00', comidaDesde: '13:00', comidaHasta: '14:00' });
    // La oficina sale igual con la regla (10:00 + 5 h = 15:00) y sin horario manda la oficina.
    expect(jornadaDeHorario({ entrada: '10:00', salida: '18:00' })).toEqual(JORNADA_OFICINA);
    expect(jornadaDeHorario({ entrada: null, salida: null })).toEqual(JORNADA_OFICINA);
    expect(jornadaDeHorario(null)).toEqual(JORNADA_OFICINA);
    // Sin salida escrita: 8 h más la comida.
    expect(jornadaDeHorario({ entrada: '07:30', salida: null }).salida).toBe('16:30');
    // Quien entra a las 10:00 o después come de 15 a 16 (la ventana fija de asistencia).
    expect(jornadaDeHorario({ entrada: '11:00', salida: '19:00' })).toMatchObject({ comidaDesde: '15:00', comidaHasta: '16:00' });
    expect(jornadaDeHorario({ entrada: '09:00', salida: '18:00' })).toMatchObject({ comidaDesde: '14:00', comidaHasta: '15:00' });

    // No pasa de las 17:00 (antes daba 18:00).
    expect(hora(entregaCalculada(cdmx('15:00'), 180, cuadrilla))).toBe('17:00');
    // Cruza su comida (13–14), no la de la oficina.
    expect(hora(entregaCalculada(cdmx('12:30'), 60, cuadrilla))).toBe('14:30');
    expect(hora(entregaCalculada(cdmx('14:30'), 60, cuadrilla))).toBe('15:30');

    const { cambios } = completarTiempos(
      { coreKind: 'tarea', ticketTypeCustom: 'Apoyo', titulo: 'Peinado de rack', creadoPorId: 1, responsableId: 7, fechaInicio: cdmx('15:30').toISOString() },
      { lectura: {}, tipicoMin: 240, jornada: cuadrilla, ahora: cdmx('09:00') },
    );
    expect(hora(cambios.fechaEntregaEsperada!)).toBe('17:00');
  });

  it('autoasignación: tiempo, estándar, complejidad, unidades y entrega fijos desde el título', () => {
    const { cambios, error } = completarTiempos(
      {
        coreKind: 'tarea',
        ticketTypeCustom: 'Instalación',
        titulo: 'Instalar 2 cámaras',
        creadoPorId: 7,
        responsableId: 7,
        // Lo que mande el cliente no cuenta.
        tiempoEstimadoMin: 600,
        tiempoEstandarMin: 600,
        complejidad: 'CRITICA',
        unidades: { clave: 'dispositivos', cantidad: 20 },
        fechaInicio: cdmx('10:00').toISOString(),
        fechaEntregaEsperada: cdmx('17:00').toISOString(),
        estandarCambiadoMotivo: 'porque sí',
      },
      { lectura: { cantidad: 2, complejidad: 'BASICA' }, ahora: cdmx('09:00') },
    );
    expect(error).toBeUndefined();
    expect(cambios).toMatchObject({
      tiempoEstimadoMin: 120,
      tiempoEstandarMin: 120,
      // La del título, no la CRITICA que mandó el cliente.
      complejidad: 'BASICA',
      complejidadSugerida: 'BASICA',
      unidades: { clave: 'dispositivos', cantidad: 2 },
      estandarCambiadoMotivo: null,
    });
    expect(hora(cambios.fechaEntregaEsperada!)).toBe('12:00');
    expect(cambios.fechaMaxima).toBe(cambios.fechaEntregaEsperada);
  });

  it('autoasignación sin inicio: la entrega cuenta desde que se crea; con periodo, la pone el periodo', () => {
    const ahora = cdmx('11:00');
    const sinInicio = completarTiempos({ coreKind: 'comercial', creadoPorId: 3, responsableId: 3 }, { lectura: {}, ahora });
    expect(new Date(sinInicio.cambios.fechaEntregaEsperada!).getTime() - ahora.getTime()).toBe(COTIZACION_1 * 60_000);
    const conPeriodo = completarTiempos(
      { coreKind: 'comercial', creadoPorId: 3, responsableId: 3, periodoInicio: '2026-10-29', periodoFin: '2026-10-31' },
      { lectura: {}, ahora },
    );
    expect(conPeriodo.cambios.fechaEntregaEsperada).toBeUndefined();
    expect(conPeriodo.cambios.tiempoEstimadoMin).toBe(COTIZACION_1);
  });

  it('asignada a otro: se respeta lo que puso quien asigna y solo se llena lo que falta', () => {
    const ahora = cdmx('09:00');
    const completa = completarTiempos(
      {
        coreKind: 'comercial',
        creadoPorId: 1,
        responsableId: 9,
        tiempoEstandarMin: 80,
        tiempoEstimadoMin: 80,
        fechaInicio: cdmx('10:00').toISOString(),
        fechaEntregaEsperada: cdmx('10:00').toISOString(),
        fechaMaxima: cdmx('10:00').toISOString(),
      },
      { lectura: {}, ahora },
    );
    expect(completa.cambios.tiempoEstimadoMin).toBe(80);
    // La del formulario (igual al inicio = fin del día) no se toca.
    expect(completa.cambios.fechaEntregaEsperada).toBeUndefined();

    const sinNada = completarTiempos(
      { coreKind: 'tarea', ticketTypeCustom: 'Entrega', creadoPorId: 1, responsableId: 9, fechaInicio: cdmx('10:00').toISOString() },
      { lectura: {}, ahora },
    );
    // Entrega: 15 en el lugar + 60 de traslado aproximado.
    expect(sinNada.cambios).toMatchObject({ tiempoEstimadoMin: 75, tiempoEstandarMin: 75 });
    expect(hora(sinNada.cambios.fechaEntregaEsperada!)).toBe('11:15');

    // Con tiempo propio y sin estándar del cliente: el tiempo se respeta y el estándar se calcula.
    const conTiempo = completarTiempos(
      { coreKind: 'tarea', ticketTypeCustom: 'Entrega', creadoPorId: 1, responsableId: 9, tiempoEstimadoMin: 30 },
      { lectura: {}, ahora },
    );
    expect(conTiempo.error).toBeUndefined();
    expect(conTiempo.cambios).toMatchObject({ tiempoEstimadoMin: 30, tiempoEstandarMin: 75 });

    // Solo una de las dos fechas: se copia a la otra.
    const soloMaxima = completarTiempos(
      { coreKind: 'comercial', creadoPorId: 1, responsableId: 9, tiempoEstimadoMin: 30, fechaMaxima: cdmx('13:00').toISOString() },
      { lectura: {}, ahora },
    );
    expect(soloMaxima.cambios.fechaEntregaEsperada).toBe(cdmx('13:00').toISOString());
  });

  it('quien conocía el estándar y puso otro tiempo tiene que decir por qué', () => {
    const base = { coreKind: 'comercial', creadoPorId: 1, responsableId: 9, tiempoEstandarMin: 80, tiempoEstimadoMin: 120 };
    expect(completarTiempos(base, { lectura: {}, ahora: cdmx('09:00') }).error).toMatch(/escribe por qué/);
    expect(completarTiempos({ ...base, estandarCambiadoMotivo: 'Son partidas especiales' }, { lectura: {}, ahora: cdmx('09:00') }).error).toBeUndefined();
  });

  it('solo cuentan como cambio los parámetros que llegan distintos a lo guardado', () => {
    const prev = {
      tiempoEstimadoMin: 60,
      fechaEntregaEsperada: new Date('2026-10-29T18:00:00Z'),
      unidades: { clave: 'partidas', cantidad: 3 },
      complejidad: null,
    };
    expect(parametrosCambiados(prev, { tiempoEstimadoMin: 60, fechaEntregaEsperada: '2026-10-29T18:00:00.000Z', titulo: 'otro' })).toEqual([]);
    expect(parametrosCambiados(prev, { unidades: { clave: 'partidas', cantidad: 3 }, complejidad: undefined })).toEqual([]);
    expect(parametrosCambiados(prev, { tiempoEstimadoMin: 90, fechaEntregaEsperada: '2026-10-29T20:00:00.000Z' })).toEqual([
      'tiempoEstimadoMin',
      'fechaEntregaEsperada',
    ]);
  });

  describe('modelo medido contra el tiempo real (29-10)', () => {
    it('lo que ya tomó el mismo título manda (2+ veces), salvo la duración de una junta', () => {
      const historial = { minutos: 432, veces: 6, propio: true };
      const apoyo = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación', titulo: 'Apoyo Biblioteca Tlaxcala' }, {}, { historial });
      expect(apoyo.totalMin).toBe(430);
      expect(apoyo.desglose[0].concepto).toBe('Lo que ha tomado este mismo título (mediana de 6 veces, tuyas)');
      // Una sola vez no basta.
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación' }, { cantidad: 2 }, { historial: { ...historial, veces: 1 } }).totalMin).toBe(40);
      // La junta dura lo que dice la agenda.
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Junta' }, {}, { duracionAgendaMin: 60, historial }).totalMin).toBe(60);
    });

    it('sin cantidad en el título, la mediana real del tipo en vez de «1 unidad»', () => {
      const r = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación' }, {}, { tipicoMin: 182 });
      expect(r.totalMin).toBe(180);
      expect(r.desglose).toEqual([{ concepto: 'Reporte / documentación: tiempo típico', minutos: 180 }]);
      expect(r.supuestos).toEqual(['el título no dice cuántos reportes: tiempo típico del tipo']);
      // Con cantidad manda la tabla; sin mediana del tipo, 1 unidad como antes.
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación' }, { cantidad: 2 }, { tipicoMin: 182 }).totalMin).toBe(40);
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación' }, {}).totalMin).toBe(20);
    });

    it('infraestructura sin cantidad (obra, instalación, cableado): una jornada en obra de 8 h', () => {
      const obra = estandarDeLectura({ coreKind: 'obra' }, {}, { tipicoMin: 182 });
      expect(obra.totalMin).toBe(480);
      // La jornada no lleva la base de 30 min de la obra.
      expect(obra.desglose).toEqual([{ concepto: '1 jornada en sitio × 480 min', minutos: 480 }]);
      expect(obra.unidades).toEqual({ clave: 'jornadas', cantidad: 1 });
      expect(obra.supuestos).toEqual(['el título no dice cuántos dispositivos: una jornada en obra']);
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Instalación' }, {}).totalMin).toBe(480);
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Cableado y canalización' }, {}).totalMin).toBe(480);
      // Con cantidad, por pieza como siempre.
      expect(estandarDeLectura({ coreKind: 'obra' }, { cantidad: 3 }).totalMin).toBe(165);
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Instalación' }, { cantidad: 2 }).totalMin).toBe(120);
      // Lo que ya tomó el mismo título manda sobre la jornada.
      expect(estandarDeLectura({ coreKind: 'obra', titulo: 'Tubería nave 2' }, {}, { historial: { minutos: 300, veces: 3, propio: false } }).totalMin).toBe(300);
      // La cuadrilla entra a las 8: la jornada en obra entrega a las 17:00.
      const cuadrilla = jornadaDeHorario({ entrada: '08:00', salida: '17:00' });
      expect(hora(entregaCalculada(cdmx('08:00'), 480, cuadrilla))).toBe('17:00');
      // Lo administrativo no cambia, ni lo comercial con palabras de obra.
      expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Trámite' }, {}).totalMin).toBe(90);
      expect(tipoDelTitulo({ coreKind: 'comercial', ticketTypeCustom: 'COMERCIAL', titulo: 'Cotizar tubería y charola' })).toBeNull();
    });

    it('si el título dice otro trabajo se calcula como ese tipo (sin cambiar el elegido)', () => {
      expect(tipoDelTitulo({ coreKind: 'tarea', ticketTypeCustom: 'Preparación de equipo', titulo: 'Montado de tubería y charola' })).toEqual({
        coreKind: 'tarea',
        ticketTypeCustom: 'Cableado y canalización',
      });
      const r = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Preparación de equipo', titulo: 'Montado de tubería y charola' }, { cantidad: 4 });
      // 4 nodos × 45, no los 15 min de «Preparación de equipo».
      expect(r.totalMin).toBe(180);
      expect(r.supuestos[0]).toBe('el título es de cableado y canalización: se calcula como tal');
      expect(tipoDelTitulo({ coreKind: 'servicio', ticketType: 'CORRECTIVO', titulo: 'Revisar cableado del DVR' })).toBeNull();
      expect(tipoDelTitulo({ coreKind: 'tarea', ticketTypeCustom: 'Cableado y canalización', titulo: 'Cableado de 4 nodos' })).toBeNull();
    });

    it('la autoasignación usa el historial del título cuando lo hay', () => {
      const { cambios } = completarTiempos(
        { coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación', titulo: 'Apoyo Biblioteca Tlaxcala', creadoPorId: 7, responsableId: 7, fechaInicio: cdmx('10:00').toISOString() },
        { lectura: {}, historial: { minutos: 420, veces: 5, propio: true }, ahora: cdmx('09:00') },
      );
      expect(cambios).toMatchObject({ tiempoEstimadoMin: 420, tiempoEstandarMin: 420 });
      // 10:00 + 7 h con la comida: pasa de las 18:00, se topa en la salida.
      expect(hora(cambios.fechaEntregaEsperada!)).toBe('18:00');
    });
  });
});

describe('tiempo: persona, parecidos y lo que queda de jornada (02-11)', () => {
  const instalacion = { coreKind: 'tarea', ticketTypeCustom: 'Instalación', titulo: 'Instalación en biblioteca' };

  it('lo que queda de jornada no cuenta la comida ni lo de antes de entrar', () => {
    expect(minutosDeJornadaRestantes(cdmx('09:00'))).toBe(420);
    expect(minutosDeJornadaRestantes(cdmx('14:00'))).toBe(180);
    // En la comida cuenta desde que acaba.
    expect(minutosDeJornadaRestantes(cdmx('15:30'))).toBe(120);
    expect(minutosDeJornadaRestantes(cdmx('17:00'))).toBe(60);
    expect(minutosDeJornadaRestantes(cdmx('18:00'))).toBeNull();
  });

  it('sin cantidad en el título, lo que le toma a la persona va antes que la tabla', () => {
    const r = estandarDeLectura(instalacion, {}, { personaTipo: { minutos: 197, veces: 4 } });
    expect(r.totalMin).toBe(195);
    expect(r.desglose[0].concepto).toBe('Lo que te toma este tipo de trabajo (mediana de 4 veces)');
  });

  it('con cantidad en el título manda la tarifa, ni persona ni tope', () => {
    const r = estandarDeLectura({ coreKind: 'comercial', titulo: 'Cotización de 50 partidas' }, { cantidad: 50 }, {
      personaTipo: { minutos: 60, veces: 9 },
      quedaDeJornadaMin: 30,
    });
    expect(r.totalMin).toBe(240);
  });

  it('un «1» de la lectura sin nada que lo diga en el título no cuenta como cantidad', () => {
    expect(cantidadCreible(1, 'Reporte fotográfico de biblioteca')).toBeNull();
    expect(cantidadCreible(1, 'Instalar una cámara')).toBe(1);
    expect(cantidadCreible(1, 'Revisar 1 equipo')).toBe(1);
    expect(cantidadCreible(4, 'Instalar cuatro cámaras')).toBe(4);
    expect(cantidadCreible(null, 'Instalar 4 cámaras')).toBeNull();
    const reporte = { coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación', titulo: 'Reporte fotográfico de biblioteca' };
    expect(estandarDeLectura(reporte, { cantidad: 1 }, { personaTipo: { minutos: 240, veces: 6 } }).totalMin).toBe(240);
    expect(estandarDeLectura(reporte, { cantidad: 1 }, { tipicoMin: 300 }).totalMin).toBe(300);
    expect(estandarDeLectura({ ...reporte, titulo: 'Reporte de 2 sitios' }, { cantidad: 2 }, { personaTipo: { minutos: 240, veces: 6 } }).totalMin).toBe(40);
  });

  it('el título igual gana, y los parecidos lo dicen en el desglose', () => {
    const igual = estandarDeLectura(instalacion, {}, { historial: { minutos: 100, veces: 2, propio: true }, personaTipo: { minutos: 300, veces: 9 } });
    expect(igual.totalMin).toBe(100);
    const parecidos = estandarDeLectura(instalacion, {}, { historial: { minutos: 100, veces: 3, propio: false, parecidos: true } });
    expect(parecidos.desglose[0].concepto).toBe('Lo que han tomado títulos parecidos (mediana de 3 veces)');
  });

  it('sin cantidad no pasa de lo que queda de jornada, y dice cuánto eran', () => {
    const r = estandarDeLectura(instalacion, {}, { personaTipo: { minutos: 480, veces: 5 }, quedaDeJornadaMin: 92 });
    expect(r.totalMin).toBe(90);
    expect(r.desglose).toEqual([{ concepto: 'Lo que queda de tu jornada', minutos: 90 }]);
    expect(r.supuestos).toContain('sin ese tope serían 480 min');
    expect(estandarDeLectura(instalacion, {}, { personaTipo: { minutos: 60, veces: 5 }, quedaDeJornadaMin: 92 }).totalMin).toBe(60);
  });

  it('el tope nunca baja de 15 min ni toca una junta con agenda', () => {
    expect(estandarDeLectura(instalacion, {}, { personaTipo: { minutos: 480, veces: 5 }, quedaDeJornadaMin: 3 }).totalMin).toBe(15);
    const junta = estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Junta', titulo: 'Junta semanal' }, {}, { duracionAgendaMin: 120, quedaDeJornadaMin: 30 });
    expect(junta.totalMin).toBe(120);
  });

  it('autoasignada a las 16:00 sin cantidad se topa; asignada a otro sin fecha no, porque puede ser mañana', () => {
    const lectura = {};
    const auto = completarTiempos({ ...instalacion, creadoPorId: 7, responsableId: 7 }, { lectura, personaTipo: { minutos: 480, veces: 5 }, ahora: cdmx('16:00') });
    expect(auto.cambios.tiempoEstimadoMin).toBe(120);
    expect(hora(auto.cambios.fechaEntregaEsperada!)).toBe('18:00');
    const otro = completarTiempos({ ...instalacion, creadoPorId: 1, responsableId: 7 }, { lectura, personaTipo: { minutos: 480, veces: 5 }, ahora: cdmx('16:00') });
    expect(otro.cambios.tiempoEstimadoMin).toBe(480);
    const conPeriodo = completarTiempos(
      { ...instalacion, creadoPorId: 7, responsableId: 7, periodoInicio: '2026-11-03', periodoFin: '2026-11-05' },
      { lectura, personaTipo: { minutos: 480, veces: 5 }, ahora: cdmx('16:00') },
    );
    expect(conPeriodo.cambios.tiempoEstimadoMin).toBe(480);
  });
});

describe('documentos por hojas (queja del 24-12: un Excel de 10 hojas salía en 1 h)', () => {
  const otro = { coreKind: 'tarea', ticketTypeCustom: 'Otro: Documentación' };

  it('cuenta cada hoja con la tarifa de un reporte y no se recorta a lo que queda del día', () => {
    const r = estandarDeLectura({ ...otro, titulo: 'Excel de 10 hojas, master de control de obra' }, {}, { quedaDeJornadaMin: 60, tipicoMin: 60 });
    expect(r.totalMin).toBe(200);
    expect(r.desglose[0].concepto).toBe('10 hojas o entregables × 20 min');
    expect(estandarDeLectura({ ...otro, titulo: 'Master de control de obra', indicaciones: 'excel con 10 hojas' }, {}).totalMin).toBe(200);
  });

  it('si no dice cuántas, lo pide en el desglose', () => {
    const r = estandarDeLectura({ ...otro, titulo: 'Excel master de control de obra' }, {});
    expect(r.totalMin).toBe(60);
    expect(r.supuestos.join(' ')).toContain('no dice cuántas hojas');
  });

  it('imprimir o firmar hojas no es hacerlas, y una instalación no se toca', () => {
    expect(estandarDeLectura({ ...otro, titulo: 'Imprimir 10 hojas del manual' }, {}).totalMin).toBe(60);
    expect(estandarDeLectura({ coreKind: 'tarea', ticketTypeCustom: 'Instalación', titulo: 'Instalar 2 cámaras según manual de 10 hojas' }, { cantidad: 2 }).totalMin).toBe(120);
  });
});
