import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { ActivitiesController } from '../activities/activities.controller';
import { ProyectosProfesionalController } from '../projects/proyectos-profesional.controller';
import { VehiclesController } from '../vehicles/vehicles.controller';
import { PERMISSIONS } from '../common/permissions';
import { ROLES } from '../common/rbac/roles.v2';
import { checkUrlAccess } from '../common/rbac/url-matrix';
import { TIPOS_REGISTRO, type ClaveTipo } from '../common/registros/tipos-registro';
import type { EntradaExpediente } from '../common/expediente/expediente';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  CAMPOS_DESHACIBLES,
  CODIGO_CAMBIO_DE_DIA,
  GUARDAS_DE_EDICION,
  MENSAJE_CAMBIO_DE_DIA,
  camposQueYaCambiaron,
  camposSinDevolver,
  entradaQueLaDeshizo,
  esChoqueDeDia,
  esTipoDeshacible,
  evaluarCamposDeEntrada,
  mensajeYaCambio,
  obstaculoDeCambioDeDia,
  puedeEditarPorGuardas,
  quienCambioDespues,
  valoresParaEditarActividad,
  type TipoDeshacible,
} from './deshacer-historial-reglas';

const entrada = (id: number, extra: Partial<EntradaExpediente> = {}): EntradaExpediente => ({
  id,
  at: '2026-11-29T18:00:00.000Z',
  tipo: 'Activity',
  registroId: 5,
  clase: 'cambio',
  origen: 'web',
  autor: { id: 3, nombre: 'Ana Pérez' },
  campos: [{ campo: 'titulo', antes: 'A', despues: 'B' }],
  nota: null,
  motor: null,
  ...extra,
});

describe('la lista blanca (a)', () => {
  const tipos = Object.keys(CAMPOS_DESHACIBLES) as TipoDeshacible[];

  it('son solo estos tres tipos: agregar uno es una decisión que cambia esta prueba', () => {
    expect(tipos.sort()).toEqual(['Activity', 'OperationalProject', 'VehicleAsset']);
  });

  it('ningún tipo es de la lista roja y todos existen en el catálogo', () => {
    for (const tipo of tipos) {
      expect(TIPOS_REGISTRO[tipo]).toBeDefined();
      expect(TIPOS_REGISTRO[tipo].rojo).not.toBe(true);
    }
    for (const rojo of ['Viatico', 'Expense', 'EmployeePayment', 'User'] as ClaveTipo[]) {
      expect(esTipoDeshacible(rojo)).toBe(false);
    }
    // Tampoco las cotizaciones ni los clientes: dinero y datos fiscales.
    expect(esTipoDeshacible('Cotizacion')).toBe(false);
    expect(esTipoDeshacible('ServiceClient')).toBe(false);
    expect(esTipoDeshacible('toString')).toBe(false);
    expect(esTipoDeshacible(undefined)).toBe(false);
  });

  it('cada campo permitido es un campo que el catálogo sigue, y ninguno es dinero', () => {
    for (const tipo of tipos) {
      const def = TIPOS_REGISTRO[tipo];
      for (const campo of CAMPOS_DESHACIBLES[tipo] as readonly string[]) {
        expect(def.camposSeguidos).toContain(campo);
        expect(def.campos[campo]).toBeDefined();
        expect(def.campos[campo]!.clase).not.toBe('dinero');
        expect(def.campos[campo]!.clase).not.toBe('minutos');
      }
    }
  });

  it('lo que se dejó fuera a propósito sigue fuera: estados, quién la lleva, tiempos y dinero', () => {
    const fuera: Record<TipoDeshacible, string[]> = {
      Activity: ['estatus', 'responsableId', 'tiempoEstimadoMin', 'complejidad'],
      OperationalProject: ['status', 'clientId', 'budgetAmount'],
      VehicleAsset: ['estatus'],
    };
    for (const tipo of tipos) {
      for (const campo of fuera[tipo]) expect(CAMPOS_DESHACIBLES[tipo] as readonly string[]).not.toContain(campo);
    }
  });
});

