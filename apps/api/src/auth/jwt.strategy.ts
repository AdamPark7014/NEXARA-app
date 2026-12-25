import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service.js';
import { limpiarPartesOcultas } from '../common/rbac/partes-del-perfil.js';
import { isCeoEquivalentEmail, isSuperAdminEmail } from '../common/platform-accounts.js';
import { sessionTokenFromHeaders } from '../common/security/session-cookie.js';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required');
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {
    super({
      // Cabecera primero (app nativa, integraciones), cookie `HttpOnly` después
      // (navegador). Ver common/security/session-cookie.ts.
      jwtFromRequest: (req: Request) => sessionTokenFromHeaders(req?.headers ?? {}),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: any) {
    // Client portal tokens have no `sub`; skip the user lookup entirely
    if (payload.isClient) {
      if (!payload.clientId) {
        throw new UnauthorizedException('Token de cliente inválido');
      }
      return {
        id: null,
        roleId: null,
        departmentId: null,
        permissions: [],
        isSuperAdmin: false,
        clientId: payload.clientId,
        companyId: payload.companyId ?? null,
        isClient: true,
        isBranchUser: false,
        portalKind: payload.portalKind || 'client',
      };
    }

    // Branch portal tokens have no `sub`; skip the user lookup entirely
    if (payload.isBranchUser) {
      if (!payload.branchId) {
        throw new UnauthorizedException('Token de sucursal inválido');
      }
      return {
        id: null,
        roleId: null,
        departmentId: null,
        permissions: [],
        isSuperAdmin: false,
        clientId: payload.clientId ?? null,
        companyId: payload.companyId ?? null,
        isClient: false,
        isBranchUser: true,
        branchId: payload.branchId,
        portalKind: payload.portalKind || 'branch',
      };
    }

    if (!payload.sub) {
      throw new UnauthorizedException('Token inválido');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: true },
    });

    if (!user) {
      throw new UnauthorizedException('Usuario inactivo o inexistente');
    }

    if (user.isActive === false) {
      throw new UnauthorizedException('Usuario inactivo');
    }

    await this.authService.assertSessionActive(payload.jti, user.id);

    const isSuperAdmin =
      Boolean(payload.isSuperAdmin) || isSuperAdminEmail(user.email) || isCeoEquivalentEmail(user.email);
    const effectiveRoleKey = this.authService.resolveEffectiveRoleKey(user);
    const permissions = this.authService.resolveUserPermissions(user, isSuperAdmin);

    return {
      id: payload.sub,
      // Los avisos dicen quién solicitó, aprobó o rechazó: sin esto salía «undefined solicitó la baja».
      nombre: user.nombre,
      roleId: payload.roleId,
      departmentId: payload.departmentId ?? user.departmentId,
      permissions,
      isSuperAdmin,
      roleKey: effectiveRoleKey,
      orgRoleKey: user.role?.orgRoleKey ?? payload.orgRoleKey ?? null,
      // Necesario para isCompanyWideAttendanceViewer (gerencia@ / developer@).
      email: user.email,
      clientId: payload.clientId,
      isClient: false,
      jti: payload.jti ?? null,
      // "Recordarme": se conserva al renovar la sesión.
      rem: payload.rem === true,
      // Quién ve qué (20-11-2026): accesos por persona, se leen en cada petición.
      accesos: Array.isArray((user as any).accesos) ? ((user as any).accesos as string[]) : [],
      // Lo que se le quitó de su perfil: `PartesOcultasInterceptor` lo niega desde la siguiente petición.
      partesOcultas: limpiarPartesOcultas(user.partesOcultas),
    };
  }
}
