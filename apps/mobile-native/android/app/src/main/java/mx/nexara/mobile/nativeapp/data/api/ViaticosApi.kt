package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Viáticos de Core — espejo de `apps/api/src/viaticos/viaticos.controller.ts`.
 *
 * El API ya viene filtrado por persona y por jefe: `GET viatics` devuelve lo
 * propio a quien solo pide viáticos y, a quien los administra, lo de su gente.
 * La app no decide quién ve qué; solo pinta lo que llega.
 *
 * El alta y la comprobación viajan en `multipart` porque llevan la foto del
 * ticket. Por eso el reparto entre actividades va aparte
 * (`PUT viatics/:id/reparto`): una lista anidada no sobrevive a un `FormData`.
 *
 * Todo campo que el API pueda mandar nulo se declara anulable con valor por
 * omisión: un registro raro deja la tarjeta incompleta, nunca tumba la pantalla.
 */

/** Una parte del reparto tal como la devuelve el API. */
data class ViaticoRepartoDto(
    val id: Long? = null,
    val actividadId: Long? = null,
    val monto: Double? = null,
    val nota: String? = null,
    /** Solo en el detalle (`GET viatics/:id`). */
    val actividad: ViaticoActividadRefDto? = null,
)

data class ViaticoActividadRefDto(
    val id: Long? = null,
    val anNumber: String? = null,
    val titulo: String? = null,
)

/**
 * Estado del anticipo (`resumenLiquidacion` del servidor): qué se entregó, qué
 * se comprobó y quién le debe a quién.
 *
 * [estado] es `SIN_COMPROBAR` | `CUADRADO` | `POR_DEVOLVER` (sobró dinero) |
 * `POR_REEMBOLSAR` (se gastó de más).
 */
data class ViaticoLiquidacionDto(
    val entregado: Double? = null,
    val comprobado: Double? = null,
    val saldo: Double? = null,
    val estado: String? = null,
    /** Tickets ya subidos que esperan la revisión de la gestora (aún no bajan el saldo). Null con una API vieja. */
    val enRevision: Double? = null,
    val ticketsEnRevision: Int? = null,
    /** Tickets por el mismo importe que otro: no suman hasta confirmar si son otro gasto. Null con una API vieja. */
    val ticketsSinConfirmar: Int? = null,
    /** `FALTA` (por subir) | `EN_REVISION` (falta que administración lo revise) | `COMPLETA`. Null con una API vieja. */
    val comprobacion: String? = null,
    /** Lo que falta por subir: lo entregado menos lo aprobado y lo que está en revisión. */
    val faltaComprobar: Double? = null,
    /** «Comprobado $500.00 de $1,000.00 · En revisión $250.00 · Falta $250.00», ya escrito por la API. */
    val desglose: String? = null,
)

data class ViaticoProyectoRefDto(
    val id: Long? = null,
    val name: String? = null,
)

data class ViaticoVehiculoRefDto(
    val id: Long? = null,
    val nombre: String? = null,
    val placas: String? = null,
)

/**
 * Un viático. `Pendiente` | `Aprobado` | `Rechazado` | `Pagado`.
 *
 * `montoAprobado` se sella al autorizar (el jefe puede recortar la cifra) y es
 * contra eso —no contra lo solicitado— que se comprueban los tickets.
 */
