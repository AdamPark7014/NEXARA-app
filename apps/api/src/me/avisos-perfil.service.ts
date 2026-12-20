import { BadRequestException, Injectable } from '@nestjs/common';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  aplicarParche,
  CATEGORIAS_AVISO,
  enNoMolestar,
  GRUPOS_AVISO,
  leerPreferenciasGuardadas,
  olvidarPreferenciasAvisos,
  PREF_AVISOS,
  serializarPreferencias,
  SIEMPRE_SUENA,
  VERSION_PREFERENCIAS_AVISOS,
  type PreferenciasAvisos,
} from '../notifications/avisos-preferencias.js';

export type AvisosRespuesta = {
  version: number;
  categorias: Array<{ clave: string; grupo: string; grupoTitulo: string; titulo: string; descripcion: string; activo: boolean }>;
  noMolestar: { activo: boolean; desde: string; hasta: string; ahoraActivo: boolean };
  /** Lo que suena siempre, aunque haya «No molestar» (para la nota de la pantalla). */
  siempre: Array<{ clave: string; titulo: string }>;
  /** Zona en la que se leen `desde` y `hasta`. */
  zonaHoraria: string;
  actualizadoEl: string | null;
};

/** Las preferencias guardadas → lo que pinta la pantalla de Avisos. */
export function respuestaDeAvisos(p: PreferenciasAvisos, ahora: Date = new Date()): AvisosRespuesta {
  return {
    version: VERSION_PREFERENCIAS_AVISOS,
    categorias: CATEGORIAS_AVISO.map((c) => ({
      clave: c.clave,
      grupo: c.grupo,
      grupoTitulo: GRUPOS_AVISO[c.grupo],
      titulo: c.titulo,
      descripcion: c.descripcion,
      activo: !(p.apagadas as string[]).includes(c.clave),
    })),
    noMolestar: { ...p.noMolestar, ahoraActivo: enNoMolestar(p.noMolestar, ahora) },
    siempre: SIEMPRE_SUENA.map((s) => ({ clave: s.clave, titulo: s.titulo })),
    zonaHoraria: WORKDAY_TIMEZONE,
    actualizadoEl: p.actualizadoEl,
  };
}

/**
 * `GET/PATCH me/avisos`: Perfil › Avisos de las apps.
 *
 * Se guarda como una sola fila JSON de `user_preferences` (llave `avisos.preferencias`): no hay tabla nueva. Quien
 * decide si un aviso sale al teléfono es `PushDispatchService` con `avisos-preferencias.ts`; este servicio solo las
 * lee y las escribe.
 */
@Injectable()
export class AvisosPerfilService {
  constructor(private readonly prisma: PrismaService) {}

  private async actuales(userId: number): Promise<PreferenciasAvisos> {
    const fila = await this.prisma.userPreference.findUnique({
      where: { userId_key: { userId, key: PREF_AVISOS } },
      select: { value: true, updatedAt: true },
    });
    return leerPreferenciasGuardadas(fila?.value, fila?.updatedAt ?? null);
  }

  async leer(userId: number, ahora: Date = new Date()): Promise<AvisosRespuesta> {
    return respuestaDeAvisos(await this.actuales(userId), ahora);
  }

  /** Parcial: solo cambia lo que viene. Un dato inválido rechaza todo el parche. */
  async guardar(userId: number, parche: unknown, ahora: Date = new Date()): Promise<AvisosRespuesta> {
    const previas = await this.actuales(userId);
    const r = aplicarParche(previas, parche);
    if (!r.ok) throw new BadRequestException(r.error);
    const value = serializarPreferencias(r.prefs);
    const fila = await this.prisma.userPreference.upsert({
      where: { userId_key: { userId, key: PREF_AVISOS } },
      update: { value },
      create: { userId, key: PREF_AVISOS, value },
      select: { updatedAt: true },
    });
    olvidarPreferenciasAvisos(userId);
    return respuestaDeAvisos({ ...r.prefs, actualizadoEl: fila.updatedAt.toISOString() }, ahora);
  }
}
