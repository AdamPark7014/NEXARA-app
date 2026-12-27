package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET

/**
 * `GET me/perfil` (punto 6.6 de la reestructura): el perfil único de instaladores y soporte en una sola respuesta.
 * Cada parte la calcula su módulo en la API; si una no se pudo leer llega en `sinLeer` y la app lo dice.
 */
data class PerfilUnicoDto(
    val campo: Boolean? = null,
    val actividades: PerfilActividadesDto? = null,
    val viaticos: PerfilViaticosDto? = null,
    val vehiculo: PerfilVehiculoDto? = null,
    val herramienta: PerfilHerramientaDto? = null,
    val kit: PerfilKitDto? = null,
    val rendimiento: PerfilRendimientoDto? = null,
    val sinLeer: List<String>? = null,
)

data class PerfilActividadDto(val id: Long? = null, val titulo: String? = null, val lugar: String? = null, val vencida: Boolean? = null)

data class PerfilActividadesDto(
    val abiertas: Int? = null,
    val vencidas: Int? = null,
    val enCurso: PerfilActividadDto? = null,
    val proximas: List<PerfilActividadDto>? = null,
    /** Entregadas que esperan a su jefe; no cuentan como abiertas. */
    val enRevision: Int? = null,
)

data class PerfilViaticosDto(val porComprobar: Double? = null, val porComprobarCuantos: Int? = null, val enTramite: Int? = null, val enTramiteMonto: Double? = null)

/** `estado`: EN_USO, POR_RECOGER o ASIGNADO. */
data class PerfilVehiculoDto(
    val nombre: String? = null,
    val placas: String? = null,
    val estado: String? = null,
    val hasta: String? = null,
    /** Lo pidió y todavía nadie lo aprueba. */
    val porAutorizar: Boolean? = null,
)

data class PerfilPiezaDto(val id: Long? = null, val nombre: String? = null, val devolverEl: String? = null, val vencida: Boolean? = null)

data class PerfilHerramientaDto(val enMiPoder: Int? = null, val vencidas: Int? = null, val piezas: List<PerfilPiezaDto>? = null)

data class PerfilKitDto(
    val piezas: Int? = null,
    val nombres: List<String>? = null,
    val proximaInspeccion: String? = null,
    val inspeccionVencida: Boolean? = null,
)

/** `nivel`: ALTO, EN_TIEMPO o BAJO. */
data class PerfilRendimientoDto(val nivel: String? = null, val medidas: Int? = null, val noCumplidas: Int? = null)

interface PerfilUnicoApi {
    @GET("me/perfil")
    suspend fun miPerfil(): PerfilUnicoDto
}
