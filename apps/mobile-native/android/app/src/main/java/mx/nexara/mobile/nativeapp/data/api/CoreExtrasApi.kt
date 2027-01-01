package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Los tres módulos de «Más» que son **solo consulta** — espejo de:
 *
 * | Pantalla          | Endpoint                                              |
 * |-------------------|-------------------------------------------------------|
 * | KPIs del equipo   | `GET me/kpis/equipo?desde&hasta` (`me/me.controller.ts`) |
 * | Proyectos         | `GET proyectos` (`projects/proyectos-profesional.controller.ts`) |
 * | Almacén           | `GET stock/levels` · `GET stock/alerts/low-stock` · `GET stock/movements` (`warehouse/stock.controller.ts`) |
 *
 * Reglas de los DTO, iguales en todo el árbol: **todo anulable con valor por
 * omisión**. Un campo que el servidor deje de mandar no puede tumbar la
 * pantalla, y los números de Prisma (`Decimal`) llegan unas veces como número y
 * otras como texto — por eso las cantidades se declaran `String?` y se
 * interpretan en las reglas puras (`AlmacenRules`), no aquí.
 */
interface CoreExtrasApi {

    @GET("me/kpis/equipo")
    suspend fun kpisEquipo(
        @Query("desde") desde: String,
        @Query("hasta") hasta: String,
    ): KpisEquipoDto

    /** El jefe decide el tiempo extra de un día. A la nómina solo llega lo aprobado. */
    @retrofit2.http.POST("me/kpis/horas-extra")
    suspend fun decidirHorasExtra(@retrofit2.http.Body body: DecidirExtraBody)

    @GET("proyectos")
    suspend fun proyectos(): List<ProyectoResumenDto>

    /** El archivo: planeados o en pausa que pasaron su fecha de fin (Adam, 18-12-2026). */
    @GET("proyectos")
    suspend fun proyectosArchivo(
        @Query("archivo") archivo: String = "1",
        @Query("incluirCancelados") incluirCancelados: String = "1",
    ): List<ProyectoResumenDto>

    /** Lo regresa a la lista; si su fin ya pasó, `fin` (AAAA-MM-DD) es obligatorio. */
    @retrofit2.http.POST("proyectos/{id}/reactivar")
    suspend fun reactivarProyecto(@Path("id") id: Long, @Body body: Map<String, String>): okhttp3.ResponseBody

    /** Clientes actuales y anteriores (2.3, 2.7). Va antes de `proyectos/{id}` en la API; sin nombres ni montos. */
    @GET("proyectos/clientes/situacion")
    suspend fun situacionClientes(): List<SituacionClienteDto>

    /** Todo el proyecto: etapas, alcance, requerimientos, equipo, documentos y actividades. */
    @GET("proyectos/{id}")
    suspend fun proyecto(@Path("id") id: Long): ProyectoDetalleDto

    /** Plan del proyecto: aquí solo se leen la fecha esperada (3.11) y el reparto por persona (3.5). */
    @GET("proyectos/{id}/planeacion")
    suspend fun planeacionProyecto(@Path("id") id: Long): ProyectoPlaneacionDto

    /** Contesta la planeación ya recalculada. */
    @retrofit2.http.PUT("proyectos/{id}/planeacion")
    suspend fun guardarPlaneacion(@Path("id") id: Long, @Body body: GuardarPlaneacionRequest): ProyectoPlaneacionDto

    @retrofit2.http.PUT("proyectos/{id}/planeacion/reparto")
    suspend fun guardarReparto(@Path("id") id: Long, @Body body: GuardarRepartoRequest): ProyectoPlaneacionDto

    /** Expediente: el flujo del prospecto al cierre (3.1) y los diseños con su actividad (3.16). */
    @GET("proyectos/{id}/expediente")
    suspend fun expedienteProyecto(@Path("id") id: Long): ProyectoExpedienteDto

    /** Paso del proyecto hecho actividad (18-12-2026): `paso` pone el paso en el título; `indicaciones` = qué documentar. */
    @POST("operational-projects/{id}/activities")
    suspend fun crearActividadDeProyecto(@Path("id") id: Long, @Body body: CrearActividadDeProyectoBody): ActividadCreadaDto

    /** Qué documentar en el paso, redactado por la IA (o la lista base). No crea nada. */
    @POST("operational-projects/{id}/pasos/{paso}/indicaciones")
    suspend fun indicacionesDePaso(@Path("id") id: Long, @Path("paso") paso: String, @Body body: NotaDePasoBody): IndicacionesDePasoDto

    @POST("activities/{id}/team")
    suspend fun sumarAlEquipo(@Path("id") activityId: Long, @Body body: AddTeamMemberRequest): okhttp3.ResponseBody

    @GET("costos/proyectos/{id}")
    suspend fun costosProyecto(@Path("id") id: Long): CostosProyectoDto

