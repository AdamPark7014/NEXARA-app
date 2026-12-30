package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Herramientas de Core — espejo de `apps/api/src/tool-requests/tool-requests.controller.ts`.
 *
 * Cada quien llama lo suyo (`HerramientasRules.Perfil`):
 * - **Personal** (`tools.view` / `tools.request`): mi kit, mis préstamos, más plazo, reportar daño y
 *   pedir préstamo. El servidor solo le niega pedir a dirección (`assertCanCreateToolLoan`).
 * - **Iván y dirección** (`tools.manage`): préstamos e inventario de toda la empresa. Aprobar,
 *   rechazar, entregar y recibir exigen además estar en la lista de correos de `tools-access.ts`.
 *
 * Los préstamos de la empresa se leen por estado (`status/:status`) y no con `GET tool-requests`:
 * ése recorta al departamento de quien pregunta si no es super admin, y a Iván se le perderían
 * préstamos por aprobar sin que nada lo dijera.
 *
 * `GET tool-requests/my-stats` no está: cuenta por estado exactamente la misma lista que ya devuelve
 * `my-requests`, y traerla otra vez sería una petición más en cada refresco para un número que la
 * app puede sumar sola.
 *
 * Entregar y recibir viven en `EscaneoApi`: son lo mismo se escanee la etiqueta o se toque en la lista.
 *
 * Todo campo llega anulable con valor por omisión: un registro raro deja la tarjeta incompleta,
 * nunca tumba la pantalla.
 */

/**
 * Una pieza física del inventario: la de una asignación de kit, una fila de `GET
 * tool-requests/inventory` o un resultado de `inventory/search`.
 */
data class KitPiezaDto(
    val id: Long? = null,
    val toolName: String? = null,
    val model: String? = null,
    val serialNumber: String? = null,
    /** Nomenclatura interna de NEXARA (p. ej. `MUL-12345`), la que va en la etiqueta. */
    val codigoInterno: String? = null,
    val barcode: String? = null,
    /** `AVAILABLE` | `ASSIGNED` | `IN_REPAIR` | `RETIRED`. */
    val status: String? = null,
    /** Quién la trae y hasta cuándo. Solo en `GET tool-requests/inventory`; un servidor viejo no lo manda. */
    val poseedor: PoseedorDto? = null,
    /** Está en almacén, pero alguien ya la pidió. Solo en `inventory/search`. */
    val yaPedida: Boolean? = null,
    /** «30 dic al 2 ene»: para cuándo la pidieron. Un servidor viejo no lo manda. */
    val pedidaPara: String? = null,
    val panoramicPhotoUrl: String? = null,
    val serialPhotoUrl: String? = null,
)

/** Para qué se pidió: `PROYECTO` | `SERVICIO` | `OPERATIVO` | `ACTIVIDAD`, con el nombre de lo suyo. */
data class ParaQuePrestamoDto(val tipo: String? = null, val nombre: String? = null)

/** Quién trae una pieza. [tipo]: `PRESTAMO` | `KIT` | `APARTADA`. [vuelve] es un día de México, `AAAA-MM-DD`. */
data class PoseedorDto(
    val persona: HerramientaPersonaDto? = null,
    val tipo: String? = null,
    val prestamoId: Long? = null,
    val vuelve: String? = null,
    val tarde: Int? = null,
    val para: ParaQuePrestamoDto? = null,
)

/** `GET tool-requests/resumen`: lo que las listas no dicen (qué estorba para entregar, cuándo se le avisó a quien va tarde). */
data class ResumenHerramientasDto(
    val hoy: String? = null,
    val porAprobar: List<SolicitudHerramientaResumenDto>? = null,
    val tarde: List<TardeResumenDto>? = null,
    val puede: PuedeHerramientasDto? = null,
)

data class SolicitudHerramientaResumenDto(
    val id: Long? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val para: ParaQuePrestamoDto? = null,
    val estorbo: String? = null,
)

data class TardeResumenDto(
    val id: Long? = null,
    val dias: Int? = null,
    val para: ParaQuePrestamoDto? = null,
    val avisadoEl: String? = null,
)

data class PuedeHerramientasDto(val administrar: Boolean? = null)

