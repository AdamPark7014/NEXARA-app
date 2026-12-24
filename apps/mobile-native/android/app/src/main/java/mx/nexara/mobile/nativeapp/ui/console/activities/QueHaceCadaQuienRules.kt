package mx.nexara.mobile.nativeapp.ui.console.activities

import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.FilaEnCursoDto

/** «Qué hace cada quien» (web `/erp/actividades/ahora`, iOS `QueHaceCadaQuienRules`): quién la ve y cómo se lee cada fila. */
internal object QueHaceCadaQuienRules {
    /** Web `veQueHaceCadaQuien`: los mismos puestos a los que la API les contesta; a los demás, 403. */
    private val ROLES = setOf("super_admin", "ceo", "dir_operaciones", "dir_admin", "rh")

    fun ve(roleKey: String?, isSuperAdmin: Boolean): Boolean =
        isSuperAdmin || roleKey.orEmpty().trim().lowercase() in ROLES

    enum class Vista(val etiqueta: String) {
        TODAS("Todas"),
        CAMPO("De campo"),
        ADMINISTRATIVA("Administrativas"),
    }

    fun filtrar(filas: List<FilaEnCursoDto>, vista: Vista): List<FilaEnCursoDto> = when (vista) {
        Vista.TODAS -> filas
        Vista.CAMPO -> filas.filter { it.clase == "campo" }
        Vista.ADMINISTRATIVA -> filas.filter { it.clase == "administrativa" }
    }

    /** 95 → «1 h 35 min»; 40 → «40 min» (web `duracion`). */
    fun duracion(minutos: Double?): String {
        val m = (minutos ?: 0.0).roundToInt().coerceAtLeast(0)
        val h = m / 60
        return when {
            h == 0 -> "$m min"
            m % 60 == 0 -> "$h h"
            else -> "$h h ${m % 60} min"
        }
    }

    fun meta(f: FilaEnCursoDto): String = listOfNotNull(
        when (f.vertiente) {
            "PROYECTO" -> "Proyecto"
            "SERVICIO" -> "Servicio"
            else -> "Operativo"
        },
        if (f.clase == "campo") "De campo" else "Administrativa",
        f.estimadoMin?.takeIf { it > 0 }?.let { "estimado ${duracion(it)}" },
    ).joinToString(" · ")

    fun vacio(vista: Vista): String =
        if (vista == Vista.TODAS) "Nadie tiene una actividad corriendo" else "Nadie en este tipo de actividad"
}
