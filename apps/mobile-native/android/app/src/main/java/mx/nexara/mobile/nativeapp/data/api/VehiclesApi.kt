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
import retrofit2.http.PartMap
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Vehículos de Core (`/erp/vehiculos`) — espejo de `apps/api/src/vehicles`.
 *
 * Salida y devolución se mandan como multipart con las **siete** fotos del
 * checklist (`ChecklistVehiculoRules.SLOTS`) más `meta`, `odometroKm` y
 * `combustible`. El servidor rechaza cualquier foto sin `capturedAt`: así es
 * como se niegan las subidas de galería, por eso la app solo toma fotos con
 * cámara en vivo (`LiveCameraCaptureDialog`).
 *
 * Todos los campos van anulables con valor por omisión: un null del API no
 * puede tumbar la pantalla.
 */

data class VehiculoRefDto(
    val id: Long? = null,
    val nombre: String? = null,
    val placas: String? = null,
)

data class ConductorRefDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** El trabajo al que se carga el viaje en curso. La salida directa de inventario no trae. */
data class ActividadDeViajeDto(
    val id: Long? = null,
    val folio: String? = null,
    val titulo: String? = null,
    val proyecto: String? = null,
)

/**
 * La asignación que traes encima ahora mismo. [origen] es `solicitud` (salió de
 * una solicitud aprobada) o `inventario` (salida directa de la flota); de ahí
 * depende a qué endpoint van la salida y la devolución.
 */
data class AsignacionActivaDto(
    val id: Long? = null,
    val origen: String? = null,
    val vehiculo: VehiculoRefDto? = null,
    val actividad: ActividadDeViajeDto? = null,
    val inicio: String? = null,
    val fin: String? = null,
    val odometroInicio: Int? = null,
    val combustibleInicioPct: Int? = null,
    val requiereSalida: Boolean? = null,
    val requiereDevolucion: Boolean? = null,
    /** Ya pidió más tiempo y espera respuesta. */
    val extension: ExtensionPedidaDto? = null,
    /** Quién se lo asignó sin que lo pidiera, y su nota. */
    val asignadoPor: String? = null,
    val nota: String? = null,
) {
    val esInventario: Boolean get() = origen?.trim()?.lowercase() == "inventario"
    val pideSalida: Boolean get() = requiereSalida == true
    val pideDevolucion: Boolean get() = requiereDevolucion == true
}

data class SolicitudResumenDto(
    val id: Long? = null,
    val nombreVehiculo: String? = null,
    val placasVehiculo: String? = null,
    val estatusAprobacion: String? = null,
    val entregaEstatus: String? = null,
    val fechaInicioSolicitada: String? = null,
    val fechaFinSolicitada: String? = null,
    /** De quién espera firma mientras siga pendiente. */
    val espera: String? = null,
    /** Lo que escribió quien la rechazó o la canceló. */
    val respuesta: String? = null,
    /** Lo dice la API (24-12-2026); una más vieja no lo manda. */
    val puedeCancelar: Boolean? = null,
    /** Quién se lo asignó sin que lo pidiera. */
    val asignadoPor: String? = null,
)

/** El regreso nuevo que pidió quien trae la unidad. [motivo] solo le llega a quien gestiona. */
data class ExtensionPedidaDto(val hasta: String? = null, val motivo: String? = null)

/** Una unidad para pedir con fecha: si anda afuera y hasta cuándo, sin decir con quién. */
data class VehiculoPedibleDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val placas: String? = null,
    val disponible: Boolean? = null,
    val enRevision: Boolean? = null,
    val ocupadoHasta: String? = null,
    val apartadoDesde: String? = null,
    val apartadoHasta: String? = null,
)

data class VehiculoFlotaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val placas: String? = null,
    val estatus: String? = null,
    val activo: Boolean? = null,
    val disponible: Boolean? = null,
    val conductor: ConductorRefDto? = null,
    val desde: String? = null,
    val proximaDevolucion: String? = null,
    val odometroUltimo: Int? = null,
    val combustibleUltimoPct: Int? = null,
    val gpsProveedor: String? = null,
    val tieneRastreador: Boolean? = null,
    /** Otra persona ya la pidió y falta decidir. Un servidor anterior no lo manda. */
    val pedidaPorOtro: Boolean? = null,
    /** Para cuándo la pidió; quién ([pedidaPor]), solo a quien lleva los vehículos. */
    val pedidaDesde: String? = null,
    val pedidaHasta: String? = null,
    /** Solo en la lista de quien administra: para quién está apartada y quién la pidió. */
    val apartadaPara: String? = null,
    val apartadaDesde: String? = null,
    val apartadaHasta: String? = null,
    val pedidaPor: String? = null,
    /** Ya trae la primera firma: solo falta la final. */
    val pedidaFirmada: Boolean? = null,
)