data class MoverDevolucionBody(val dia: String)

/** A quién se le puede asignar kit (`GET tool-requests/kits/personas`): el personal de campo. */
data class PersonaParaKitDto(val id: Long? = null, val nombre: String? = null, val puesto: String? = null)

/** [assignmentType]: `KIT` (lo trae siempre) | `LOAN`. */
data class AsignarKitBody(
    val inventoryItemId: Long,
    val userId: Long,
    val assignmentType: String,
    val inspeccionCadaDias: Int? = null,
)

/** [fineAmount] solo con `USER_MISUSE`. */
data class ResolverDanioBody(val resolution: String, val notes: String? = null, val fineAmount: Double? = null)

/** 0 = sin revisión periódica. */
data class ProgramarRevisionBody(val inspeccionCadaDias: Int)

/** Una revisión hecha. [estado]: `OK` | `OBSERVADO` | `DANADO`. */
data class RevisionKitDto(
    val id: Long? = null,
    val fecha: String? = null,
    val estado: String? = null,
    val notas: String? = null,
    val inspector: HerramientaPersonaDto? = null,
)

data class EditarHerramientaBody(
    val toolName: String,
    val model: String,
    val serialNumber: String,
    val status: String? = null,
)

/**
 * Un parte de daño o incidencia sobre una herramienta del kit.
 *
 * [resolution] es `PENDING` mientras nadie ha dictaminado si fue mal uso
 * (`USER_MISUSE`, que puede acabar en multa) o falla del equipo
 * (`EQUIPMENT_FAILURE`).
 */
data class KitEventoDto(
    val id: Long? = null,
    val description: String? = null,
    val resolution: String? = null,
    val reportedAt: String? = null,
    val resolvedAt: String? = null,
)

/**
 * Una herramienta asignada a mí de forma permanente (`GET tool-requests/kits/my`).
 *
 * No es un préstamo: el kit es lo que la persona trae siempre encima y de lo que
 * responde. Por eso lo que importa en la tarjeta es la identificación de la
 * pieza y si tiene una revisión vencida o un daño sin cerrar.
 */
data class KitAsignacionDto(
    val id: Long,
    val inventoryItemId: Long? = null,
    /** `KIT` (permanente) | `LOAN`. */
    val assignmentType: String? = null,
    val assignedAt: String? = null,
    val dueReturnDate: String? = null,
    val returnedAt: String? = null,
    val isActive: Boolean? = null,
    val replacementCount: Int? = null,
    val notes: String? = null,
    /** Cada cuántos días toca revisión. `null` = sin revisión periódica. */
    val inspeccionCadaDias: Int? = null,
    val proximaInspeccion: String? = null,
    val inventoryItem: KitPiezaDto? = null,
    /** Las 20 últimas incidencias, de la más reciente a la más vieja. */
    val events: List<KitEventoDto>? = null,
    /** De quién es el kit. Solo llega en `kits/users`: en `kits/my` es de quien pregunta. */
    val user: HerramientaPersonaDto? = null,
)

/** Quién autorizó el préstamo. Aparte de [SimpleUserDto] porque aquí todo puede venir nulo. */
data class HerramientaAprobadorDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
)

/**
 * Un préstamo de herramienta (`GET tool-requests/my-requests`).
 *
 * [status] es `ToolRequestStatus`: `PENDING` | `APPROVED` | `IN_USE` |
 * `RETURNED` | `DAMAGED` | `REJECTED`.
 *
 * [pickupCode] es el código que el almacén teclea al entregar y que caduca en
 * [pickupExpiresAt]. Es el dato por el que un técnico abre esta pantalla parado
 * en la ventanilla, así que la tarjeta lo enseña grande mientras sirva.
 */
