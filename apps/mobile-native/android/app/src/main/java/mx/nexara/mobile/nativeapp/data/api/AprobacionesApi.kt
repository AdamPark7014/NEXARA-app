package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Aprobaciones (workflow) en el teléfono — espejo de
 * `apps/api/src/workflow/workflow.controller.ts`:
 *
 * | Pantalla        | Endpoint                                  |
 * |-----------------|-------------------------------------------|
 * | Bandeja         | `GET workflow/my-pending`                 |
 * | Decidir         | `POST workflow/approvals/{id}/decide`      |
 *
 * **Permisos.** Los dos piden `workflow.view`, `workflow.manage` o
 * `console.admin` (`VIEW` y `DECIDE` del controlador son la misma lista). El
 * `decide` además comprueba en el servicio que quien firma sea el aprobador de
 * **ese** paso —por usuario o por rol—, salvo `super_admin` o un rol con
 * `accesoConsoleAdmin`. Un 403 aquí es una respuesta legítima y se enseña tal
 * cual: quien manda es el servidor.
 *
 * **No es idempotente.** `decide` exige que la aprobación siga en `PENDING`; si
 * no, contesta 400 «Esta aprobación ya fue decidida». Pasa de verdad: dos
 * directores con el mismo rol ven la misma fila y uno llega primero. Por eso la
 * pantalla no borra nada hasta que el servidor confirma.
 *
 * **Qué hace cada decisión.** `REJECTED` cancela la instancia entera
 * (`isComplete` e `isCancelled`) y notifica al solicitante con el motivo;
 * `APPROVED` crea la aprobación del paso siguiente, o cierra el flujo si era el
 * último. La respuesta dice cuál de las tres ocurrió.
 *
 * Reglas de los DTO, iguales que en el resto del árbol: **todo anulable con
 * valor por omisión**, para que un campo que el servidor deje de mandar no
 * tumbe la pantalla. Y **todo importe como `String?`**: el adaptador de Moshi
 * sabe leer un número JSON como texto, y nunca al revés, así que declararlo
 * `Double` revienta en cuanto un `Decimal` de Prisma viaje serializado como
 * cadena. Quien necesita el número llama a `AprobacionesRules`.
 */
interface AprobacionesApi {

    /** Lo que espera tu firma, con la cadena completa de cada solicitud. */
    @GET("workflow/my-pending")
    suspend fun pendientes(): List<AprobacionPendienteDto>

    /** Aprobar o rechazar un paso. `comments` es opcional para el servidor. */
    @POST("workflow/approvals/{id}/decide")
    suspend fun decidir(
        @Path("id") aprobacionId: Long,
        @Body cuerpo: DecisionRequestDto,
    ): DecisionRespuestaDto

    /**
     * «Lo que me toca decidir» (`apps/api/src/me/decisiones.service.ts`, 20-12-2026): gastos, préstamos de vehículo, herramienta y
     * cotizaciones por revisar que esperan a quien abre la bandeja. La API ya filtró por permiso y quitó lo propio. Una API vieja
     * contesta 404 y quien no decide nada, 403: los dos se leen como «sin grupos» (ver `AprobacionesRepository.decisiones`).
     */
    @GET("me/decisiones")
    suspend fun decisiones(): DecisionesDto

    /**
     * Decidir un elemento de «Lo que me toca decidir» con las rutas de siempre de su módulo (las mismas que la web,
     * `rutaDecision` de `apps/web/lib/decisiones.ts`): `expenses/{id}/approve`, `viatics/{id}/approve`… La ruta y su cuerpo
     * salen de `DecisionesRules.peticion`, que se prueba contra estas anotaciones. Nunca se encola sin señal (ver
     * `OfflineHttpInterceptor.esDecisionDeBandeja`).
     */
    @PATCH("{ruta}")
    suspend fun decidirConPatch(
        @Path(value = "ruta", encoded = true) ruta: String,
        @Body cuerpo: Map<String, @JvmSuppressWildcards Any>,
    ): ResponseBody

    /**
     * «No cumplidas por reprogramar» (plan a 10, ola 2, 20-12-2026; `ActivityNoCumplidasController` de la API): las no cumplidas de
     * los últimos [dias] que manda quien pregunta, con la fecha sugerida (siguiente día laborable, a su hora). Una API vieja contesta
     * 404: se lee como «ninguna».
     */
    @GET("activities/no-cumplidas/por-reprogramar")
    suspend fun noCumplidasPorReprogramar(@Query("dias") dias: Int = 14): NoCumplidasPorReprogramarDto

    /** Reprograma varias con un motivo (≥ 10 letras). Sin `fecha`: cada una al siguiente día laborable a su hora. Solo en línea. */
    @POST("activities/no-cumplidas/reprogramar-lote")
    suspend fun reprogramarNoCumplidasEnLote(@Body cuerpo: ReprogramarLoteRequest): ReprogramarLoteRespuestaDto

