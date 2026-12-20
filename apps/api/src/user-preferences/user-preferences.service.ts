import { BadRequestException, Injectable } from '@nestjs/common';
import { PREF_AVISOS } from '../notifications/avisos-preferencias.js';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Llaves de `user_preferences` que tienen su propio endpoint con validación: aquí no se escriben ni se borran.
 * `avisos.preferencias` la leen las notificaciones push (categorías y «No molestar»): un valor que no pasó por
 * `PATCH me/avisos` podría apagar los avisos urgentes o romper la lectura, y además la caché de 30 s de esa lectura
 * no se limpiaría. Leerlas sí se puede.
 */
const LLAVES_CON_SU_PROPIO_ENDPOINT: Record<string, string> = {
  [PREF_AVISOS]: 'Los avisos se cambian desde Perfil → Avisos (PATCH /api/me/avisos), no como una preferencia suelta.',
};

/** Si la llave tiene su propio endpoint, lanza 400 (sin distinguir mayúsculas ni espacios de los extremos). */
export function rechazarLlaveReservada(key: unknown): void {
  const nombre = String(key ?? '').trim().toLowerCase();
  const mensaje = LLAVES_CON_SU_PROPIO_ENDPOINT[nombre];
  if (mensaje) throw new BadRequestException({ code: 'PREFERENCIA_RESERVADA', message: mensaje });
}

@Injectable()
export class UserPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: number) {
    return this.prisma.userPreference.findMany({
      where: { userId },
      orderBy: { key: 'asc' },
    });
  }

  async getValue(userId: number, key: string): Promise<string | null> {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId_key: { userId, key } },
    });
    return pref?.value ?? null;
  }

  async upsert(userId: number, key: string, value: string) {
    rechazarLlaveReservada(key);
    return this.prisma.userPreference.upsert({
      where: { userId_key: { userId, key } },
      update: { value, updatedAt: new Date() },
      create: { userId, key, value },
    });
  }

  async upsertMany(userId: number, prefs: { key: string; value: string }[]) {
    // Todo o nada: si una llave está reservada no se escribe ninguna del lote.
    for (const p of Array.isArray(prefs) ? prefs : []) rechazarLlaveReservada(p?.key);
    return Promise.all(
      prefs.map((p) => this.upsert(userId, p.key, p.value)),
    );
  }

  async remove(userId: number, key: string) {
    rechazarLlaveReservada(key);
    return this.prisma.userPreference.deleteMany({
      where: { userId, key },
    });
  }
}
