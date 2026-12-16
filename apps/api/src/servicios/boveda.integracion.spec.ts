/**
 * Caja fuerte de clientes de punta a punta contra una base Postgres desechable (nunca producción).
 * Corre solo con SERVICIOS_DB_URL, igual que `servicios.integracion.spec.ts`.
 */
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ServiciosService } from './servicios.service.js';
import { ServiciosPortalService } from './servicios-portal.service.js';
import { BovedaService } from './boveda.service.js';
import { emitirFichaBoveda, sujetoNexara, sujetoPortal } from './boveda-reglas.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Caja fuerte de clientes de punta a punta (base desechable)', () => {
  let prisma: PrismaClient;
  let s: ServiciosService;
  let portal: ServiciosPortalService;
  let b: BovedaService;
  const correos: Array<{ to: string; html: string }> = [];
  const EMP = 1;
  const luis = { id: 7, orgRoleKey: 'dir_operaciones' };
  const david = { id: 8, orgRoleKey: 'dir_operaciones' };
  const getse = { id: 90, orgRoleKey: 'dir_general', accesos: ['boveda.clientes'] };
  const sufijo = String(Date.now()).slice(-5);
  let clienteId = 0;
  let sucA = 0;
  let sucB = 0;
  const previo = { llave: process.env.VAULT_ENCRYPTION_KEY, jwt: process.env.JWT_SECRET };

  beforeAll(() => {
    process.env.VAULT_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    process.env.JWT_SECRET = 'solo-prueba';
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    const email = { send: async (m: { to: string; html: string }) => (correos.push(m), true) };
    b = new BovedaService(prisma as any, email as any);
    s = new ServiciosService(prisma as any, undefined, b);
    portal = new ServiciosPortalService(prisma as any, new JwtService({ secret: 'solo-prueba' }), s);
  });

  afterAll(async () => {
    if (clienteId) await prisma.servicioCliente.delete({ where: { id: clienteId } });
    process.env.VAULT_ENCRYPTION_KEY = previo.llave;
    process.env.JWT_SECRET = previo.jwt;
    await prisma?.$disconnect();
  });

  const fichaN = (id: number) => emitirFichaBoveda(sujetoNexara(id), 'solo-prueba').ficha;

  it('dar acceso desde Servicios deja la copia cifrada que Nexara puede ver', async () => {
    const c = await s.crearCliente(luis, EMP, { nombre: `Caja prueba ${sufijo}`, prefijo: `K${sufijo.slice(-3)}` });
    clienteId = c.id;
    await prisma.servicioCliente.update({ where: { id: clienteId }, data: { encargadoId: 7 } });
    sucA = (await s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Centro', clave: '101' })).id;
    sucB = (await s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Norte', clave: '102' })).id;
    await s.accesoCliente(luis, EMP, clienteId, { correo: `kc${sufijo}@prueba.test`, contrasena: 'Clave12345x' });
    await s.accesoSucursal(luis, EMP, sucA, { correo: `ka${sufijo}@prueba.test`, contrasena: 'Sucursal123A' });

    const vista = await b.vistaNexara(luis as any, EMP, clienteId);
    expect(vista.puedeAbrir).toBe(true);
    expect(vista.cliente.secretos).toHaveLength(1);
    const delA = vista.sucursales.find((x) => x.id === sucA)!;
    expect(JSON.stringify(vista)).not.toContain('Sucursal123A');
    const r = await b.revelarNexara(luis as any, EMP, delA.secretos[0]!.id, fichaN(7));
    expect(r.contrasena).toBe('Sucursal123A');
    const fila = await prisma.servicioSecreto.findUnique({ where: { id: delA.secretos[0]!.id } });
    expect(fila!.cifrado).not.toContain('Sucursal123A');
  });

  it('solo abren quien lleva la cuenta, dirección o quien tenga el acceso; sin ficha no se ve', async () => {
    const vista = await b.vistaNexara(david as any, EMP, clienteId);
    expect(vista.puedeAbrir).toBe(false);
    const id = vista.cliente.secretos[0]!.id;
    await expect(b.revelarNexara(david as any, EMP, id, fichaN(8))).rejects.toThrow(/dirección y quien lleva/);
    await expect(b.revelarNexara(getse as any, EMP, id, fichaN(90))).resolves.toMatchObject({ contrasena: 'Clave12345x' });
    await expect(b.revelarNexara(luis as any, EMP, id, fichaN(8))).rejects.toThrow(/se cerró/);
    await expect(b.revelarNexara(luis as any, EMP, id, undefined)).rejects.toThrow(/se cerró/);
  });

  it('el cliente pone su contraseña de caja, ve todo lo suyo y cambia la de una sucursal; Nexara ve la nueva', async () => {
    const sCli = { tipo: 'cliente' as const, companyId: EMP, clienteId, sucursalId: null };
    await expect(b.abrirPortal(sCli, 'loquesea')).rejects.toThrow(/Primero pon/);
    await b.configurarPortal(sCli, { contrasenaPortal: 'Clave12345x', nueva: 'CajaFuerte2026', correo: `rec${sufijo}@prueba.test` });
    await expect(b.abrirPortal(sCli, 'Clave12345x')).rejects.toThrow(/incorrecta/);
    const { ficha } = await b.abrirPortal(sCli, 'CajaFuerte2026');
    const vista = await b.vistaPortal(sCli);
    expect(vista.sucursales).toHaveLength(2);
    const r = await b.accesoPortal(sCli, { sucursalId: sucA, ficha }, ficha);
    expect(r.contrasena).toMatch(/^.{4}-.{4}-.{4}$/);
    const idA = (await b.vistaNexara(luis as any, EMP, clienteId)).sucursales.find((x) => x.id === sucA)!.secretos[0]!.id;
    expect((await b.revelarNexara(luis as any, EMP, idA, fichaN(7))).contrasena).toBe(r.contrasena);
    await expect(portal.entrar(`ka${sufijo}@prueba.test`, 'Sucursal123A')).rejects.toThrow(/incorrectos/);
    await expect(portal.entrar(`ka${sufijo}@prueba.test`, r.contrasena!)).resolves.toMatchObject({ tipo: 'sucursal' });
  });

  it('la sucursal solo ve lo suyo y no toca otra sucursal', async () => {
    await s.accesoSucursal(luis, EMP, sucB, { correo: `kb${sufijo}@prueba.test`, contrasena: 'NorteClave99' });
    const sB = { tipo: 'sucursal' as const, companyId: EMP, clienteId, sucursalId: sucB };
    const vista = await b.vistaPortal(sB);
    expect(vista.sucursales.map((x) => x.id)).toEqual([sucB]);
    expect(vista.cliente.secretos).toEqual([]);
    const { ficha } = await b.abrirPortal(sB, 'NorteClave99');
    await b.guardarEquipoPortal(sB, { etiqueta: 'NVR planta baja', usuario: 'admin', contrasena: '12345' }, ficha);
    const idA = (await b.vistaNexara(luis as any, EMP, clienteId)).sucursales.find((x) => x.id === sucA)!.secretos[0]!.id;
    await expect(b.revelarPortal(sB, idA, ficha)).rejects.toThrow(/no encontrada/);
    await expect(b.activarPortal(sB, { sucursalId: sucB, activo: false }, ficha)).rejects.toThrow(/Solo la cuenta del cliente/);
    const fichaOtra = emitirFichaBoveda(sujetoPortal({ tipo: 'sucursal', clienteId, sucursalId: sucA }), 'solo-prueba').ficha;
    await expect(b.guardarEquipoPortal(sB, { etiqueta: 'X', contrasena: 'y' }, fichaOtra)).rejects.toThrow(/se cerró/);
  });

  it('apagar una sucursal o al cliente corta la entrada sin borrar la contraseña', async () => {
    const sCli = { tipo: 'cliente' as const, companyId: EMP, clienteId, sucursalId: null };
    const { ficha } = await b.abrirPortal(sCli, 'CajaFuerte2026');
    await b.activarPortal(sCli, { sucursalId: sucB, activo: false }, ficha);
    await expect(portal.entrar(`kb${sufijo}@prueba.test`, 'NorteClave99')).rejects.toThrow(/incorrectos/);
    await expect(portal.vigente({ tipo: 'sucursal', companyId: EMP, clienteId, sucursalId: sucB })).rejects.toThrow(/ya no está activo/);
    await b.activarPortal(sCli, { sucursalId: sucB, activo: true }, ficha);
    await expect(portal.entrar(`kb${sufijo}@prueba.test`, 'NorteClave99')).resolves.toMatchObject({ tipo: 'sucursal' });

    await b.activarNexara(luis as any, EMP, clienteId, { activo: false });
    await expect(portal.entrar(`kc${sufijo}@prueba.test`, 'Clave12345x')).rejects.toThrow(/incorrectos/);
    await expect(portal.entrar(`kb${sufijo}@prueba.test`, 'NorteClave99')).rejects.toThrow(/incorrectos/);
    await b.activarNexara(luis as any, EMP, clienteId, { activo: true });
    await expect(portal.entrar(`kc${sufijo}@prueba.test`, 'Clave12345x')).resolves.toMatchObject({ tipo: 'cliente' });
  });

  it('recuperar manda un enlace (nunca la contraseña) y sirve una sola vez', async () => {
    const sCli = { tipo: 'cliente' as const, companyId: EMP, clienteId, sucursalId: null };
    correos.length = 0;
    await b.recuperarPortal(sCli);
    expect(correos).toHaveLength(1);
    expect(correos[0]!.to).toBe(`rec${sufijo}@prueba.test`);
    expect(correos[0]!.html).not.toContain('CajaFuerte2026');
    const token = decodeURIComponent(/caja=([^"<&\s]+)/.exec(correos[0]!.html)![1]!);
    await expect(b.restablecerPortal(sCli, { token: 'malo', nueva: 'OtraClave2026' })).rejects.toThrow(/venció/);
    await b.restablecerPortal(sCli, { token, nueva: 'OtraClave2026' });
    await expect(b.restablecerPortal(sCli, { token, nueva: 'OtraClave2027' })).rejects.toThrow(/venció/);
    await expect(b.abrirPortal(sCli, 'OtraClave2026')).resolves.toHaveProperty('ficha');
  });

  it('el alta masiva crea sucursales con acceso y equipos, y omite claves repetidas', async () => {
    const r = await b.altaMasiva(
      luis as any,
      EMP,
      clienteId,
      {
        filas: [
          { nombre: 'Sur', clave: '103', correo: `ks${sufijo}@prueba.test`, equipos: [{ etiqueta: 'DVR', usuario: 'admin', contrasena: '' }] },
          { nombre: 'Repetida', clave: '101', correo: '' , equipos: [] },
          { nombre: 'Oriente', clave: '104', correo: '', equipos: [] },
        ],
      },
      fichaN(7),
    );
    expect(r).toMatchObject({ creadas: 2, conAcceso: 1, equipos: 1 });
    expect(r.omitidas.join(' ')).toMatch(/101/);
    const bit = await b.bitacoraNexara(luis as any, EMP, clienteId);
    expect(bit.map((e) => e.accion)).toEqual(expect.arrayContaining(['ALTA_MASIVA', 'VER', 'ABRIR', 'CONFIGURAR', 'DESACTIVAR', 'ACTIVAR', 'RESTABLECER']));
  });

  it('quitar un acceso borra su copia en la caja', async () => {
    await s.accesoSucursal(luis, EMP, sucB, { quitar: true });
    const vista = await b.vistaNexara(luis as any, EMP, clienteId);
    expect(vista.sucursales.find((x) => x.id === sucB)!.secretos.filter((x) => x.tipo === 'PORTAL')).toEqual([]);
  });
});
