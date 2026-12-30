package mx.nexara.mobile.nativeapp.data.viaticos

import android.content.Context
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.AuthRepository
import retrofit2.http.GET
import retrofit2.http.Query

/**
 * Reporte de viáticos (Adam, 18-12-2026): solicitado contra aprobado, comprobado y lo que falta comprobar o devolver,
 * por mes o por fechas y por persona. Las cuentas las hace la API (`GET gestion-viaticos/reporte`); la app las pinta.
 */
data class TotalesReporteDto(
    val viaticos: Int = 0,
    val solicitado: Double = 0.0,
    val aprobado: Double = 0.0,
    val noAprobado: Double = 0.0,
    val enTramite: Double = 0.0,
    val comprobado: Double = 0.0,
    val enRevision: Double = 0.0,
    val porComprobar: Double = 0.0,
    val excedente: Double = 0.0,
    val porcentaje: Int = 0,
    /** Solo en las filas por persona. */
    val usuarioId: Long? = null,
    val nombre: String? = null,
    /** Solo en las filas por mes (AAAA-MM). */
    val mes: String? = null,
)

data class ReporteViaticosDto(
    val desde: String = "",
    val hasta: String = "",
    val totales: TotalesReporteDto = TotalesReporteDto(),
    val personas: List<TotalesReporteDto> = emptyList(),
    val meses: List<TotalesReporteDto> = emptyList(),
)

interface ReporteViaticosApi {
    @GET("gestion-viaticos/reporte")
    suspend fun reporte(
        @Query("mes") mes: String?,
        @Query("desde") desde: String?,
        @Query("hasta") hasta: String?,
        @Query("usuarioId") usuarioId: Long?,
    ): ReporteViaticosDto
}

class ReporteViaticosRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ReporteViaticosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ReporteViaticosApi::class.java)

    suspend fun reporte(periodo: ReporteViaticosRules.Periodo, usuarioId: Long?): ReporteViaticosDto = when (periodo) {
        is ReporteViaticosRules.Periodo.Mes -> api.reporte(periodo.mes, null, null, usuarioId)
        is ReporteViaticosRules.Periodo.Fechas -> api.reporte(null, periodo.desde, periodo.hasta, usuarioId)
    }
}

object ReporteViaticosRules {
    /** Lo que se dice de quien ya no debe comprobar nada. «Al día» solo si hubo dinero y quedó cerrado: en trámite todavía no es nada. */
    fun sinFaltante(t: TotalesReporteDto): String = when {
        t.enRevision > 0 -> "En revisión"
        t.enTramite > 0 -> "En trámite"
        t.aprobado <= 0 -> "Sin aprobar"
        else -> AL_DIA
    }

    const val AL_DIA = "Al día"

    sealed interface Periodo {
        data class Mes(val mes: String) : Periodo
        data class Fechas(val desde: String, val hasta: String) : Periodo
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** «dic 2026». */
    fun nombreMes(mes: String): String {
        val partes = mes.split("-")
        val m = partes.getOrNull(1)?.toIntOrNull() ?: return mes
        return "${MESES.getOrElse(m - 1) { partes[1] }} ${partes[0]}"
    }

    /** Mes de al lado: -1 el anterior, +1 el siguiente. */
    fun moverMes(mes: String, delta: Int): String {
        val (y, m) = mes.split("-").map { it.toInt() }
        val total = y * 12 + (m - 1) + delta
        return "${total / 12}-${(total % 12 + 1).toString().padStart(2, '0')}"
    }

    fun viaticos(n: Int) = if (n == 1) "1 viático" else "$n viáticos"
}
