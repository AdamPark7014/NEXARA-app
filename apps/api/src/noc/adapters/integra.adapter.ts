import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import type { NocDevice } from '../noc.service.js';

/**
 * Dispositivos CCTV/ACS reales desde el espejo Integra (Prisma).
 * Si no hay sitios/dispositivos, el NOC sigue con sintéticos para otros tipos.
 *
 * Estas tablas NO llevan el filtro automático de empresa: cada consulta lo pone aquí, con `companyWhere`. Una empresa
 * que falta (`null`, 0) se vuelve `companyId: -1` y no trae nada. Antes `companyId ? { companyId } : {}` la volvía
 * «todas las empresas».
 */
@Injectable()
export class IntegraNocAdapter {
  constructor(private readonly prisma: PrismaService) {}

  async hasMirror(companyId: number | null): Promise<boolean> {
    const n = await this.prisma.integraSite.count({ where: { ...companyWhere(companyId), isActive: true } });
    return n > 0;
  }

  async listDevices(companyId: number | null): Promise<NocDevice[]> {
    const sites = await this.prisma.integraSite.findMany({
      where: { ...companyWhere(companyId), isActive: true },
      select: { id: true, name: true, companyId: true, lastSyncAt: true },
    });
    if (sites.length === 0) return [];

    const siteIds = sites.map((s) => s.id);
    const siteById = new Map(sites.map((s) => [s.id, s]));

    // Los sitios ya son de la empresa; cada tabla hija vuelve a pedirla, para que no dependan de un filtro previo.
    const delSitio = { ...companyWhere(companyId), siteId: { in: siteIds } };
    const [cameras, doors, devices] = await Promise.all([
      this.prisma.integraCamera.findMany({ where: delSitio }),
      this.prisma.integraDoor.findMany({ where: delSitio }),
      this.prisma.integraDevice.findMany({ where: delSitio }),
    ]);

    const out: NocDevice[] = [];

    for (const c of cameras) {
      const site = siteById.get(c.siteId);
      const online = c.status === '1' || c.status === 'online' || c.status == null;
      out.push({
        id: `integra-cam-${c.id}`,
        name: c.name,
        type: 'CCTV',
        status: online ? 'ONLINE' : 'OFFLINE',
        branch: site?.name || `site-${c.siteId}`,
        clientName: `company-${c.companyId}`,
        lastSeen: (c.syncedAt || site?.lastSyncAt || new Date()).toISOString(),
        uptimePct30d: online ? 99.2 : 72,
        metadata: {
          source: 'integra',
          cameraIndexCode: c.cameraIndexCode,
          region: c.regionName,
        },
      });
    }

    for (const d of doors) {
      const site = siteById.get(d.siteId);
      out.push({
        id: `integra-door-${d.id}`,
        name: d.name,
        type: 'ACCESS_CONTROL',
        status: d.online ? 'ONLINE' : 'OFFLINE',
        branch: site?.name || `site-${d.siteId}`,
        clientName: `company-${d.companyId}`,
        lastSeen: (d.syncedAt || site?.lastSyncAt || new Date()).toISOString(),
        uptimePct30d: d.online ? 98.5 : 70,
        metadata: {
          source: 'integra',
          doorIndexCode: d.doorIndexCode,
          doorState: d.doorState,
        },
      });
    }

    for (const d of devices) {
      const site = siteById.get(d.siteId);
      out.push({
        id: `integra-dev-${d.id}`,
        name: d.name,
        type: d.kind === 'ENCODE' ? 'CCTV' : 'ACCESS_CONTROL',
        status: d.online ? 'ONLINE' : 'OFFLINE',
        branch: site?.name || `site-${d.siteId}`,
        clientName: `company-${d.companyId}`,
        lastSeen: (d.syncedAt || site?.lastSyncAt || new Date()).toISOString(),
        uptimePct30d: d.online ? 99 : 68,
        ipAddress: d.ip || undefined,
        firmwareVersion: d.deviceType || undefined,
        metadata: {
          source: 'integra',
          kind: d.kind,
          indexCode: d.indexCode,
        },
      });
    }

    return out;
  }
}