data class ViaticoDto(
    val id: Long,
    val usuarioId: Long? = null,
    val estatus: String? = null,
    val categoria: String? = null,
    val motivo: String? = null,
    val montoSolicitado: Double? = null,
    val montoAprobado: Double? = null,
    val montoComprobado: Double? = null,
    val fechaSolicitud: String? = null,
    val fechaComprobacion: String? = null,
    val ticketEvidenciaUrl: String? = null,
    val contabilidadRef: String? = null,
    val actividadId: Long? = null,
    val actividad: ActivityShortDto? = null,
    val usuario: SimpleUserDto? = null,
    val project: ViaticoProyectoRefDto? = null,
    val vehicle: ViaticoVehiculoRefDto? = null,
    val repartos: List<ViaticoRepartoDto>? = null,
    val liquidacion: ViaticoLiquidacionDto? = null,
    /** 0 = project manager, 1 = dirección; con «Rechazado» dice en qué paso se rechazó. */
    val approvalStep: Int? = null,
    /** Rastro JSON de quién aprobó (`[{action, userName}]`); se lee tolerante en `ViaticoCadenaRules`. */
    val approvalTrail: Any? = null,
    /** Tope de la política (18-12-2026): 80 la comida por día, 600 el hotel por noche; null en lo demás. */
    val topePorUnidad: Double? = null,
    /** `SOLICITUD` o `ASIGNACION`; con `asignadoPorId`, quien lo asignó no lo aprueba (18-12-2026). */
    val origen: String? = null,
    val asignadoPorId: Long? = null,
    /** Solo en `GET viatics` (39e719eab): lo que quien mira puede hacer con este viático. Manda sobre la regla local. */
    val puedeDecidir: DecisionViaticoDto? = null,
    /** Solo en `GET viatics/:id` (20-12-2026): si quien mira puede regresar la decisión. Sin el dato, no se enseña. */
    val puedeRegresar: RegresarViaticoDto? = null,
    /** A qué se carga, con su nombre ya resuelto (24-12-2026). Null con una API vieja. */
    val cargo: CargoViaticoDto? = null,
    /** Lo que la nómina ya le devolvió, y lo que falta depositar después de eso. Solo vienen si hubo algo. */
    val pagadoPorNomina: Double? = null,
    val porDepositar: Double? = null,
) {
    /** Lo entregado: lo autorizado si ya lo hay; si no, lo solicitado. */
    fun montoVigente(): Double = montoAprobado ?: montoSolicitado ?: 0.0

    /** Un viático pagado ya salió en una póliza: su reparto no se vuelve a tocar. */
    fun estaPagado(): Boolean = estatus.equals("Pagado", ignoreCase = true)

    fun estaAprobado(): Boolean = estatus.equals("Aprobado", ignoreCase = true)

    fun estaRechazado(): Boolean = estatus.equals("Rechazado", ignoreCase = true)

    /** Pendiente de autorización: el único estado en el que el jefe decide. */
    fun estaPendiente(): Boolean = estatus.equals("Pendiente", ignoreCase = true)
}

/** `PROYECTO`, `SERVICIO` u `OPERATIVO`, y cómo se llama. */
data class CargoViaticoDto(val destino: String? = null, val nombre: String? = null)

data class RegresarViaticoDto(
    val regresar: Boolean = false,
    val reabrirPago: Boolean = false,
    val motivo: String? = null,
)

/** Cuerpo de `POST viatics/:id/revertir`: el motivo, de al menos 10 letras. */
data class RevertirViaticoBody(val motivo: String)

data class DecisionViaticoDto(
    val aprobar: Boolean = false,
    val rechazar: Boolean = false,
    val motivo: String? = null,
    /** A quién se espera: «Project manager», «Dirección» o el nombre del arquitecto que lleva el proyecto. */
    val espera: String? = null,
)

/**
 * `POST viatics/:id/cancelar` — quien lo pidió retira su solicitud mientras siga pendiente y sin firmas (tanda 2 de «funciones que
 * faltan», 20-12-2026). [motivo] es opcional y queda en el historial.
 */
data class CancelarSolicitudBody(val motivo: String? = null)

/**
 * `PATCH viatics/:id` como dueño (JSON): solo `categoria`, `motivo`, `montoSolicitado` y `partes`; cualquier otro campo es 400.
 * Los que van `null` no viajan (Moshi omite los nulos). [partes] vacío deshace el reparto: el servidor lo exige cuando cambia el monto de
 * un viático ya repartido.
 */
data class EditarViaticoBody(
    val categoria: String? = null,
    val motivo: String? = null,
    val montoSolicitado: Double? = null,
    val partes: List<ViaticoParteBody>? = null,
)

