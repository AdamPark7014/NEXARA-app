import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ROLES } from '../../common/rbac/roles.v2.js';
import { isChainTopAuthority } from '../../activities/activity-superiors.js';
import {
  AMBITOS,
  bloqueConocimiento,
  limpiarConocimiento,
  TOPE_TEXTOS,
  type Ambito,
  type Audiencia,
} from './conocimiento.js';

const CACHE_MS = 60_000;

type Quien = { id: number; roleKey?: string | null; isSuperAdmin?: boolean; email?: string | null };

const SELECT = {
  id: true,
  ambito: true,
  titulo: true,
  contenido: true,
  audiencia: true,
  activo: true,
  updatedAt: true,
} as const;

/**
 * Los textos que la empresa le da al Asistente (tabla `asistente_conocimiento`): políticas y reglas para el
 * personal, y lo que puede decirles a los clientes en la página pública. Los escribe dirección; RH escribe los
 * del personal. Toda consulta lleva `companyId`.
 */
@Injectable()
export class AsistenteConocimientoService {
  private readonly cache = new Map<string, { hasta: number; bloque: string }>();

  constructor(private readonly prisma: PrismaService) {}

  /** Dirección administra todo; RH, solo lo del personal. */
  ambitosDe(quien: Quien): Ambito[] {
    const rol = String(quien.roleKey ?? '');
    const direccion =
      Boolean(quien.isSuperAdmin) || isChainTopAuthority(quien) || ([ROLES.CEO, ROLES.DIR_ADMIN, ROLES.SUPER_ADMIN] as string[]).includes(rol);
    if (direccion) return [...AMBITOS];
    return rol === ROLES.RH ? ['PERSONAL'] : [];
  }

  private exigir(quien: Quien, ambito: Ambito) {
    if (!this.ambitosDe(quien).includes(ambito)) {
      throw new ForbiddenException(
        ambito === 'CLIENTES'
          ? 'Lo que el asistente dice a los clientes lo escribe dirección.'
          : 'Los textos del asistente los escriben dirección y Recursos Humanos.',
      );
    }
  }

  async listar(quien: Quien, companyId: number) {
    const ambitos = this.ambitosDe(quien);
    if (!ambitos.length) throw new ForbiddenException('Los textos del asistente los escriben dirección y Recursos Humanos.');
    const textos = await this.prisma.asistenteConocimiento.findMany({
      where: { companyId, ambito: { in: ambitos } },
      orderBy: [{ ambito: 'asc' }, { titulo: 'asc' }],
      select: SELECT,
    });
    return { ambitos, tope: TOPE_TEXTOS, textos };
  }

  async crear(quien: Quien, companyId: number, entrada: Record<string, unknown>) {
    const limpio = limpiarConocimiento(entrada);
    if (!limpio.ok) throw new BadRequestException(limpio.error);
    this.exigir(quien, limpio.valor.ambito);
    const cuantos = await this.prisma.asistenteConocimiento.count({ where: { companyId, ambito: limpio.valor.ambito } });
    if (cuantos >= TOPE_TEXTOS) {
      throw new BadRequestException(`Ya hay ${TOPE_TEXTOS} textos: junta o borra alguno antes de agregar otro.`);
    }
    const fila = await this.prisma.asistenteConocimiento.create({
      data: { ...limpio.valor, companyId, creadoPorId: quien.id, actualizadoPorId: quien.id },
      select: SELECT,
    });
    this.olvidar(companyId);
    return fila;
  }

  async editar(quien: Quien, companyId: number, id: number, entrada: Record<string, unknown>) {
    const actual = await this.prisma.asistenteConocimiento.findFirst({ where: { id, companyId }, select: SELECT });
    if (!actual) throw new NotFoundException('Ese texto ya no existe.');
    this.exigir(quien, actual.ambito as Ambito);
    // El ámbito no se cambia al editar: un texto para el personal no pasa a la página pública por un descuido.
    const limpio = limpiarConocimiento({ ...actual, ...entrada, ambito: actual.ambito });
    if (!limpio.ok) throw new BadRequestException(limpio.error);
    const { ambito: _ambito, ...cambios } = limpio.valor;
    await this.prisma.asistenteConocimiento.updateMany({ where: { id, companyId }, data: { ...cambios, actualizadoPorId: quien.id } });
    this.olvidar(companyId);
    return this.prisma.asistenteConocimiento.findFirst({ where: { id, companyId }, select: SELECT });
  }

  async borrar(quien: Quien, companyId: number, id: number) {
    const actual = await this.prisma.asistenteConocimiento.findFirst({ where: { id, companyId }, select: { ambito: true } });
    if (!actual) throw new NotFoundException('Ese texto ya no existe.');
    this.exigir(quien, actual.ambito as Ambito);
    await this.prisma.asistenteConocimiento.deleteMany({ where: { id, companyId } });
    this.olvidar(companyId);
    return { ok: true };
  }

  /** El bloque que viaja a la IA: solo textos activos de ese ámbito y de las audiencias que alcanza quien pregunta. */
  async paraIA(companyId: number, ambito: Ambito, audiencias: ReadonlyArray<Audiencia>): Promise<string> {
    const clave = `${companyId}:${ambito}:${[...audiencias].sort().join(',')}`;
    const vivo = this.cache.get(clave);
    if (vivo && vivo.hasta > Date.now()) return vivo.bloque;
    const filas = audiencias.length
      ? await this.prisma.asistenteConocimiento.findMany({
          where: { companyId, ambito, activo: true, audiencia: { in: [...audiencias] } },
          orderBy: { id: 'asc' },
          take: TOPE_TEXTOS,
          select: { titulo: true, contenido: true },
        })
      : [];
    const bloque = bloqueConocimiento(filas);
    this.cache.set(clave, { hasta: Date.now() + CACHE_MS, bloque });
    return bloque;
  }

  private olvidar(companyId: number) {
    for (const k of this.cache.keys()) if (k.startsWith(`${companyId}:`)) this.cache.delete(k);
  }
}