describe('evaluarCamposDeEntrada', () => {
  it('una entrada con campos permitidos se puede devolver, con su antes y su después', () => {
    const r = evaluarCamposDeEntrada('Activity', entrada(1));
    expect(r).toEqual({ ok: true, campos: [{ campo: 'titulo', antes: 'A', despues: 'B' }] });
  });

  it('todo o nada: un campo prohibido junto a uno permitido niega la entrada y dice cuál', () => {
    const r = evaluarCamposDeEntrada('Activity', entrada(1, { campos: [{ campo: 'titulo', antes: 'A', despues: 'B' }, { campo: 'estatus', antes: 'Pendiente', despues: 'En Proceso' }] }));
    expect(r).toMatchObject({ ok: false, codigo: 'CAMPO_NO_DESHACIBLE' });
    expect((r as { mensaje: string }).mensaje).toContain('Estado');
    expect((r as { mensaje: string }).mensaje).not.toContain('Título');
  });

  it('un campo que ni el catálogo sigue se niega aunque el nombre suene inocente', () => {
    expect(evaluarCamposDeEntrada('VehicleAsset', entrada(1, { campos: [{ campo: 'kilometraje', antes: 1, despues: 2 }] }))).toMatchObject({ ok: false, codigo: 'CAMPO_NO_DESHACIBLE' });
  });

  it('sin campos no hay qué devolver', () => {
    expect(evaluarCamposDeEntrada('Activity', entrada(1, { campos: [] }))).toMatchObject({ ok: false, codigo: 'SIN_CAMPOS' });
  });

  it('un texto que el Historial cortó (más de 300 caracteres) no se devuelve a medias', () => {
    const cortado = `${'x'.repeat(300)}…`;
    expect(evaluarCamposDeEntrada('Activity', entrada(1, { campos: [{ campo: 'titulo', antes: cortado, despues: 'B' }] }))).toMatchObject({ ok: false, codigo: 'VALOR_CORTADO' });
    expect(evaluarCamposDeEntrada('Activity', entrada(1, { campos: [{ campo: 'titulo', antes: 'x'.repeat(300), despues: 'B' }] })).ok).toBe(true);
  });
});

describe('(b) el valor de hoy contra el «después»', () => {
  const campos = [
    { campo: 'fechaMaxima', antes: '2026-11-30T17:00:00.000Z', despues: '2026-12-01T17:00:00.000Z' },
    { campo: 'titulo', antes: 'A', despues: 'B' },
  ];

  it('sigue igual: nada cambió (las fechas se comparan como las guarda el Historial)', () => {
    expect(camposQueYaCambiaron({ fechaMaxima: new Date('2026-12-01T17:00:00.000Z'), titulo: 'B' }, campos)).toEqual([]);
  });

  it('dice qué campos cambiaron después', () => {
    expect(camposQueYaCambiaron({ fechaMaxima: new Date('2026-12-02T17:00:00.000Z'), titulo: 'B' }, campos)).toEqual(['fechaMaxima']);
    expect(camposQueYaCambiaron({ fechaMaxima: new Date('2026-12-02T17:00:00.000Z'), titulo: 'C' }, campos)).toEqual(['fechaMaxima', 'titulo']);
  });

  it('un valor vacío de hoy contra un «después» con valor también es un cambio', () => {
    expect(camposQueYaCambiaron({ fechaMaxima: null, titulo: 'B' }, campos)).toEqual(['fechaMaxima']);
  });

  it('después de editar, lo que no quedó en el «antes» se reporta', () => {
    expect(camposSinDevolver({ fechaMaxima: new Date('2026-11-30T17:00:00.000Z'), titulo: 'B' }, campos)).toEqual(['titulo']);
    expect(camposSinDevolver({ fechaMaxima: new Date('2026-11-30T17:00:00.000Z'), titulo: 'A' }, campos)).toEqual([]);
  });

  it('el mismo valor guardado con otras mayúsculas cuenta como devuelto (la prioridad «Media» se guarda «MEDIA»)', () => {
    const prioridad = [{ campo: 'prioridad', antes: 'Media', despues: 'Alta' }];
    expect(camposSinDevolver({ prioridad: 'MEDIA' }, prioridad)).toEqual([]);
    expect(camposSinDevolver({ prioridad: 'BAJA' }, prioridad)).toEqual(['prioridad']);
  });

  it('el mensaje de «ya cambió» lleva el nombre', () => {
    expect(mensajeYaCambio('Luis García')).toBe('Ya cambió después: no se puede deshacer este cambio sin pisar el de Luis García.');
  });
});