data class PrestamoHerramientaDto(
    val id: Long,
    val usuarioId: Long? = null,
    val toolName: String? = null,
    val model: String? = null,
    val serialNumber: String? = null,
    val reason: String? = null,
    val status: String? = null,
    val startDate: String? = null,
    val expectedReturnDate: String? = null,
    val requestDate: String? = null,
    val approvalDate: String? = null,
    val deliveryDate: String? = null,
    val returnDate: String? = null,
    val damageDescription: String? = null,
    val adminNotes: String? = null,
    val renewalCount: Int? = null,
    /** OT para la que se pidió. `null` = préstamo suelto. */
    val activityId: Long? = null,
    /** Esa actividad con su título, si el servidor la manda. */
    val activity: ActividadLigadaDto? = null,
    /** La pieza del inventario prestada: con ella se sabe quién trae cada herramienta. */
    val inventoryItemId: Long? = null,
    /** Quien la pidió. Solo llega en las listas de la empresa. */
    val usuario: HerramientaPersonaDto? = null,
    val pickupCode: String? = null,
    val pickupExpiresAt: String? = null,
    val pickedUpAt: String? = null,
    val approver: HerramientaAprobadorDto? = null,
    /** Evidencia (21-11-2026): cómo salió y cómo volvió, con quién entregó y quién recibió. */
    val deliveryPhotos: List<FotoEvidenciaDto>? = null,
    val returnPhotos: List<FotoEvidenciaDto>? = null,
    /** BIEN | DESGASTE | DANADA | INCOMPLETA | EXTRAVIADA. `null` en lo recibido antes de la evidencia. */
    val returnCondition: String? = null,
    val returnNotes: String? = null,
    val deliveredBy: HerramientaPersonaDto? = null,
    val receivedBy: HerramientaPersonaDto? = null,
    /** Quien se la asignó sin que la pidiera; `null` si la pidió. */
    val asignadoPor: HerramientaPersonaDto? = null,
    /** Con qué comprobó que la usa: fotos y una nota. */
    val comprobacionFotos: List<String>? = null,
    val comprobacionNota: String? = null,
    val comprobadoAt: String? = null,
)

/**
 * `POST tool-requests/:id/renewal-request` — pedir más plazo.
 *
 * [newReturnDate] viaja como texto ISO porque el controlador hace
 * `new Date(data.newReturnDate)` y guarda la fecha tal cual.
 */
data class PedirRenovacionBody(
    val newReturnDate: String,
    val renewalReason: String? = null,
)

/** `POST tool-requests` — pedir prestada una pieza del inventario. `usuarioId` es el propio. */
data class PedirPrestamoBody(
    val usuarioId: Long,
    val inventoryItemId: Long,
    /** Con actividad no hace falta: el motivo es ese trabajo. */
    val reason: String? = null,
    val startDate: String,
    val expectedReturnDate: String,
    val activityId: Long? = null,
    /** Propósito (reestructura 10.5): PROYECTO, SERVICIO u OPERATIVO, con su liga. La API lo valida. */
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
)

/** `POST tool-requests/asignar`: varias piezas para una persona, ya aprobadas y con un solo código de recolección. */
data class AsignarHerramientasBody(
    val usuarioId: Long,
    val inventoryItemIds: List<Long>,
    val startDate: String,
    val expectedReturnDate: String,
    val actividadId: Long? = null,
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val reason: String? = null,
)

data class HerramientasAsignadasDto(val ids: List<Long>? = null, val persona: String? = null, val pickupCode: String? = null)

/** `GET tool-requests/destinos`: lo que se ofrece en «¿Para qué es?». */
data class DestinosHerramientaDto(
    val proyectos: List<ProyectoDestinoHerramientaDto>? = null,
    val servicios: List<ServicioDestinoDto>? = null,
)

data class ProyectoDestinoHerramientaDto(val id: Long? = null, val title: String? = null)

data class ServicioDestinoDto(val id: Long? = null, val nombre: String? = null)

/** Una petición de más plazo esperando decisión (`GET tool-requests/renewals/pending`). */
data class RenovacionPendienteDto(
    val id: Long? = null,
    val toolRequestId: Long? = null,
    val previousReturnDate: String? = null,
    val newReturnDate: String? = null,
    val renewalReason: String? = null,
    val requestDate: String? = null,
    val toolRequest: PrestamoHerramientaDto? = null,
)

data class ReportarDanioBody(val description: String)

data class RechazarPrestamoBody(val adminNotes: String)

data class RechazarRenovacionBody(val reason: String)

interface HerramientasApi {