/** `GET vehicles/mis-vehiculos`. */
data class MisVehiculosDto(
    val activa: AsignacionActivaDto? = null,
    val solicitudes: List<SolicitudResumenDto>? = null,
    val disponibles: List<VehiculoFlotaDto>? = null,
    /** Todas las activas, para pedir con fecha; una API vieja no la manda. */
    val flotilla: List<VehiculoPedibleDto>? = null,
)

data class PersonaVehiculoDto(val id: Long = 0L, val nombre: String? = null, val telefono: String? = null)

data class RevisionDeUnidadDto(val motivo: String? = null, val incidenciaId: Long? = null)

/** Una fila de `GET vehicles/estatus`. [estado]: `DISPONIBLE` · `PRESTADO` · `APARTADO` · `INACTIVO`. */
data class FilaVehiculoDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val placas: String? = null,
    val modelo: String? = null,
    val estado: String? = null,
    val conQuien: PersonaVehiculoDto? = null,
    val destinoNombre: String? = null,
    /** `null` en una salida directa de inventario: esa se recibe contra la unidad. */
    val prestamoId: Long? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val atrasado: Boolean? = null,
    val revision: RevisionDeUnidadDto? = null,
    val extension: ExtensionPedidaDto? = null,
    val kmActual: Double? = null,
    /** El seguro o la verificación por vencer; solo le llega a quien lleva las unidades. */
    val papel: PapelPorVencerDto? = null,
)

data class PapelPorVencerDto(val texto: String? = null, val vencido: Boolean? = null)

data class AccesoVehiculosDto(val gestiona: Boolean? = null, val inventario: Boolean? = null)

/** `GET vehicles/estatus`: dónde está cada unidad, con quién y hasta cuándo. */
data class EstatusVehiculosDto(
    val vehiculos: List<FilaVehiculoDto>? = null,
    val acceso: AccesoVehiculosDto? = null,
)

/** `POST vehicles/prestamos/asignar`: sale aprobado, sin que lo pidan. Con [actividadId] no hace falta [destino]. */
data class AsignarVehiculoBody(
    val vehicleId: Long,
    val usuarioId: Long,
    val actividadId: Long? = null,
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val desde: String,
    val hasta: String,
    val motivo: String? = null,
)

data class CambiarHoraBody(val desde: String, val hasta: String)

data class PedirExtensionBody(val hasta: String, val motivo: String? = null)

/** `POST vehicles/prestamos/:id/extension`: sin [accion] mueve el regreso; `rechazar` contesta que no a lo pedido. */
data class ResolverExtensionBody(
    val accion: String? = null,
    val hasta: String? = null,
    val nota: String? = null,
    val aunqueChoque: Boolean? = null,
)

data class NotaBody(val nota: String? = null)

/** `POST vehicles` — solicitar un vehículo para un proyecto, un servicio u operativo (reestructura 14-12). */
data class SolicitarVehiculoBody(
    /** Hace falta si no hay [actividadId]. */
    val destino: String? = null,
    val proyectoId: Long? = null,
    val servicioClienteId: Long? = null,
    val vehicleId: Long,
    /** Opcional: con ella el kilometraje se carga solo a ese trabajo. */
    val actividadId: Long? = null,
    val motivoUso: String? = null,
    val fechaInicioSolicitada: String,
    val fechaFinSolicitada: String,
)

/** Una fila de `GET vehicles`: quién pidió qué unidad, para qué y si ya la aprobaron. */
data class SolicitudVehiculoDto(
    val id: Long? = null,
    /** `Pendiente` · `Aprobado` · `Rechazado`. Sigue `Pendiente` mientras falten pasos de la cadena. */
    val estatusAprobacion: String? = null,
    /** Cuántas firmas lleva: con 1 falta la final. */
    val approvalStep: Int? = null,
    val nombreVehiculo: String? = null,
    val placasVehiculo: String? = null,
    val motivoUso: String? = null,
    val fechaInicioSolicitada: String? = null,
    val fechaFinSolicitada: String? = null,
    val solicitante: ConductorRefDto? = null,
    val vehiculo: VehiculoRefDto? = null,
    val actividad: HerramientaActividadDto? = null,
)

