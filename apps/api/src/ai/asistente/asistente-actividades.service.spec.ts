import { AsistenteActividadesService } from './asistente-actividades.service';

/** El aviso de pantalla eran dos frases. La prueba lo cita y exige una. */
const TEXTO_VIEJO = 'No encontré ninguna actividad en el texto. ¿Qué hay que hacer y quién?';
const TEXTO_NUEVO = 'No encontré ninguna actividad en el texto: ¿qué hay que hacer y quién?';

describe('AsistenteActividadesService', () => {
  const uso = {
    modelo: 'claude-haiku-5-5',
    tokensEntrada: 12,
    tokensSalida: 4,
    tokensCacheLeidos: 0,
    tokensCacheEscritos: 0,
    tokensPensamiento: 0,
    usdAprox: 0,
  };

  function armar(salida: unknown) {
    const prisma = {
      serviceClient: { findMany: jest.fn().mockResolvedValue([]) },
      serviceClientBranch: { findMany: jest.fn().mockResolvedValue([]) },
      operationalProject: { findMany: jest.fn().mockResolvedValue([]) },
      activity: { findMany: jest.fn().mockResolvedValue([{ titulo: 'Inventario Toks', branchName: null }]) },
    };
    const users = {
      findOne: jest.fn().mockResolvedValue({ role: 'coordinador' }),
      findAssignableUsers: jest.fn().mockResolvedValue([]),
    };
    const claude = {
      json: jest.fn().mockResolvedValue({ datos: salida, uso }),
    };
    const complejidad = { medianas: jest.fn().mockRejectedValue(new Error('sin base')) };
    const servicio = new AsistenteActividadesService(prisma as never, users as never, claude as never, complejidad as never);
    return { servicio, claude, users };
  }

  it(`cita el texto viejo «${TEXTO_VIEJO}» y lo deja en una frase`, async () => {
    const { servicio, claude } = armar(null);
    const res = await servicio.interpretar('ok gracias', { id: 7, nombre: 'Ana' }, 1);

    expect(res.aclaracion).toBe(TEXTO_NUEVO);
    expect(res.aclaracion).not.toBe(TEXTO_VIEJO);
    expect(res.aclaracion).toContain('No encontré ninguna actividad en el texto');
    expect(res.aclaracion).toContain('hay que hacer y quién');
    expect(res.aclaracion!.split('. ')).toEqual([TEXTO_NUEVO]);
    expect(res.propuestas).toEqual([]);
    expect(claude.json).toHaveBeenCalledWith(expect.objectContaining({ proceso: 'asistente-actividades', companyId: 1 }));
  });

  it('propone tiempo aunque no haya medianas, y separa a dos personas en una sola acción', async () => {
    const { servicio, users } = armar({
      acciones: [{ tipo: 'tarea', sub: 'Entrega', titulo: 'Llevar DVR', detalle: null, quien: 'Ana y Luis', cliente: null, lugar: null, inicio: null, limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: null }],
      aclaracion: null,
    });
    users.findAssignableUsers.mockResolvedValue([
      { id: 1, nombre: 'Ana Ruiz', email: 'ana@x.mx', horaEntrada: null, horaSalida: null },
      { id: 2, nombre: 'Luis Soto', email: 'luis@x.mx', horaEntrada: '08:00', horaSalida: '17:00' },
    ]);
    const res = await servicio.interpretar('que Ana y Luis lleven el DVR', { id: 7, nombre: 'Ana' }, 1);
    expect(res.propuestas.map((p) => p.responsable?.id)).toEqual([1, 2]);
    expect(res.propuestas[0].duracionMin).toBeGreaterThan(0);
    expect(res.propuestas[0].duracionOrigen).toBe('estimada');
  });

  describe('solo para quien escribe (fila 3.17: autoasignarse con IA)', () => {
    const tecnico = { id: 61, nombre: 'Antonio Hernández Ruiz', email: 'antonio.hernandez@nexara.com.mx', roleKey: 'ing_campo' };
    const accionDeOtro = { tipo: 'tarea', sub: 'Entrega', titulo: 'Llevar DVR', detalle: null, quien: 'Luis', cliente: null, lugar: null, inicio: null, limite: null, min: null, prio: 'Media', encargo: 'despacho', comp: null, cant: null };

    function armarPropio(salida: unknown) {
      const a = armar(salida);
      a.users.findOne.mockResolvedValue({ ...tecnico, puesto: 'Técnico', role: { orgRoleKey: null }, tipoContrato: null });
      return a;
    }

    it('la propuesta sale a nombre de quien escribe aunque la IA nombre a otra persona, y no lee a quién puede asignar', async () => {
      const { servicio, users } = armarPropio({ acciones: [accionDeOtro], aclaracion: null });
      const res = await servicio.interpretar('voy a llevar el DVR con Luis', tecnico, 1, { soloParaMi: true });
      expect(users.findAssignableUsers).not.toHaveBeenCalled();
      expect(res.propuestas).toHaveLength(1);
      expect(res.propuestas[0].responsable).toEqual({ id: 61, nombre: 'Antonio Hernández Ruiz' });
      expect(res.propuestas[0].payload).toMatchObject({ responsableId: 61, creadoPorId: 61, assignmentCharge: 'ejecucion' });
      expect(res.propuestas[0].faltantes).not.toContain('responsable');
      expect(res.propuestas[0].ayudantes).toEqual([]);
      // La tarjeta necesita saber quién es y a qué hora entra, sin pedir la lista de personas.
      expect(res.yo).toMatchObject({ id: 61, nombre: 'Antonio Hernández Ruiz', email: 'antonio.hernandez@nexara.com.mx' });
      expect(res.yo).toHaveProperty('horaEntrada');
    });

    it('sin la opción, todo sigue como siempre: reparte entre su gente', async () => {
      const { servicio, users } = armarPropio({ acciones: [accionDeOtro], aclaracion: null });
      users.findAssignableUsers.mockResolvedValue([{ id: 2, nombre: 'Luis Soto', email: 'luis@x.mx', horaEntrada: '08:00', horaSalida: '17:00' }]);
      const res = await servicio.interpretar('que Luis lleve el DVR', tecnico, 1);
      expect(users.findAssignableUsers).toHaveBeenCalled();
      expect(res.propuestas[0].responsable?.id).toBe(2);
      // Quién escribe también llega: la tarjeta lo ofrece para cambiar de persona.
      expect(res.yo).toMatchObject({ id: 61 });
    });

    it('alcance(): lo decide `quien-asigna.ts` con la base', async () => {
      const conGente = (aCargo: number) =>
        new AsistenteActividadesService({ user: { count: jest.fn().mockResolvedValue(aCargo) } } as never, {} as never, {} as never, {} as never);
      await expect(conGente(2).alcance(tecnico)).resolves.toBe('EQUIPO');
      await expect(conGente(0).alcance(tecnico)).resolves.toBe('PROPIO');
      await expect(conGente(0).alcance({ ...tecnico, roleKey: 'rh' })).resolves.toBe('EQUIPO');
    });
  });

  describe('quien reparte también se asigna lo suyo (Adam, 22-12-2026: «que todos puedan asignar con AI sus actividades»)', () => {
    const encargada = { id: 40, nombre: 'Marcela Tovar Ruiz', email: 'marcela.tovar@ejemplo.mx', roleKey: 'arquitecto' };
    const accion = (quien: unknown, titulo = 'Revisar planos del edificio') => ({ tipo: 'proyecto', sub: null, titulo, detalle: null, quien, cliente: null, lugar: null, inicio: null, limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: null, elem: null, duda: null });
    function conEquipo(acciones: unknown[], quien: object = encargada) {
      const a = armar({ acciones, aclaracion: null });
      a.users.findOne.mockResolvedValue({ ...quien, puesto: 'Arquitecta', role: { orgRoleKey: null }, tipoContrato: null });
      a.users.findAssignableUsers.mockResolvedValue([{ id: 2, nombre: 'Bruno Lara', email: 'bruno@ejemplo.mx', roleKey: null, horaEntrada: '08:00', horaSalida: '17:00' }]);
      return a;
    }

    it('«voy a revisar…» queda a su nombre, como ejecución, y la pantalla sabe qué tipos puede darse', async () => {
      const { servicio } = conEquipo([accion(null)]);
      const res = await servicio.interpretar('mañana voy a revisar los planos del edificio', encargada, 1, { version: 2 });
      expect(res.propuestas).toHaveLength(1);
      expect(res.propuestas[0].responsable).toEqual({ id: 40, nombre: 'Marcela Tovar Ruiz' });
      expect(res.propuestas[0].payload).toMatchObject({ responsableId: 40, creadoPorId: 40, assignmentCharge: 'ejecucion' });
      expect(res.propuestas[0].preguntas.map((q) => q.clave)).not.toContain('quien');
      expect(res.yo).toMatchObject({ id: 40, email: 'marcela.tovar@ejemplo.mx' });
      expect(res.opciones.recibe['40']).toEqual(['tarea', 'proyecto', 'obra']);
    });

    it('sin decir que es suyo nunca se le da, ni se le sugiere', async () => {
      const { servicio } = conEquipo([accion(null)]);
      const res = await servicio.interpretar('que alguien revise los planos del edificio', encargada, 1, { version: 2 });
      expect(res.propuestas[0].responsable?.id).not.toBe(40);
      expect(res.propuestas[0].responsableCandidatos.map((c) => c.id)).not.toContain(40);
    });

    it('dirección y las externas no llevan actividades: «yo» no se les asigna y la respuesta no trae `yo`', async () => {
      const externa = { id: 9, nombre: 'Teodora Paz', email: 'teodora.paz@ejemplo.mx', roleKey: 'rh' };
      const { servicio } = conEquipo([accion('yo')], externa);
      const res = await servicio.interpretar('yo voy a revisar los planos', externa, 1, { version: 2 });
      expect(res.propuestas[0].responsable).toBeNull();
      expect(res).not.toHaveProperty('yo');
    });
  });

  describe('lo que se espera (Adam, 22-12-2026: «que la interpretación sea muy rápida»)', () => {
    const sucursal = { id: 5, clientId: 3, name: 'Campus Fresno', branchNumber: null, address: 'Calle 1', city: 'Puebla', state: 'Puebla', latitud: 19.04, longitud: -98.2, client: { name: 'Instituto Fresnedo' } };
    const accion = { tipo: 'proyecto', sub: null, titulo: 'Instalar 4 cámaras', detalle: null, quien: ['Bruno Lara'], cliente: 'Instituto Fresnedo', lugar: 'Campus Fresno', inicio: null, limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: 4, elem: null, duda: null };
    function conRuta(ruta: jest.Mock) {
      const a = armar({ acciones: [accion], aclaracion: null });
      a.users.findAssignableUsers.mockResolvedValue([{ id: 2, nombre: 'Bruno Lara', email: 'joan.sanchez@nexara.com.mx', horaEntrada: '08:00', horaSalida: '17:00' }]);
      const s = a.servicio as any;
      s.prisma.serviceClient.findMany.mockResolvedValue([{ id: 3, name: 'Instituto Fresnedo', salesClients: [{ tipo: 'PROYECTO', sectors: [] }] }]);
      s.prisma.serviceClientBranch.findMany.mockResolvedValue([sucursal]);
      s.estandar = { ruta };
      return a;
    }
    const texto = 'que Bruno instale 4 cámaras en Instituto Fresnedo, Campus Fresno';

    it('las sucursales de Servicios se buscan aquí: a la IA solo le llega la que dijeron', async () => {
      const { servicio, claude } = conRuta(jest.fn(async () => null));
      const contesta = claude.json.getMockImplementation()!;
      claude.json.mockImplementation(async (...x: unknown[]) => {
        const r = await contesta(...x);
        return { ...r, datos: { acciones: [{ ...accion, tipo: 'servicio', sub: 'CORRECTIVO', titulo: 'Revisar 4 cámaras', cliente: 'Neto', lugar: 'Neto 611' }], aclaracion: null } };
      });
      const s = servicio as any;
      s.prisma.serviceClient.findMany.mockResolvedValue([{ id: 75, name: 'Venteks', servicioCliente: { archivadoEn: null }, salesClients: [] }]);
      s.prisma.serviceClientBranch.findMany.mockResolvedValue([]);
      const nombres = ['Lago Azul', 'La Granada', 'Ocotepa', 'Benito Luna', 'San Telmo', 'Las Naranjas', 'Robledal', 'Calle 5'];
      s.prisma.servicioSucursal = {
        findMany: jest.fn().mockResolvedValue(nombres.map((nombre, i) => ({ id: i + 1, clave: String(611 + i), nombre, direccion: `Calle ${i}`, ciudad: 'Puebla', estado: 'Puebla', latitud: null, longitud: null, cliente: { clienteOperacionId: 75 } }))),
      };
      const res = await servicio.interpretar('que Bruno revise 4 cámaras en Neto 611', { id: 7, nombre: 'Ana', email: 'operaciones@nexara.com.mx' }, 1, { version: 4 });
      const enviado = JSON.stringify(claude.json.mock.calls[0]);
      expect(enviado).toContain('Lago Azul');
      expect(enviado).not.toContain('La Granada');
      expect(res.propuestas[0]).toMatchObject({ cliente: { id: 75 }, payload: { branchName: 'Lago Azul', branchNumber: '611' } });
      expect(res.opciones?.sucursales).toHaveLength(8);
      expect(s.prisma.servicioSucursal.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 1, activa: true });
    });

    it('la ruta se pide mientras la IA lee, una sola vez', async () => {
      const orden: string[] = [];
      const ruta = jest.fn(async () => { orden.push('ruta'); return { idaMin: 20, vueltaMin: 22 }; });
      const { servicio, claude } = conRuta(ruta);
      const contesta = claude.json.getMockImplementation()!;
      claude.json.mockImplementation(async (...x: unknown[]) => { await Promise.resolve(); await new Promise((ok) => setTimeout(ok, 5)); orden.push('ia'); return contesta(...x); });
      const res = await servicio.interpretar(texto, { id: 7, nombre: 'Ana', email: 'operaciones@nexara.com.mx' }, 1, { version: 2 });
      expect(orden).toEqual(['ruta', 'ia']);
      expect(ruta).toHaveBeenCalledTimes(1);
      expect(res.propuestas[0].traslado?.minutos).toBe(42);
    });

    it('si la ruta no contesta, la propuesta sale sin los minutos y sin esperar más de un segundo', async () => {
      const { servicio } = conRuta(jest.fn(() => new Promise(() => undefined)));
      const antes = Date.now();
      const res = await servicio.interpretar(texto, { id: 7, nombre: 'Ana', email: 'operaciones@nexara.com.mx' }, 1, { version: 2 });
      expect(Date.now() - antes).toBeLessThan(1500);
      expect(res.propuestas[0].traslado).toMatchObject({ lugar: 'Campus Fresno', minutos: null });
    });

    it('las lecciones vencidas se usan y se recalculan aparte: nadie espera por ellas', async () => {
      const { servicio } = armar({ acciones: [], aclaracion: null });
      const s = servicio as any;
      s.leccionesPorEmpresa.set(1, { hasta: Date.now() - 1, texto: 'LECCIONES DE ANTES' });
      let terminar: (x: string) => void = () => undefined;
      s.calcularLecciones = jest.fn(() => new Promise<string>((ok) => { terminar = ok; }));
      await expect(s.lecciones(1)).resolves.toBe('LECCIONES DE ANTES');
      await expect(s.lecciones(1)).resolves.toBe('LECCIONES DE ANTES');
      expect(s.calcularLecciones).toHaveBeenCalledTimes(1);
      terminar('');
    });
  });

  describe('estado()', () => {
    const conIa = (disponible: boolean) =>
      new AsistenteActividadesService({} as never, {} as never, { disponible: jest.fn().mockReturnValue(disponible) } as never, {} as never);

    it('sin IA trae el motivo y una frase para la pantalla: qué usar en su lugar', () => {
      const e = conIa(false).estado();
      expect(e).toMatchObject({ disponible: false, motivo: 'ia_no_disponible' });
      expect(e.mensaje).toBe('«Asignar con IA» no está disponible por ahora: usa «＋ Asignar» en Mi equipo.');
      expect(typeof e.modelo).toBe('string');
    });

    it('con IA no trae motivo ni mensaje: la respuesta es la de siempre', () => {
      const e = conIa(true).estado();
      expect(e).toEqual({ disponible: true, modelo: expect.any(String) });
      expect(e).not.toHaveProperty('motivo');
      expect(e).not.toHaveProperty('mensaje');
    });
  });
});
