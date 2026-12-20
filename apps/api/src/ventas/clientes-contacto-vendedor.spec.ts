import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  CLIENT_CONTACT_ONLY_FORBIDDEN,
  CLIENT_CONTACT_OWNER_ONLY,
  CLIENT_MANAGE_FORBIDDEN,
  canEditClientContact,
  canManageClients,
  clientPermissions,
} from './client-permissions.js';
import { VentasService } from './ventas.service.js';

/**
 * El vendedor corrige el CONTACTO —teléfono, correo y dirección— de los clientes de su cartera
 * (`PATCH /ventas/clientes/:id`). Lo demás del padrón sigue siendo de coordinación y gerencia, y el ingeniero u
 * operativo sigue sin editar nada. (`PUT /clients/:id` es el endpoint viejo y siempre contesta 400.)
 */
const VENDEDOR = { id: 13, email: 'vendedor@nexara.com.mx', roleKey: 'vendedor' };
const OTRO_VENDEDOR = { id: 14, email: 'otro.vendedor@nexara.com.mx', roleKey: 'vendedor' };
const TECNICO = { id: 12, email: 'israel.ramos@nexara.com.mx', roleKey: 'ing_campo' };
const ADMINISTRATIVA = { id: 11, email: 'admin@nexara.com.mx', roleKey: 'administrativo' };

function armar(client: Record<string, unknown> = {}) {
  const ficha = {
    id: 5,
    name: 'Plaza Dorada',
    legalName: 'Plaza Dorada SA de CV',
    taxId: 'PDO010101AAA',
    fiscalAddress: 'Av. Juárez 10, Puebla',
    fiscalZipCode: '72000',
    fiscalRegime: '601',
    billingEmail: 'compras@plaza.test',
    billingPhone: '222 100 2000',
    industry: 'Retail',
    website: null,
    status: 'Activo',
    notes: null,
    ownerId: 13,
    companyId: 7,
    serviceClientId: null,
    tipo: 'COMERCIAL',
    sectors: [{ sector: 'COMERCIAL' }],
    ...client,
  };
  const prisma = {
    user: { count: jest.fn().mockResolvedValue(0) },
    salesClient: {
      findFirst: jest.fn().mockResolvedValue(ficha),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ ...ficha, ...data })),
    },
  };
  const domainEvents = { publishEntityLifecycle: jest.fn() };
  const service = new VentasService(prisma as any, {} as any, {} as any, {} as any, {} as any, domainEvents as any, {} as any);
  return { service, prisma, domainEvents };
}

/**
 * Lo que de verdad se le manda a la base: solo los campos con valor (Prisma ignora los `undefined`). `ownerId` va
 * siempre con el valor que ya tenía (editar datos no reasigna el cliente); se comprueba aparte.
 */
const escrito = (prisma: { salesClient: { update: jest.Mock } }) => {
  const { ownerId: _sinCambio, ...resto } = prisma.salesClient.update.mock.calls[0][0].data as Record<string, unknown>;
  return Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined));
};

describe('reglas puras: el vendedor y el contacto', () => {
  it('el vendedor corrige contacto pero NO edita el padrón; nadie más gana esa excepción', () => {
    expect(canEditClientContact(VENDEDOR)).toBe(true);
    expect(canEditClientContact({ roleKey: ' Vendedor ' })).toBe(true);
    expect(canManageClients(VENDEDOR, false)).toBe(false);
    expect(canManageClients(VENDEDOR, true)).toBe(false);
    for (const roleKey of ['ing_campo', 'ing_soporte', 'disenador', 'cliente', 'administrativo', undefined]) {
      expect(canEditClientContact({ roleKey })).toBe(false);
    }
    expect(canEditClientContact(null)).toBe(false);
  });

  it('los permisos que ven web y apps: puedeEditar sigue en falso para el vendedor y puedeEditarContacto en verdadero', () => {
    expect(clientPermissions(VENDEDOR, false)).toMatchObject({ puedeAgregar: false, puedeEditar: false, puedeEditarContacto: true });
    expect(clientPermissions(TECNICO, false)).toMatchObject({ puedeEditar: false, puedeEditarContacto: false });
    expect(clientPermissions(ADMINISTRATIVA, false)).toMatchObject({ puedeEditar: true, puedeEditarContacto: true });
  });
});