/** Una parte del reparto, tal como la espera `ViaticoParteDto` del servidor. */
data class ViaticoParteBody(
    val actividadId: Long,
    val monto: Double,
    val nota: String? = null,
)

/** `PUT viatics/:id/reparto` — reemplaza el reparto completo. Lista vacía: lo deshace. */
data class SetRepartoBody(val partes: List<ViaticoParteBody>)

/** Una fila de la mesa de la gestora (`GET gestion-viaticos/bandeja`). */
data class FilaMesaDto(
    val clave: String = "",
    /** `ticket_hoy` · `comprobacion` · `viatico` · `vehiculo` · `multa` · `mantenimiento` · `sin_responsable`. */
    val urgencia: String = "",
    val titulo: String? = null,
    val resumen: String? = null,
    /** El botón que la web pone («Autorizar», «Enviar a Christian»…). */
    val accion: String? = null,
    val entidadId: Long = 0,
    val venceHoy: Boolean? = null,
    val monto: Double? = null,
    val createdAt: String? = null,
    val puedeRevisar: Boolean? = null,
    /** Los papeles del ticket (voucher, nota, PDF): se abren desde la mesa. */
    val archivos: List<String>? = null,
    /** El viático del ticket, para abrirlo. */
    val viaticoId: Long? = null,
)

data class BandejaMesaDto(
    val items: List<FilaMesaDto>? = null,
    val avisoLimite: String? = null,
)

/** `POST gestion-viaticos/tickets/:id/revisar`. */
data class RevisarTicketBody(
    /** `aprobar` · `rechazar`. */
    val accion: String,
    val motivo: String? = null,
    /** «Son dos gastos»: se aprueba aunque haya otro ticket aprobado por el mismo importe. */
    val distinto: Boolean? = null,
)

/** `PATCH viatics/:id/approve` — autoriza (con recorte opcional) o rechaza. */
data class ResolverViaticoBody(
    /** `approve` | `reject`. */
    val action: String,
    val note: String? = null,
    /** Recorte: nunca más de lo solicitado. `null` autoriza la cifra completa. */
    val montoAprobado: Double? = null,
)

/**
 * Las mutaciones devuelven [ResponseBody] crudo, no [ViaticoDto], a propósito:
 * sin red el interceptor offline contesta `{"queued":true,"offline":true}` con
 * un 202, y ese cuerpo no es un viático. Pedirle a Moshi que lo decodifique
 * reventaría con «Required value 'id' missing» y la persona vería un error de
 * programador en vez de «quedó en la cola». El repositorio mira el cuerpo y la
 * pantalla recarga del servidor después de cada acción.
 */
/** `POST viatics/assign/lote`: el mismo viático para una o varias personas. [montoPorPersona] es lo de cada quien, no el total. */
data class AsignarViaticoLoteBody(
    val usuarioIds: List<Long>,
    val actividadIds: List<Long>? = null,
    val vehicleId: Long? = null,
    val categoria: String,
    val montoPorPersona: Double,
    val motivo: String? = null,
    /** Periodo que cubre (`YYYY-MM-DD`): el servidor lo escribe en el concepto. */
    val desde: String? = null,
    val hasta: String? = null,
    /** PROYECTO · SERVICIO · OPERATIVO (reestructura 14-12): a qué se carga el gasto. */
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val foraneo: Boolean? = null,
)

/** Es todo o nada: si una persona o actividad no vale, no se crea ninguno y el error dice cuál. */
data class AsignacionLoteDto(val creados: Int? = null, val montoTotal: Double? = null, val viaticos: List<IdDeViaticoDto>? = null)

data class IdDeViaticoDto(val id: Long? = null, val estatus: String? = null)

/** `GET vehicles/inventory`: solo lo que hace falta para elegir la unidad. */
data class VehiculoParaViaticoDto(val id: Long, val nombre: String? = null, val placas: String? = null)