    /** Pide `activities.manage`. Cancelar exige motivo; contesta el proyecto ya cambiado. */
    @PATCH("proyectos/{id}/estado")
    suspend fun cambiarEstadoProyecto(
        @Path("id") id: Long,
        @Body cuerpo: CambiarEstadoProyectoRequest,
    ): ProyectoDetalleDto

    // Alta de proyecto (24-12-2026): el cuerpo lo arma `NuevoProyectoRules`.
    @POST("proyectos")
    suspend fun crearProyecto(@Body cuerpo: okhttp3.RequestBody): ProyectoDetalleDto

    /** Solo nombre y cliente, desde el alta de una actividad. */
    @POST("operational-projects/alta-rapida")
    suspend fun altaRapidaDeProyecto(@Body cuerpo: AltaRapidaProyectoRequest): OperationalProjectDto

    /** Lo que no era obra pasa a la parte comercial del mismo cliente. Solo dirección general. */
    @POST("operational-projects/{id}/pasar-a-comercial")
    suspend fun pasarAComercial(@Path("id") id: Long): PasadoAComercialDto

    /** «¿Ya existe este cliente?» antes de darlo de alta. */
    @POST("ventas/clientes/parecidos")
    suspend fun clientesParecidos(@Body cuerpo: Map<String, String>): ClientesParecidosDto

    @POST("ventas/clientes")
    suspend fun altaDeClienteDeProyecto(@Body cuerpo: okhttp3.RequestBody): SalesClientDto

    // Editar el plan (24-12-2026): `ruta` y el cuerpo los arma `EdicionProyectoRules`; todas contestan el proyecto ya cambiado.
    @POST("proyectos/{id}/{ruta}")
    suspend fun agregarAlProyecto(@Path("id") id: Long, @Path("ruta", encoded = true) ruta: String, @Body cuerpo: okhttp3.RequestBody): ProyectoDetalleDto

    /** Las etapas con el periodo que les toca y lo que ya tienen programado. No crea nada. */
    @GET("proyectos/{id}/programacion")
    suspend fun programacionDelProyecto(@Path("id") id: Long): PropuestaProgramacionDto

    /** Una actividad por día de trabajo de la etapa. Repetirla no duplica: solo crea los días que faltan. */
    @POST("proyectos/{id}/programar-actividades")
    suspend fun programarActividades(@Path("id") id: Long, @Body cuerpo: okhttp3.RequestBody): ResultadoProgramacionDto

    /** Del mismo cliente, sin proyecto y dentro de las fechas planeadas: las que se pueden ligar a este. */
    @GET("proyectos/{id}/actividades-sin-proyecto")
    suspend fun actividadesSinProyecto(@Path("id") id: Long): List<ProyectoActividadDto>

    @PATCH("proyectos/{id}/{ruta}")
    suspend fun cambiarDelProyecto(@Path("id") id: Long, @Path("ruta", encoded = true) ruta: String, @Body cuerpo: okhttp3.RequestBody): ProyectoDetalleDto

    @DELETE("proyectos/{id}/{ruta}")
    suspend fun quitarDelProyecto(@Path("id") id: Long, @Path("ruta", encoded = true) ruta: String): ProyectoDetalleDto

    @PATCH("proyectos/{id}")
    suspend fun cambiarFichaDelProyecto(@Path("id") id: Long, @Body cuerpo: okhttp3.RequestBody): ProyectoDetalleDto

    /** Hasta 10 archivos de 25 MB; `nombre` solo cuenta cuando va uno. */
    @retrofit2.http.Multipart
    @POST("proyectos/{id}/documentos")
    suspend fun subirDocumentosDelProyecto(
        @Path("id") id: Long,
        @retrofit2.http.Part files: List<okhttp3.MultipartBody.Part>,
        @retrofit2.http.Part("kind") kind: okhttp3.RequestBody,
        @retrofit2.http.Part("nombre") nombre: okhttp3.RequestBody?,
    ): ProyectoDetalleDto

    /** En qué otros proyectos está una persona, antes de sumarla a este. */
    @GET("proyectos/{id}/ocupacion/{userId}")
    suspend fun ocupacionDePersona(@Path("id") id: Long, @Path("userId") userId: Long): OcupacionDePersonaDto

    @GET("stock/levels")
    suspend fun stockLevels(): List<StockLevelDto>

    @GET("stock/alerts/low-stock")
    suspend fun lowStock(): List<StockLevelDto>

    /** Los últimos 500, del más reciente al más viejo, con quién los hizo. */
    @GET("stock/movements")
    suspend fun movimientosDeAlmacen(@Query("productId") productId: Long? = null): List<MovimientoStockDto>

    /**
     * `DELETE stock/products/:id`: borra para siempre el artículo con sus existencias y movimientos. Solo
     * Christian, Getzemani y Adam; a cualquier otro el servidor le responde 403.
     */
    @DELETE("stock/products/{id}")
    suspend fun borrarArticulo(@Path("id") productId: Long): ArticuloBorradoDto

