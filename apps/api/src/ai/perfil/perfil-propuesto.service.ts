import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { UsersDelegationService } from '../../users/users-delegation.service.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { armarPerfil, perfilPorRegla, peticionPerfil, type PerfilActual, type PerfilPropuesto, type RespuestaPerfil } from './perfil-propuesto.js';

/** «Necesito un arquitecto, pero sin diseño de cámaras» → el formulario de alta lleno. No crea ni guarda nada. */
@Injectable()
export class PerfilPropuestoService {
  private readonly logger = new Logger(PerfilPropuestoService.name);

  constructor(
    private readonly claude: ClaudeService,
    private readonly delegacion: UsersDelegationService,
  ) {}

  async proponer(
    sesion: { id?: number | string | null; isClient?: boolean; isBranchUser?: boolean },
    companyId: number | null,
    cuerpo: { texto?: string; actual?: PerfilActual | null },
  ): Promise<PerfilPropuesto> {
    const empresa = requireCompanyId(companyId);
    const texto = String(cuerpo.texto ?? '').replace(/\s+/g, ' ').trim();
    if (texto.length < 3) throw new BadRequestException('Di qué perfil necesitas.');
    // Los mismos que ven el formulario completo: dirección y Recursos Humanos.
    const contexto = await this.delegacion.contexto(sesion, empresa);
    if (contexto.formulario !== 'completo' || !contexto.puede) {
      throw new ForbiddenException('Crear perfiles con IA es de dirección y Recursos Humanos.');
    }
    if (!this.claude.disponible()) return perfilPorRegla(texto, contexto, cuerpo.actual);
    try {
      const { datos } = await this.claude.json<RespuestaPerfil>({
        ...peticionPerfil(texto, contexto, cuerpo.actual),
        proceso: 'perfil-propuesto',
        companyId: empresa,
        registro: { dicho: texto },
      });
      return armarPerfil(datos, contexto, 'ia');
    } catch (error) {
      if (!(error instanceof IaNoDisponibleException)) this.logger.warn(`perfil sin IA: ${(error as Error).message}`);
      return perfilPorRegla(texto, contexto, cuerpo.actual);
    }
  }
}