/** Un ticket aprobado que espera factura (`GET gestion-viaticos/por-facturar`). */
data class TicketPorFacturarDto(
    val id: Long,
    val tipo: String? = null,
    val monto: Double? = null,
    val estacionComercio: String? = null,
    val fechaLimiteFacturacion: String? = null,
    val venceHoy: Boolean? = null,
    val fotoUrl: String? = null,
    val archivos: List<String?>? = null,
    val viatico: ViaticoDeTicketDto? = null,
)

data class ViaticoDeTicketDto(val id: Long? = null, val motivo: String? = null, val User: SimpleUserDto? = null)

/** [puedeFacturarTickets]: solo la contadora los factura; la gestora ve la lista. */
data class PorFacturarDto(val items: List<TicketPorFacturarDto>? = null, val puedeFacturarTickets: Boolean? = null)

/** `GET viatics/panel/destinos`: los proyectos activos para cargar el gasto. */
data class DestinosGastoDto(
    val proyectos: List<ProyectoDestinoDto>? = null,
    val personas: List<PersonaDestinoDto>? = null,
)

data class ProyectoDestinoDto(val id: Long, val title: String? = null)

data class PersonaDestinoDto(val id: Long, val nombre: String? = null)

/** `GET viatics/panel/rubros?foraneo=`: sin hospedaje ni casetas si no es foráneo. */
data class RubrosGastoDto(val rubros: List<RubroGastoDto>? = null)

data class RubroGastoDto(val clave: String, val etiqueta: String? = null, val soloForaneo: Boolean? = null)

/** `GET servicios/opciones`: los clientes de servicio a los que se carga un gasto. */
data class OpcionesServicioDto(val clientes: List<ClienteServicioDto>? = null)

data class ClienteServicioDto(val id: Long, val nombre: String? = null)

/**
 * `GET viatics/panel/mio` (punto 7.3): lo que el personal trae para gastar. Solo se lee `saldo`; una API anterior no
 * lo manda y entonces la pantalla se queda con lo de siempre.
 */
data class PanelMioDto(val saldo: SaldoViaticosDto? = null)

data class SaldoViaticosDto(
    /** Ya entregado y sin comprobar, en pesos. */
    val paraGastar: Double? = null,
    val porComprobar: Int? = null,
    /** Aprobado, todavía sin entregar. */
    val porRecibir: Double? = null,
    val porRecibirCuantos: Int? = null,
    /** Pedido y sin respuesta. */
    val porAprobar: Double? = null,
    val porAprobarCuantos: Int? = null,
)

interface ViaticosApi {

    @GET("viatics/panel/mio")
    suspend fun mio(): PanelMioDto

    /**
     * `GET viatics` — sin `limit`, el API devuelve el arreglo completo (tope de
     * 200 del lado del servidor). Trae ya los repartos y la liquidación.
     */
    @GET("viatics")
    suspend fun lista(): List<ViaticoDto>

    /** Asignar a una o varias personas. No lleva ticket: se comprueba después. */
    @POST("viatics/assign/lote")
    suspend fun asignarLote(@Body cuerpo: AsignarViaticoLoteBody): AsignacionLoteDto

    @GET("vehicles/inventory")
    suspend fun vehiculos(): List<VehiculoParaViaticoDto>

    @GET("activities")
    suspend fun actividades(): List<ViaticoActividadRefDto>

    @GET("gestion-viaticos/por-facturar")
    suspend fun porFacturar(): PorFacturarDto

    /** `accion`: `facturado` (con XML, PDF o los dos) · `no_facturable`. */
    @Multipart
    @POST("gestion-viaticos/tickets/{id}/facturar")
    suspend fun facturarTicket(@Path("id") id: Long, @Part("accion") accion: RequestBody, @Part archivos: List<MultipartBody.Part>): ResponseBody

    /** `GET viatics/:id` — el detalle trae además el nombre de cada actividad del reparto. */
    @GET("viatics/{id}")
    suspend fun detalle(@Path("id") id: Long): ViaticoDto