    /** El mínimo de una existencia (`stock.manage`): la web guarda el mismo número en los dos campos. */
    @retrofit2.http.PATCH("stock/levels/{id}")
    suspend fun cambiarMinimo(@Path("id") nivelId: Long, @Body body: MinimoStockBody): okhttp3.ResponseBody
}

/** Respuesta de `DELETE stock/products/:id`. `quedaEnCatalogo`: lo usa una cotización u orden y se conservó. */
data class ArticuloBorradoDto(
    val ok: Boolean? = null,
    val productId: Long? = null,
    val movimientosBorrados: Int? = null,
    val quedaEnCatalogo: Boolean? = null,
    val mensaje: String? = null,
)

// ── KPIs del equipo ──────────────────────────────────────────────────────────

data class KpisEquipoDto(
    /** `company` (toda la empresa) o `subtree` (mi organigrama hacia abajo). */
    val scope: String? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val generadoAt: String? = null,
    /** Qué se dio por supuesto al contar; se enseña tal cual. */
    val supuestos: List<String>? = null,
    val equipo: KpiBloqueDto? = null,
    val personas: List<KpiPersonaFilaDto>? = null,
)

data class KpiBloqueDto(
    val totales: KpiTotalesDto? = null,
    /** `verde` · `amarillo` · `rojo` · `sin_datos`. */
    val semaforo: String? = null,
    val motivos: List<String>? = null,
)

data class KpiPersonaFilaDto(
    val persona: KpiPersonaDto? = null,
    val horario: KpiHorarioDto? = null,
    val totales: KpiTotalesDto? = null,
    val semaforo: String? = null,
    val motivos: List<String>? = null,
    /**
     * Confianza del índice si el API ya la manda por persona: `alta` · `media` · `baja`, o un
     * objeto con `nivel` (o `valor`/`clave`). Mientras no venga, la app la calcula como la web
     * (`KpisEquipoRules.confianza`). `Any?` para aceptar las dos formas sin tumbar la respuesta.
     */
    val confianza: Any? = null,
    /** Los días de tiempo extra que quien mira puede decidir. Una API anterior no lo manda. */
    val extraPorDecidir: List<KpiExtraPorDecidirDto>? = null,
)

data class KpiExtraPorDecidirDto(
    /** `AAAA-MM-DD`. */
    val fecha: String? = null,
    val minutos: Int? = null,
    val entrada: String? = null,
    val salida: String? = null,
)

/** `estado` = `APROBADO` · `RECHAZADO`; `minutos` = lo que se autoriza (o lo que se rechazó). */
data class DecidirExtraBody(val userId: Long, val fecha: String, val minutos: Int, val estado: String)

data class KpiPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
    val avatarUrl: String? = null,
    val puesto: String? = null,
)

data class KpiHorarioDto(
    val clave: String? = null,
    val etiqueta: String? = null,
    val entrada: String? = null,
    val salida: String? = null,
    val graciaMin: Int? = null,
    val jornadaOrdinariaMin: Int? = null,
    val dias: List<Int>? = null,
    val personalizado: Boolean? = null,
)

data class KpiUniformeDto(
    val revisadas: Int? = null,
    val ok: Int? = null,
    val noOk: Int? = null,
    val sinRevisar: Int? = null,
    /** % de las revisadas con ✓; `null` si nadie ha revisado ninguna. */
    val pct: Double? = null,
)