    /** `GET tool-requests/kits/my` — lo que traigo asignado de forma permanente. */
    @GET("tool-requests/kits/my")
    suspend fun miKit(): List<KitAsignacionDto>

    /** `GET tool-requests/my-requests` — mis préstamos, del más reciente al más viejo. */
    @GET("tool-requests/my-requests")
    suspend fun misPrestamos(): List<PrestamoHerramientaDto>

    /**
     * `POST tool-requests/:id/renewal-request` — la única mutación que el
     * servidor deja hacer con `tools.view`, y solo sobre préstamos propios
     * (`requestRenewal` compara `usuarioId` contra la sesión).
     *
     * Devuelve [ResponseBody] crudo, no la renovación: sin red el interceptor
     * offline contesta `{"queued":true,"offline":true}` con un 202, y pedirle a
     * Moshi que lo decodifique como renovación reventaría con un error de
     * programador en vez de decir «quedó en la cola».
     */
    @POST("tool-requests/{id}/renewal-request")
    suspend fun pedirRenovacion(
        @Path("id") id: Long,
        @Body body: PedirRenovacionBody,
    ): ResponseBody

    /** `POST tool-requests/kits/:id/report` (`tools.view`): reportar daño de una pieza de mi kit. */
    @POST("tool-requests/kits/{id}/report")
    suspend fun reportarDanio(@Path("id") id: Long, @Body body: ReportarDanioBody): ResponseBody

    /** `GET tool-requests/inventory/search?q=`: solo lo disponible. Sin texto contesta vacío. */
    @GET("tool-requests/inventory/search")
    suspend fun buscarInventario(@Query("q") q: String): List<KitPiezaDto>

    /** `GET tool-requests/mis-actividades`: mis actividades abiertas, para ligar el préstamo. */
    @GET("tool-requests/mis-actividades")
    suspend fun misActividades(): List<HerramientaActividadDto>

    /** `GET tool-requests/destinos`: proyectos vivos y clientes de servicio vigentes. */
    @GET("tool-requests/destinos")
    suspend fun destinos(): DestinosHerramientaDto

    /** `POST tool-requests`: queda `PENDING` hasta que Iván la apruebe. */
    @POST("tool-requests")
    suspend fun pedirPrestamo(@Body body: PedirPrestamoBody): PrestamoHerramientaDto

    /** Asignar sin que la pidan (Iván y dirección). */
    @POST("tool-requests/asignar")
    suspend fun asignar(@Body body: AsignarHerramientasBody): HerramientasAsignadasDto

