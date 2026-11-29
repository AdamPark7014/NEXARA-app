import { NotFoundException } from '@nestjs/common';
import type { Observable, Subscription } from 'rxjs';
import { runWithTenant, withTenantBypass } from '../common/tenant/tenant-context';
import { IntegraController } from './integra.controller';
import { IntegraPushService, type PushEventDto } from './integra-push.service';

/**
 * `GET /api/integra/push/stream` (SSE) solo abre el canal del sitio de la empresa que lo pide.
 *
 * Lo encontró el revisor del 29-11-2026: la ruta solo exigía que quien llamaba tuviera ALGUNA empresa y se suscribía al
 * canal del `siteId` del query. La sesión de la empresa 1 con `?siteId=1` (sitio de la empresa 2) recibía en vivo cada
 * evento de ese sitio: equipo, nombre de la persona, puerta, foto y resultado. Aquí el servicio es el de verdad, con una
 * base en memoria, y los eventos entran por el mismo `publish` que usa `ingest`.
 */

type Sitio = { id: number; companyId: number };

/** Empresa 2: sitio 1 (el de los 16 equipos reales). Empresa 1: sitio 7. Empresa 3: ninguno. */
function montar() {
  const sitios: Sitio[] = [
    { id: 1, companyId: 2 },
    { id: 7, companyId: 1 },
  ];
  const prisma = {
    integraSite: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        sitios.find((s) => Object.entries(where).every(([k, v]) => (s as Record<string, unknown>)[k] === v)) ?? null,
      ),
    },
  };
  const servicio = new IntegraPushService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const publicar = (siteId: number, dto: PushEventDto) =>
    (servicio as unknown as { publish(id: number, d: PushEventDto): void }).publish(siteId, dto);
  const canales = () => (servicio as unknown as { streams: Map<number, unknown> }).streams;
  return { servicio, prisma, publicar, canales };
}

const evento = (id: number, extra: Partial<PushEventDto> = {}): PushEventDto => ({
  id,
  deviceIp: '192.168.9.163',
  deviceName: 'Acceso General',
  eventType: 'AccessControllerEvent',
  major: 5,
  minor: 75,
  label: null,
  occurredAt: '2026-11-29T15:00:00.000Z',
  personId: '1234',
  personName: 'Persona de Prueba',
  doorNo: 1,
  verifyMode: 'face',
  photoPath: '/uploads/integra/foto.jpg',
  outcome: 'granted',
  targets: null,
  eventState: null,
  activePostCount: null,
  ...extra,
});

/** Todo lo que se abrió en una prueba se cierra al terminar, falle o no: el aviso `ping` del SSE deja un reloj vivo. */
const abiertas: Subscription[] = [];
afterEach(() => {
  while (abiertas.length) abiertas.pop()!.unsubscribe();
});

/** Se suscribe como lo hace Nest y deja a la vista todo lo que pasó. */
function escuchar<T>(obs$: Observable<T>) {
  const visto: { eventos: T[]; error: unknown; cerrado: boolean } = { eventos: [], error: null, cerrado: false };
  const sub = obs$.subscribe({
    next: (e) => visto.eventos.push(e),
    error: (e) => {
      visto.error = e;
    },
    complete: () => {
      visto.cerrado = true;
    },
  });
  abiertas.push(sub);
  return { visto, sub };
}

/** Deja correr la comprobación del sitio (una promesa) antes de publicar. */
const esperar = () => new Promise<void>((r) => setImmediate(r));