data class KpiTotalesDto(
    val diasConJornada: Int? = null,
    val diasSinChecada: Int? = null,
    val faltasJustificadas: Int? = null,
    val retardos: Int? = null,
    val minutosTarde: Int? = null,
    val uniforme: KpiUniformeDto? = null,
    val minutosLaborados: Int? = null,
    val minutosProductivos: Int? = null,
    val minutosInactivos: Int? = null,
    val productividadPct: Double? = null,
    /** `null` = sin horario (24/7, visitante): no se puede hablar de extra. */
    val minutosExtra: Int? = null,
    val minutosExtraAprobados: Int? = null,
    val minutosExtraPendientes: Int? = null,
    val diasExtraPendientes: Int? = null,
    val jornadasAbiertas: Int? = null,
    val jornadasSinSalida: Int? = null,
    val cierresAutomaticos: Int? = null,
    val actividadesFueraDeJornada: Int? = null,
    // ── «En tiempo y forma» (07-10). La API vieja no manda nada de esto: todo `null`.
    /** Entregas de actividades del rango. La API nueva lo manda SIEMPRE, aunque sea en ceros. */
    val entregas: KpiEntregasDto? = null,
    /** Días laborables en que checó a tiempo, de los que debía checar (binario: con o sin retardo). */
    val asistenciaPuntual: KpiAsistenciaPuntualDto? = null,
    /**
     * Índice de desempeño v2, 0–100 (29-10): 30 Confiabilidad + 25 Calidad + 30 Rendimiento +
     * 15 Disciplina. El nombre del campo es el de siempre. `null` = nada que medir en el rango.
     */
    val cumplimientoPct: Double? = null,
    /**
     * De qué está hecho el índice. Las de peso > 0 se agrupan en los cuatro pilares
     * (`KpisEquipoRules.pilares`); las de peso 0 (tiempo, ritmo, ocupación, carga, días) son
     * solo diagnóstico: se leen, no cuentan.
     */
    val cumplimientoPartes: List<KpiParteCumplimientoDto>? = null,
    // ── Índice v2 (29-10). Un API anterior no los manda: `null`.
    /** Puntualidad graduada y registro completo (pilar Disciplina). */
    val disciplina: KpiDisciplinaDto? = null,
    /** Calificación de sus revisiones, calibrada por revisor (0–100). */
    val calificacion: KpiCalificacionDto? = null,
    /** `campo` u `oficina`: decide la meta de Rendimiento. */
    val familia: String? = null,
    /** Meta de Rendimiento ya ponderada (0.6 = 60 %). */
    val metaRendimiento: Double? = null,
    /** Solo coordinadores: su equipo y sus revisiones. */
    val equipo: KpiEquipoCoordinadoDto? = null,
    /**
     * Confianza del índice (`alta` · `media` · `baja`, por entregas medidas: ≥ 20, 10–19, < 10).
     * El API la manda como texto desde f2dc7130; `Any?` para aceptar también un objeto.
     */
    val confianza: Any? = null,
    /**
     * Semáforo del índice (`cumplimientoPct`) ya calculado por el API con sus cortes únicos
     * (≥ 90 verde, ≥ 75 amarillo): `verde` · `amarillo` · `rojo` · `sin_datos`.
     */
    val semaforoIndice: Any? = null,
    /** Los cuatro pilares ya agrupados por el API con los pesos v2, con su semáforo. */
    val pilares: List<KpiPilarDto>? = null,
)

/** Un pilar del índice v2 como lo manda el API: `{ id, label, pct, semaforo }`. */
data class KpiPilarDto(
    /** `confiabilidad` · `calidad` · `rendimiento` · `disciplina`. */
    val id: String? = null,
    val label: String? = null,
    /** 0–100; `null` = sin dato en el rango (no pesa). */
    val pct: Double? = null,
    /** `verde` · `amarillo` · `rojo` · `sin_datos` (`Any?`: también un objeto). */
    val semaforo: Any? = null,
)

/**
 * Disciplina v2: por día que debía checar, hasta 15 min tarde 1 punto · 16–30 0.6 · 31–60 0.3 ·
 * más o sin checar 0; cada 3 retardos, una falta en el índice; × registro completo.
 */
data class KpiDisciplinaDto(
    val esperados: Int? = null,
    /** Con decimales («4.6»): por eso `Double`. */
    val puntos: Double? = null,
    /** Días que llegó más de 15 min tarde. */
    val retardos: Int? = null,
    val faltasPorRetardos: Int? = null,
    /** Jornadas terminadas y, de ellas, con salida propia y comida registrada. */
    val jornadasRevisables: Int? = null,
    val registroCompleto: Int? = null,
    val pct: Double? = null,
)

data class KpiCalificacionDto(
    val n: Int? = null,
    val pct: Double? = null,
)

/** Coordinación: lo de su equipo (él incluido) y sus revisiones. */
data class KpiEquipoCoordinadoDto(
    val personas: Int? = null,
    val aTiempo: Int? = null,
    val medidas: Int? = null,
    val minutosEstandarGanados: Int? = null,
    val minutosLaborados: Int? = null,
    val revisiones: KpiRevisionesDto? = null,
)

/** Revisiones que hizo en el rango y cuántas dentro de 24 h hábiles del envío. */
data class KpiRevisionesDto(
    val total: Int? = null,
    val enPlazo: Int? = null,
)

/** Las entregas del rango: el «tiempo y forma». */
data class KpiEntregasDto(
    /** Entregadas en el rango + las que vencieron en el rango sin entregarse. */
    val medidas: Int? = null,
    /** Entregadas antes de su límite (sin límite cuenta a tiempo). */
    val aTiempo: Int? = null,
    val tarde: Int? = null,
    /** Su límite ya pasó y no la ha entregado. */
    val sinEntregar: Int? = null,
    /** Con al menos una revisión del jefe. */
    val revisadas: Int? = null,
    val aprobadasALaPrimera: Int? = null,
    val devueltas: Int? = null,
    /** 0–100; `null` sin medidas. */
    val pctATiempo: Double? = null,
    /** 0–100; `null` sin revisadas. */
    val pctALaPrimera: Double? = null,
    // ── Horas estándar ganadas (pilar Rendimiento, 29-10).
    /** Entregadas que traían tiempo estándar. */
    val conEstandar: Int? = null,
    /** Suma de sus estándares (lo autoasignado sin validar, la mitad). */
    val minutosEstandarGanados: Int? = null,
    val minutosRealesConEstandar: Int? = null,
    /** Estándar ÷ real con tope de 100; `null` sin dato. */
    val pctEficienciaEstandar: Double? = null,
)

