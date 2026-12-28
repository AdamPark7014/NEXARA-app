import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsInt,
  IsDateString,
  IsArray,
  IsEnum,
  IsIn,
  IsObject,
  Matches,
  Max,
  Min,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ActivityType, ActivityWorkType, TicketType } from '@prisma/client';
import { MENSAJE_TOPE_12H, TOPE_SESION_MIN } from '../sessions/sesiones-trabajo.js';
import { COMPLEJIDADES, type Complejidad } from '../../ai/complejidad/tiempos-tipicos.js';

/** Los topes de largo son los de cada columna (`@db.VarChar` en schema.prisma). */
export class CreateActivityDto {
  /**
   * Qué fotos pide la actividad, por campo y momento (`ActivityEvidenceField`). Lo propone la IA con el título y la
   * descripción y quien crea lo revisa antes de guardar (Adam, 21-12-2026). Se limpia con `normalizarCampos`.
   */
  @IsOptional()
  @IsArray()
  camposEvidencia?: Array<{ nombre?: string; momentos?: string[]; notas?: string }>;

  @IsOptional()
  @IsString()
  @MaxLength(20, { message: 'El folio no puede pasar de 20 caracteres' })
  anNumber?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(200, { message: '«¿Qué hay que hacer?» no puede pasar de 200 caracteres; el detalle va en indicaciones' })
  titulo!: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsString()
  indicaciones?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50, { message: 'El estatus no puede pasar de 50 caracteres' })
  estatus?: string;

  @IsOptional()
  @IsString()
  prioridad?: string;

  @IsOptional()
  @IsEnum(ActivityType)
  activityType?: ActivityType;

  @IsOptional()
  @IsEnum(TicketType)
  ticketType?: TicketType;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'El tipo de tarea no puede pasar de 120 caracteres' })
  ticketTypeCustom?: string;

  @IsOptional()
  @IsEnum(ActivityWorkType)
  workType?: ActivityWorkType;

  @IsOptional()
  @IsInt()
  clientId?: number;

  @IsOptional()
  @IsInt()
  projectId?: number;

  /** Cotización que respalda el trabajo (auditoría 19-12, F8): liga la actividad a lo vendido; null la desliga. */
  @IsOptional()
  @IsInt()
  cotizacionId?: number | null;

  /** Cliente final (área Comercial). Con `tipoClave` comercial y un `clientId`, la API lo resuelve sola. */
  @IsOptional()
  @IsInt()
  clienteFinalId?: number;

  /**
   * Proyecto que propuso «Asignar con IA» para un trabajo de proyecto que va como tarea. Las apps instaladas quitan
   * `projectId` de una tarea; si el cliente sigue siendo el mismo, el alta liga este. No se guarda en la base.
   */
  @IsOptional()
  @IsInt()
  proyectoPropuestoId?: number;

  /**
   * Proyecto que «Asignar con IA» propuso abrir porque el cliente no tenía ninguno. Se abre al crear la actividad y ella
   * queda dentro (`propuesta-al-crear.service.ts`). No se guarda en la actividad.
   */
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  proyectoNuevo?: string;

  /** Cliente final (Comercial) al que se le abre `proyectoNuevo` cuando todavía no tiene cliente de operación. */
  @IsOptional()
  @IsInt()
  proyectoNuevoClienteFinalId?: number;

  /** Cliente que no está registrado: se da de alta en la sección de la actividad al crearla. No se guarda aquí. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  clienteNuevo?: string;

  /**
   * Traslado de oficina (Adam, 17-12-2026: «de qué servicio o proyecto, o si es solo de temas de oficina»): se guarda
   * sin proyecto ni cliente aunque `traslados.exigir_destino` esté en 1. No se guarda en la base.
   */
  @IsOptional()
  @IsIn(['INTERNO'])
  trasladoDe?: 'INTERNO';

  @IsOptional()
  @IsString()
  @MaxLength(160, { message: 'El nombre de la sucursal no puede pasar de 160 caracteres' })
  branchName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'El número de sucursal no puede pasar de 60 caracteres' })
  branchNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'La ciudad no puede pasar de 120 caracteres' })
  branchCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'El estado no puede pasar de 120 caracteres' })
  branchState?: string;

  @IsOptional()
  @IsString()
  @MaxLength(220, { message: 'La dirección no puede pasar de 220 caracteres' })
  branchAddress?: string;

  // «¿Cuánto tiempo toma?»: ninguna actividad dura más de 12 horas (regla del dueño).
  @IsOptional()
  @IsInt()
  @Max(TOPE_SESION_MIN, { message: MENSAJE_TOPE_12H })
  tiempoEstimadoMin?: number;

  @IsOptional()
  @IsInt()
  tiempoMaximoMin?: number;

  /** Complejidad elegida y la que sugirió la IA (`ai/complejidad`). */
  @IsOptional()
  @IsIn([...COMPLEJIDADES], { message: 'La complejidad es BASICA, ESTANDAR, COMPLEJA o CRITICA' })
  complejidad?: Complejidad | null;

  @IsOptional()
  @IsIn([...COMPLEJIDADES], { message: 'La complejidad sugerida es BASICA, ESTANDAR, COMPLEJA o CRITICA' })
  complejidadSugerida?: Complejidad | null;

  /** Tiempo estándar (§8). Lo calcula la web con `GET ai/estandar/tabla`; aquí solo se guarda. */
  @IsOptional()
  @IsObject()
  unidades?: { clave: string; cantidad: number } | null;

  @IsOptional()
  @IsObject()
  destino?: { direccion?: string; lat: number; lng: number } | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  trasladoMin?: number | null;

  @IsOptional()
  @IsIn(['AUTO', 'TRANSPORTE'])
  trasladoModo?: 'AUTO' | 'TRANSPORTE' | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(TOPE_SESION_MIN, { message: MENSAJE_TOPE_12H })
  tiempoEstandarMin?: number | null;

  @IsOptional()
  @IsArray()
  estandarDesglose?: Array<{ concepto: string; minutos: number }> | null;

  /** Por qué el tiempo de la actividad no es el estándar (obligatorio si se cambió). */
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'El motivo del cambio de tiempo no puede pasar de 300 caracteres' })
  estandarCambiadoMotivo?: string | null;

  @IsNotEmpty()
  @IsInt()
  creadoPorId!: number;

  @IsNotEmpty()
  @IsInt()
  responsableId!: number;

  @IsOptional()
  @IsInt()
  eficienciaScore?: number;

  @IsOptional()
  @IsString()
  comentariosFeedback?: string;

  @IsOptional()
  @IsDateString()
  fechaAsignacion?: string;

  @IsOptional()
  @IsDateString()
  fechaInicio?: string;

  @IsOptional()
  @IsDateString()
  fechaMaxima?: string;

  @IsOptional()
  @IsDateString()
  fechaEntregaEsperada?: string;

  @IsOptional()
  @IsDateString()
  fechaFinalizacion?: string;

  /**
   * Periodo de ejecución, `AAAA-MM-DD` (ambos días incluidos). Con periodo, la fecha máxima
   * y la entrega esperada son el fin de `periodoFin`; `null` en los dos lo quita al editar.
   */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}/, { message: 'periodoInicio debe ser AAAA-MM-DD' })
  periodoInicio?: string | null;

  /** Serie diaria (día N de M). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  serieClave?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  serieDia?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  serieTotal?: number | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}/, { message: 'periodoFin debe ser AAAA-MM-DD' })
  periodoFin?: string | null;

  /** Etapa del cronograma del proyecto que ejecuta esta actividad. */
  @IsOptional()
  @IsInt()
  projectMilestoneId?: number | null;

  /** Tipo Core: tarea|proyecto|obra|servicio|comercial|administrativa */
  @IsOptional()
  @IsString()
  @MaxLength(20, { message: 'El tipo de actividad no puede pasar de 20 caracteres' })
  coreKind?: string;

  /** Tipo del modelo único (`proyectos.levantamiento`…); ver `activities/tipos-actividad.ts`. */
  @IsOptional()
  @IsString()
  @MaxLength(48)
  tipoClave?: string;

  /**
   * Sobre qué sistema se trabaja (Adam, 20-12-2026): uno de `sistemas` de `GET activities/tipos` o «Otro: <texto>»
   * (3 a 60 caracteres). La API lo normaliza (`sistemas-actividad.ts`); `null` o vacío lo quita al editar.
   */
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'El sistema no puede pasar de 80 caracteres' })
  sistema?: string | null;

  /** Encargo: ejecucion (la hace el responsable) | despacho (la reparte a su equipo) */
  @IsOptional()
  @IsString()
  assignmentCharge?: string;

  /** Fotos de evidencia exigidas (2–8). */
  @IsOptional()
  @IsInt()
  evidencePhotoRequired?: number;
}