describe('IntegraPushService.stream · solo el sitio de la empresa que lo pide', () => {
  it('MISMA empresa (la pasan): recibe los mismos eventos de siempre, sin cambiarles nada', async () => {
    const { servicio, publicar, prisma } = montar();
    const { visto, sub } = escuchar(servicio.stream(1, 2));
    await esperar();

    const e1 = evento(10);
    const e2 = evento(11, { outcome: 'denied', minor: 38 });
    publicar(1, e1);
    publicar(1, e2);

    expect(visto.eventos).toEqual([e1, e2]);
    expect(visto.error).toBeNull();
    expect(prisma.integraSite.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.integraSite.findFirst.mock.calls[0]![0]).toMatchObject({ where: { id: 1, companyId: 2 } });
    sub.unsubscribe();
  });

  it('MISMA empresa (sale de la petición, como lo llama hoy el controlador): igual, aunque se suscriba después', async () => {
    const { servicio, publicar } = montar();
    // La empresa se toma al llamar, dentro de la petición; el SSE se suscribe ya fuera de ese contexto.
    const flujo = runWithTenant({ companyId: 2 }, () => servicio.stream(1));
    const { visto, sub } = escuchar(flujo);
    await esperar();

    const e1 = evento(20);
    publicar(1, e1);

    expect(visto.eventos).toEqual([e1]);
    expect(visto.error).toBeNull();
    sub.unsubscribe();
  });

  it('OTRA empresa con el siteId ajeno: 404 al abrir, no recibe ningún evento y no se abre canal', async () => {
    const { servicio, publicar, canales } = montar();
    const { visto } = escuchar(servicio.stream(1, 1));
    await esperar();

    publicar(1, evento(30));

    expect(visto.error).toBeInstanceOf(NotFoundException);
    expect((visto.error as NotFoundException).message).toBe('Sitio Integra no encontrado');
    expect(visto.eventos).toEqual([]);
    expect(canales().size).toBe(0);
  });

  it('con el sitio ajeno desde la petición (como entra por la ruta): lo mismo', async () => {
    const { servicio, publicar } = montar();
    const { visto } = escuchar(runWithTenant({ companyId: 1 }, () => servicio.stream(1)));
    await esperar();

    publicar(1, evento(31));

    expect(visto.error).toBeInstanceOf(NotFoundException);
    expect(visto.eventos).toEqual([]);
  });

  it('mientras la dueña escucha, la otra empresa no recibe lo suyo y la dueña sigue igual', async () => {
    const { servicio, publicar } = montar();
    const duena = escuchar(servicio.stream(1, 2));
    const ajena = escuchar(servicio.stream(1, 1));
    await esperar();

    const e1 = evento(40);
    publicar(1, e1);

    expect(duena.visto.eventos).toEqual([e1]);
    expect(duena.visto.error).toBeNull();
    expect(ajena.visto.eventos).toEqual([]);
    expect(ajena.visto.error).toBeInstanceOf(NotFoundException);
    duena.sub.unsubscribe();
  });

  it('un sitio que no existe da la misma respuesta que uno ajeno (no se sabe cuál de los dos es)', async () => {
    const { servicio } = montar();
    const ajeno = escuchar(servicio.stream(1, 1));
    const inexistente = escuchar(servicio.stream(99, 2));
    await esperar();

    expect(inexistente.visto.error).toBeInstanceOf(NotFoundException);
    expect((inexistente.visto.error as Error).message).toBe((ajeno.visto.error as Error).message);
  });

  it('sin empresa no se abre nada: ni llamada suelta, ni nulo, ni cero, ni contexto sin empresa, ni «bypass»', async () => {
    const { servicio, publicar, canales } = montar();
    const casos: Array<[string, Observable<PushEventDto>]> = [
      ['sin empresa y fuera de una petición', servicio.stream(1)],
      ['null', servicio.stream(1, null)],
      ['0', servicio.stream(1, 0)],
      ['petición sin empresa', runWithTenant({ companyId: null }, () => servicio.stream(1))],
      ['bypass de plataforma', withTenantBypass(() => servicio.stream(1))],
    ];
    const vistos = casos.map(([nombre, flujo]) => ({ nombre, ...escuchar(flujo) }));
    await esperar();

    publicar(1, evento(50));

    for (const { nombre, visto } of vistos) {
      expect({ nombre, error: visto.error instanceof NotFoundException, eventos: visto.eventos }).toEqual({
        nombre,
        error: true,
        eventos: [],
      });
    }
    expect(canales().size).toBe(0);
  });

  it('no consulta nada hasta que alguien se suscribe', () => {
    const { servicio, prisma } = montar();
    servicio.stream(1, 2);
    expect(prisma.integraSite.findFirst).not.toHaveBeenCalled();
  });
});

describe('IntegraController.pushStream · lo que ve de verdad quien llama a la ruta', () => {
  type Mensaje = { data: { type: string; item?: PushEventDto; message?: string } };

  /** Llama al método del controlador real, dentro del contexto de empresa que pone `TenantInterceptor`. */
  const llamar = (push: IntegraPushService, companyId: number | null, siteId?: string) =>
    runWithTenant({ companyId }, () =>
      (
        IntegraController.prototype as unknown as {
          pushStream(this: { push: IntegraPushService }, c: number | null, s?: string): Observable<Mensaje>;
        }
      ).pushStream.call({ push }, companyId, siteId),
    );

  it('la empresa 1 con ?siteId=1 (sitio de la empresa 2): solo recibe el aviso de error y el flujo se cierra', async () => {
    const { servicio, publicar } = montar();
    const { visto } = escuchar(llamar(servicio, 1, '1'));
    await esperar();

    publicar(1, evento(60));

    const tipos = visto.eventos.map((m) => m.data.type);
    expect(tipos).not.toContain('event');
    expect(tipos).toEqual(['ping', 'error']);
    expect(visto.eventos.at(-1)!.data.message).toBe('stream');
    expect(visto.cerrado).toBe(true);
  });

  it('la empresa 2 con su propio sitio: recibe cada evento tal cual, dentro del mismo sobre de siempre', async () => {
    const { servicio, publicar } = montar();
    const { visto, sub } = escuchar(llamar(servicio, 2, '1'));
    await esperar();

    const e1 = evento(61);
    publicar(1, e1);

    expect(visto.eventos.map((m) => m.data.type)).toEqual(['ping', 'event']);
    expect(visto.eventos[1]!.data.item).toEqual(e1);
    expect(visto.cerrado).toBe(false);
    sub.unsubscribe();
  });

  it('sin empresa o sin siteId: los mismos avisos de siempre, sin abrir canal', async () => {
    const { servicio, canales } = montar();
    const sinEmpresa = escuchar(llamar(servicio, null, '1'));
    const sinSitio = escuchar(llamar(servicio, 2));
    await esperar();

    expect(sinEmpresa.visto.eventos.map((m) => m.data)).toEqual([{ type: 'error', message: 'Empresa requerida' }]);
    expect(sinSitio.visto.eventos.map((m) => m.data)).toEqual([{ type: 'error', message: 'siteId requerido' }]);
    expect(canales().size).toBe(0);
  });
});