describe('PATCH ventas/clientes/:id · el vendedor', () => {
  it('corrige teléfono, correo y dirección de un cliente de su cartera', async () => {
    const { service, prisma } = armar();
    await service.updateClient(5, { billingPhone: '222 555 0000', billingEmail: 'nuevo@plaza.test', fiscalAddress: 'Av. Reforma 20' } as any, VENDEDOR, 7);
    expect(escrito(prisma)).toEqual({ billingPhone: '222 555 0000', billingEmail: 'nuevo@plaza.test', fiscalAddress: 'Av. Reforma 20' });
  });

  it('si la app reenvía el formulario entero con lo demás igual, solo se guarda el contacto', async () => {
    const { service, prisma } = armar();
    await service.updateClient(
      5,
      {
        name: 'Plaza Dorada',
        legalName: ' Plaza Dorada SA de CV ',
        taxId: 'PDO010101AAA',
        status: 'Activo',
        ownerId: 13,
        notes: '',
        billingPhone: '222 777 1111',
      } as any,
      VENDEDOR,
      7,
    );
    expect(escrito(prisma)).toEqual({ billingPhone: '222 777 1111' });
    // El encargado no cambia: se queda el de siempre.
    expect(prisma.salesClient.update.mock.calls[0][0].data.ownerId).toBe(13);
  });

  it.each([
    ['razón social', { legalName: 'Otra SA' }],
    ['RFC', { taxId: 'XAXX010101000' }],
    ['nombre', { name: 'Plaza Nueva' }],
    ['régimen fiscal', { fiscalRegime: '612' }],
    ['código postal fiscal', { fiscalZipCode: '72001' }],
    ['estado (desactivar)', { status: 'Inactivo' }],
    ['encargado (reasignarlo)', { ownerId: 14 }],
    ['notas', { notes: 'x' }],
  ])('no cambia %s: 403 y no se escribe nada', async (_nombre, cambio) => {
    const { service, prisma } = armar();
    await expect(service.updateClient(5, { billingPhone: '1', ...cambio } as any, VENDEDOR, 7)).rejects.toThrow(
      new ForbiddenException(CLIENT_CONTACT_ONLY_FORBIDDEN),
    );
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });

  it('un corporativo (lo ve toda la empresa) de otro encargado no es de su cartera: 403 y no se escribe', async () => {
    const { service, prisma } = armar({ ownerId: 99, tipo: 'CORPORATIVO', sectors: [{ sector: 'CORPORATIVO' }] });
    await expect(service.updateClient(5, { billingPhone: '1' } as any, VENDEDOR, 7)).rejects.toThrow(
      new ForbiddenException(CLIENT_CONTACT_OWNER_ONLY),
    );
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });

  it('un corporativo suyo sí lo corrige', async () => {
    const { service, prisma } = armar({ ownerId: 13, tipo: 'CORPORATIVO', sectors: [{ sector: 'CORPORATIVO' }] });
    await service.updateClient(5, { billingPhone: '222 000 1' } as any, VENDEDOR, 7);
    expect(escrito(prisma)).toEqual({ billingPhone: '222 000 1' });
  });

  it('un cliente sin encargado, que ya ve, sí lo corrige', async () => {
    const { service, prisma } = armar({ ownerId: null });
    await service.updateClient(5, { billingEmail: 'x@plaza.test' } as any, VENDEDOR, 7);
    expect(escrito(prisma)).toEqual({ billingEmail: 'x@plaza.test' });
  });

  it('un cliente que no puede ver ni lo abre: lo decide la misma regla de acceso a la ficha', async () => {
    // Comercial del dueño 13: otro vendedor no lo abre (`puedeAbrirDelDueno`), así que ni llega a editar.
    const { service, prisma } = armar({ ownerId: 13 });
    await expect(service.updateClient(5, { billingPhone: '1' } as any, OTRO_VENDEDOR, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });

  it('sin ningún campo de contacto no hay nada que corregir: 400', async () => {
    const { service, prisma } = armar();
    await expect(service.updateClient(5, { name: 'Plaza Dorada' } as any, VENDEDOR, 7)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateClient(5, {} as any, VENDEDOR, 7)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });

  it('el aislamiento por empresa sigue: un cliente de otra empresa no existe para él', async () => {
    const { service, prisma } = armar({ companyId: 8 });
    prisma.salesClient.findFirst.mockResolvedValue(null);
    await expect(service.updateClient(5, { billingPhone: '1' } as any, VENDEDOR, 7)).rejects.toThrow();
    expect(prisma.salesClient.findFirst.mock.calls[0][0].where).toMatchObject({ id: 5, companyId: 7 });
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });
});

describe('PATCH ventas/clientes/:id · quien no corrige contacto', () => {
  it('el ingeniero u operativo sigue sin editar, ni el contacto: 403 antes de leer el cliente', async () => {
    const { service, prisma } = armar();
    await expect(service.updateClient(5, { billingPhone: '1' } as any, TECNICO, 7)).rejects.toThrow(
      new ForbiddenException(CLIENT_MANAGE_FORBIDDEN),
    );
    expect(prisma.salesClient.findFirst).not.toHaveBeenCalled();
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });

  it('quien edita el padrón conserva todos los campos, y puede cambiar el encargado', async () => {
    const { service, prisma } = armar({ ownerId: null });
    await service.updateClient(5, { legalName: 'Otra SA', billingPhone: '2' } as any, ADMINISTRATIVA, 7);
    expect(escrito(prisma)).toMatchObject({ legalName: 'Otra SA', billingPhone: '2' });
  });
});

describe('GET ventas/clientes/permisos · el vendedor', () => {
  it('le dice a la app que puede corregir contacto, sin ofrecerle el alta ni la edición completa', async () => {
    const { service } = armar();
    await expect(service.getClientPermissions(VENDEDOR)).resolves.toMatchObject({
      puedeAgregar: false,
      puedeEditar: false,
      puedeEditarContacto: true,
      puedeDesactivar: false,
      puedeEliminar: false,
    });
  });
});
