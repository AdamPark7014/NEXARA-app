package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Incidencias y sanciones (`/erp/hr/incidencias` y `/erp/mis-incidencias` de la web): qué procede y qué puede hacer cada
 * quien lo contesta el servidor. Siempre en línea.
 */
interface IncidenciasRhApi {
    @GET("hr/incidencias/tablero")
    suspend fun tablero(@Query("mes") mes: String?): TableroIncidenciasDto

    /** Las propias y, a quien lleva gente, las de su gente. */
    @GET("me/incidencias")
    suspend fun mias(@Query("mes") mes: String?): MisIncidenciasDto

    /** Sirve a la persona, a su jefe, a RH y a dirección: `puede` cambia según quién la abre. */
    @GET("me/incidencias/{id}")
    suspend fun detalle(@Path("id") id: Long): IncidenciaDetalleDto

    @POST("me/incidencias/{id}/version")
    suspend fun escribirVersion(@Path("id") id: Long, @Body cuerpo: VersionIncidenciaBody): IncidenciaDetalleDto

    @POST("hr/incidencias/{id}/decidir")
    suspend fun decidir(@Path("id") id: Long, @Body cuerpo: DecidirIncidenciaBody): IncidenciaDetalleDto

    @POST("hr/incidencias/{id}/direccion")
    suspend fun responder(@Path("id") id: Long, @Body cuerpo: ResponderDescuentoBody): IncidenciaDetalleDto

    @POST("hr/incidencias/{id}/pedir-version")
    suspend fun pedirVersion(@Path("id") id: Long): IncidenciaDetalleDto

    @POST("hr/incidencias/{id}/reabrir")
    suspend fun reabrir(@Path("id") id: Long): IncidenciaDetalleDto
}

data class TableroIncidenciasDto(val mes: String? = null, val acceso: AccesoIncidenciasDto? = null, val incidencias: List<IncidenciaFilaDto>? = null)

data class AccesoIncidenciasDto(val autoriza: Boolean? = null, val yo: Long? = null)

data class MisIncidenciasDto(
    val mes: String? = null,
    val tieneGente: Boolean? = null,
    val gestiona: Boolean? = null,
    val mias: List<IncidenciaFilaDto>? = null,
    val equipo: List<IncidenciaFilaDto>? = null,
)

data class PersonaIncidenciaDto(val id: Long = 0, val nombre: String? = null, val avatarUrl: String? = null, val puesto: String? = null, val jefe: String? = null)

data class SituacionIncidenciaDto(val clave: String? = null, val texto: String? = null, val tono: String? = null)

data class IncidenciaFilaDto(
    val id: Long = 0,
    val titulo: String? = null,
    /** `AAAA-MM-DD`. */
    val fecha: String? = null,
    val persona: PersonaIncidenciaDto? = null,
    val situacion: SituacionIncidenciaDto? = null,
    val versionPedida: Boolean? = null,
    val conVersion: Boolean? = null,
)

data class HechoIncidenciaDto(val at: String? = null, val dia: String? = null, val titulo: String? = null, val texto: String? = null)

data class VersionIncidenciaDto(val pedidaAt: String? = null, val texto: String? = null, val at: String? = null)

data class RespuestaDireccionDto(val estado: String? = null, val por: String? = null)

data class DecisionIncidenciaDto(
    val clave: String? = null,
    val nota: String? = null,
    val por: String? = null,
    val at: String? = null,
    val causa: String? = null,
    val montoPropuesto: Double? = null,
    val direccion: RespuestaDireccionDto? = null,
)

data class OpcionIncidenciaDto(
    val clave: String? = null,
    val titulo: String? = null,
    val texto: String? = null,
    /** Por qué aquí no procede; null = sí procede. */
    val noProcede: String? = null,
    val causa: String? = null,
)

data class PuedeIncidenciaDto(
    val decidir: Boolean? = null,
    val pedirVersion: Boolean? = null,
    val autorizar: Boolean? = null,
    val reabrir: Boolean? = null,
    val cargoPorPerdida: Boolean? = null,
    val escribirVersion: Boolean? = null,
)

data class HojaMedidaDto(val estado: String? = null)

data class IncidenciaDetalleDto(
    val id: Long = 0,
    val titulo: String? = null,
    val fecha: String? = null,
    /** «la levantó Almacén». */
    val levanto: String? = null,
    val monto: Double? = null,
    val persona: PersonaIncidenciaDto? = null,
    val situacion: SituacionIncidenciaDto? = null,
    val hechos: List<HechoIncidenciaDto>? = null,
    val en90Dias: Int? = null,
    val delMismoTipo: Int? = null,
    val versionPedida: Boolean? = null,
    val version: VersionIncidenciaDto? = null,
    val decision: DecisionIncidenciaDto? = null,
    /** Lo que escribió Dirección cuando no autorizó y la regresó. */
    val notaAnterior: String? = null,
    val justificanteUrl: String? = null,
    val medida: HojaMedidaDto? = null,
    val laVen: List<String>? = null,
    val puede: PuedeIncidenciaDto? = null,
    /** Quien la abre es Dirección: el descuento que decide ya queda autorizado. */
    val autoriza: Boolean? = null,
    val opciones: List<OpcionIncidenciaDto>? = null,
)

data class VersionIncidenciaBody(val texto: String)

data class DecidirIncidenciaBody(val medida: String, val nota: String? = null, val monto: Double? = null, val causa: String? = null)

/** [accion]: `autorizar` o `rechazar` (con motivo). */
data class ResponderDescuentoBody(val accion: String, val motivo: String? = null)
