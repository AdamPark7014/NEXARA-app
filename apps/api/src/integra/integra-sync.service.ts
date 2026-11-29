import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { HikConnectTeamsClient } from '../hikvision-hct/index';
import {
  describeDevice,
  deleteUserInfo,
  listAllCardInfo,
  listAllUserInfo,
  supportsAnpr,
  supportsPtz,
  type IsapiUserInfo,
} from '../hikvision-isapi/index';
import {
  exigirElSitioPedido,
  IntegraSiteService,
  type ResolvedIntegraClient,
} from './integra-site.service';
import { runScheduledJob } from '../common/cron/run-scheduled-job';
import { interruptorEncendido } from './integra-automatizacion.env';

/**
 * Espera tras el primer fallo de un sitio: una vuelta entera del cron.
 * Se dobla con cada fallo seguido hasta el techo.
 */
const BACKOFF_BASE_MS = 15 * 60_000;
/** Techo de la espera. Dos horas: un sitio caído se sigue reintentando, sin prisa. */
const BACKOFF_MAX_MS = 2 * 60 * 60_000;

/** `http://192.168.9.34` → `192.168.9.34`. */
function hostnameOf(host: string): string {
  return host.replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
}

/**
 * `2020-01-01T00:00:00` del terminal → `Date`.
 *
 * El equipo manda hora LOCAL suya, sin zona. `new Date(...)` sobre esa cadena
 * la interpreta como local del servidor, que es la lectura correcta mientras
 * terminal y API compartan huso; una vigencia mal parseada es peor que nula,
 * así que lo que no encaje con el patrón se descarta.
 */