/** `PATCH vehicles/:id/approve`. [action]: `approve` · `reject`. */
data class DecidirSolicitudBody(
    val action: String,
    val note: String? = null,
)

/** `POST vehicles/inventory`: una unidad nueva, `Disponible` para que cualquiera la saque. */
data class AltaUnidadBody(
    val nombre: String,
    val placas: String? = null,
    val notas: String? = null,
)

/** `POST vehicles/ficha/leer-foto` con `tipo=TABLERO`. Lo que no se pudo leer llega en null. */
data class TableroLeidoDto(
    val odometroKm: Int? = null,
    val combustible: String? = null,
    val legible: Boolean? = null,
)

/** `POST vehicles/ficha/leer-foto` con `tipo=TICKET`. [revisar]: litros × precio no da el total. */
data class TicketLeidoDto(
    val litros: Double? = null,
    val importe: Double? = null,
    val legible: Boolean? = null,
    val revisar: Boolean? = null,
)

data class OdometroFichaDto(val km: Int? = null)

/** De cada carga solo se lee lo que mide el rendimiento: el importe no se pide a propósito. */
data class CargaFichaDto(
    val odometro: Int? = null,
    val litros: Double? = null,
    val tanqueLleno: Boolean? = null,
)

data class AccesoFichaDto(val veCostos: Boolean? = null)

/** Lo que estas pantallas usan de `GET vehicles/ficha/{id}`; el resto de la ficha no se decodifica. */
data class FichaVehiculoDto(
    val odometro: OdometroFichaDto? = null,
    val cargas: List<CargaFichaDto>? = null,
    val acceso: AccesoFichaDto? = null,
)

/** `GET vehicles/flotilla`: toda la flota, con quién trae cada vehículo. */
data class FlotillaListaDto(val vehiculos: List<VehiculoFlotaDto>? = null)

data class RenglonRepartoDto(val km: Double? = null, val importe: Double? = null)

data class RepartoMesDto(
    val proyectos: RenglonRepartoDto? = null,
    val cotizaciones: RenglonRepartoDto? = null,
    val oficina: RenglonRepartoDto? = null,
    val sinLigar: RenglonRepartoDto? = null,
    val parado: Double? = null,
)

data class ResumenMesDto(
    val km: Double? = null,
    val costoMes: Double? = null,
    val porKm: Double? = null,
    val aIndirectos: Double? = null,
)

data class ProximoServicioDto(
    val km: Double? = null,
    val faltanKm: Double? = null,
    val fecha: String? = null,
    val estado: String? = null,
)

data class VehiculoDelMesDto(
    val id: Long? = null,
    val kmDelMes: Double? = null,
    val porKm: Double? = null,
    val rendimientoReal: Double? = null,
    val rendimientoOficial: Double? = null,
    val proximoServicio: ProximoServicioDto? = null,
)

data class AvisoFlotillaDto(
    val tono: String? = null,
    val titulo: String? = null,
    val texto: String? = null,
    val vehicleId: Long? = null,
)

/** `GET vehicles/ficha/flotilla`. Los importes llegan en null a quien no ve costos. */
data class FlotillaMesDto(
    val mes: String? = null,
    val vehiculos: List<VehiculoDelMesDto>? = null,
    val reparto: RepartoMesDto? = null,
    val resumen: ResumenMesDto? = null,
    val avisos: List<AvisoFlotillaDto>? = null,
    val acceso: AccesoFichaDto? = null,
)

data class RendimientoFichaDto(val usado: Double? = null, val real: Double? = null, val oficial: Double? = null)

data class CargaDireccionDto(
    val id: Long? = null,
    val fecha: String? = null,
    val odometro: Int? = null,
    val litros: Double? = null,
    val importe: Double? = null,
    val tanqueLleno: Boolean? = null,
)

data class ActividadRefDto(val id: Long? = null, val folio: String? = null, val titulo: String? = null)

data class DestinoViajeDto(val tipo: String? = null, val nombre: String? = null)

