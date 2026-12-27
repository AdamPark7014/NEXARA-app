package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.Path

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

    /** Mueve una regla o el botón rojo (`reglas.todas.apagadas`) y contesta de dónde a dónde. */
    @PUT("control/ajuste")
    suspend fun ajustar(@Body cuerpo: AjusteControlBody): AjusteControlDto

    // Lo que en la web vive en «Reglas de la empresa»: parámetros, quién firma y llamadas.

    @GET("parametros")
    suspend fun parametros(): List<ParametroEmpresaDto>

    /** Vacío = valor de fábrica. */
    @PUT("parametros/{clave}")
    suspend fun guardarParametro(@Path("clave") clave: String, @Body cuerpo: ValorParametroBody): ParametroGuardadoDto

    @GET("reglas-aprobacion")
    suspend fun firmas(): List<FlujoFirmaDto>

    /** Sin pasos = la cadena de fábrica. */
    @PUT("reglas-aprobacion/{flujo}")
    suspend fun guardarFirma(@Path("flujo") flujo: String, @Body cuerpo: PasosFirmaBody): FlujoFirmaDto

    @GET("llamadas/config")
    suspend fun llamadas(): VistaConfigLlamadasDto

    @PUT("llamadas/config")
    suspend fun guardarLlamadas(@Body config: ConfigLlamadasDto): VistaConfigLlamadasDto
}

data class AjusteControlBody(val clave: String, val posicion: String)
data class AjusteControlDto(val clave: String? = null, val antes: String? = null, val ahora: String? = null)

data class OpcionParametroDto(val valor: String? = null, val etiqueta: String? = null)

/** `porOmision` y `valor` llegan como texto (hora, lista) o como número: se leen con `ReglasControlRules.texto`. */
data class ParametroEmpresaDto(
    val clave: String? = null,
    val etiqueta: String? = null,
    val ayuda: String? = null,
    val grupo: String? = null,
    val tipo: String? = null,
    val opciones: List<OpcionParametroDto>? = null,
    val porOmision: Any? = null,
    val min: Double? = null,
    val max: Double? = null,
    val unidad: String? = null,
    val valor: Any? = null,
    val esPorOmision: Boolean? = null,
    val activo: Boolean? = null,
)

data class ValorParametroBody(val valor: String)
data class ParametroGuardadoDto(val clave: String? = null, val valor: Any? = null, val esPorOmision: Boolean? = null)

data class PasoFirmaDto(val paso: Int? = null, val rolKey: String? = null, val etiqueta: String? = null, val montoDesde: Double? = null)

data class FlujoFirmaDto(
    val flujo: String? = null,
    val etiqueta: String? = null,
    val esPorOmision: Boolean? = null,
    val pasos: List<PasoFirmaDto>? = null,
)

data class PasoFirmaBody(val rolKey: String, val etiqueta: String, val montoDesde: Double? = null)
data class PasosFirmaBody(val pasos: List<PasoFirmaBody>)

data class TandaLlamadasDto(val userIds: List<Long>? = null)

/** Se guarda entera: lo que no se cambia viaja como llegó. */
data class ConfigLlamadasDto(
    val activo: Boolean? = null,
    val iaRecepcion: Boolean? = null,
    val minuta: Boolean? = null,
    val invitadosPorLink: Boolean? = null,
    val timbreSeg: Int? = null,
    val carriles: Map<String, List<TandaLlamadasDto>>? = null,
)

data class PersonaDeLlamadasDto(val id: Long? = null, val nombre: String? = null, val isActive: Boolean? = null)

/** [personas]: quienes ya están en un área, también si se dieron de baja. [equipo]: a quién se puede agregar. */
data class VistaConfigLlamadasDto(
    val config: ConfigLlamadasDto? = null,
    val puedeEditar: Boolean? = null,
    val personas: List<PersonaDeLlamadasDto>? = null,
    val equipo: List<PersonaDeLlamadasDto>? = null,
)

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
    val interruptores: SeccionDto<List<InterruptorDto>>? = null,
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

data class RegistroRotoDto(val id: Long? = null, val ruta: String? = null, /** Solo personas. */ val nombre: String? = null)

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

/** Una regla de la empresa que se prende o se apaga; `fija` siempre está activa. */
data class InterruptorDto(
    val clave: String? = null,
    val tipo: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val alSubir: String? = null,
    val alBajar: String? = null,
    val aviso: String? = null,
    val posicion: String? = null,
    val desde: String? = null,
)

data class FuncionPilotoDto(
    val clave: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val alSubir: String? = null,
    val alBajar: String? = null,
    val aviso: String? = null,
    val desde: String? = null,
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