describe('quién cambió después', () => {
  const luis = entrada(3, { autor: { id: 2, nombre: 'Luis García' }, campos: [{ campo: 'titulo', antes: 'B', despues: 'C' }] });
  const regla = entrada(4, { autor: null, origen: 'regla', campos: [{ campo: 'prioridad', antes: 'MEDIA', despues: 'ALTA' }] });
  const original = entrada(2);
  const vieja = entrada(1, { campos: [{ campo: 'titulo', antes: 'Z', despues: 'A' }] });

  it('el autor del cambio más reciente que toca ese campo', () => {
    expect(quienCambioDespues([regla, luis, original, vieja], original, 'titulo')).toBe('Luis García');
  });

  it('un cambio sin autor (regla, IA, sistema) se nombra «Nexara»', () => {
    expect(quienCambioDespues([regla, luis, original], original, 'prioridad')).toBe('Nexara');
  });

  it('si el Historial no explica el cambio, «otra persona»; lo anterior a la entrada no cuenta', () => {
    expect(quienCambioDespues([regla, luis, original, vieja], original, 'fechaMaxima')).toBe('otra persona');
    expect(quienCambioDespues([original, vieja], original, 'titulo')).toBe('otra persona');
  });

  it('una nota o un alta posterior no cuenta como cambio', () => {
    const nota = entrada(5, { clase: 'comentario', campos: [], nota: 'hola' });
    expect(quienCambioDespues([nota, original], original, 'titulo')).toBe('otra persona');
  });
});

describe('(d) y (e): entrada que ya fue deshecha', () => {
  it('sin vínculos, nadie la deshizo', () => {
    expect(entradaQueLaDeshizo([entrada(2), entrada(1)], 1)).toBeNull();
  });

  it('con una entrada viva que la deshace, devuelve su id', () => {
    expect(entradaQueLaDeshizo([entrada(2, { revierteId: 1 }), entrada(1)], 1)).toBe(2);
  });

  it('si esa entrada fue deshecha a su vez, la primera ya se puede deshacer otra vez', () => {
    expect(entradaQueLaDeshizo([entrada(3, { revierteId: 2 }), entrada(2, { revierteId: 1 }), entrada(1)], 1)).toBeNull();
  });
});