data class ViajeFichaDto(
    val id: Long? = null,
    val fecha: String? = null,
    val actividad: ActividadRefDto? = null,
    val destino: DestinoViajeDto? = null,
    val km: Double? = null,
    val importe: Double? = null,
    val sinFoto: Boolean? = null,
)

data class ServicioFichaDto(
    val id: Long? = null,
    val fecha: String? = null,
    val concepto: String? = null,
    val costo: Double? = null,
    val proveedor: String? = null,
    val odometro: Double? = null,
    val comprobanteUrl: String? = null,
)

/** Un renglón del programa de mantenimiento: «Cambio de aceite». */
data class ConceptoDeProgramaDto(val id: Long = 0L, val concepto: String? = null)

/** [tipo]: `MANUAL` | `TARJETA` | `POLIZA` | `VERIFICACION` | `OTRO`. [estado]: `VENCIDO` | `PRONTO` | `VIGENTE` | `SIN_FECHA`. */
data class DocumentoDeVehiculoDto(
    val id: Long = 0L,
    val tipo: String? = null,
    val nombre: String? = null,
    val url: String? = null,
    val venceEl: String? = null,
    val estado: String? = null,
)

data class VehiculoDeFichaDto(val id: Long = 0L, val nombre: String? = null, val placas: String? = null, val updatedAt: String? = null)

data class EspecificacionDeUnidadDto(
    val marca: String? = null,
    val modelo: String? = null,
    val anio: Double? = null,
    val numeroSerie: String? = null,
    val combustible: String? = null,
    val rendimientoOficial: Double? = null,
    val tanqueLitros: Double? = null,
    val odometroAlta: Double? = null,
)

/** El precio de compra, del que sale lo que cuesta cada kilómetro. Solo llega a quien ve costos. */
data class PrecioDeUnidadDto(val valor: Double? = null)

data class CostosDeUnidadDto(val ficha: PrecioDeUnidadDto? = null)

/** `GET vehicles/ficha/{id}` para quien lleva las unidades: servicios, papeles y datos. */
data class MantenimientoDeUnidadDto(
    val vehiculo: VehiculoDeFichaDto? = null,
    val especificacion: EspecificacionDeUnidadDto? = null,
    val costos: CostosDeUnidadDto? = null,
    val odometro: OdometroFichaDto? = null,
    val programa: List<ConceptoDeProgramaDto>? = null,
    val proximoServicio: ProximoServicioDto? = null,
    val servicios: List<ServicioFichaDto>? = null,
    val documentos: List<DocumentoDeVehiculoDto>? = null,
    val acceso: AccesoFichaDto? = null,
)

data class DesgloseCostoDto(val clave: String? = null, val nombre: String? = null, val importe: Double? = null)

data class MantenimientoFichaDto(val apartado: Double? = null, val gastado: Double? = null)

data class CostosFichaDto(
    val porKm: Double? = null,
    val desglose: List<DesgloseCostoDto>? = null,
    val mantenimiento: MantenimientoFichaDto? = null,
)

/** `GET vehicles/ficha/{id}` para la vista de dirección: lo mismo que la web, con importes. */
data class FichaDireccionDto(
    val odometro: OdometroFichaDto? = null,
    val rendimiento: RendimientoFichaDto? = null,
    val cargas: List<CargaDireccionDto>? = null,
    val viajes: List<ViajeFichaDto>? = null,
    val servicios: List<ServicioFichaDto>? = null,
    val proximoServicio: ProximoServicioDto? = null,
    val costos: CostosFichaDto? = null,
    /** Punto 7.5: gasto real de gasolina contra el que habría tenido al rendimiento oficial. `null` a quien no ve costos. */
    val gasolina: GasolinaContraOficialDto? = null,
)

/** `ficha.gasolina` (7.5): sobre los mismos tanques medidos de la gráfica (hasta 8), mismo precio por litro. */
data class GasolinaContraOficialDto(
    val tanques: Int? = null,
    val km: Double? = null,
    val litrosReales: Double? = null,
    val litrosEsperados: Double? = null,
    val gastoReal: Double? = null,
    val gastoEsperado: Double? = null,
    val diferencia: Double? = null,
)

/**
 * Ficha del vehículo, lectura de fotos y cargas de gasolina (`apps/api/src/costos/vehiculos`).
 * La IA solo la llama el servidor: aquí viaja la foto y regresa lo que entendió.
 */