data class KpiAsistenciaPuntualDto(
    val esperados: Int? = null,
    val puntuales: Int? = null,
    val pct: Double? = null,
)

/** Una parte del índice: «Entregas a tiempo · 17 de 18 · 94 % · pesa 30». */
data class KpiParteCumplimientoDto(
    /**
     * Con peso: `entregas` (Confiabilidad), `forma` (Calidad), `estandar` (Rendimiento),
     * `asistencia` y `uniforme` (Disciplina). Con peso 0, diagnóstico: `tiempo`, `ritmo`,
     * `ocupacion`, `carga`, `dias`.
     */
    val clave: String? = null,
    val etiqueta: String? = null,
    /** 0–100. */
    val pct: Double? = null,
    /** Lo que pesa en el índice (suman 100); 0 = diagnóstico, no cuenta. */
    val peso: Double? = null,
    /** «17 de 18», «7 de 8 días». */
    val detalle: String? = null,
    /**
     * Semáforo de la parte si el API ya lo manda: `verde` · `amarillo` · `rojo` · `sin_datos`, o
     * un objeto con `semaforo`/`nivel`/`color`. Mientras no venga, se usan los cortes del API.
     */
    val semaforo: Any? = null,
)

// ── Proyectos ────────────────────────────────────────────────────────────────

data class ProyectoPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
    val avatarUrl: String? = null,
    /** Solo en los miembros del equipo. */
    val puesto: String? = null,
)

data class ProyectoClienteDto(
    val id: Long? = null,
    val name: String? = null,
    /** Su ficha en el padrón (la que abre «Cliente»): no es el mismo id que [id]. Solo viene en el detalle. */
    val salesClients: List<FichaDeClienteRefDto>? = null,
)

data class FichaDeClienteRefDto(val id: Long? = null)

data class ProyectoHitoDto(
    val id: Long? = null,
    val name: String? = null,
    val plannedDate: String? = null,
    val status: String? = null,
)

data class ProyectoAvanceDto(
    val total: Int? = null,
    val cerradas: Int? = null,
    val finalizadas: Int? = null,
    val abiertas: Int? = null,
    /** Entregadas que su jefe todavía no aprueba. */
    val porRevisar: Int? = null,
    /** 0–100. `null` cuando no hay de dónde calcularlo: no es un cero. */
    val porcentaje: Int? = null,
    /** `actividades` · `hitos` · `ninguno`. */
    val origen: String? = null,
)

data class ProyectoRequerimientosDto(
    val total: Int? = null,
    val cumplidos: Int? = null,
    val pendientes: Int? = null,
    val porcentaje: Int? = null,
)

data class ProyectoResumenSaludDto(
    /** `SIN_PLAN` · `PLANEADO` · `EN_TIEMPO` · `EN_RIESGO` · `RETRASADO` · `TERMINADO` · `CANCELADO`. */
    val salud: String? = null,
    val etiqueta: String? = null,
    val enRiesgo: Boolean? = null,
    val diasDeRetraso: Int? = null,
    val diasRestantes: Int? = null,
    val hitosVencidos: Int? = null,
    /** Una frase que se puede enseñar al cliente. */
    val motivo: String? = null,
    val avance: ProyectoAvanceDto? = null,
    val requerimientos: ProyectoRequerimientosDto? = null,
    val estadoEtiqueta: String? = null,
    /** Qué tanto está capturado: sin ficha o sin plan va a «Datos por llenar», como en la web. */
    val completitud: ProyectoCompletitudDto? = null,
)

data class ProyectoCompletitudDto(
    val fichaOk: Boolean? = null,
    val planOk: Boolean? = null,
    /** Lo que falta según la API (`proyecto-completitud.ts`); 3.9 trae «Equipo con su papel». API vieja = null. */
    val faltantes: List<ProyectoFaltanteDto>? = null,
)

data class ProyectoFaltanteDto(val clave: String? = null, val etiqueta: String? = null, val ayuda: String? = null)

/** `GET proyectos/:id/planeacion`, solo lo que usa el teléfono. */
data class ProyectoPlaneacionDto(
    val tienePlan: Boolean? = null,
    val partidas: List<PartidaDelPlanDto>? = null,
    /** Con qué empezar cuando aún no hay plan: conceptos con sus horas por unidad y sin cantidad. */
    val sugeridas: List<PartidaDelPlanDto>? = null,
    val personas: Int? = null,
    val jornada: Double? = null,
    val jornadaNormal: Double? = null,
    val jornadaMaxima: Double? = null,
    val diasPorSemana: Int? = null,
    /** `DIA` · `NOCHE`. */
    val turno: String? = null,
    val foraneo: Boolean? = null,
    val horasPersona: Double? = null,
    val horasReales: Double? = null,
    val fechaEsperada: FechaEsperadaDto? = null,
    val reparto: RepartoDelPlanDto? = null,
)