    /**
     * `POST viatics` — alta; la foto del ticket es opcional (24-12-2026): se pide antes de gastar.
     *
     * Las partes opcionales se mandan nulas cuando no aplican: una cadena vacía
     * se convertiría en `NaN` y `@IsInt()` la rechazaría.
     */
    @Multipart
    @POST("viatics")
    suspend fun crear(
        @Part("montoSolicitado") montoSolicitado: RequestBody,
        @Part("motivo") motivo: RequestBody,
        @Part("categoria") categoria: RequestBody?,
        @Part("actividadId") actividadId: RequestBody?,
        @Part("projectId") projectId: RequestBody?,
        @Part("vehicleId") vehicleId: RequestBody?,
        @Part ticketEvidencia: MultipartBody.Part?,
        @Part("destino") destino: RequestBody? = null,
        @Part("proyectoId") proyectoId: RequestBody? = null,
        @Part("servicioClienteId") servicioClienteId: RequestBody? = null,
        @Part("foraneo") foraneo: RequestBody? = null,
    ): ResponseBody

    @GET("viatics/panel/destinos")
    suspend fun destinos(): DestinosGastoDto

    @GET("viatics/panel/rubros")
    suspend fun rubros(@Query("foraneo") foraneo: Boolean): RubrosGastoDto

    @GET("servicios/opciones")
    suspend fun opcionesServicio(): OpcionesServicioDto

    /** `PUT viatics/:id/reparto` — la suma tiene que ser el total, al centavo. */
    @PUT("viatics/{id}/reparto")
    suspend fun guardarReparto(
        @Path("id") id: Long,
        @Body body: SetRepartoBody,
    ): ResponseBody

    /** `PATCH viatics/:id/approve` — autoriza o rechaza. */
    @PATCH("viatics/{id}/approve")
    suspend fun resolver(
        @Path("id") id: Long,
        @Body body: ResolverViaticoBody,
    ): ResponseBody

    /**
     * `POST viatics/panel/:id/pagar` — el pago con la evidencia de la transferencia (campo `comprobante`), como la
     * mesa de la web. Quien paga solo sube eso; los tickets del gasto los sube quien gastó (Adam, 18-12-2026).
     */
    @Multipart
    @POST("viatics/panel/{id}/pagar")
    suspend fun pagarConComprobante(
        @Path("id") id: Long,
        /** Null solo si la nómina ya lo devolvió todo: se cierra sin depósito. */
        @Part comprobante: MultipartBody.Part?,
        /** Lo que se depositó: la API lo compara con lo que falta para no pagar dos veces. */
        @Part("monto") monto: RequestBody,
    ): ResponseBody

    /** `POST viatics/:id/revertir` — regresa la decisión (o reabre el pago, solo el dueño). Solo en línea. */
    @POST("viatics/{id}/revertir")
    suspend fun revertir(@Path("id") id: Long, @Body body: RevertirViaticoBody): ResponseBody

    /** `POST viatics/:id/cancelar` — nunca se encola sin señal (ver `OfflineHttpInterceptor.SOLO_EN_LINEA`). */
    @POST("viatics/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long, @Body body: CancelarSolicitudBody): ResponseBody

    /** `PATCH viatics/:id` — corregir lo propio mientras está pendiente; solo en línea. */
    @PATCH("viatics/{id}")
    suspend fun editar(@Path("id") id: Long, @Body body: EditarViaticoBody): ResponseBody

    /** `GET gestion-viaticos/bandeja` — la mesa de la gestora, primero lo que vence hoy. 403 a quien no la lleva. */
    @GET("gestion-viaticos/bandeja")
    suspend fun bandeja(): BandejaMesaDto

    /** `POST gestion-viaticos/tickets/:id/revisar` — la gestora aprueba (pasa a la contadora) o rechaza un ticket. */
    @POST("gestion-viaticos/tickets/{id}/revisar")
    suspend fun revisarTicket(@Path("id") id: Long, @Body body: RevisarTicketBody): ResponseBody
}