interface VehiculoFichaApi {
    @GET("vehicles/ficha/{id}")
    suspend fun ficha(@Path("id") id: Long): FichaVehiculoDto

    @GET("vehicles/ficha/{id}")
    suspend fun fichaDireccion(@Path("id") id: Long): FichaDireccionDto

    @GET("vehicles/ficha/{id}")
    suspend fun mantenimiento(@Path("id") id: Long): MantenimientoDeUnidadDto

    /** `fecha`, `concepto`, `odometro`, `costo`, `proveedor` y `planIds` (separados por coma). Devuelve la ficha ya al día. */
    @Multipart
    @POST("vehicles/ficha/{id}/servicios")
    suspend fun registrarServicio(
        @Path("id") id: Long,
        @PartMap campos: Map<String, @JvmSuppressWildcards RequestBody>,
        @Part comprobante: MultipartBody.Part?,
    ): MantenimientoDeUnidadDto

    @Multipart
    @POST("vehicles/ficha/{id}/documentos")
    suspend fun agregarDocumento(
        @Path("id") id: Long,
        @PartMap campos: Map<String, @JvmSuppressWildcards RequestBody>,
        @Part archivo: MultipartBody.Part,
    ): MantenimientoDeUnidadDto

    /** Cuerpo en crudo: quitar el vencimiento viaja como `null`, y Moshi omite los nulos. */
    @PATCH("vehicles/ficha/{id}/documentos/{documentoId}")
    suspend fun corregirDocumento(
        @Path("id") id: Long,
        @Path("documentoId") documentoId: Long,
        @Body cuerpo: RequestBody,
    ): MantenimientoDeUnidadDto

    /** Cuerpo en crudo: solo lo que cambió, y lo borrado como `null`. */
    @PUT("vehicles/ficha/{id}")
    suspend fun guardarFicha(@Path("id") id: Long, @Body cuerpo: RequestBody): MantenimientoDeUnidadDto

    /** El estándar de la empresa; de aquí se toma `plan`, el programa de mantenimiento con el que arranca una unidad. */
    @GET("vehicles/ficha/omisiones")
    suspend fun estandar(): ResponseBody

    @GET("vehicles/ficha/flotilla")
    suspend fun flotillaMes(@Query("mes") mes: String?): FlotillaMesDto

    @Multipart
    @POST("vehicles/ficha/leer-foto")
    suspend fun leerTablero(
        @Part("tipo") tipo: RequestBody,
        @Part("odometroPrevio") odometroPrevio: RequestBody?,
        @Part foto: MultipartBody.Part,
    ): TableroLeidoDto

    @Multipart
    @POST("vehicles/ficha/leer-foto")
    suspend fun leerTicket(
        @Part("tipo") tipo: RequestBody,
        @Part foto: MultipartBody.Part,
    ): TicketLeidoDto

    /**
     * `POST vehicles/prestamos/:id/gasolina` (reestructura 14-12): la carga del préstamo en uso, con la foto del
     * ticket o, si no hay, la de la bomba. Así se carga al proyecto, servicio u operativo del préstamo.
     */
    @Multipart
    @POST("vehicles/prestamos/{id}/gasolina")
    suspend fun gasolinaDelPrestamo(
        @Path("id") id: Long,
        @Part("odometro") odometro: RequestBody,
        @Part("litros") litros: RequestBody,
        @Part("importe") importe: RequestBody,
        @Part("tanqueLleno") tanqueLleno: RequestBody,
        @Part("evidenciaTipo") evidenciaTipo: RequestBody,
        @Part foto: MultipartBody.Part,
    ): ResponseBody

    /** Devuelve la ficha completa; aquí no hace falta. */
    @Multipart
    @POST("vehicles/ficha/{id}/cargas")
    suspend fun registrarCarga(
        @Path("id") id: Long,
        @Part("odometro") odometro: RequestBody,
        @Part("litros") litros: RequestBody,
        @Part("importe") importe: RequestBody,
        @Part("tanqueLleno") tanqueLleno: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody
}

interface VehiclesApi {
    @GET("vehicles/mis-vehiculos")
    suspend fun misVehiculos(): MisVehiculosDto

    @GET("vehicles/flotilla")
    suspend fun flotilla(): FlotillaListaDto