data class PartidaDelPlanDto(val concepto: String? = null, val cantidad: Double? = null, val horasPorUnidad: Double? = null)

data class GuardarPlaneacionRequest(
    val foraneo: Boolean,
    val turno: String,
    val horasPorDia: Int,
    val personas: Int,
    /** Va siempre con el que ya tenía: sin él, el servidor lo regresa al de la empresa. */
    val diasPorSemana: Int? = null,
    val partidas: List<PartidaPlanRequest>,
)

data class PartidaPlanRequest(val concepto: String, val cantidad: Double, val horasPorUnidad: Double)

/** [parejo] quita el ajuste y vuelve al reparto que propone el sistema. */
data class GuardarRepartoRequest(val parejo: Boolean? = null, val reparto: List<RepartoPersonaRequest>? = null)

data class RepartoPersonaRequest(val userId: Long, val concepto: String, val cantidad: Double)

/** `estado`: EN_FECHA · SE_ALARGA · SE_ACORTA · SIN_FECHA · SIN_PENDIENTE. */
data class FechaEsperadaDto(
    val estado: String? = null,
    val fecha: String? = null,
    val diferenciaDias: Int? = null,
    val personas: Int? = null,
    val personasDelPlan: Int? = null,
)

/** `origen`: PAREJO · AJUSTADO. */
data class RepartoDelPlanDto(
    val origen: String? = null,
    val dias: Int? = null,
    val personas: List<PersonaDelRepartoDto>? = null,
    val partidas: List<PartidaDelRepartoDto>? = null,
    val completo: Boolean? = null,
)

data class PartidaDelRepartoDto(val concepto: String? = null, val cantidad: Double? = null)

data class PersonaDelRepartoDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val partidas: List<PartidaDeLaPersonaDto>? = null,
    val horas: Double? = null,
    val horasPorDia: Double? = null,
    val pasaLaJornada: Boolean? = null,
)

data class PartidaDeLaPersonaDto(
    val concepto: String? = null,
    val cantidad: Double? = null,
    val horas: Double? = null,
    val porDia: Double? = null,
)

data class CrearActividadDeProyectoBody(
    val titulo: String,
    val responsableId: Long,
    val fecha: String? = null,
    val indicaciones: String? = null,
    val paso: String? = null,
    /** `proyectos.levantamiento`…; sin él la API lo deduce del título. */
    val tipoClave: String? = null,
    val sistema: String? = null,
)

data class ActividadCreadaDto(val id: Long = 0L)

data class NotaDePasoBody(val nota: String? = null)

data class IndicacionesDePasoDto(
    val titulo: String? = null,
    val indicaciones: List<String>? = null,
    val conIa: Boolean? = null,
)

/** `GET proyectos/:id/expediente`, solo lo que pinta el teléfono (sin montos). */
data class ProyectoExpedienteDto(
    val flujo: FlujoProyectoDto? = null,
    val disenos: List<DisenoDelProyectoDto>? = null,
)

data class FlujoProyectoDto(
    val pasos: List<PasoFlujoDto>? = null,
    val actual: String? = null,
    val anterior: Boolean? = null,
    val cancelado: Boolean? = null,
)

/** `estado`: hecho · actual · pendiente · saltado · no_aplica. */
data class PasoFlujoDto(
    val clave: String? = null,
    val titulo: String? = null,
    val estado: String? = null,
    val detalle: String? = null,
)

data class DisenoDelProyectoDto(
    val id: Long? = null,
    val nombre: String? = null,
    val estado: String? = null,
    val hechoPor: String? = null,
    val actividad: ActividadDelDisenoDto? = null,
)

data class ActividadDelDisenoDto(
    val id: Long? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val horasPlan: Double? = null,
    val horasReales: Double? = null,
)

/** Una etapa del cronograma. */
data class ProyectoEtapaDto(
    val id: Long? = null,
    val name: String? = null,
    val description: String? = null,
    val orden: Int? = null,
    val plannedDate: String? = null,
    val actualDate: String? = null,
    val status: String? = null,
    val responsable: ProyectoPersonaDto? = null,
)

/** Un renglón del alcance: `kind` es ENTREGABLE, EXCLUSION o SUPUESTO. */
data class ProyectoAlcanceDto(
    val id: Long? = null,
    val kind: String? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    val orden: Int? = null,
)

data class ProyectoRequerimientoDto(
    val id: Long? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    val status: String? = null,
    val dueDate: String? = null,
    val responsable: ProyectoPersonaDto? = null,
    val completedAt: String? = null,
)

