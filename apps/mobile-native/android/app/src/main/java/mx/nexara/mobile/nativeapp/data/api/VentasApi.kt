package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Ventas (`apps/api/src/crm`, puntos 9.1 y 9.2 de la reestructura) y los prospectos de Operativo (5.4,
 * `apps/api/src/operativo/prospectos.service.ts`). La API decide quién entra, qué ve y a quién reconoce como
 * cliente; el teléfono solo pide y pinta. Espejo web: `apps/web/lib/ventas-api.ts` y `operativo-api.ts`.
 */
data class ResumenVentasDto(
    val prospectosMios: Int? = null,
    val prospectosSinDueno: Int? = null,
    val oportunidades: Int? = null,
    val valorAbierto: Double? = null,
    /** Seguimientos de hoy o atrasados. */
    val seguimientosHoy: Int? = null,
    val veEquipo: Boolean? = null,
)

data class PersonaVentaDto(val id: Long? = null, val nombre: String? = null)

/** Un cliente que ya existe y que la API cree que es el mismo que escribió. */
data class ClienteReconocidoDto(
    /** proyecto · servicio */
    val vertiente: String? = null,
    val id: Long? = null,
    val nombre: String? = null,
    /** correo · telefono · nombre · dominio */
    val por: String? = null,
)

/** A qué puede mandar un prospecto quien mira. */
data class PuedesMandarDto(val proyecto: Boolean? = null, val servicio: Boolean? = null)

/** El siguiente contacto pendiente con un prospecto o una oportunidad. */
data class SeguimientoDto(
    val id: Long? = null,
    /** llamada · whatsapp · correo · visita · reunion · otro */
    val tipo: String? = null,
    val cuando: String? = null,
    val nota: String? = null,
)

/** Un seguimiento de hoy o atrasado, con a quién buscar. */
data class SeguimientoPendienteDto(
    val id: Long,
    val tipo: String? = null,
    val cuando: String? = null,
    val nota: String? = null,
    val quien: String? = null,
    val de: String? = null,
    val telefono: String? = null,
    val correo: String? = null,
    val lleva: PersonaVentaDto? = null,
    val mio: Boolean? = null,
)

data class SeguimientosDto(val filas: List<SeguimientoPendienteDto>? = null)

data class ProspectoDto(
    val id: Long,
    val nombre: String? = null,
    val empresa: String? = null,
    val correo: String? = null,
    val telefono: String? = null,
    val origen: String? = null,
    /** NEW · NURTURING · QUALIFIED · LOST · CONVERTED */
    val estado: String? = null,
    val mensaje: String? = null,
    val creado: String? = null,
    val movido: String? = null,
    val tomadoPor: PersonaVentaDto? = null,
    /** Solo en Ventas; Operativo no lo manda. */
    val mio: Boolean? = null,
    val yaEsCliente: List<ClienteReconocidoDto>? = null,
    val seguimiento: SeguimientoDto? = null,
)

data class ProspectosDto(
    val veEquipo: Boolean? = null,
    val puedes: PuedesMandarDto? = null,
    val filas: List<ProspectoDto>? = null,
)

data class OportunidadDto(
    val id: Long,
    val titulo: String? = null,
    val valor: Double? = null,
    val probabilidad: Int? = null,
    val cierre: String? = null,
    val movida: String? = null,
    val quien: String? = null,
    val correo: String? = null,
    val telefono: String? = null,
    val lleva: PersonaVentaDto? = null,
    val mia: Boolean? = null,
    val seguimiento: SeguimientoDto? = null,
)

data class ColumnaEmbudoDto(
    val etapa: String? = null,
    val etiqueta: String? = null,
    val cuantas: Int? = null,
    val total: Double? = null,
    val esperado: Double? = null,
    val oportunidades: List<OportunidadDto>? = null,
)

data class SumaEmbudoDto(val cuantas: Int? = null, val total: Double? = null, val esperado: Double? = null)

data class EmbudoDto(
    val veEquipo: Boolean? = null,
    val abierto: SumaEmbudoDto? = null,
    val columnas: List<ColumnaEmbudoDto>? = null,
    /** Las ganadas del mes en curso. */
    val ganadas: SumaEmbudoDto? = null,
)

data class NuevoProspectoBody(
    val nombre: String,
    val empresa: String,
    val telefono: String,
    val correo: String,
    val origen: String,
    val notas: String,
)

/** `accion`: calificar · perder · reabrir. Perder pide el motivo. */
data class CambiarProspectoBody(val accion: String, val motivo: String? = null)

/** `cierre` en `aaaa-mm-dd` o vacío. */
data class ConvertirProspectoBody(val titulo: String, val valor: Double, val cierre: String)

/** Solo viaja lo que no es null (Moshi omite los null): la API distingue «no lo cambies» de «bórralo». */
data class CambiarOportunidadBody(
    val etapa: String? = null,
    val motivo: String? = null,
    val titulo: String? = null,
    val valor: Double? = null,
    /** `aaaa-mm-dd`; vacío la quita. */
    val cierre: String? = null,
)

/** `cuando` lleva su huso (`2026-12-26T12:00:00-06:00`). Agendar otro reemplaza al pendiente. */
data class NuevoSeguimientoBody(
    val tipo: String,
    val cuando: String,
    val nota: String,
    val prospectoId: Long? = null,
    val oportunidadId: Long? = null,
)

data class SeguimientoHechoBody(val resultado: String, val siguiente: NuevoSeguimientoBody? = null)

data class MandarProspectoBody(val destino: String, val clienteId: Long, val titulo: String)

data class ProspectoMandadoDto(val destino: String? = null, val id: Long? = null, val folio: String? = null, val ruta: String? = null)

data class IdVentaDto(val id: Long? = null)

interface VentasApi {
    @GET("crm/resumen")
    suspend fun resumen(): ResumenVentasDto

    @GET("crm/prospectos")
    suspend fun prospectos(
        @Query("vista") vista: String,
        @Query("estado") estado: String,
        @Query("buscar") buscar: String?,
    ): ProspectosDto

    @POST("crm/prospectos")
    suspend fun crearProspecto(@Body body: NuevoProspectoBody): IdVentaDto

    @POST("crm/prospectos/{id}/tomar")
    suspend fun tomar(@Path("id") id: Long): IdVentaDto

    @PATCH("crm/prospectos/{id}")
    suspend fun cambiarProspecto(@Path("id") id: Long, @Body body: CambiarProspectoBody): IdVentaDto

    @POST("crm/prospectos/{id}/oportunidad")
    suspend fun convertir(@Path("id") id: Long, @Body body: ConvertirProspectoBody): IdVentaDto

    @POST("crm/prospectos/{id}/mandar")
    suspend fun mandar(@Path("id") id: Long, @Body body: MandarProspectoBody): ProspectoMandadoDto

    @GET("crm/seguimientos")
    suspend fun seguimientos(@Query("vista") vista: String): SeguimientosDto

    @POST("crm/seguimientos")
    suspend fun agendar(@Body body: NuevoSeguimientoBody): IdVentaDto

    @POST("crm/seguimientos/{id}/hecho")
    suspend fun seguimientoHecho(@Path("id") id: Long, @Body body: SeguimientoHechoBody): IdVentaDto

    @GET("crm/embudo")
    suspend fun embudo(@Query("vista") vista: String): EmbudoDto

    @PATCH("crm/oportunidades/{id}")
    suspend fun cambiarOportunidad(@Path("id") id: Long, @Body body: CambiarOportunidadBody): IdVentaDto
}
