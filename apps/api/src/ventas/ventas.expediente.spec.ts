import 'reflect-metadata';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { runWithTenantAsync } from '../common/tenant/tenant-context';
import { VentasService } from './ventas.service';

/**
 * El historial del cliente en la ficha del padrón.
 *
 * «Editar datos» guarda por `VentasService.updateClient` (la ficha, `SalesClient`), pero el historial que la ficha
 * muestra es el del cliente de operación al que está enlazada (`ServiceClient`): antes esas ediciones no dejaban nada.
 * Ahora quedan ahí, con los campos propios del padrón y sus etiquetas. El historial es un testigo: sin él, o si falla,
 * el cliente se edita exactamente igual.
 */
const EMPRESA = 7;
const AUTOR = { id: 44, email: 'daniela.hernandez@nexara.com.mx', roleKey: 'administrativo' };
/** Dirección general: es quien puede dar el cliente a otro encargado y desactivarlo. */
const DIRECCION = { id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo', isSuperAdmin: true, permissions: ['console.admin'] };

const FICHA = {
  id: 31,
  companyId: EMPRESA,
  name: 'Plaza Dorada',
  legalName: 'Plaza Dorada SA de CV',
  taxId: 'PDO010101AB1',
  fiscalAddress: 'Av. Juárez 5, Puebla',
  fiscalZipCode: '72000',
  fiscalRegime: '601',
  billingEmail: 'pagos@plazadorada.mx',
  billingPhone: '222 111 0000',
  industry: 'Comercio',
  website: 'https://plazadorada.mx',
  status: 'Activo',
  notes: 'Paga a 30 días. Preguntar por Marta.',
  ownerId: 15,
  serviceClientId: 80,
  tipo: 'COMERCIAL',
  sectors: [{ sector: 'COMERCIAL' }],
  documents: [],
  opportunities: [],
  owner: { id: 15, nombre: 'Daniela Hernández', email: 'daniela.hernandez@nexara.com.mx' },
  serviceClient: { id: 80, name: 'Plaza Dorada', isActive: true, accountCode: 'PDO010101AB1' },
};

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

/** Una base de mentira que recuerda lo que se le guarda (Prisma ignora lo `undefined`) y guarda el historial como la de verdad. */
function armar(opciones: { ficha?: Record<string, unknown>; historialFalla?: boolean } = {}) {
  const fila: Record<string, any> = { ...FICHA, ...(opciones.ficha ?? {}) };
  const escritos: Array<Record<string, unknown>> = [];
  const salesClient = {
    findFirst: jest.fn(async () => ({ ...fila })),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      escritos.push(data);
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return { ...fila };
    }),
  };
  const guardadas: Array<Record<string, any>> = [];
  const auditLog = {
    create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
      if (opciones.historialFalla) throw new Error('base del historial caída');
      const nueva = { id: 900 + guardadas.length, createdAt: new Date('2026-11-29T20:00:00Z'), ...data, user: data['userId'] ? { id: data['userId'], nombre: 'Daniela Hernández' } : null };
      guardadas.push(nueva);
      return nueva;
    }),
    findMany: jest.fn(async ({ where }: { where: Record<string, any> }) =>
      guardadas.filter((f) => f['entityType'] === where['entityType'] && f['entityId'] === where['entityId'] && f['companyId'] === where['companyId']),
    ),
  };
  const prisma = {
    salesClient,
    auditLog,
    systemSetting: { findFirst: jest.fn(async () => null) },
    user: { findMany: jest.fn(async ({ where }: any) => [{ id: 15, nombre: 'Daniela Hernández' }, { id: 22, nombre: 'Marco Rosales' }].filter((u) => where.id.in.includes(u.id))) },
    serviceClient: {
      findMany: jest.fn(async () => []),
      findFirst: jest.fn(async ({ where }: any) => ([80, 95].includes(where.id) && where.companyId === EMPRESA ? { id: where.id } : null)),
    },
  };
  const domainEvents = { publishEntityLifecycle: jest.fn() };
  const expediente = new ExpedienteService(prisma as never);
  const construir = (historial?: unknown) =>
    new VentasService(prisma as never, {} as never, {} as never, {} as never, {} as never, domainEvents as never, {} as never, undefined, undefined, historial as never);
  return { prisma, salesClient, auditLog, guardadas, escritos, domainEvents, expediente, conHistorial: construir(expediente), sinHistorial: construir(), construir, fila };
}

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('clientes · «Editar datos» y el historial del cliente', () => {
  it('anota en el historial del cliente de operación lo que cambió, con su autor y su empresa', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(31, { legalName: 'Plaza Dorada del Centro SA de CV', taxId: 'PDC020202CD2', billingEmail: 'cobranza@plazadorada.mx', fiscalZipCode: '72010' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const { data } = auditLog.create.mock.calls[0]![0] as { data: Record<string, any> };
    // Va con el id del cliente de operación (80), no con el de la ficha (31): es el historial que la ficha muestra.
    expect(data).toMatchObject({ entityType: 'ServiceClient', entityId: 80, action: 'EXP', source: 'expediente', companyId: EMPRESA, userId: 44 });
    expect(data['changes']).toEqual({
      v: 1,
      clase: 'cambio',
      origen: 'web',
      campos: {
        legalName: { antes: 'Plaza Dorada SA de CV', despues: 'Plaza Dorada del Centro SA de CV' },
        taxId: { antes: 'PDO010101AB1', despues: 'PDC020202CD2' },
        fiscalZipCode: { antes: '72000', despues: '72010' },
        billingEmail: { antes: 'pagos@plazadorada.mx', despues: 'cobranza@plazadorada.mx' },
      },
    });
  });

  it('cada dato que se corrige en la ficha tiene su lugar: nombre, fiscales, facturación, giro, estado y encargado', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(
      31,
      {
        name: 'Plaza Dorada Puebla',
        legalName: 'Plaza Dorada Puebla SA',
        taxId: 'PDP030303EF3',
        fiscalAddress: 'Blvd. Atlixcáyotl 100',
        fiscalZipCode: '72190',
        fiscalRegime: '603',
        billingEmail: 'facturas@plazadorada.mx',
        billingPhone: '222 999 8888',
        industry: 'Centros comerciales',
        status: 'Inactivo',
        ownerId: 22,
      } as never,
      DIRECCION,
      EMPRESA,
    );
    await vaciar();
    const { data } = auditLog.create.mock.calls[0]![0] as { data: Record<string, any> };
    expect(Object.keys(data['changes'].campos).sort()).toEqual(
      ['billingEmail', 'billingPhone', 'fiscalAddress', 'fiscalRegime', 'fiscalZipCode', 'industry', 'legalName', 'name', 'ownerId', 'status', 'taxId'],
    );
    expect(data['changes'].campos.ownerId).toEqual({ antes: 15, despues: 22 });
    expect(data['changes'].campos.status).toEqual({ antes: 'Activo', despues: 'Inactivo' });
  });

  it('no sigue las notas ni el sitio web, y no registra nada si lo que cambió no se sigue', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(31, { notes: 'Ya no paga a 30 días.', website: 'https://nuevo.plazadorada.mx' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
    // Y cuando sí hay otro cambio, esos textos no se cuelan en lo guardado.
    await conHistorial.updateClient(31, { industry: 'Retail', notes: 'Otra nota privada', website: 'https://otro.mx' } as never, AUTOR, EMPRESA);
    await vaciar();
    const guardado = JSON.stringify(auditLog.create.mock.calls[0]![0]);
    expect(guardado).not.toMatch(/nota privada|Marta|otro\.mx|nuevo\.plazadorada/i);
  });

  it('no registra nada si nada cambió (mismos valores, cuerpo vacío)', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(31, { name: 'Plaza Dorada', taxId: 'PDO010101AB1', status: 'Activo', ownerId: 15 } as never, DIRECCION, EMPRESA);
    await conHistorial.updateClient(31, {} as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('sin cliente de operación enlazado no hay historial que mostrar, y no se anota', async () => {
    const { conHistorial, auditLog, salesClient } = armar({ ficha: { serviceClientId: null } });
    const actualizado = await conHistorial.updateClient(31, { legalName: 'Otra razón social' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect(actualizado.legalName).toBe('Otra razón social');
    expect(salesClient.update).toHaveBeenCalledTimes(1);
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('sin actor conocido se anota sin autor', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(31, { industry: 'Retail' } as never, { roleKey: 'administrativo', email: 'daniela.hernandez@nexara.com.mx' }, EMPRESA);
    await vaciar();
    expect((auditLog.create.mock.calls[0]![0] as any).data.userId).toBeNull();
  });

  it('el origen sale de la petición: con el User-Agent de la app dice «app»', async () => {
    const { conHistorial, auditLog } = armar();
    await runWithTenantAsync({ companyId: EMPRESA, userAgent: 'NexaraApp/1.4.0 (Android 14; SM-A536B)' }, () =>
      conHistorial.updateClient(31, { industry: 'Retail' } as never, AUTOR, EMPRESA),
    );
    await vaciar();
    expect((auditLog.create.mock.calls[0]![0] as any).data.changes.origen).toBe('app');
  });

  it('desactivar y reactivar el cliente también quedan en el historial', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.setClientActive(31, false, DIRECCION, EMPRESA);
    await vaciar();
    await conHistorial.setClientActive(31, true, DIRECCION, EMPRESA);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(2);
    const campos = auditLog.create.mock.calls.map((c) => (c[0] as any).data.changes.campos);
    expect(campos[0]).toEqual({ status: { antes: 'Activo', despues: 'Inactivo' } });
    expect(campos[1]).toEqual({ status: { antes: 'Inactivo', despues: 'Activo' } });
    expect((auditLog.create.mock.calls[0]![0] as any).data).toMatchObject({ entityType: 'ServiceClient', entityId: 80, userId: 1 });
  });

  it('si la ficha pasa a otro cliente de operación, el cambio se anota donde la ficha lo muestra ahora', async () => {
    const { conHistorial, auditLog } = armar();
    await conHistorial.updateClient(31, { serviceClientId: 95, industry: 'Retail' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect((auditLog.create.mock.calls[0]![0] as any).data.entityId).toBe(95);
  });
});

describe('clientes · el historial es un testigo', () => {
  it('sin el servicio del historial, la edición escribe y responde exactamente igual', async () => {
    const con = armar();
    const sin = armar();
    const cuerpo = { legalName: 'Otra razón social', taxId: 'XAXX010101000', status: 'Inactivo', ownerId: 22, notes: 'Nota nueva' } as never;
    const respuestaCon = await con.conHistorial.updateClient(31, cuerpo, DIRECCION, EMPRESA);
    const respuestaSin = await sin.sinHistorial.updateClient(31, cuerpo, DIRECCION, EMPRESA);
    expect(respuestaCon).toEqual(respuestaSin);
    expect(con.escritos).toEqual(sin.escritos);
    expect(con.salesClient.update.mock.calls).toEqual(sin.salesClient.update.mock.calls);
    expect(con.domainEvents.publishEntityLifecycle.mock.calls).toEqual(sin.domainEvents.publishEntityLifecycle.mock.calls);
    expect(sin.auditLog.create).not.toHaveBeenCalled();
  });

  it('si la base del historial falla, la edición responde igual y no queda un rechazo sin manejar', async () => {
    const rechazos: unknown[] = [];
    const alRechazar = (motivo: unknown) => rechazos.push(motivo);
    process.on('unhandledRejection', alRechazar);
    try {
      const { conHistorial, auditLog, salesClient } = armar({ historialFalla: true });
      const actualizado = await conHistorial.updateClient(31, { industry: 'Retail' } as never, AUTOR, EMPRESA);
      await vaciar();
      await vaciar();
      expect(actualizado.industry).toBe('Retail');
      expect(salesClient.update).toHaveBeenCalledTimes(1);
      expect(auditLog.create).toHaveBeenCalled();
      expect(rechazos).toEqual([]);
    } finally {
      process.off('unhandledRejection', alRechazar);
    }
  });

  it('un servicio de historial que truena al llamarlo (síncrono o con promesa rechazada) tampoco tumba la edición', async () => {
    for (const historial of [
      { registrar: jest.fn(() => { throw new Error('truena'); }) },
      { registrar: jest.fn(() => Promise.reject(new Error('rechaza'))) },
    ]) {
      const { construir, salesClient } = armar();
      const actualizado = await construir(historial).updateClient(31, { industry: 'Retail' } as never, AUTOR, EMPRESA);
      await vaciar();
      expect(actualizado.industry).toBe('Retail');
      expect(salesClient.update).toHaveBeenCalledTimes(1);
      expect(historial.registrar).toHaveBeenCalledTimes(1);
    }
  });

  it('con el historial apagado (`piloto.expediente`) no se guarda nada y la edición sigue igual', async () => {
    process.env['EXPEDIENTE'] = '0';
    const { conHistorial, auditLog, salesClient } = armar();
    await conHistorial.updateClient(31, { industry: 'Retail' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect(salesClient.update).toHaveBeenCalledTimes(1);
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});

describe('clientes · lo que se anota se lee en la ficha con etiquetas legibles', () => {
  it('el historial del cliente de operación trae las entradas de la ficha con su título, su etiqueta y sus textos', async () => {
    const { conHistorial, expediente } = armar();
    await conHistorial.updateClient(
      31,
      { legalName: 'Plaza Dorada del Centro SA de CV', fiscalRegime: '603', billingPhone: '222 999 8888', status: 'Inactivo', ownerId: 22 } as never,
      DIRECCION,
      EMPRESA,
    );
    await vaciar();
    const historial = await expediente.consultar('ServiceClient', 80, EMPRESA, DIRECCION);
    expect(historial.entradas).toHaveLength(1);
    const entrada = historial.entradas[0]!;
    expect(entrada.titulo).toBe('cambió cinco datos');
    const porEtiqueta = Object.fromEntries(entrada.campos.map((c) => [c.etiqueta, c]));
    expect(Object.keys(porEtiqueta).sort()).toEqual(['Encargado', 'Estado en el padrón', 'Razón social', 'Régimen fiscal', 'Teléfono de facturación']);
    expect(porEtiqueta['Razón social']).toMatchObject({ antes: 'Plaza Dorada SA de CV', despues: 'Plaza Dorada del Centro SA de CV' });
    // El encargado sale por su nombre, no por su número.
    expect(porEtiqueta['Encargado']).toMatchObject({ antes: 'Daniela Hernández', despues: 'Marco Rosales' });
    expect(porEtiqueta['Estado en el padrón']).toMatchObject({ antes: 'Activo', despues: 'Inactivo' });
  });

  it('un solo dato dice cuál fue, con una frase corta', async () => {
    const { conHistorial, expediente } = armar();
    await conHistorial.updateClient(31, { taxId: 'PDC020202CD2' } as never, AUTOR, EMPRESA);
    await vaciar();
    const { entradas } = await expediente.consultar('ServiceClient', 80, EMPRESA, DIRECCION);
    // El título no lleva el nombre de quien lo hizo: ese va aparte, en `autor`.
    expect(entradas[0]!.titulo).toBe('cambió el RFC');
    expect(entradas[0]!.autor).toEqual({ id: 44, nombre: 'Daniela Hernández' });
  });
});

/**
 * «Editar datos» de la web manda TODOS sus campos en cada guardado, con cadena vacía en lo que está en blanco, y en la
 * base lo que nunca se llenó está en NULL (en producción, los 42 clientes enlazados a un cliente de operación tienen al
 * menos uno). Sin igualar «NULL» con «», el primer guardado de cualquier cliente anotaba un «cambio» de «—» a «—» por
 * cada campo en blanco.
 */
const PAGINA_DEL_CLIENTE = join(__dirname, '..', '..', '..', 'web', 'app', '(panels)', 'erp', 'clientes', '[id]', 'page.tsx');
const conWeb = existsSync(PAGINA_DEL_CLIENTE) ? it : it.skip;

/** Los campos que manda la web: los de `VACIO` en la pantalla de la ficha (todos vacíos), con el nombre puesto. */
function cuerpoDeLaWeb(cambios: Record<string, string> = {}): Record<string, string> {
  const campos = ['name', 'legalName', 'taxId', 'fiscalAddress', 'fiscalZipCode', 'fiscalRegime', 'billingEmail', 'billingPhone', 'notes'];
  return { ...Object.fromEntries(campos.map((c) => [c, ''])), name: 'Plaza Dorada', ...cambios };
}

/** Un cliente de alta rápida: nombre y encargado, y todo lo fiscal y de facturación sin llenar (NULL). */
const SIN_DATOS_FISCALES = {
  legalName: null,
  taxId: null,
  fiscalAddress: null,
  fiscalZipCode: null,
  fiscalRegime: null,
  billingEmail: null,
  billingPhone: null,
  industry: null,
  notes: null,
};

describe('clientes · datos en blanco no son un cambio', () => {
  conWeb('el cuerpo de la prueba trae exactamente los campos que manda la pantalla de la ficha', () => {
    const fuente = readFileSync(PAGINA_DEL_CLIENTE, 'utf8').replace(/\r\n/g, '\n');
    const bloque = /const VACIO = \{(.*?)\};/s.exec(fuente)?.[1] ?? '';
    const queManda = [...bloque.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]!).sort();
    expect(queManda.length).toBeGreaterThan(0);
    expect(Object.keys(cuerpoDeLaWeb()).sort()).toEqual(queManda);
  });

  it('corregir solo el nombre anota solo el nombre, aunque la web mande en blanco todo lo fiscal y de facturación', async () => {
    const { conHistorial, auditLog } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, cuerpoDeLaWeb({ name: 'Plaza Dorada Puebla' }) as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const { campos } = (auditLog.create.mock.calls[0]![0] as { data: { changes: { campos: Record<string, unknown> } } }).data.changes;
    expect(campos).toEqual({ name: { antes: 'Plaza Dorada', despues: 'Plaza Dorada Puebla' } });
  });

  it('guardar sin cambiar nada (la web manda todo en blanco sobre NULL) no anota nada', async () => {
    const { conHistorial, auditLog } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, cuerpoDeLaWeb() as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('la ficha leída después del primer guardado sale limpia: sin renglones «— → —»', async () => {
    const { conHistorial, expediente } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, cuerpoDeLaWeb({ name: 'Plaza Dorada Puebla' }) as never, AUTOR, EMPRESA);
    await vaciar();
    const { entradas } = await expediente.consultar('ServiceClient', 80, EMPRESA, DIRECCION);
    expect(entradas).toHaveLength(1);
    expect(entradas[0]!.titulo).toBe('cambió el nombre');
    expect(entradas[0]!.campos.map((c) => c.etiqueta)).toEqual(['Nombre']);
  });

  it('llenar un dato que estaba en blanco sí se anota, con el antes vacío', async () => {
    const { conHistorial, auditLog } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, cuerpoDeLaWeb({ taxId: 'pdo010101ab1', billingEmail: 'pagos@plazadorada.mx' }) as never, AUTOR, EMPRESA);
    await vaciar();
    const { campos } = (auditLog.create.mock.calls[0]![0] as { data: { changes: { campos: Record<string, unknown> } } }).data.changes;
    // La web manda el RFC en mayúsculas (`toUpperCase`); aquí llega como se escribió.
    expect(campos).toEqual({
      taxId: { antes: null, despues: 'pdo010101ab1' },
      billingEmail: { antes: null, despues: 'pagos@plazadorada.mx' },
    });
  });

  it('vaciar un dato que tenía valor sí se anota: queda de «RFC» a «—»', async () => {
    const { conHistorial, auditLog, expediente } = armar();
    await conHistorial.updateClient(
      31,
      cuerpoDeLaWeb({
        legalName: 'Plaza Dorada SA de CV',
        taxId: '',
        fiscalAddress: 'Av. Juárez 5, Puebla',
        fiscalZipCode: '72000',
        fiscalRegime: '601',
        billingEmail: 'pagos@plazadorada.mx',
        billingPhone: '222 111 0000',
        notes: 'Paga a 30 días. Preguntar por Marta.',
      }) as never,
      AUTOR,
      EMPRESA,
    );
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const { campos } = (auditLog.create.mock.calls[0]![0] as { data: { changes: { campos: Record<string, unknown> } } }).data.changes;
    // Solo el RFC cambió: los demás llegaron con el mismo valor que ya tenían.
    expect(campos).toEqual({ taxId: { antes: 'PDO010101AB1', despues: null } });
    const { entradas } = await expediente.consultar('ServiceClient', 80, EMPRESA, DIRECCION);
    expect(entradas[0]!.titulo).toBe('cambió el RFC');
    expect(entradas[0]!.campos).toEqual([{ campo: 'taxId', etiqueta: 'RFC', antes: 'PDO010101AB1', despues: null }]);
  });

  it('un texto de solo espacios es un texto en blanco', async () => {
    const { conHistorial, auditLog } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, { fiscalAddress: '   ', legalName: '', industry: ' ' } as never, AUTOR, EMPRESA);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('lo en blanco no se disfraza en lo que sí cambió: el estado y el encargado siguen igual', async () => {
    const { conHistorial, auditLog } = armar({ ficha: SIN_DATOS_FISCALES });
    await conHistorial.updateClient(31, { status: 'Inactivo', ownerId: 22, legalName: '' } as never, DIRECCION, EMPRESA);
    await vaciar();
    const { campos } = (auditLog.create.mock.calls[0]![0] as { data: { changes: { campos: Record<string, unknown> } } }).data.changes;
    expect(campos).toEqual({ status: { antes: 'Activo', despues: 'Inactivo' }, ownerId: { antes: 15, despues: 22 } });
  });

  it('igualar los blancos solo cambia lo que se anota: la ficha se guarda con exactamente lo que mandó la web', async () => {
    const con = armar({ ficha: SIN_DATOS_FISCALES });
    const sin = armar({ ficha: SIN_DATOS_FISCALES });
    const cuerpo = cuerpoDeLaWeb({ name: 'Plaza Dorada Puebla' }) as never;
    const respuestaCon = await con.conHistorial.updateClient(31, cuerpo, AUTOR, EMPRESA);
    const respuestaSin = await sin.sinHistorial.updateClient(31, cuerpo, AUTOR, EMPRESA);
    // Las cadenas vacías llegan a la base tal cual: el historial no las toca (solo mira una copia).
    expect(con.escritos[0]).toMatchObject({ legalName: '', taxId: '', fiscalAddress: '', billingEmail: '', fiscalZipCode: '', fiscalRegime: '' });
    expect(con.escritos).toEqual(sin.escritos);
    expect(respuestaCon).toEqual(respuestaSin);
  });
});