data class ProyectoMiembroDto(
    val id: Long? = null,
    val userId: Long? = null,
    val rolEtiqueta: String? = null,
    val role: String? = null,
    /** Qué hará en el proyecto (lo escribe quien arma el equipo). */
    val notas: String? = null,
    val user: ProyectoPersonaDto? = null,
)

data class ProyectoDocumentoDto(
    val id: Long? = null,
    val nombre: String? = null,
    val fileUrl: String? = null,
    val kind: String? = null,
    val createdAt: String? = null,
)

data class PropuestaProgramacionDto(
    val proyecto: ProgramacionProyectoDto? = null,
    val etapas: List<EtapaPropuestaDto>? = null,
)

data class ProgramacionProyectoDto(
    val inicio: String? = null,
    val fin: String? = null,
    val siteCount: Int? = null,
    /** Hoy según el servidor (día de México): los días anteriores no se programan. */
    val hoy: String? = null,
)

data class EtapaPropuestaDto(
    val hitoId: Long? = null,
    val nombre: String? = null,
    val responsableId: Long? = null,
    val inicio: String? = null,
    val fin: String? = null,
    val programadas: List<ProyectoActividadDto>? = null,
)

data class ResultadoProgramacionDto(
    val creadas: List<ProyectoActividadDto>? = null,
    val omitidas: List<ProgramacionOmitidaDto>? = null,
    val fallidas: List<ProgramacionOmitidaDto>? = null,
    val apoyosFallidos: List<ProgramacionOmitidaDto>? = null,
    val proyecto: ProyectoDetalleDto? = null,
)

/** `activityId` null = ese día ya pasó; con id = ya estaba programado. */
data class ProgramacionOmitidaDto(
    val activityId: Long? = null,
    val motivo: String? = null,
)

data class ProyectoActividadDto(
    val id: Long? = null,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val branchName: String? = null,
    val fechaEntregaEsperada: String? = null,
    val responsable: ProyectoPersonaDto? = null,
    /** Instante real: se lee en hora de México. */
    val fechaInicio: String? = null,
    /** Día de calendario (medianoche UTC): se toma tal cual. */
    val periodoInicio: String? = null,
)

/**
 * `GET costos/proyectos/:id`, solo lo que pinta «Dinero del proyecto»: costo de obra contra lo cotizado y el avance.
 * La venta y el margen no se leen aquí (confidenciales). Sin permiso la API contesta 403 y la tarjeta no sale.
 */
data class CostosProyectoDto(
    val directo: CostoDirectoDto? = null,
    val avance: Double? = null,
)

data class CostoDirectoDto(val cotizado: Double? = null, val real: Double? = null)

/** `GET proyectos/:id`. */
data class ProyectoDetalleDto(
    val id: Long? = null,
    val title: String? = null,
    val description: String? = null,
    val objective: String? = null,
    val scopeSummary: String? = null,
    val status: String? = null,
    val startDate: String? = null,
    val endDate: String? = null,
    val actualEndDate: String? = null,
    val cancelReason: String? = null,
    val client: ProyectoClienteDto? = null,
    val responsable: ProyectoPersonaDto? = null,
    val resumen: ProyectoResumenSaludDto? = null,
    val milestones: List<ProyectoEtapaDto>? = null,
    val scopeItems: List<ProyectoAlcanceDto>? = null,
    val requirements: List<ProyectoRequerimientoDto>? = null,
    val members: List<ProyectoMiembroDto>? = null,
    val documents: List<ProyectoDocumentoDto>? = null,
    val activities: List<ProyectoActividadDto>? = null,
    val actualStartDate: String? = null,
    /** La cotización de la que salió (solo id y folio): para «Siguiente paso: facturar». */
    val cotizacion: ProyectoCotizacionRefDto? = null,
    /** La factura de esa cotización: SIN_FACTURA, BORRADOR o FACTURADA. */
    val factura: ProyectoFacturaDto? = null,
    /** Qué le toca a quien abre la ficha (API 438f101). Nulo = API vieja: la ficha queda como antes. */
    val miPapel: ProyectoMiPapelDto? = null,
    /** La versión que se cargó: se regresa al guardar la ficha y la API avisa si alguien más la cambió. */
    val updatedAt: String? = null,
)

/** `gestiona`: quien lleva el proyecto (responsable, quien lo cotizó o vendió) y dirección. `veDinero`: ellos y la contadora. */
data class ProyectoMiPapelDto(val gestiona: Boolean? = null, val veDinero: Boolean? = null)

data class ProyectoCotizacionRefDto(
    val id: Long? = null,
    val quoteNumber: String? = null,
)

data class ProyectoFacturaDto(
    val estado: String? = null,
    val folio: String? = null,
)

data class CambiarEstadoProyectoRequest(
    val status: String,
    val cancelReason: String? = null,
    /** Al dar por terminado: el día de entrega (AAAA-MM-DD). */
    val actualEndDate: String? = null,
)