    /** Lo mismo para las herramientas: `tool-requests/{id}/approve` (cuerpo `{}`) y `tool-requests/{id}/reject` (`{adminNotes}`). */
    @POST("{ruta}")
    suspend fun decidirConPost(
        @Path(value = "ruta", encoded = true) ruta: String,
        @Body cuerpo: Map<String, @JvmSuppressWildcards Any>,
    ): ResponseBody
}

/**
 * `GET me/decisiones`. Todo anulable con valor por omisión (un campo que el servidor deje de mandar no tumba la pantalla) y los
 * importes como `String?` (regla de este archivo: Moshi lee un número JSON como texto, nunca al revés).
 */
data class DecisionesDto(
    val grupos: List<GrupoDecisionDto>? = null,
    val total: Int? = null,
    /** Lo que esta API ya junta aquí, aunque hoy venga vacío: quien lo lee también de su módulo no lo suma otra vez. */
    val cubre: List<String>? = null,
)

/** Con qué ruta se aprueba o se rechaza. `ruta` es relativa a la API y lleva `{id}`; el motivo va en `campoMotivo`. */
data class RutaDecisionDto(
    val metodo: String? = null,
    val ruta: String? = null,
    val cuerpo: Map<String, Any?>? = null,
    val campoMotivo: String? = null,
)

data class ComoSeDecideDto(
    val aprobar: RutaDecisionDto? = null,
    val rechazar: RutaDecisionDto? = null,
)

/** Un grupo. Una `clave` que esta versión no conoce se enseña y se decide si trae `decision`; si no, se ignora. */
data class GrupoDecisionDto(
    val clave: String? = null,
    val titulo: String? = null,
    /** Cuántos esperan; puede ser más que `elementos` (la API manda los 20 más viejos). */
    val cantidad: Int? = null,
    /** Suma en pesos; solo en gastos. */
    val importe: String? = null,
    val href: String? = null,
    /** El verbo del botón que aprueba («Autorizar», «Aceptar»). */
    val accion: String? = null,
    val decision: ComoSeDecideDto? = null,
    val elementos: List<ElementoDecisionDto>? = null,
)

/** Una solicitud por decidir. `aprobable` dice si se puede aprobar aquí mismo; si no, `motivoNo` explica por qué. */
data class ElementoDecisionDto(
    val id: Long? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    /** Lo que cambia la decisión («Ocupado: lo tiene Ana»); también viene dentro de `detalle`. */
    val alerta: String? = null,
    /** Quién lo pidió. */
    val persona: String? = null,
    val monto: String? = null,
    val fecha: String? = null,
    val href: String? = null,
    val aprobable: Boolean? = null,
    val motivoNo: String? = null,
    /** Lo que pasa al aprobar, cuando hay que confirmarlo antes. */
    val confirmar: String? = null,
    /** La foto del ticket de un gasto. */
    val comprobante: String? = null,
    /** El detalle con el nombre de cada dato; una API anterior no lo manda. */
    val datos: List<DatoDecisionDto>? = null,
)

data class DatoDecisionDto(val nombre: String? = null, val valor: String? = null)

/**
 * Cuerpo del `decide`.
 *
 * `decision` solo admite `APPROVED` o `REJECTED`: cualquier otra cosa la
 * rechaza el controlador con un 403 «Decisión inválida». Se manda el literal y
 * no un enum para que el contrato quede a la vista de quien lea este archivo.
 */
data class DecisionRequestDto(
    val decision: String,
    val comments: String? = null,
)

/**
 * Respuesta del `decide`. El servidor devuelve tres formas distintas y hay que
 * distinguirlas, porque no significan lo mismo para quien acaba de firmar:
 *
 *  · rechazo               → `{ decided, complete: true, cancelled: true }`
 *  · aprobado, quedan pasos → `{ decided, complete: false, nextStep: N }`
 *  · aprobado y cerrado     → `{ decided, complete: true }`
 */
data class DecisionRespuestaDto(
    val decided: Boolean = false,
    val complete: Boolean = false,
    val cancelled: Boolean = false,
    val nextStep: Int? = null,
    /** API v2: si decidió un delegado, a nombre de quién; si no, no viene. */
    val enNombreDe: WfPersonaDto? = null,
)

/** Persona del flujo. El servidor usa `nombre`, no `name`. */
data class WfPersonaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val role: WfRolDto? = null,
    /** Foto de quien lo pide (el API la manda en `startedBy` desde e7b6117); la hoja la enseña junto a su nombre. */
    val avatarUrl: String? = null,
)

data class WfRolDto(
    val nombre: String? = null,
)

/**
 * Un paso de la definición del flujo.
 *
 * El aprobador es **o** un usuario concreto (`approverUser`) **o** un rol
 * (`approverRole`); nunca los dos, y el servicio comprueba el que haya.
 */
data class WfPasoDto(
    val id: Long? = null,
    val stepNumber: Int? = null,
    val name: String? = null,
    val description: String? = null,
    val approverRoleId: Long? = null,
    val approverUserId: Long? = null,
    val approverRole: WfRolDto? = null,
    val approverUser: WfPersonaDto? = null,
)