    @POST("vehicles")
    suspend fun solicitar(@Body body: SolicitarVehiculoBody): ResponseBody

    /** Las solicitudes que el rol puede ver (`vehicles.view`). */
    @GET("vehicles")
    suspend fun solicitudes(): List<SolicitudVehiculoDto>

    /** `vehicles.review`. Contesta la solicitud ya decidida. */
    @PATCH("vehicles/{id}/approve")
    suspend fun decidirSolicitud(@Path("id") id: Long, @Body body: DecidirSolicitudBody): SolicitudVehiculoDto

    /**
     * `POST vehicles/:id/cancelar` — quien pidió la unidad retira su solicitud mientras siga `Pendiente`, en el primer paso y sin firmas
     * (tanda 2 de «funciones que faltan», 20-12-2026). Queda `Cancelado` con su huella en el rastro; no se borra. Solo en línea.
     */
    @POST("vehicles/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long, @Body body: CancelarSolicitudBody): ResponseBody

    /** Mueve la salida y el regreso de lo que pedí y nadie ha firmado (02-01-2027). Solo en línea. */
    @POST("vehicles/{id}/cambiar-hora")
    suspend fun cambiarHora(@Path("id") id: Long, @Body body: CambiarHoraBody): ResponseBody

    @GET("vehicles/estatus")
    suspend fun estatus(): EstatusVehiculosDto

    @POST("vehicles/prestamos/asignar")
    suspend fun asignar(@Body body: AsignarVehiculoBody): ResponseBody

    /** Quien trae la unidad pide regresarla más tarde. */
    @POST("vehicles/prestamos/{id}/pedir-extension")
    suspend fun pedirExtension(@Path("id") id: Long, @Body body: PedirExtensionBody): ResponseBody

    /** Quien gestiona mueve el regreso o dice que no. 409: alguien más ya la tiene apartada en ese tiempo. */
    @POST("vehicles/prestamos/{id}/extension")
    suspend fun resolverExtension(@Path("id") id: Long, @Body body: ResolverExtensionBody): ResponseBody

    /** Suelta un préstamo aprobado que nadie ha recogido. */
    @POST("vehicles/prestamos/{id}/liberar")
    suspend fun liberar(@Path("id") id: Long, @Body body: NotaBody): ResponseBody

    /** Golpe, falla o multa, con hasta seis fotos. `{id}` es la unidad. */
    @Multipart
    @POST("vehicles/unidades/{id}/reportar")
    suspend fun reportar(
        @Path("id") id: Long,
        @Part("tipo") tipo: RequestBody,
        @Part("descripcion") descripcion: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    /** `vehicles.create`. */
    @POST("vehicles/inventory")
    suspend fun altaUnidad(@Body body: AltaUnidadBody): ResponseBody

    /** Salida de una solicitud aprobada. [fotos] trae las 7 partes del checklist. */
    @Multipart
    @POST("vehicles/{id}/start-use")
    suspend fun startUse(
        @Path("id") id: Long,
        @Part("meta") meta: RequestBody,
        @Part("odometroKm") odometroKm: RequestBody,
        @Part("combustible") combustible: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    /** Devolución de una solicitud: el km final no puede ser menor al inicial. */
    @Multipart
    @POST("vehicles/{id}/end-use")
    suspend fun endUse(
        @Path("id") id: Long,
        @Part("meta") meta: RequestBody,
        @Part("odometroKm") odometroKm: RequestBody,
        @Part("combustible") combustible: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    /** Salida directa desde inventario (sin solicitud): `{id}` es el vehículo. */
    @Multipart
    @POST("vehicles/inventory/{id}/checkout")
    suspend fun inventoryCheckout(
        @Path("id") id: Long,
        @Part("actividadId") actividadId: RequestBody?,
        @Part("meta") meta: RequestBody,
        @Part("odometroKm") odometroKm: RequestBody,
        @Part("combustible") combustible: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody

    /** Devolución directa a inventario. */
    @Multipart
    @POST("vehicles/inventory/{id}/return")
    suspend fun inventoryReturn(
        @Path("id") id: Long,
        @Part("meta") meta: RequestBody,
        @Part("odometroKm") odometroKm: RequestBody,
        @Part("combustible") combustible: RequestBody,
        @Part fotos: List<MultipartBody.Part>,
    ): ResponseBody
}
