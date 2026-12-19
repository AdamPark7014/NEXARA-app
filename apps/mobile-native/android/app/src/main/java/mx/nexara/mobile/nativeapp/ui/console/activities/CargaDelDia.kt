package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.Instant
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto

/**
 * La carga de hoy de cada persona al sumar equipo (web `cargaDelDia` de `apps/web/lib/linea-del-dia.ts`):
 * «Libre desde 10:40», «2 abiertas · 3 h planeadas · trabajando», «Sin checar hoy», «Ya salió».
 * Ayuda a quien asigna a elegir a quien está libre.
 */
object CargaDelDiaRules {
    enum class Tono { NEUTRO, LIBRE, OCUPADO }
    data class Carga(val texto: String, val tono: Tono)

    private val MX = ZoneId.of("America/Mexico_City")
    private fun ms(iso: String?): Long? = iso?.takeIf { it.isNotBlank() }?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
    private fun diaMx(ms: Long) = Instant.ofEpochMilli(ms).atZone(MX).toLocalDate()
    private fun hhmmMx(ms: Long): String {
        val t = Instant.ofEpochMilli(ms).atZone(MX)
        return "%02d:%02d".format(t.hour, t.minute)
    }
    private fun duracion(minutos: Double): String {
        val h = (minutos / 60).toInt()
        val m = Math.round(minutos % 60).toInt()
        return if (h <= 0) "$m min" else if (m > 0) "$h h $m" else "$h h"
    }

    /** null con la API vieja (no manda la jornada de hoy): no se inventa. */
    fun carga(u: TeamBoardUserDto, ahora: Long): Carga? {
        if (!u.jornadaHoyConocida) return null
        if (!u.salidaHoyAt.isNullOrBlank()) return Carga("Ya salió", Tono.NEUTRO)
        val hoy = diaMx(ahora)
        val entrada = ms(u.entradaHoyAt)
        if (entrada == null || diaMx(entrada) != hoy) return Carga("Sin checar hoy", Tono.NEUTRO)
        val abiertas = u.openActivities.orEmpty().filter { a ->
            val inicio = ms(a.fechaInicio)
            inicio == null || !diaMx(inicio).isAfter(hoy)
        }
        if (abiertas.isEmpty() || u.status == "libre") {
            val desde = ms(u.idleSinceAt)
            return Carga(if (desde != null && diaMx(desde) == hoy) "Libre desde ${hhmmMx(desde)}" else "Libre", Tono.LIBRE)
        }
        val minutos = abiertas.sumOf { a -> a.minutosPlan?.takeIf { it > 0 } ?: 0.0 }
        val trabajando = abiertas.any { it.enCurso == true }
        val texto = buildString {
            append("${abiertas.size} ${if (abiertas.size == 1) "abierta" else "abiertas"}")
            if (minutos > 0) append(" · ${duracion(minutos)} planeadas")
            if (trabajando) append(" · trabajando")
        }
        return Carga(texto, Tono.OCUPADO)
    }
}