data class ProyectoResumenDto(
    val id: Long? = null,
    val title: String? = null,
    val description: String? = null,
    val status: String? = null,
    val startDate: String? = null,
    val endDate: String? = null,
    val actualEndDate: String? = null,
    val client: ProyectoClienteDto? = null,
    val responsable: ProyectoPersonaDto? = null,
    val vendor: ProyectoPersonaDto? = null,
    val documentosCount: Int? = null,
    val equipoCount: Int? = null,
    val hitosCount: Int? = null,
    val proximoHito: ProyectoHitoDto? = null,
    val resumen: ProyectoResumenSaludDto? = null,
)

// ── Almacén ──────────────────────────────────────────────────────────────────

data class StockProductoDto(
    val id: Long? = null,
    val name: String? = null,
    val sku: String? = null,
    val unitName: String? = null,
)

data class StockAlmacenDto(
    val id: Long? = null,
    val code: String? = null,
    val name: String? = null,
)

data class StockUbicacionDto(
    val id: Long? = null,
    val code: String? = null,
    val name: String? = null,
)

data class StockPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** Un movimiento de almacén (`listStockMovements`). `type`: RECEIPT, DISPATCH, TRANSFER, ADJUSTMENT… */
data class MovimientoStockDto(
    val id: Long? = null,
    val movementNumber: String? = null,
    val type: String? = null,
    val quantity: String? = null,
    val notes: String? = null,
    val createdAt: String? = null,
    val product: StockProductoDto? = null,
    val fromWarehouse: StockAlmacenDto? = null,
    val toWarehouse: StockAlmacenDto? = null,
    val createdBy: StockPersonaDto? = null,
    /** Evidencia de la salida: quién se lo llevó, a qué actividad se cargó, fotos y series. */
    val recibidoPor: StockPersonaDto? = null,
    val activity: HerramientaActividadDto? = null,
    val projectId: Long? = null,
    val fotos: List<FotoEvidenciaDto>? = null,
    val series: List<String>? = null,
)

/**
 * Una existencia: producto × almacén. Las cantidades son `Decimal` en Prisma, y
 * eso viaja como texto (`"12.5"`) o como número según el campo y la versión —
 * se declaran `String?` porque el adaptador de Moshi sí sabe leer un número como
 * texto, y nunca al revés. Quien necesita el número llama a `AlmacenRules`.
 */
data class MinimoStockBody(val minStock: Double, val reorderPoint: Double)

data class StockLevelDto(
    val id: Long? = null,
    val quantity: String? = null,
    val reservedQty: String? = null,
    val reorderPoint: String? = null,
    val unitCost: String? = null,
    val product: StockProductoDto? = null,
    val warehouse: StockAlmacenDto? = null,
    val location: StockUbicacionDto? = null,
)

/**
 * `GET proyectos/clientes/situacion`, una fila por cliente del padrón. `grupo`: ACTUAL | PROGRAMADO | ANTERIOR
 * (PROGRAMADO desde efb0467: su único proyecto vivo aún no arranca o tiene cotización aprobada sin proyecto). `motivo`: ARCHIVADO |
 * PROYECTOS_TERMINADOS | COTIZACION_RECHAZADA. `serviceClientId` es el cliente de operación que llevan los proyectos.
 */
data class SituacionClienteDto(
    val salesClientId: Long? = null,
    val serviceClientId: Long? = null,
    val grupo: String? = null,
    val motivo: String? = null,
    val texto: String? = null,
)

/** `GET proyectos/:id/ocupacion/:userId`. `puedesTraerla`: solo quien lleva el proyecto o dirección la saca de otro. */
data class OcupacionDePersonaDto(
    val puedesTraerla: Boolean? = null,
    val proyectos: List<OtroProyectoDto>? = null,
)

/** `seCruza` nulo = falta alguna fecha. `diasDeAtrasoSiSale` nulo = aquel proyecto no tiene plan con qué calcularlo. */
data class OtroProyectoDto(
    val proyectoId: Long? = null,
    val titulo: String? = null,
    val cliente: String? = null,
    val inicioPlaneado: String? = null,
    val finPlaneado: String? = null,
    val seCruza: Boolean? = null,
    val actividadesAbiertas: Int? = null,
    val enEquipo: Boolean? = null,
    val esResponsable: Boolean? = null,
    val diasDeAtrasoSiSale: Int? = null,
)

data class ClientesParecidosDto(val parecidos: List<ClienteParecidoDto>? = null)

/** [salesClientId]: el del padrón; la API lo activa en operación si hacía falta. */
data class AltaRapidaProyectoRequest(val title: String, val salesClientId: Long)

data class PasadoAComercialDto(val clienteFinal: ClienteComercialDto? = null, val movidas: MovidasAComercialDto? = null)

data class ClienteComercialDto(val nombre: String? = null)

data class MovidasAComercialDto(
    val actividades: Int? = null,
    val cotizaciones: Int? = null,
    val documentos: Int? = null,
    val reuniones: Int? = null,
)