    /** La persona comprueba el uso de lo que trae. Las fotos se suman a las que ya mandó. */
    @Multipart
    @POST("tool-requests/{id}/comprobar")
    suspend fun comprobarUso(
        @Path("id") id: Long,
        @Part("nota") nota: RequestBody?,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    /** `GET tool-requests` (`tools.manage`): de toda la empresa, con quién la pidió. Trae también lo cerrado, para «Historial» (como iOS). */
    @GET("tool-requests")
    suspend fun prestamosDeLaEmpresa(): List<PrestamoHerramientaDto>

    /** `GET tool-requests/resumen` (`tools.manage` o `tools.inventory`). */
    @GET("tool-requests/resumen")
    suspend fun resumen(): ResumenHerramientasDto

    /** Otra fecha de devolución: vale para lo que se pide y para lo que ya anda fuera. A la persona se le avisa. */
    @POST("tool-requests/{id}/mover-devolucion")
    suspend fun moverDevolucion(@Path("id") id: Long, @Body body: MoverDevolucionBody): ResponseBody

    /** «Avisarle» a quien no la ha devuelto; el servidor acepta uno por hora. */
    @POST("tool-requests/{id}/recordar")
    suspend fun recordarDevolucion(@Path("id") id: Long): ResponseBody

    @GET("tool-requests/renewals/pending")
    suspend fun renovacionesPendientes(): List<RenovacionPendienteDto>

    /** `GET tool-requests/inventory` (`tools.manage` o `tools.inventory`): cada pieza con su `poseedor`. */
    @GET("tool-requests/inventory")
    suspend fun inventario(): List<KitPiezaDto>

    /** `GET tool-requests/kits/users` (`tools.manage`): kits, con su dueño, para decir quién trae qué. */
    @GET("tool-requests/kits/users")
    suspend fun kitsDeLaEmpresa(): List<KitAsignacionDto>

    @GET("tool-requests/kits/personas")
    suspend fun personasParaKit(): List<PersonaParaKitDto>

    @POST("tool-requests/kits/assign")
    suspend fun asignarKit(@Body body: AsignarKitBody): ResponseBody

    /** Sale del kit de la persona y queda disponible en almacén. */
    @POST("tool-requests/kits/{id}/regresar")
    suspend fun regresarKit(@Path("id") id: Long): ResponseBody

    @POST("tool-requests/kits/events/{id}/resolve")
    suspend fun resolverDanio(@Path("id") id: Long, @Body body: ResolverDanioBody): ResponseBody

    @PUT("tool-requests/kits/{id}/inspeccion-programada")
    suspend fun programarRevision(@Path("id") id: Long, @Body body: ProgramarRevisionBody): ResponseBody

    /** Campo `fotos`, hasta 8. Con algo observado o dañado, las notas son obligatorias. */
    @Multipart
    @POST("tool-requests/kits/{id}/inspeccion")
    suspend fun revisarKit(
        @Path("id") id: Long,
        @Part("estado") estado: RequestBody,
        @Part("notas") notas: RequestBody?,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    @GET("tool-requests/kits/{id}/inspecciones")
    suspend fun revisionesDeKit(@Path("id") id: Long): List<RevisionKitDto>

    /** Una pieza reparada con `status` `AVAILABLE` vuelve al almacén, o al kit de su dueño. */
    @PUT("tool-requests/inventory/{id}")
    suspend fun editarHerramienta(@Path("id") id: Long, @Body body: EditarHerramientaBody): ResponseBody

    /** Entra otra pieza en su lugar y la anterior se da de baja. Las dos fotos son obligatorias. */
    @Multipart
    @POST("tool-requests/inventory/{id}/replace")
    suspend fun reemplazarHerramienta(
        @Path("id") id: Long,
        @Part("toolName") toolName: RequestBody,
        @Part("model") model: RequestBody,
        @Part("serialNumber") serialNumber: RequestBody,
        @Part("retiredReason") retiredReason: RequestBody?,
        @Part panoramicPhoto: MultipartBody.Part,
        @Part serialPhoto: MultipartBody.Part,
    ): ResponseBody

    /** Genera el código de recolección. Sobre una ya aprobada, genera otro: es como se renueva. */
    @POST("tool-requests/{id}/approve")
    suspend fun aprobarPrestamo(@Path("id") id: Long): ResponseBody

    @POST("tool-requests/{id}/reject")
    suspend fun rechazarPrestamo(@Path("id") id: Long, @Body body: RechazarPrestamoBody): ResponseBody

    /** Quien la pidió se arrepiente antes de que le contesten. */
    @POST("tool-requests/{id}/cancelar")
    suspend fun cancelarPrestamo(@Path("id") id: Long): ResponseBody

    @POST("tool-requests/renewals/{id}/approve")
    suspend fun aprobarRenovacion(@Path("id") id: Long): ResponseBody

    @POST("tool-requests/renewals/{id}/reject")
    suspend fun rechazarRenovacion(@Path("id") id: Long, @Body body: RechazarRenovacionBody): ResponseBody

    /** `POST tool-requests/inventory` (`tools.manage`): las dos fotos son obligatorias. */
    @Multipart
    @POST("tool-requests/inventory")
    suspend fun nuevaHerramienta(
        @Part("toolName") toolName: RequestBody,
        @Part("model") model: RequestBody,
        @Part("serialNumber") serialNumber: RequestBody,
        @Part panoramicPhoto: MultipartBody.Part,
        @Part serialPhoto: MultipartBody.Part,
    ): KitPiezaDto

    /**
     * `DELETE tool-requests/inventory/:id`: la herramienta desaparece de la base. Solo Christian, Getzemani y
     * Adam (403 a los demás); 400 si está prestada o aprobada para entregarse.
     */
    @DELETE("tool-requests/inventory/{id}")
    suspend fun borrarHerramienta(@Path("id") id: Long): ResponseBody
}
