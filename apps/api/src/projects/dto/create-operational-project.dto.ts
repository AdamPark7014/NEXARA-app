import { IsString, IsNumber, IsOptional, IsDateString, MinLength, MaxLength, IsEnum, IsInt, IsIn } from 'class-validator';
import { ServiceProjectType } from '@prisma/client';
import { TIPOS_ACTIVIDAD } from '../../activities/tipos-actividad.js';

export class CreateOperationalProjectDto {
  @IsString()
  @MinLength(3)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(ServiceProjectType)
  projectType?: ServiceProjectType;

  @IsOptional()
  @IsString()
  scopeSummary?: string;

  @IsOptional()
  @IsInt()
  siteCount?: number;

  @IsOptional()
  @IsInt()
  salesProjectId?: number;

  /** Si no viene, el proyecto queda a nombre de quien lo crea. */
  @IsOptional()
  @IsNumber()
  vendorId?: number;

  /** Dueño del proyecto. Obligatorio en alta manual. */
  @IsInt({ message: 'Elige al responsable del proyecto.' })
  responsableId!: number;

  @IsNumber()
  clientId!: number;

  @IsDateString({}, { message: 'Pon una fecha de inicio planeada válida.' })
  startDate!: string;

  @IsDateString({}, { message: 'Pon una fecha de fin planeada válida.' })
  endDate!: string;
}

export class UpdateOperationalProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(ServiceProjectType)
  projectType?: ServiceProjectType;

  @IsOptional()
  @IsString()
  scopeSummary?: string;

  @IsOptional()
  @IsInt()
  siteCount?: number;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsDateString()
  actualEndDate?: string;

  /** Origen externo (ej. «NAS»). Solo para cargas revisadas. */
  @IsOptional()
  @IsString()
  fuente?: string;

  /** Ruta de la carpeta en la fuente; se normaliza con barras «/». */
  @IsOptional()
  @IsString()
  fuenteRef?: string;
}

export class ProjectStatusChangeDto {
  @IsString()
  status!: 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';

  /** Obligatorio al cancelar: un proyecto que se cae sin motivo no se puede explicar. */
  @IsOptional()
  @IsString()
  cancelReason?: string;

  /** Fin **real** al dar por terminado. Sin él se usa hoy. */
  @IsOptional()
  @IsDateString()
  actualEndDate?: string;
}

export class AssignProjectEngineerDto {
  @IsNumber()
  engineerId!: number;
}

export class CreateProjectActivityDto {
  @IsString()
  @MinLength(3)
  titulo!: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsInt({ message: 'Elige al responsable del proyecto.' })
  responsableId!: number;

  @IsOptional()
  @IsString()
  branchName?: string;

  @IsOptional()
  @IsString()
  branchNumber?: string;

  /** Día en que toca, `YYYY-MM-DD`. */
  @IsOptional()
  @IsDateString()
  fecha?: string;

  /** Qué deben documentar (una indicación por renglón). Se pueden redactar con IA. */
  @IsOptional()
  @IsString()
  indicaciones?: string;

  /** Paso del proyecto que se trabaja (levantamiento, planos, cronologia, cierre): el título lo dice. */
  @IsOptional()
  @IsIn(['levantamiento', 'planos', 'cronologia', 'cierre'])
  paso?: 'levantamiento' | 'planos' | 'cronologia' | 'cierre';

  /** Tipo del catálogo (`proyectos.levantamiento`, `proyectos.cableado`…). Sin él se toma del paso. */
  @IsOptional()
  @IsIn(TIPOS_ACTIVIDAD.filter((t) => t.area === 'proyectos').map((t) => t.clave), { message: 'Elige un tipo de actividad de Proyectos.' })
  tipoClave?: string;

  /** Sobre qué sistema se trabaja (Cámaras, Control de acceso… u «Otro: texto»). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  sistema?: string;
}

export class RemoveProjectEngineerDto {
  @IsNumber()
  engineerId!: number;
}

/**
 * Alta mínima: nombre y cliente del padrón. La usan el formulario de actividad y la ficha
 * del cliente, que además manda el inicio planeado.
 */
export class QuickCreateOperationalProjectDto {
  @IsString()
  @MinLength(3)
  title!: string;

  /** Cliente del padrón comercial. Uno de los dos: este o `serviceClientId`. */
  @IsOptional()
  @IsInt()
  salesClientId?: number;

  /**
   * Cliente de operación (el que usan las actividades). Lo manda «Asignar con IA» al confirmar un
   * proyecto que todavía no existe («instalar 4 cámaras en IPADE»).
   */
  @IsOptional()
  @IsInt()
  serviceClientId?: number;

  /** Cliente final (Comercial) que aún no tiene cliente de operación: se le crea al abrirle el proyecto. */
  @IsOptional()
  @IsInt()
  clienteFinalId?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsInt()
  responsableId?: number;

  @IsOptional()
  @IsEnum(ServiceProjectType)
  projectType?: ServiceProjectType;
}
