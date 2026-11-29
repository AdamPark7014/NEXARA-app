import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { runWithTenantAsync } from '../common/tenant/tenant-context';
import { ServiceClientsController } from './service-clients.controller';
import { ServiceClientsService } from './service-clients.service';

/**
 * El historial del cliente: al editarlo queda quién cambió el nombre, si está activo, el contacto o el código de
 * cuenta, con su antes y su después. Lo demás (dirección, ciudad, logo, acceso al portal) no se sigue. El historial es
 * un testigo: sin él, o si falla, el cliente se edita exactamente igual.
 */
const EMPRESA = 7;

const CLIENTE = {
  id: 5,
  companyId: EMPRESA,
  name: 'Distribuidora del Centro',
  logoUrl: null,
  contactName: 'Marta Ruiz',
  contactEmail: 'marta@centro.example',
  contactPhone: '222 111 0000',
  address: 'Av. Juárez 5',
  city: 'Puebla',
  state: 'Puebla',
  country: 'México',
  accountCode: 'C-100',
  portalEmail: null,
  portalPasswordHash: '$2a$10$HASH-QUE-NUNCA-DEBE-SALIR-EN-EL-HISTORIAL',
  isActive: true,
};

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

/** Una base de mentira que recuerda lo que se le guarda, como la de verdad (Prisma ignora lo `undefined`). */
function armarBase(opciones: { modo?: string | null; clienteDesaparece?: boolean } = {}) {
  const fila: Record<string, unknown> = { ...CLIENTE };
  const serviceClient = {
    findFirst: jest.fn(async () => ({ ...fila })),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      if (opciones.clienteDesaparece) return null;
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return { ...fila };
    }),
  };
  const auditLog = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 900, createdAt: new Date('2026-11-29T20:00:00Z'), ...data, user: null })),
  };
  const systemSetting = { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) };
  const prisma = { serviceClient, auditLog, systemSetting };
  const expediente = new ExpedienteService(prisma as never);
  const conHistorial = new ServiceClientsService(prisma as never, expediente);
  const sinHistorial = new ServiceClientsService(prisma as never);
  return { prisma, serviceClient, auditLog, expediente, conHistorial, sinHistorial };
}

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('clientes · update y el historial', () => {
  it('registra solo lo seguido que cambió, con su autor y su empresa', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, { name: 'Centro Distribuciones', contactPhone: '222 999 8888', address: 'Otra calle 9', city: 'Atlixco' } as never, undefined, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const { data } = auditLog.create.mock.calls[0]![0] as { data: Record<string, any> };
    expect(data).toMatchObject({ entityType: 'ServiceClient', entityId: 5, action: 'EXP', source: 'expediente', companyId: EMPRESA, userId: 44 });
    expect(data['changes']).toEqual({
      v: 1,
      clase: 'cambio',
      origen: 'web',
      campos: {
        name: { antes: 'Distribuidora del Centro', despues: 'Centro Distribuciones' },
        contactPhone: { antes: '222 111 0000', despues: '222 999 8888' },
      },
    });
  });

  it('el estado activo, el contacto y el código de cuenta también entran', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, { isActive: false, contactName: 'Pablo Soto', contactEmail: 'pablo@centro.example', accountCode: 'C-200' } as never, undefined, EMPRESA, 44);
    await vaciar();
    const { data } = auditLog.create.mock.calls[0]![0] as { data: Record<string, any> };
    expect(Object.keys(data['changes'].campos).sort()).toEqual(['accountCode', 'contactEmail', 'contactName', 'isActive']);
    expect(data['changes'].campos.isActive).toEqual({ antes: true, despues: false });
  });

  it('nunca guarda la clave del portal ni nada que no se siga', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, { name: 'Otro nombre', address: 'Otra calle 9' } as never, undefined, EMPRESA, 44);
    await vaciar();
    const guardado = JSON.stringify(auditLog.create.mock.calls[0]![0]);
    expect(guardado).not.toMatch(/HASH|portal|Juárez|Otra calle|logo/i);
  });

  it('no registra nada si nada cambió', async () => {
    const { conHistorial, auditLog } = armarBase();
    // Mismos valores, valores sin cambio de lo seguido (solo dirección y ciudad), y un cuerpo vacío.
    await conHistorial.update(5, { name: 'Distribuidora del Centro', contactPhone: '222 111 0000', isActive: true } as never, undefined, EMPRESA, 44);
    await conHistorial.update(5, { address: 'Otra calle', city: 'Atlixco' } as never, undefined, EMPRESA, 44);
    await conHistorial.update(5, {} as never, undefined, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('el nombre con espacios de más se compara ya recortado: no hay cambio falso', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, { name: '  Distribuidora del Centro  ' } as never, undefined, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('sin actor (otros llamadores) el cambio se registra sin autor', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, { name: 'Nuevo nombre' } as never, undefined, EMPRESA);
    await vaciar();
    expect((auditLog.create.mock.calls[0]![0] as any).data.userId).toBeNull();
  });

  it('el origen sale de la petición: con el User-Agent de la app dice «app»', async () => {
    const { conHistorial, auditLog } = armarBase();
    await runWithTenantAsync({ companyId: EMPRESA, userAgent: 'NexaraApp/1.4.0 (Android 14; SM-A536B)' }, () =>
      conHistorial.update(5, { name: 'Desde la obra' } as never, undefined, EMPRESA, 44),
    );
    await vaciar();
    expect((auditLog.create.mock.calls[0]![0] as any).data.changes.origen).toBe('app');
  });

  it('si el cliente desapareció entre la lectura y el guardado, devuelve null y no anota nada', async () => {
    const { conHistorial, auditLog } = armarBase({ clienteDesaparece: true });
    await expect(conHistorial.update(5, { name: 'Nuevo' } as never, undefined, EMPRESA, 44)).resolves.toBeNull();
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('un cliente de otra empresa no se edita ni se anota', async () => {
    const { conHistorial, serviceClient, auditLog } = armarBase();
    await expect(conHistorial.update(5, { name: 'Nuevo' } as never, undefined, 99, 44)).rejects.toBeInstanceOf(NotFoundException);
    await vaciar();
    expect(serviceClient.update).not.toHaveBeenCalled();
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});

describe('clientes · el historial nunca estorba la edición', () => {
  const cambio = { name: 'Nuevo nombre', contactPhone: '222 000 1111' } as never;

  it('sin el servicio del historial, la edición devuelve y escribe lo mismo que con él', async () => {
    const con = armarBase();
    const sin = armarBase();
    const a = await con.conHistorial.update(5, cambio, undefined, EMPRESA, 44);
    const b = await sin.sinHistorial.update(5, cambio, undefined, EMPRESA, 44);
    expect(a).toEqual(b);
    expect(con.serviceClient.update.mock.calls).toEqual(sin.serviceClient.update.mock.calls);
    await vaciar();
    expect(sin.auditLog.create).not.toHaveBeenCalled();
    expect(con.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('si la base del historial falla, el cliente se edita igual y no queda ningún error suelto', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      const { conHistorial, auditLog } = armarBase();
      auditLog.create.mockRejectedValue(new Error('base caída'));
      const editado = await conHistorial.update(5, cambio, undefined, EMPRESA, 44);
      await vaciar();
      await vaciar();
      expect(editado).toMatchObject({ id: 5, name: 'Nuevo nombre', contactPhone: '222 000 1111' });
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('si el servicio del historial lanza (síncrono) o rechaza, la edición sigue igual', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      for (const roto of [
        { registrar: () => { throw new Error('revienta de golpe'); } },
        { registrar: jest.fn().mockRejectedValue(new Error('revienta después')) },
      ]) {
        const { prisma } = armarBase();
        const servicio = new ServiceClientsService(prisma as never, roto as never);
        await expect(servicio.update(5, cambio, undefined, EMPRESA, 44)).resolves.toMatchObject({ id: 5, name: 'Nuevo nombre' });
      }
      await vaciar();
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('con el historial apagado o en observar no se guarda nada y la edición es la misma', async () => {
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const { conHistorial, auditLog } = armarBase({ modo });
      await expect(conHistorial.update(5, cambio, undefined, EMPRESA, 44)).resolves.toMatchObject({ name: 'Nuevo nombre' });
      await vaciar();
      expect(auditLog.create).not.toHaveBeenCalled();
    }
    reiniciarCachePiloto();
    process.env['EXPEDIENTE'] = '0';
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(5, cambio, undefined, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});

describe('clientes · PUT /service-clients/:id', () => {
  it('el controlador pasa quién es el usuario de la sesión (y null si no hay)', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const update = jest.fn().mockResolvedValue({});
    const controlador = new ServiceClientsController({ update } as never);
    const peticion = { headers: {} } as never;
    await controlador.update(5, undefined, { name: 'Nuevo' } as never, peticion, EMPRESA, { id: 44 });
    expect(update).toHaveBeenCalledWith(5, { name: 'Nuevo' }, undefined, EMPRESA, 44);
    await controlador.update(5, { filename: 'logo.png' }, { name: 'Nuevo' } as never, peticion, EMPRESA, undefined);
    expect(update).toHaveBeenLastCalledWith(5, { name: 'Nuevo' }, '/uploads/clients/logo.png', EMPRESA, null);
  });
});