describe('(c) quien hoy puede editar: las guardas de la ruta de edición', () => {
  const tipos = Object.keys(GUARDAS_DE_EDICION) as TipoDeshacible[];
  const rbac = (clase: Function, metodo: string) => Reflect.getMetadata('rbac', (clase.prototype as Record<string, unknown>)[metodo] as object);
  const ruta = (clase: Function, metodo: string): string => {
    const base = Reflect.getMetadata('path', clase) as string;
    const propia = Reflect.getMetadata('path', (clase.prototype as Record<string, unknown>)[metodo] as object) as string;
    return `/api/${base}/${propia}`;
  };
  const metodoHttp = (clase: Function, metodo: string) => Reflect.getMetadata('method', (clase.prototype as Record<string, unknown>)[metodo] as object);

  it('hay guardas para cada tipo de la lista blanca, y ninguna de más', () => {
    expect(tipos.sort()).toEqual((Object.keys(CAMPOS_DESHACIBLES) as string[]).sort());
  });

  it('coinciden con los decoradores reales de las rutas que usa la pantalla (si alguien cambia el permiso de la ruta, esta prueba avisa)', () => {
    const rutas: Array<[TipoDeshacible, Function, string, string]> = [
      ['Activity', ActivitiesController, 'update', '/api/activities/:id'],
      ['OperationalProject', ProyectosProfesionalController, 'actualizar', '/api/proyectos/:id'],
      ['VehicleAsset', VehiclesController, 'updateInventory', '/api/vehicles/inventory/:id'],
    ];
    for (const [tipo, controlador, metodo, esperada] of rutas) {
      expect(ruta(controlador, metodo)).toBe(esperada);
      expect(metodoHttp(controlador, metodo)).toBe(RequestMethod.PATCH);
      expect(GUARDAS_DE_EDICION[tipo].metodo).toBe('PATCH');
      expect(GUARDAS_DE_EDICION[tipo].ruta(7)).toBe(esperada.replace(':id', '7'));
      const deLaRuta = rbac(controlador, metodo);
      const declarados = (deLaRuta?.anyPermissions ?? deLaRuta?.permissions ?? []) as string[];
      const guardas = GUARDAS_DE_EDICION[tipo];
      // Con `oLoLleva` la ruta deja pasar el permiso básico y `EditaElProyectoGuard` revisa que lo lleve.
      const conQuienLoLleva = guardas.oLoLleva ? [PERMISSIONS.CONSOLE_ACCESS] : [];
      expect([...guardas.permissions, ...(guardas.oBasta ?? []), ...conQuienLoLleva].sort()).toEqual([...declarados].sort());
    }
  });

  it('super administrador pasa sin más; sin sesión o sin permisos no', () => {
    for (const tipo of tipos) {
      const g = GUARDAS_DE_EDICION[tipo];
      expect(puedeEditarPorGuardas({ id: 1, isSuperAdmin: true }, g, 5)).toBe(true);
      expect(puedeEditarPorGuardas({ id: 1, superadmin: true }, g, 5)).toBe(true);
      expect(puedeEditarPorGuardas(null, g, 5)).toBe(false);
      expect(puedeEditarPorGuardas({}, g, 5)).toBe(false);
      expect(puedeEditarPorGuardas({ id: 1, permissions: [] }, g, 5)).toBe(false);
      expect(puedeEditarPorGuardas({ id: 1, permissions: [...g.permissions] }, g, 5)).toBe(true);
    }
  });

  it('la matriz de URL del rol también manda: la decisión es la de checkUrlAccess y los permisos juntos', () => {
    for (const tipo of tipos) {
      const g = GUARDAS_DE_EDICION[tipo];
      let permitidos = 0;
      let negados = 0;
      for (const rol of Object.values(ROLES)) {
        if (rol === ROLES.SUPER_ADMIN) continue;
        const user = { id: 1, roleKey: rol, permissions: [...g.permissions] };
        const matriz = checkUrlAccess(rol, g.ruta(5), g.metodo).allowed;
        expect(puedeEditarPorGuardas(user, g, 5)).toBe(matriz);
        matriz ? (permitidos += 1) : (negados += 1);
      }
      // La prueba solo vale si la matriz de verdad separa a unos roles de otros.
      expect(permitidos).toBeGreaterThan(0);
      expect(negados).toBeGreaterThan(0);
    }
  });

  it('el permiso solo no basta cuando la matriz de su rol niega la ruta', () => {
    const g = GUARDAS_DE_EDICION.Activity;
    const negado = (Object.values(ROLES) as string[]).find((r) => r !== ROLES.SUPER_ADMIN && !checkUrlAccess(r as never, g.ruta(5), 'PATCH').allowed);
    expect(negado).toBeDefined();
    expect(puedeEditarPorGuardas({ id: 1, roleKey: negado, permissions: [PERMISSIONS.ACTIVITIES_MANAGE] }, g, 5)).toBe(false);
  });
});