/** La definición del flujo, con su cadena de pasos ya ordenada por el servidor. */
data class WfDefinicionDto(
    val name: String? = null,
    val entityType: String? = null,
    val steps: List<WfPasoDto>? = null,
)

/** Una aprobación ya registrada en la instancia: sirve para dibujar la cadena. */
data class WfAprobacionDto(
    val id: Long = 0L,
    val stepId: Long? = null,
    val status: String? = null,
    val comments: String? = null,
    val decidedAt: String? = null,
    val createdAt: String? = null,
    val step: WfPasoDto? = null,
    val decidedBy: WfPersonaDto? = null,
    /** API v2: la decisión la tomó un delegado en nombre de esta persona («Aprobó Sofía en nombre de Luis»); `null` si no hubo delegación. */
    val enNombreDe: WfPersonaDto? = null,
    val enNombreDeId: Long? = null,
    val delegacionId: Long? = null,
)

/**
 * La solicitud concreta sobre una entidad (el gasto #482, la cotización #77).
 *
 * `amount` y `total` **no los manda hoy** `my-pending`: `WorkflowInstance` de
 * Prisma no guarda importe y el controlador no lo enriquece. El servicio sí
 * sabe calcularlo (`buildEntityContext`), pero solo lo usa para la
 * auto-aprobación. Se declaran aquí, opcionales, porque es el sitio donde
 * entrarían el día que el backend los incluya —cambiar el DTO entonces no
 * obliga a tocar nada más—. Mientras tanto llegan nulos y la ficha dice «—»,
 * que es la verdad: ni «$0.00», que sería una cifra inventada.
 */
data class WfInstanciaDto(
    val id: Long = 0L,
    val entityId: Long? = null,
    val entityType: String? = null,
    val currentStep: Int? = null,
    val isComplete: Boolean = false,
    val isCancelled: Boolean = false,
    val startedAt: String? = null,
    val completedAt: String? = null,
    val workflow: WfDefinicionDto? = null,
    val startedBy: WfPersonaDto? = null,
    val approvals: List<WfAprobacionDto>? = null,
    val amount: String? = null,
    val total: String? = null,
)

/**
 * De quién cubres esta aprobación (API v2, «Cuando no esté»): `null` cuando le toca a la persona por sí misma. Si viene, la tarjeta dice
 * «Cubres a Luis · hasta el 14 dic».
 */
data class DelegadoDeDto(
    val id: Long? = null,
    val nombre: String? = null,
    val delegacionId: Long? = null,
    /** Último día de la delegación (`AAAA-MM-DD`, México). */
    val hasta: String? = null,
)

/**
 * `resumen` de `my-pending` (`armarResumen` de `entity-summary.ts`): de qué es y de cuánto, con el folio de la entidad
 * («Cotización NEX-0010», «Orden de compra 1187»). `monto` viaja como número y se declara `String?` (regla de los DTO). `null` si el tipo no se
 * conoce o la entidad ya no está; entonces la bandeja se pinta como siempre.
 */
data class WfResumenDto(
    val titulo: String? = null,
    /** Segunda línea: cliente · proyecto, proveedor, categoría… */
    val detalle: String? = null,
    /** Importe en la moneda de la entidad; `null` si el tipo no tiene importe (cierres de actividad). */
    val monto: String? = null,
    val moneda: String? = null,
)

/** Una fila de `GET workflow/my-pending`: tu paso pendiente y su instancia. */
data class AprobacionPendienteDto(
    val id: Long = 0L,
    val stepId: Long? = null,
    val status: String? = null,
    val comments: String? = null,
    val createdAt: String? = null,
    val step: WfPasoDto? = null,
    val instance: WfInstanciaDto? = null,
    val resumen: WfResumenDto? = null,
    val delegadoDe: DelegadoDeDto? = null,
)

/** `GET activities/no-cumplidas/por-reprogramar`. Todo anulable con valor por omisión. */
data class NoCumplidasPorReprogramarDto(
    val dias: Int? = null,
    val total: Int? = null,
    val items: List<NoCumplidaDto>? = null,
)

data class NoCumplidaDto(
    val id: Long? = null,
    val titulo: String? = null,
    /** La fecha que tenía (ISO). */
    val fecha: String? = null,
    val responsable: PersonaNoCumplidaDto? = null,
    val causa: String? = null,
    val causaEtiqueta: String? = null,
    val registradoAt: String? = null,
    /** Siguiente día laborable a la misma hora (ISO): a donde pasa si no se elige otro día. */
    val fechaSugerida: String? = null,
)

data class PersonaNoCumplidaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
)

data class ReprogramarLoteRequest(
    val ids: List<Long>,
    val motivo: String,
)

data class ReprogramarLoteRespuestaDto(
    val reprogramadas: Int? = null,
    val fallidas: Int? = null,
    val resultados: List<ResultadoNoCumplidaDto>? = null,
)

data class ResultadoNoCumplidaDto(
    val id: Long? = null,
    val ok: Boolean? = null,
    val fecha: String? = null,
    val error: String? = null,
)
