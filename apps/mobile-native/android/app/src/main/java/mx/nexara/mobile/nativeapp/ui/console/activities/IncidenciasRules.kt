package mx.nexara.mobile.nativeapp.ui.console.activities

import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.ActivityIncidentDto
import mx.nexara.mobile.nativeapp.data.api.ActivityRecommendationDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Incidencias y recomendaciones de una actividad, en palabras. Los tipos son los de `activity-issues.service.ts` y los
 * nombres, los de la web (`lib/activity-issues-api.ts`). Espejo iOS: `IncidenciasRules.swift`.
 */
object IncidenciasRules {
    data class Marca(val texto: String, val tono: NxTone)

    val TIPOS_INCIDENCIA = listOf(
        "ACCESO_DENEGADO" to "No dieron acceso",
        "FALTA_MATERIAL" to "Faltó material",
        "FALLA_EQUIPO" to "Falló el equipo",
        "CONDICION_INSEGURA" to "Condición insegura",
        "CLIMA" to "Clima",
        "ALCANCE_ADICIONAL" to "Alcance adicional",
        "RETRASO_CLIENTE" to "Retraso del cliente",
        "DANO_INSTALACION" to "Daño en la instalación",
        "OTRO" to "Otro",
    )
    val SEVERIDADES = listOf("BAJA" to "Baja", "MEDIA" to "Media", "ALTA" to "Alta", "CRITICA" to "Crítica")
    val TIPOS_RECOMENDACION = listOf(
        "CORRECTIVO" to "Correctivo",
        "PREVENTIVO" to "Preventivo",
        "MEJORA" to "Mejora",
        "ACTUALIZACION" to "Actualización",
        "CAPACITACION" to "Capacitación",
        "AMPLIACION" to "Ampliación",
    )
    val PRIORIDADES = listOf("BAJA" to "Baja", "MEDIA" to "Media", "ALTA" to "Alta", "URGENTE" to "Urgente")

    /** Un tipo que esta versión no conoce también se lee: «OTRA_COSA» sale como «Otra cosa». */
    fun nombre(opciones: List<Pair<String, String>>, clave: String): String =
        opciones.firstOrNull { it.first == clave }?.second
            ?: clave.replace('_', ' ').lowercase(Locale.ROOT).replaceFirstChar { it.uppercase() }

    fun marca(i: ActivityIncidentDto): Marca = when {
        !i.resueltoAt.isNullOrBlank() -> Marca("Resuelta", NxTone.Success)
        i.severidad == "CRITICA" -> Marca("Crítica", NxTone.Danger)
        i.severidad == "BAJA" -> Marca("Baja", NxTone.Neutral)
        else -> Marca(nombre(SEVERIDADES, i.severidad), NxTone.Warning)
    }

    fun marca(r: ActivityRecommendationDto): Marca = when (r.estado) {
        "ABIERTA" -> Marca("Abierta", NxTone.Info)
        "COTIZADA" -> Marca("Cotizada", NxTone.Warning)
        "ACEPTADA" -> Marca("Aceptada", NxTone.Success)
        "RECHAZADA" -> Marca("Rechazada", NxTone.Danger)
        "DESCARTADA" -> Marca("Descartada", NxTone.Neutral)
        else -> Marca(nombre(emptyList(), r.estado), NxTone.Neutral)
    }

    /** «Reportó David · 1.5 h perdidas · resuelta por Luis». */
    fun pie(i: ActivityIncidentDto): String = listOfNotNull(
        i.reportadoPor?.nombre?.let { "Reportó $it" } ?: "Sin reportante",
        i.horasPerdidas?.takeIf { it > 0 }?.let { "${cantidad(it)} h perdidas" },
        i.resueltoAt?.takeIf { it.isNotBlank() }?.let { "resuelta" + (i.resueltoPor?.nombre?.let { n -> " por $n" }.orEmpty()) },
    ).joinToString(" · ")

    /** «Propuso Luis · prioridad alta · estimado $4,500 · cotización C-12». El costo solo llega a quien ve precios. */
    fun pie(r: ActivityRecommendationDto): String = listOfNotNull(
        r.creadoPor?.nombre?.let { "Propuso $it" } ?: "Sin autor",
        "prioridad ${nombre(PRIORIDADES, r.prioridad).lowercase(Locale.ROOT)}",
        r.costoEstimado?.takeIf { it > 0 }?.let { "estimado ${dinero(it)}" },
        r.cotizacion?.quoteNumber?.let { "cotización $it" },
    ).joinToString(" · ")

    /** Descartada por error se reabre; cotizada, aceptada o rechazada ya la lleva Ventas. */
    fun siguienteEstado(r: ActivityRecommendationDto): String? = when (r.estado) {
        "ABIERTA" -> "DESCARTADA"
        "DESCARTADA" -> "ABIERTA"
        else -> null
    }

    /** Horas o costo escritos a mano: vacío = sin dato; con coma o punto. `falta` avisa si no se entiende. */
    fun numero(texto: String): Double? = texto.trim().replace("$", "").let {
        if (Regex("""\d{1,3}(,\d{3})+(\.\d+)?""").matches(it)) it.replace(",", "") else it.replace(',', '.')
    }.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }

    fun falta(descripcion: String, numero: String, queEs: String): String? = when {
        descripcion.isBlank() -> "Escribe qué pasó".takeIf { queEs == HORAS } ?: "Escribe qué se recomienda"
        numero.isNotBlank() && numero(numero) == null -> "Revisa $queEs: solo números"
        else -> null
    }

    const val HORAS = "las horas perdidas"
    const val COSTO = "el costo estimado"

    private fun cantidad(v: Double): String = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()

    private fun dinero(v: Double): String =
        "$" + if (v % 1.0 == 0.0) String.format(Locale.US, "%,d", v.toLong()) else String.format(Locale.US, "%,.2f", v)
}