describe('la ruta de deshacer en la matriz de URL', () => {
  const ruta = '/api/expediente/Activity/5/entradas/1001/deshacer';

  const RENGLON = '/api/expediente/*/*/entradas/*/deshacer';

  it('todo rol con sesión la alcanza por POST (el servicio decide por registro) y el renglón no abre ningún otro método', () => {
    let porSuRenglon = 0;
    for (const rol of Object.values(ROLES)) {
      const post = checkUrlAccess(rol, ruta, 'POST');
      expect(post.allowed).toBe(true);
      if (rol === ROLES.SUPER_ADMIN) continue;
      if (post.matchedRule === RENGLON) porSuRenglon += 1;
      // Algunos roles leen toda la API (`/api/** GET`): eso es de ellos, no de este renglón, que solo es POST.
      for (const metodo of ['GET', 'PATCH', 'PUT', 'DELETE'] as const) {
        expect(checkUrlAccess(rol, ruta, metodo).matchedRule).not.toBe(RENGLON);
      }
    }
    expect(porSuRenglon).toBeGreaterThan(0);
  });

  it('no abre rutas vecinas: ni un segmento de más ni uno de menos', () => {
    for (const rol of Object.values(ROLES)) {
      if (rol === ROLES.SUPER_ADMIN) continue;
      expect(checkUrlAccess(rol, `${ruta}/x`, 'POST').allowed).toBe(false);
      expect(checkUrlAccess(rol, '/api/expediente/Activity/5/entradas/deshacer', 'POST').allowed).toBe(false);
      expect(checkUrlAccess(rol, '/api/expediente/Activity/5/entradas/1001', 'POST').allowed).toBe(false);
    }
  });
});

