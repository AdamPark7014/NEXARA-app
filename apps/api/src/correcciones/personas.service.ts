import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isDeveloperSuperAdminEmail } from '../common/platform-accounts.js';
import { esDireccion, subarbolIds } from '../me/equipo-alcance.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import type { ActorCorreccion, OpcionInterna } from './correcciones-reglas.js';

export type PersonaCorta = { id: number; nombre: string | null; email: string; roleKey: string | null; managerId: number | null };

/** Quién manda sobre quién y a quién se le pide cada corrección. */
@Injectable()
export class PersonasCorreccionService {
  constructor(private readonly prisma: PrismaService) {}

  activas(companyId: number): Promise<PersonaCorta[]> {
    return this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, email: true, roleKey: true, managerId: true },
    });
  }

  direccion(gente: PersonaCorta[]): number[] {
    return gente.filter((g) => esDireccion(g) && !isDeveloperSuperAdminEmail(g.email)).map((g) => g.id);
  }

  /** Su jefe directo; sin jefe activo, dirección. Nunca la propia persona. */
  jefeDe(personaId: number, gente: PersonaCorta[]): number[] {
    const jefe = gente.find((g) => g.id === personaId)?.managerId ?? null;
    if (jefe && jefe !== personaId && gente.some((g) => g.id === jefe)) return [jefe];
    return this.direccion(gente).filter((id) => id !== personaId);
  }

  /** A quién se le pide lo de asistencia y comida: el jefe más cercano que sí la ve (Adam, 29-12-2026); si no hay, dirección. */
  jefeDeAsistencia(personaId: number, gente: PersonaCorta[]): number[] {
    const vistos = new Set([personaId]);
    let jefe = gente.find((g) => g.id === personaId)?.managerId ?? null;
    while (jefe && !vistos.has(jefe)) {
      vistos.add(jefe);
      const el = gente.find((g) => g.id === jefe);
      if (!el) break;
      if (!soloSuAsistencia(el)) return [el.id];
      jefe = el.managerId;
    }
    return this.direccion(gente).filter((id) => id !== personaId);
  }

  conRol(roles: readonly string[], gente: PersonaCorta[], menos: number): number[] {
    const ids = gente.filter((g) => roles.includes(String(g.roleKey ?? '')) && g.id !== menos).map((g) => g.id);
    return ids.length ? ids : this.direccion(gente).filter((id) => id !== menos);
  }

  conCorreo(correos: readonly string[], gente: PersonaCorta[], menos: number): number[] {
    const ids = gente.filter((g) => correos.includes(g.email.toLowerCase()) && g.id !== menos).map((g) => g.id);
    return ids.length ? ids : this.direccion(gente).filter((id) => id !== menos);
  }

  /** Dirección, o alguien arriba de esa persona en el organigrama. Lo propio, solo dirección. */
  mandaSobre(actor: ActorCorreccion, personaId: number, gente: PersonaCorta[]): boolean {
    if (esDireccion(actor)) return true;
    if (Number(actor.id) === personaId) return false;
    return subarbolIds(actor.id, gente).has(personaId);
  }

  /** Lo mismo para asistencia, comida y tiempo extra: el arquitecto solo ve lo suyo. */
  mandaEnAsistencia(actor: ActorCorreccion, personaId: number, gente: PersonaCorta[]): boolean {
    return !soloSuAsistencia(actor) && this.mandaSobre(actor, personaId, gente);
  }

  /** «Luis Aguilar», «Luis Aguilar o Christian Del Valle», «Luis Aguilar y otras 2 personas». */
  nombres(ids: number[], gente: PersonaCorta[]): string {
    const n = ids.map((id) => corto(gente.find((g) => g.id === id)?.nombre)).filter(Boolean) as string[];
    if (!n.length) return 'dirección';
    if (n.length <= 2) return n.join(' o ');
    return `${n[0]} y otras ${n.length - 1} personas`;
  }

  directa(o: Pick<OpcionInterna, 'clave' | 'titulo' | 'detalle' | 'boton'> & Partial<OpcionInterna>): OpcionInterna {
    return {
      destructiva: false,
      pideMotivo: true,
      campos: [],
      modo: 'directo',
      aQuien: null,
      tituloParaQuienDecide: o.titulo,
      decidenIds: [],
      venceAt: null,
      ...o,
    };
  }

  pedida(
    o: Pick<OpcionInterna, 'clave' | 'titulo' | 'detalle' | 'tituloParaQuienDecide' | 'decidenIds'> & Partial<OpcionInterna>,
    gente: PersonaCorta[],
  ): OpcionInterna {
    return {
      destructiva: false,
      campos: [],
      venceAt: null,
      ...o,
      boton: 'Pedir',
      pideMotivo: true,
      modo: 'pedir',
      aQuien: this.nombres(o.decidenIds, gente),
    };
  }
}

function corto(nombre: string | null | undefined): string | null {
  const p = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return null;
  return p.length >= 4 ? `${p[0]} ${p[p.length - 2]}` : p.slice(0, 2).join(' ');
}