function parseDeviceTime(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function intOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function strOrNull(v: unknown, max: number): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

/**
 * Columnas tipadas de una persona ACS a partir del `UserInfo` del terminal.
 *
 * Todo esto vivía dentro de `raw`, donde no se puede filtrar ni indexar.
 * `raw` se sigue guardando entero: es la red de seguridad para los campos que
 * el firmware manda y aquí no se tipan.
 */
export function personColumnsFromUserInfo(u: IsapiUserInfo, sourceIp: string) {
  const valid = u.Valid;
  const faceRaw = u.faceURL ?? (u as Record<string, unknown>).FaceURL;
  return {
    // `orgName` es DEPARTAMENTO. El `UserInfo` de ISAPI no trae organización
    // —ni `orgIndexCode`— así que ambos quedan null a propósito: antes se le
    // metía aquí el `userType`, que ahora tiene su propia columna.
    orgIndexCode: null,
    orgName: null,
    userType: strOrNull(u.userType, 64),
    gender: strOrNull(u.gender, 32),
    validEnable: valid?.enable ?? null,
    validFrom: parseDeviceTime(valid?.beginTime),
    validTo: parseDeviceTime(valid?.endTime),
    numOfFace: intOrNull(u.numOfFace),
    numOfFP: intOrNull(u.numOfFP),
    numOfCard: intOrNull(u.numOfCard),
    faceUrl: strOrNull(faceRaw, 500),
    sourceIp: strOrNull(sourceIp, 64),
  };
}

@Injectable()
export class IntegraSyncService {
  private readonly logger = new Logger(IntegraSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: IntegraSiteService,
  ) {}

  /**
   * Guardia de reentrada de la reconciliación periódica.
   *
   * Una vuelta drena páginas de personas y tarjetas de CADA terminal del sitio:
   * con el parque por Tailscale eso puede pasar de los quince minutos del cron.
   * Sin este cerrojo, dos vueltas se solaparían escribiendo el mismo espejo y
   * pidiéndole al mismo equipo dos veces lo mismo a la vez.
   */
  private reconciliando = false;

  /** Sitio → cuándo se le puede volver a preguntar (epoch ms). */
  private readonly proximoIntento = new Map<number, number>();
  /** Sitio → fallos seguidos, para alargar la espera. */
  private readonly fallosSeguidos = new Map<number, number>();

  @Cron('*/15 * * * *', { name: 'integra-reconciliar-espejo' })
  async cronSyncAll() {
    await runScheduledJob('integra-reconciliar-espejo', this.logger, () =>
      this.reconciliarSitiosActivos(),
    );
  }

  /**
   * Reconcilia el espejo de todos los sitios activos. Cada 15 min.
   *
   * Esto es lo que hacía el botón «Reconciliar» y solo cuando alguien lo
   * pulsaba. Ahora corre solo, con tres frenos:
   *
   * 1. **No se solapa consigo misma** (`reconciliando`).
   * 2. **No machaca un sitio que falla**: tras un fallo, ese sitio se aparta un
   *    rato que se dobla con cada fallo seguido, de 15 min a 2 h. Un NVR
   *    apagado o una VPN caída no puede convertirse en un intento fallido cada
   *    quince minutos durante el fin de semana.
   * 3. **Se apaga sin desplegar**: `INTEGRA_SYNC_CRON=0`.
   *
   * Se lee de `process.env` y no del `ConfigService` a propósito: esta clase
   * también se instancia a mano desde `hikvision-isapi/isapi-sync.ts`, y
   * meterle una dependencia más al constructor rompería ese guion.
   */
  async reconciliarSitiosActivos(): Promise<{
    ejecutado: boolean;
    razon: 'apagado' | 'ya-en-curso' | null;
    sitios: number;
    ok: number;
    fallos: number;
    pospuestos: number;
  }> {
    const vacio = { ejecutado: false, sitios: 0, ok: 0, fallos: 0, pospuestos: 0 };
    if (!interruptorEncendido(process.env.INTEGRA_SYNC_CRON)) {
      return { ...vacio, razon: 'apagado' as const };
    }
    if (this.reconciliando) {
      this.logger.warn('Reconciliación: la vuelta anterior sigue en curso, esta se salta');
      return { ...vacio, razon: 'ya-en-curso' as const };
    }

    this.reconciliando = true;
    try {
      const active = await this.prisma.integraSite.findMany({
        where: { isActive: true },
        select: { id: true, companyId: true },
      });
      const ahora = Date.now();
      let ok = 0;
      let fallos = 0;
      let pospuestos = 0;

      for (const s of active) {
        const espera = this.proximoIntento.get(s.id) ?? 0;
        if (espera > ahora) {
          pospuestos += 1;
          continue;
        }
        try {
          await this.syncSite(s.companyId, s.id);
          ok += 1;
          this.fallosSeguidos.delete(s.id);
          this.proximoIntento.delete(s.id);
        } catch (e) {
          fallos += 1;
          const seguidos = (this.fallosSeguidos.get(s.id) ?? 0) + 1;
          this.fallosSeguidos.set(s.id, seguidos);
          const pausa = Math.min(
            BACKOFF_BASE_MS * 2 ** (seguidos - 1),
            BACKOFF_MAX_MS,
          );
          this.proximoIntento.set(s.id, ahora + pausa);
          this.logger.warn(
            `Sync sitio ${s.id} falló (${seguidos} seguidos, se aparta ${Math.round(pausa / 60_000)} min): ${String(e)}`,
          );
        }
      }

      return { ejecutado: true, razon: null, sitios: active.length, ok, fallos, pospuestos };
    } finally {
      this.reconciliando = false;
    }
  }

  private async drainPages<T>(
    fetchPage: (pageNo: number, pageSize: number) => Promise<{ list?: T[]; total?: number } | null | undefined>,
    pageSize = 200,
    maxPages = 50,
  ): Promise<T[]> {
    const all: T[] = [];
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
      const data = await fetchPage(pageNo, pageSize);
      const list = data?.list ?? [];
      all.push(...list);
      if (list.length < pageSize) break;
      const total = data?.total;
      if (typeof total === 'number' && all.length >= total) break;
    }
    return all;
  }

  /**
   * Trae el espejo de un sitio. `POST /api/integra/sync?siteId=N` llega aquí con el `siteId` de la URL tal cual.
   *
   * Antes de dejar rastro alguno (ni la corrida) el sitio tiene que ser de `companyId`: todo lo de abajo escribe y
   * borra cámaras, puertas, personas, tarjetas, regiones, equipos y vehículos con ESE `siteId`. Si fuera de otra
   * empresa, se escribiría y borraría en su espejo con los datos del sitio propio. Respuesta 404, sin escribir nada.
   */
  async syncSite(companyId: number, siteId: number) {
    const propio = await this.prisma.integraSite.findFirst({
      where: { id: siteId, companyId },
      select: { id: true },
    });
    if (!propio) throw new NotFoundException('Sitio Integra no encontrado');

    const run = await this.prisma.integraSyncRun.create({
      data: { companyId, siteId, status: 'RUNNING' },
    });

    try {
      const resolved = await this.sites.resolveClient({ companyId, siteId });
      // Un sitio propio pero apagado: `resolveClient` da el cliente del sitio por omisión, y sus equipos no son los
      // de este sitio. No se mezclan en el espejo de otro.
      exigirElSitioPedido(resolved, siteId);
      const now = new Date();

      if (resolved.provider === 'HCT' && resolved.hct) {
        return await this.syncHctSite(companyId, siteId, run.id, resolved.hct, now);
      }

      if (resolved.provider === 'ISAPI' && resolved.isapi) {
        return await this.syncIsapiSite(companyId, siteId, run.id, resolved, now);
      }

      const client = resolved.client;
      if (!client) throw new Error('Sin cliente Artemis para sync');

      const [cams, doors, people, acsDevs, encDevs, vehicles, regions] = await Promise.all([
        this.drainPages((p, s) => client.cameras(p, s), 200),
        this.drainPages((p, s) => client.doorList(p, s), 200),
        this.drainPages((p, s) => client.personList(p, s), 200),
        this.drainPages((p, s) => client.acsDeviceList(p, s).catch(() => ({ list: [] })), 200),
        this.drainPages((p, s) => client.encodeDeviceList(p, s).catch(() => ({ list: [] })), 200),
        this.drainPages((p, s) => client.vehicleList(p, s).catch(() => ({ list: [] })), 200),
        this.drainPages((p, s) => client.regions(p, s).catch(() => ({ list: [] })), 200),
      ]);

      let cameraCount = 0;
      const seenCams = new Set<string>();
      for (const c of cams) {
        const code = String(c.cameraIndexCode ?? '');
        if (!code) continue;
        cameraCount++;
        seenCams.add(code);
        await this.prisma.integraCamera.upsert({
          where: { siteId_cameraIndexCode: { siteId, cameraIndexCode: code } },
          create: {
            companyId,
            siteId,
            cameraIndexCode: code,
            name: c.cameraName || code,
            regionName: c.regionName,
            regionIndexCode: c.regionIndexCode,
            status: c.status != null ? String(c.status) : null,
            encodeDevIndexCode: c.encodeDevIndexCode,
            raw: c as any,
            syncedAt: now,
          },
          update: {
            name: c.cameraName || code,
            regionName: c.regionName,
            regionIndexCode: c.regionIndexCode,
            status: c.status != null ? String(c.status) : null,
            encodeDevIndexCode: c.encodeDevIndexCode,
            raw: c as any,
            syncedAt: now,
          },
        });
      }

      let doorCount = 0;
      const seenDoors = new Set<string>();
      for (const d of doors) {
        const code = String(d.doorIndexCode ?? d.doorNo ?? '');
        if (!code) continue;
        doorCount++;
        seenDoors.add(code);
        const regionIndexCode =
          d.regionIndexCode != null ? String(d.regionIndexCode) : null;
        await this.prisma.integraDoor.upsert({
          where: { siteId_doorIndexCode: { siteId, doorIndexCode: code } },
          create: {
            companyId,
            siteId,
            doorIndexCode: code,
            name: d.doorName || code,
            regionName: d.regionName,
            regionIndexCode,
            online: d.online !== false,
            doorState: d.doorState != null ? String(d.doorState) : null,
            raw: d as any,
            syncedAt: now,
          },
          update: {
            name: d.doorName || code,
            regionName: d.regionName,
            regionIndexCode,
            online: d.online !== false,
            doorState: d.doorState != null ? String(d.doorState) : null,
            raw: d as any,
            syncedAt: now,
          },
        });
      }

      let peopleCount = 0;
      const seenPeople = new Set<string>();
      for (const p of people) {
        const pid = String(p.personId ?? '');
        if (!pid) continue;
        peopleCount++;
        seenPeople.add(pid);
        await this.prisma.integraPerson.upsert({
          where: { siteId_personId: { siteId, personId: pid } },
          create: {
            companyId,
            siteId,
            personId: pid,
            personName: p.personName || pid,
            personCode: p.personCode,
            orgIndexCode: p.orgIndexCode,
            orgName: p.orgName,
            raw: p as any,
            syncedAt: now,
          },
          update: {
            personName: p.personName || pid,
            personCode: p.personCode,
            orgIndexCode: p.orgIndexCode,
            orgName: p.orgName,
            raw: p as any,
            syncedAt: now,
          },
        });
      }

      let deviceCount = 0;
      for (const d of acsDevs) {
        const code = String(d.indexCode ?? '');
        if (!code) continue;
        deviceCount++;
        await this.prisma.integraDevice.upsert({
          where: { siteId_kind_indexCode: { siteId, kind: 'ACS', indexCode: code } },
          create: {
            companyId,
            siteId,
            kind: 'ACS',
            indexCode: code,
            name: (d as any).name || code,
            ip: (d as any).ip || null,
            online: (d as any).online !== false,
            deviceType: (d as any).deviceType != null ? String((d as any).deviceType) : null,
            raw: d as any,
            syncedAt: now,
          },
          update: {
            name: (d as any).name || code,
            ip: (d as any).ip || null,
            online: (d as any).online !== false,
            deviceType: (d as any).deviceType != null ? String((d as any).deviceType) : null,
            raw: d as any,
            syncedAt: now,
          },
        });
      }
      for (const d of encDevs) {
        const code = String(d.indexCode ?? '');
        if (!code) continue;
        deviceCount++;
        await this.prisma.integraDevice.upsert({
          where: { siteId_kind_indexCode: { siteId, kind: 'ENCODE', indexCode: code } },
          create: {
            companyId,
            siteId,
            kind: 'ENCODE',
            indexCode: code,
            name: (d as any).name || code,
            ip: (d as any).ip || null,
            online: (d as any).online !== false,
            deviceType: (d as any).deviceType != null ? String((d as any).deviceType) : null,
            raw: d as any,
            syncedAt: now,
          },
          update: {
            name: (d as any).name || code,
            ip: (d as any).ip || null,
            online: (d as any).online !== false,
            deviceType: (d as any).deviceType != null ? String((d as any).deviceType) : null,
            raw: d as any,
            syncedAt: now,
          },
        });
      }

      let vehicleCount = 0;
      for (const v of vehicles) {
        const vid = String((v as any).vehicleId ?? (v as any).plateNo ?? '');
        if (!vid) continue;
        vehicleCount++;
        await this.prisma.integraVehicle.upsert({
          where: { siteId_vehicleId: { siteId, vehicleId: vid } },
          create: {
            companyId,
            siteId,
            vehicleId: vid,
            plateNo: String((v as any).plateNo ?? vid),
            personId: (v as any).personId != null ? String((v as any).personId) : null,
            personName: (v as any).personName != null ? String((v as any).personName) : null,
            raw: v as any,
            syncedAt: now,
          },
          update: {
            plateNo: String((v as any).plateNo ?? vid),
            personId: (v as any).personId != null ? String((v as any).personId) : null,
            personName: (v as any).personName != null ? String((v as any).personName) : null,
            raw: v as any,
            syncedAt: now,
          },
        });
      }

      let regionCount = 0;
      const seenRegions = new Set<string>();
      for (const r of regions) {
        const code = String((r as any).indexCode ?? '');
        if (!code) continue;
        regionCount++;
        seenRegions.add(code);
        await this.prisma.integraRegion.upsert({
          where: { siteId_indexCode: { siteId, indexCode: code } },
          create: {
            companyId,
            siteId,
            indexCode: code,
            name: (r as any).name || code,
            parentIndexCode: (r as any).parentIndexCode != null ? String((r as any).parentIndexCode) : null,
            raw: r as any,
            syncedAt: now,
          },
          update: {
            name: (r as any).name || code,
            parentIndexCode: (r as any).parentIndexCode != null ? String((r as any).parentIndexCode) : null,
            raw: r as any,
            syncedAt: now,
          },
        });
      }

      // Prune stale mirror rows not seen in this sync
      if (seenCams.size > 0) {
        await this.prisma.integraCamera.deleteMany({
          where: { siteId, cameraIndexCode: { notIn: [...seenCams] } },
        });
      }
      if (seenDoors.size > 0) {
        await this.prisma.integraDoor.deleteMany({
          where: { siteId, doorIndexCode: { notIn: [...seenDoors] } },
        });
      }
      if (seenPeople.size > 0) {
        await this.prisma.integraPerson.deleteMany({
          where: { siteId, personId: { notIn: [...seenPeople] } },
        });
      }
      if (seenRegions.size > 0) {
        await this.prisma.integraRegion.deleteMany({
          where: { siteId, indexCode: { notIn: [...seenRegions] } },
        });
      }

      await this.prisma.integraSite.update({
        where: { id: siteId },
        data: { lastSyncAt: now, lastHealthOkAt: now },
      });

      await this.prisma.integraSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'OK',
          finishedAt: new Date(),
          cameras: cameraCount,
          doors: doorCount,
          people: peopleCount,
          devices: deviceCount,
          vehicles: vehicleCount,
        },
      });

      return {
        runId: run.id,
        cameras: cameraCount,
        doors: doorCount,
        people: peopleCount,
        devices: deviceCount,
        vehicles: vehicleCount,
        regions: regionCount,
      };
    } catch (error) {
      await this.prisma.integraSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'ERROR',
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : String(error),
        },
      });
      throw error;
    }
  }

  lastRun(companyId: number, siteId?: number) {
    return this.prisma.integraSyncRun.findFirst({
      where: { companyId, ...(siteId ? { siteId } : {}) },
      orderBy: { startedAt: 'desc' },
    });
  }

  /**
   * Sync espejo desde ISAPI en LAN (ADR-0019 §5).
   *
   * El **equipo cabecera** (`site.host`, normalmente el NVR) es la fuente de
   * verdad del inventario de video: sus canales ya incluyen las cámaras en
   * plug & play, que viven en el switch PoE interno (`192.168.254.x`) y **no
   * son alcanzables** desde la red del cliente. Por eso el espejo se construye
   * desde el grabador y no barriendo IPs.
   *
   * Los equipos que el grabador no conoce —terminales de control de acceso—
   * se refrescan a partir de las filas `IntegraDevice` que ya existan con IP.
   * Ahí es donde el barrido (`isapi-scan --seed`) los da de alta.
   */
  private async syncIsapiSite(
    companyId: number,
    siteId: number,
    runId: number,
    resolved: ResolvedIntegraClient,
    now: Date,
  ) {
    const head = resolved.isapi;
    if (!head) throw new Error('Sin cliente ISAPI para sync');

    const headIp = hostnameOf(resolved.host);
    // Se describe con el cliente que ya resolvió el sitio, no con uno nuevo.
    const headInfo = await describeDevice(head);
    if (!headInfo.reachable) {
      throw new Error(`Equipo cabecera ${headIp} no respondió: ${headInfo.error ?? 'sin detalle'}`);
    }

    const camerasSeen = new Set<string>();
    const doorsSeen = new Set<string>();
    const devicesSeen = new Set<string>();
    let cameraCount = 0;
    let doorCount = 0;
    let deviceCount = 0;

    const upsertDevice = async (
      indexCode: string,
      kind: 'ENCODE' | 'ACS',
      name: string,
      ip: string | null,
      online: boolean,
      raw: unknown,
    ) => {
      devicesSeen.add(`${kind}:${indexCode}`);
      deviceCount++;
      await this.prisma.integraDevice.upsert({
        where: { siteId_kind_indexCode: { siteId, kind, indexCode } },
        create: {
          companyId,
          siteId,
          kind,
          indexCode,
          name,
          ip,
          online,
          deviceType: 'ISAPI',
          raw: raw as any,
          syncedAt: now,
        },
        update: { name, ip, online, deviceType: 'ISAPI', raw: raw as any, syncedAt: now },
      });
    };

    const upsertCamera = async (
      cameraIndexCode: string,
      name: string,
      online: boolean,
      raw: unknown,
    ) => {
      camerasSeen.add(cameraIndexCode);
      cameraCount++;
      await this.prisma.integraCamera.upsert({
        where: { siteId_cameraIndexCode: { siteId, cameraIndexCode } },
        create: {
          companyId,
          siteId,
          cameraIndexCode,
          name,
          status: online ? 'online' : 'offline',
          encodeDevIndexCode: headIp,
          raw: raw as any,
          syncedAt: now,
        },
        update: {
          name,
          status: online ? 'online' : 'offline',
          encodeDevIndexCode: headIp,
          raw: raw as any,
          syncedAt: now,
        },
      });
    };

    // ── 1. Equipo cabecera y sus canales ──────────────────────────────────
    await upsertDevice(
      headIp,
      headInfo.kind === 'ACS' ? 'ACS' : 'ENCODE',
      headInfo.identity?.deviceName || headInfo.identity?.model || headIp,
      headIp,
      true,
      { role: headInfo.role, identity: headInfo.identity },
    );

    const proxyByStreamId = new Map<string, (typeof headInfo.proxyChannels)[number]>();
    for (const p of headInfo.proxyChannels) for (const id of p.streamIds) proxyByStreamId.set(id, p);

    for (const ch of headInfo.videoChannels) {
      // Solo el stream principal: el sub es la misma cámara a menor calidad.
      if (ch.streamIndex !== 1 || !ch.enabled) continue;
      const proxy = proxyByStreamId.get(ch.id);
      // En un grabador, un canal sin cámara enrolada es una ranura vacía.
      if (headInfo.role === 'NVR' && (!proxy || !proxy.online)) continue;

      // En el NVR, `PTZCtrl` responde 200 en todos los canales (engaña). La
      // verdad está en la cámara directa: se sondea su IP si está en la LAN.
      const sourceIp = proxy?.ipAddress || null;
      const reachableDirectly = Boolean(
        sourceIp && (proxy?.connMode === 'manual' || !sourceIp.startsWith('192.168.254.')),
      );
      let isPtz = ch.ptz === true;
      let anprCapable = ch.anprCapable === true;
      if (reachableDirectly && sourceIp && resolved.isapiForHost) {
        const camClient = resolved.isapiForHost(sourceIp);
        if (camClient) {
          try {
            isPtz = await supportsPtz(camClient, 1);
          } catch (e) {
            this.logger.warn(`PTZ probe ${sourceIp}: ${String(e)}`);
          }
          try {
            anprCapable = await supportsAnpr(camClient, 1);
          } catch {
            anprCapable = false;
          }
        }
      }
      // Por si el sondeo falla: modelo/nombre de domo conocidos.
      if (
        !isPtz &&
        /ptz|df8|dome|darkfighter/i.test(`${proxy?.name || ch.name || ''} ${proxy?.model || ''}`)
      ) {
        isPtz = true;
      }

      await upsertCamera(
        `${headIp}|${ch.id}`,
        proxy?.name || ch.name || `${headIp} ch${ch.id}`,
        proxy ? proxy.online : true,
        {
          channelId: ch.id,
          channelNumber: ch.channelNumber,
          codec: ch.codec,
          width: ch.width,
          height: ch.height,
          rtsp: ch.rtspRedacted,
          hasAudio: ch.audio === true,
          audioCodec: ch.audioCodec,
          ptz: isPtz,
          anprCapable,
          source: proxy
            ? {
                ipAddress: proxy.ipAddress,
                model: proxy.model,
                serialNumber: proxy.serialNumber,
                connMode: proxy.connMode,
                reachableDirectly,
              }
            : null,
        },
      );

      if (proxy) {
        await upsertDevice(
          proxy.serialNumber || `${headIp}-ch${proxy.channel}`,
          'ENCODE',
          proxy.name || `Canal ${proxy.channel}`,
          proxy.ipAddress,
          proxy.online,
          proxy,
        );
      }
    }

    // ── 2. Equipos ya registrados que el cabecera no conoce ───────────────
    // Terminales de acceso, típicamente: no cuelgan del grabador.
    //
    // Se excluye todo lo que el cabecera ya cubre. Sin ese filtro, cada sync
    // volvería a sondear una por una las cámaras que el NVR acaba de reportar
    // —incluidas las de plug & play, que desde aquí ni siquiera existen— y
    // serían decenas de peticiones de más cada 15 minutos.
    const covered = new Set<string>([headIp]);
    for (const p of headInfo.proxyChannels) if (p.ipAddress) covered.add(p.ipAddress);

    const known = await this.prisma.integraDevice.findMany({
      where: { siteId, ip: { not: null } },
      select: { ip: true, kind: true },
    });
    const extraIps = [
      ...new Set(known.map((d) => d.ip as string).filter((ip) => ip && !covered.has(ip))),
    ];

    for (const ip of extraIps) {
      const client = resolved.isapiForHost?.(ip);
      if (!client) continue;
      let info: Awaited<ReturnType<typeof describeDevice>>;
      try {
        info = await describeDevice(client);
      } catch (e) {
        this.logger.warn(`ISAPI ${ip} no respondió: ${String(e)}`);
        continue;
      }

      const kind = info.kind === 'ACS' ? 'ACS' : 'ENCODE';
      await upsertDevice(
        info.identity?.serialNumber || ip,
        kind,
        info.identity?.deviceName || info.identity?.model || ip,
        ip,
        info.reachable,
        { role: info.role, identity: info.identity },
      );

      if (info.accessControl) {
        // Una terminal DS-K1T gobierna una puerta; el id documentado es 1.
        const doorIndexCode = `${ip}|1`;
        doorsSeen.add(doorIndexCode);
        doorCount++;
        const name = info.identity?.deviceName || info.identity?.model || ip;
        await this.prisma.integraDoor.upsert({
          where: { siteId_doorIndexCode: { siteId, doorIndexCode } },
          create: {
            companyId,
            siteId,
            doorIndexCode,
            name,
            online: info.reachable,
            raw: { ip, doorNo: 1, model: info.identity?.model } as any,
            syncedAt: now,
          },
          update: { name, online: info.reachable, syncedAt: now },
        });

        // La terminal lleva cámara: es la que mira a quien pasa por la puerta.
        // Entra al inventario de video para poder verla desde la consola.
        //
        // Aquí había escrito «la terminal solo publica el 101», y era falso.
        // Medido el 2026-09-06 contra las cuatro DS-K1T de Oficinas: su canal
        // 102 responde 200 con H.264 1280×720 a 25 fps. Servirlas del principal
        // les costaba el doble de latencia para la misma resolución, así que se
        // guarda también el secundario cuando el equipo lo declara.
        const videoCh = info.videoChannels.find((c) => c.enabled) || info.videoChannels[0];
        const subCh = videoCh
          ? info.videoChannels.find(
              (c) =>
                c.streamIndex === 2 &&
                c.enabled !== false &&
                // Mismo canal físico: 101 y 102 son perfiles del mismo, 201 no.
                Math.floor(Number(c.id) / 100) === Math.floor(Number(videoCh.id) / 100),
            )
          : undefined;
        if (videoCh) {
          const cameraIndexCode = `${ip}|${videoCh.id}`;
          camerasSeen.add(cameraIndexCode);
          cameraCount++;
          await upsertCamera(cameraIndexCode, `${name} (puerta)`, info.reachable, {
            channelId: videoCh.id,
            // Perfil a pedir. Si el equipo declara un secundario del mismo
            // canal se usa ese: misma resolución, la mitad de latencia. Si no,
            // el principal, que es lo único que hay.
            streamId: subCh?.id ?? videoCh.id,
            /** Se guarda aparte para que el camino de alta calidad sepa a dónde ir. */
            mainStreamId: videoCh.id,
            channelNumber: videoCh.channelNumber,
            codec: videoCh.codec,
            width: videoCh.width,
            height: videoCh.height,
            rtsp: videoCh.rtspRedacted,
            hasAudio: videoCh.audio === true,
            audioCodec: videoCh.audioCodec,
            deviceKind: 'ACS',
            doorIndexCode,
            source: {
              ipAddress: ip,
              model: info.identity?.model ?? null,
              serialNumber: info.identity?.serialNumber ?? null,
              connMode: 'manual',
              reachableDirectly: true,
            },
          });
        }
      }
    }

    // ── 3. Personas desde cada terminal ACS (UserInfo/Search) ─────────────
    // Sin HikCentral: la fuente de verdad es el propio equipo. Misma persona
    // en varios lectores → mismo employeeNo → un solo IntegraPerson.
    const peopleSeen = new Set<string>();
    let peopleCount = 0;
    let cardCount = 0;
    let peopleFetchOk = false;
    const deletePending = await this.prisma.integraPersonDeletePending.findMany({
      where: { siteId },
      select: { personId: true, failedIps: true, force: true },
    });
    const tombstoned = new Set(deletePending.map((t) => t.personId));
    const acsIps = [
      ...new Set(
        (
          await this.prisma.integraDevice.findMany({
            where: { siteId, kind: 'ACS', ip: { not: null } },
            select: { ip: true },
          })
        )
          .map((d) => d.ip as string)
          .filter(Boolean),
      ),
    ];
    for (const ip of acsIps) {
      const client = resolved.isapiForHost?.(ip);
      if (!client) continue;
      try {
        const users = await listAllUserInfo(client);
        peopleFetchOk = true;
        for (const u of users) {
          const personId = String(u.employeeNo).trim();
          if (!personId) continue;
          // Force-delete / baja pendiente: no reimportar; intentar Delete otra vez.
          if (tombstoned.has(personId)) {
            try {
              await deleteUserInfo(client, personId);
              this.logger.log(`Sync: Delete pending ${personId} en ${ip} OK`);
            } catch (e) {
              this.logger.warn(`Sync: Delete pending ${personId} en ${ip}: ${String(e)}`);
              peopleSeen.add(personId); // sigue en terminal — no purgar espejo ajeno
            }
            continue;
          }
          peopleSeen.add(personId);
          const personName = String(u.name || personId).trim() || personId;
          const cols = personColumnsFromUserInfo(u, ip);
          await this.prisma.integraPerson.upsert({
            where: { siteId_personId: { siteId, personId } },
            create: {
              companyId,
              siteId,
              personId,
              personName,
              personCode: personId,
              ...cols,
              raw: { ...u, sourceIp: ip } as any,
              syncedAt: now,
            },
            update: {
              personName,
              personCode: personId,
              ...cols,
              raw: { ...u, sourceIp: ip } as any,
              syncedAt: now,
            },
          });
        }

        // ── Tarjetas del terminal (CardInfo/Search) ───────────────────────
        // `numOfCard` decía cuántas; esto dice cuáles. Va aparte del bucle de
        // personas porque es un solo drenado por equipo, no uno por persona.
        //
        // La tarjeta es única POR SITIO (`@@unique([siteId, cardNo])`): la
        // misma credencial dada de alta en dos lectores del mismo sitio es una
        // sola fila, y `deviceIp` acaba siendo el último equipo leído. El dato
        // que faltaba —el número— queda bien; saber en cuántos lectores está
        // grabada la misma tarjeta no lo responde esta tabla.
        try {
          const cards = await listAllCardInfo(client);
          const seenHere: string[] = [];
          for (const c of cards) {
            const cardNo = String(c.cardNo ?? '').trim();
            const owner = String(c.employeeNo ?? '').trim();
            // Tarjeta sin dueño o de alguien con baja pendiente: no se espeja.
            if (!cardNo || !owner || tombstoned.has(owner)) continue;
            seenHere.push(cardNo);
            const data = {
              companyId,
              siteId,
              personId: owner,
              cardNo,
              cardType: strOrNull(c.cardType, 48),
              deviceIp: ip,
              syncedAt: now,
            };
            await this.prisma.integraPersonCard.upsert({
              where: { siteId_cardNo: { siteId, cardNo } },
              create: data,
              update: data,
            });
          }
          // Purga solo lo de ESTE equipo: otro lector del mismo sitio tiene
          // sus propias tarjetas y no se han leído en esta vuelta.
          await this.prisma.integraPersonCard.deleteMany({
            where: {
              siteId,
              deviceIp: ip,
              ...(seenHere.length ? { cardNo: { notIn: seenHere } } : {}),
            },
          });
          cardCount += seenHere.length;
        } catch (e) {
          // Firmware sin CardInfo/Search: el resto del sync no se cae por eso.
          this.logger.warn(`ISAPI CardInfo en ${ip}: ${String(e)}`);
        }
      } catch (e) {
        this.logger.warn(`ISAPI UserInfo en ${ip}: ${String(e)}`);
      }
    }
    // Tombstones ya limpios en todos los ACS → quitar pendiente.
    for (const t of deletePending) {
      if (!peopleSeen.has(t.personId)) {
        await this.prisma.integraPersonDeletePending.deleteMany({
          where: { siteId, personId: t.personId },
        });
        await this.prisma.integraPerson.deleteMany({
          where: { siteId, personId: t.personId },
        });
        // Sin persona no hay credencial: la tarjeta huérfana sería una llave
        // en el espejo de alguien que ya no existe.
        await this.prisma.integraPersonCard.deleteMany({
          where: { siteId, personId: t.personId },
        });
      }
    }
    peopleCount = peopleSeen.size;
    if (peopleFetchOk && peopleSeen.size) {
      await this.prisma.integraPerson.deleteMany({
        where: { siteId, personId: { notIn: [...peopleSeen] } },
      });
      await this.prisma.integraPersonCard.deleteMany({
        where: { siteId, personId: { notIn: [...peopleSeen] } },
      });
    }

    // ── 4. Purga de lo que ya no está ─────────────────────────────────────
    await this.prisma.integraCamera.deleteMany({
      where: { siteId, cameraIndexCode: { notIn: [...camerasSeen] } },
    });
    if (doorsSeen.size) {
      await this.prisma.integraDoor.deleteMany({
        where: { siteId, doorIndexCode: { notIn: [...doorsSeen] } },
      });
    }

    await this.prisma.integraSite.update({
      where: { id: siteId },
      data: { lastSyncAt: now, lastHealthOkAt: now },
    });
    await this.prisma.integraSyncRun.update({
      where: { id: runId },
      data: {
        status: 'OK',
        finishedAt: new Date(),
        cameras: cameraCount,
        doors: doorCount,
        people: peopleCount,
        devices: deviceCount,
        vehicles: 0,
      },
    });

    return {
      runId,
      provider: 'ISAPI' as const,
      cameras: cameraCount,
      doors: doorCount,
      people: peopleCount,
      // `IntegraSyncRun` no tiene columna de tarjetas; el conteo viaja en la
      // respuesta para que la consola pueda decir si el drenado leyó algo.
      cards: cardCount,
      devices: deviceCount,
      vehicles: 0,
      regions: 0,
    };
  }

  /** Sync espejo desde HCT (cameras/doors/devices documentados). */
  private async syncHctSite(
    companyId: number,
    siteId: number,
    runId: number,
    hct: HikConnectTeamsClient,
    now: Date,
  ) {
    const [cams, doors, devices] = await Promise.all([
      hct.cameras(1, 500),
      hct.doors(1, 500),
      hct.devices(1, 200).catch(() => ({ deviceList: [] })),
    ]);

    let cameraCount = 0;
    for (const c of cams?.cameraList ?? []) {
      const code = String(c.cameraID ?? c.cameraId ?? '');
      if (!code) continue;
      cameraCount++;
      const name = String(c.cameraName ?? c.name ?? code);
      await this.prisma.integraCamera.upsert({
        where: { siteId_cameraIndexCode: { siteId, cameraIndexCode: code } },
        create: {
          companyId,
          siteId,
          cameraIndexCode: code,
          name,
          regionName: c.areaName != null ? String(c.areaName) : null,
          regionIndexCode: c.areaID != null ? String(c.areaID) : null,
          status: null,
          encodeDevIndexCode: c.deviceSerial != null ? String(c.deviceSerial) : null,
          raw: c as any,
          syncedAt: now,
        },
        update: {
          name,
          regionName: c.areaName != null ? String(c.areaName) : null,
          regionIndexCode: c.areaID != null ? String(c.areaID) : null,
          encodeDevIndexCode: c.deviceSerial != null ? String(c.deviceSerial) : null,
          raw: c as any,
          syncedAt: now,
        },
      });
    }

    let doorCount = 0;
    for (const d of doors?.doorList ?? []) {
      const code = String(d.doorID ?? d.doorId ?? d.elementId ?? '');
      if (!code) continue;
      doorCount++;
      const name = String(d.doorName ?? d.name ?? code);
      await this.prisma.integraDoor.upsert({
        where: { siteId_doorIndexCode: { siteId, doorIndexCode: code } },
        create: {
          companyId,
          siteId,
          doorIndexCode: code,
          name,
          regionName: d.areaName != null ? String(d.areaName) : null,
          regionIndexCode: d.areaID != null ? String(d.areaID) : null,
          online: true,
          doorState: null,
          raw: d as any,
          syncedAt: now,
        },
        update: {
          name,
          regionName: d.areaName != null ? String(d.areaName) : null,
          regionIndexCode: d.areaID != null ? String(d.areaID) : null,
          raw: d as any,
          syncedAt: now,
        },
      });
    }

    let deviceCount = 0;
    for (const d of devices?.deviceList ?? []) {
      const code = String(d.deviceSerial ?? d.deviceID ?? d.id ?? '');
      if (!code) continue;
      deviceCount++;
      const kind =
        String(d.deviceCategory || d.category || '').toLowerCase().includes('access')
          ? 'ACS'
          : 'ENCODE';
      await this.prisma.integraDevice.upsert({
        where: { siteId_kind_indexCode: { siteId, kind, indexCode: code } },
        create: {
          companyId,
          siteId,
          kind,
          indexCode: code,
          name: String(d.deviceName ?? d.name ?? code),
          ip: d.deviceIP != null ? String(d.deviceIP) : null,
          online: true,
          raw: d as any,
          syncedAt: now,
        },
        update: {
          name: String(d.deviceName ?? d.name ?? code),
          ip: d.deviceIP != null ? String(d.deviceIP) : null,
          raw: d as any,
          syncedAt: now,
        },
      });
    }

    await this.prisma.integraSite.update({
      where: { id: siteId },
      data: { lastSyncAt: now, lastHealthOkAt: now },
    });
    await this.prisma.integraSyncRun.update({
      where: { id: runId },
      data: {
        status: 'OK',
        finishedAt: new Date(),
        cameras: cameraCount,
        doors: doorCount,
        people: 0,
        devices: deviceCount,
        vehicles: 0,
      },
    });

    return {
      runId,
      provider: 'HCT' as const,
      cameras: cameraCount,
      doors: doorCount,
      people: 0,
      devices: deviceCount,
      vehicles: 0,
      regions: 0,
    };
  }
}