describe('las fechas de la actividad y la regla de «un solo día» de la edición real', () => {
  // 15:00Z son las 09:00 de México y 23:00Z las 17:00: los dos del mismo día.
  const INICIO_2 = new Date('2026-12-02T15:00:00.000Z');
  const TARDE_2 = '2026-12-02T23:00:00.000Z';
  const NOCHE_2 = '2026-12-02T21:00:00.000Z';
  const TARDE_9 = '2026-12-09T23:00:00.000Z';

  describe('valoresParaEditarActividad', () => {
    it('sin periodo manda tal cual lo que trae la entrada', () => {
      const valores = { fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2, titulo: 'A' };
      expect(valoresParaEditarActividad(valores)).toEqual(valores);
      expect(valoresParaEditarActividad(valores)).not.toBe(valores);
    });

    it('con periodo en el «antes» manda solo el periodo: la entrega y la fecha máxima las acomoda el servicio', () => {
      expect(
        valoresParaEditarActividad({ periodoInicio: '2026-12-02T00:00:00.000Z', periodoFin: '2026-12-02T00:00:00.000Z', fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2, titulo: 'A' }),
      ).toEqual({ periodoInicio: '2026-12-02T00:00:00.000Z', periodoFin: '2026-12-02T00:00:00.000Z', titulo: 'A' });
    });

    it('si el periodo se AGREGÓ (el «antes» no tenía), se manda vacío y las fechas de antes se devuelven con él', () => {
      const valores = { periodoInicio: null, periodoFin: null, fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2 };
      expect(valoresParaEditarActividad(valores)).toEqual(valores);
    });
  });

  describe('obstaculoDeCambioDeDia (con la validarUnSoloDia real)', () => {
    const esElObstaculo = { codigo: CODIGO_CAMBIO_DE_DIA, mensaje: MENSAJE_CAMBIO_DE_DIA };

    it('el mensaje es claro y no manda a «poner los dos en el mismo día»', () => {
      expect(MENSAJE_CAMBIO_DE_DIA).toMatch(/otro día/);
      expect(MENSAJE_CAMBIO_DE_DIA).toMatch(/no se puede devolver desde aquí/);
      expect(MENSAJE_CAMBIO_DE_DIA).not.toMatch(/mismo día/);
    });

    it('cambio de HORA dentro del mismo día: no hay obstáculo (el inicio de hoy cae en el día de las fechas de antes)', () => {
      expect(obstaculoDeCambioDeDia({ fechaMaxima: NOCHE_2, fechaEntregaEsperada: NOCHE_2 }, { fechaInicio: INICIO_2, fechaMaxima: TARDE_2 })).toBeNull();
    });

    it('cambio de DÍA sin periodo: obstáculo (el inicio de hoy ya está en el día nuevo y el Historial no sabe de dónde venía)', () => {
      const hoy = { fechaInicio: new Date('2026-12-09T15:00:00.000Z'), fechaMaxima: new Date(TARDE_9), fechaEntregaEsperada: new Date(TARDE_9) };
      expect(obstaculoDeCambioDeDia({ fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2 }, hoy)).toEqual(esElObstaculo);
      // Aunque solo venga una de las dos fechas.
      expect(obstaculoDeCambioDeDia({ fechaEntregaEsperada: TARDE_2 }, hoy)).toEqual(esElObstaculo);
    });

    it('la hora de México manda, no la de la fecha universal: 00:30Z del día 3 sigue siendo la noche del 2', () => {
      expect(obstaculoDeCambioDeDia({ fechaMaxima: '2026-12-03T00:30:00.000Z' }, { fechaInicio: INICIO_2, fechaMaxima: TARDE_2 })).toBeNull();
    });

    it('cambio de periodo: se manda solo el periodo y la revisión pasa aunque el inicio de hoy esté en el día nuevo', () => {
      const hoy = { fechaInicio: new Date('2026-12-09T15:00:00.000Z'), fechaMaxima: new Date(TARDE_9), fechaEntregaEsperada: new Date(TARDE_9) };
      expect(
        obstaculoDeCambioDeDia(
          { periodoInicio: '2026-12-02T00:00:00.000Z', periodoFin: '2026-12-02T00:00:00.000Z', fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2 },
          hoy,
        ),
      ).toBeNull();
    });

    it('un periodo que se AGREGÓ y movió la actividad de día: obstáculo al quitarlo (las fechas de antes caen en otro día que el inicio de hoy)', () => {
      const hoy = { fechaInicio: new Date('2026-12-09T15:00:00.000Z'), fechaMaxima: new Date(TARDE_9), fechaEntregaEsperada: new Date(TARDE_9) };
      expect(obstaculoDeCambioDeDia({ periodoInicio: null, periodoFin: null, fechaMaxima: TARDE_2, fechaEntregaEsperada: TARDE_2 }, hoy)).toEqual(esElObstaculo);
    });

    it('si el cambio no toca fechas (título, prioridad…), no hay nada que revisar aunque la actividad sea de varios días', () => {
      const hoy = { fechaInicio: new Date('2026-12-01T15:00:00.000Z'), fechaMaxima: new Date(TARDE_9), fechaEntregaEsperada: new Date(TARDE_9) };
      expect(obstaculoDeCambioDeDia({ titulo: 'A', prioridad: 'ALTA' }, hoy)).toBeNull();
    });

    it('sin inicio de hoy (la columna vacía) no hay contra qué chocar', () => {
      expect(obstaculoDeCambioDeDia({ fechaMaxima: TARDE_2 }, { fechaInicio: null, fechaMaxima: new Date(TARDE_9) })).toBeNull();
    });

    it('solo se atajan los días distintos: otros rechazos de la edición (periodo de varios días) los dice la edición misma', () => {
      expect(obstaculoDeCambioDeDia({ periodoInicio: '2026-12-02T00:00:00.000Z', periodoFin: '2026-12-04T00:00:00.000Z' }, { fechaInicio: INICIO_2 })).toBeNull();
    });
  });

  describe('esChoqueDeDia', () => {
    it('reconoce el 422 con el código de «días distintos» de la edición, y solo ese', () => {
      expect(esChoqueDeDia(new UnprocessableEntityException({ message: 'x', code: 'ACTIVIDAD_DIAS_DISTINTOS' }))).toBe(true);
      expect(esChoqueDeDia(new UnprocessableEntityException({ message: 'x', code: 'ACTIVIDAD_VARIOS_DIAS' }))).toBe(false);
      expect(esChoqueDeDia(new UnprocessableEntityException('texto suelto'))).toBe(false);
      expect(esChoqueDeDia(new Error('boom'))).toBe(false);
      expect(esChoqueDeDia(null)).toBe(false);
      expect(esChoqueDeDia(undefined)).toBe(false);
    });
  });
});
