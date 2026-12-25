package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET

/**
 * Centro de control de Nexara Piloto (`GET control/resumen`, `apps/api/src/common/control`).
 *
 * Solo la plataforma lo puede abrir: la API responde 403 a cualquier otro. Cada bloque llega como
 * `{ ok: true, datos }` o `{ ok: false, error }`; uno caído no tumba a los demás. Todos los campos son
 * opcionales a propósito: una versión vieja de la app contra una API nueva (o al revés) enseña lo que
 * entiende y no se cae.
 */
interface ControlApi {
    @GET("control/resumen")
    suspend fun resumen(): ResumenControlDto
}

data class SeccionDto<T>(
    val ok: Boolean? = null,
    val datos: T? = null,
    val error: String? = null,
)

data class ResumenControlDto(
    val generadoAt: String? = null,
    val hallazgos: SeccionDto<RevisionVigilanteDto>? = null,
    val reglas: SeccionDto<ResumenReglasDto>? = null,
    val escalacion: SeccionDto<ResumenEscalacionDto>? = null,
    val salud: SeccionDto<Map<String, CheckSaludDto>>? = null,
    val funciones: SeccionDto<FuncionesDto>? = null,
    val pendientes: SeccionDto<List<DecisionPendienteDto>>? = null,
)

data class ReglaVigilanteDto(
    val id: String? = null,
    val area: String? = null,
    val debe: String? = null,
    /** Lo que pasa, con su número («9 personas con un rol que no coincide con su puesto»). */
    val pasa: String? = null,
    val importante: Boolean? = null,
    val estado: String? = null,
    val rotos: Int? = null,
    val hayMas: Boolean? = null,
    val abiertos: Int? = null,
    val desde: String? = null,
    /** Hasta diez registros rotos, para abrirlos aquí mismo. */
    val muestra: List<RegistroRotoDto>? = null,
)

data class RegistroRotoDto(val id: Long? = null, val ruta: String? = null)

data class RevisionVigilanteDto(
    val modo: String? = null,
    val revisadoAt: String? = null,
    val reglas: List<ReglaVigilanteDto>? = null,
    val rotas: Int? = null,
    val importantesRotas: Int? = null,
    val sinDato: Int? = null,
)

data class ConteoDto(val evaluadas: Int? = null, val choques: Int? = null, val aplicadas: Int? = null)

data class ReglaNuevaDto(
    val clave: String? = null,
    val descripcion: String? = null,
    val modo: String? = null,
    val dias: Int? = null,
    val desde: String? = null,
    val listoParaDecidir: Boolean? = null,
    val total: ConteoDto? = null,
)

data class ResumenReglasDto(val todasApagadas: Boolean? = null, val reglas: List<ReglaNuevaDto>? = null)

data class CosaAtoradaDto(
    val fuente: String? = null,
    val id: Long? = null,
    val titulo: String? = null,
    val ruta: String? = null,
    val horasHabiles: Double? = null,
    val alertas: List<String>? = null,
)

data class ConfigEscalacionDto(val horasAviso: Double? = null, val horasSuperior: Double? = null)

data class FuenteEscalacionDto(val fuente: String? = null, val avisa: Boolean? = null)

data class ResumenEscalacionDto(
    val modo: String? = null,
    val config: ConfigEscalacionDto? = null,
    val fuentes: List<FuenteEscalacionDto>? = null,
    val atoradas: List<CosaAtoradaDto>? = null,
)

data class CheckSaludDto(val estado: String? = null, val detalle: String? = null)

data class FuncionPilotoDto(
    val clave: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val posicion: String? = null,
    val ilegible: Boolean? = null,
)

data class FuncionesDto(val botonRojo: Boolean? = null, val funciones: List<FuncionPilotoDto>? = null)

data class DecisionPendienteDto(
    val clave: String? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    val nota: String? = null,
    val desde: String? = null,
)
