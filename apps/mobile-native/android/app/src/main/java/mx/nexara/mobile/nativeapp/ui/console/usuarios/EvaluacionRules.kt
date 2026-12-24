package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.data.api.EvaluacionBody
import mx.nexara.mobile.nativeapp.data.api.EvaluacionDto

/** Evaluaciones de desempeño, con los nombres y pasos de `/erp/hr`: Borrador → Enviada → Recibida. Gemela en iOS. */
object EvaluacionRules {
    val PERIODOS = listOf("MONTHLY" to "Mensual", "QUARTERLY" to "Trimestral", "SEMI_ANNUAL" to "Semestral", "ANNUAL" to "Anual")
    val CALIFICACIONES = listOf(5.0, 4.0, 3.0, 2.0, 1.0)

    data class Formulario(
        val periodo: String = "ANNUAL",
        /** `AAAA-MM-DD`. */
        val fecha: String,
        val calificacion: Double? = null,
        val fortalezas: String = "",
        val mejora: String = "",
        val metas: String = "",
        val comentarios: String = "",
    )

    fun desde(e: EvaluacionDto) = Formulario(
        periodo = e.period.orEmpty(),
        fecha = e.reviewDate.orEmpty().take(10),
        calificacion = e.overallRating,
        fortalezas = e.strengths.orEmpty(),
        mejora = e.areasOfImprovement.orEmpty(),
        metas = e.goals.orEmpty(),
        comentarios = e.comments.orEmpty(),
    )

    /** `null` = se puede guardar. */
    fun falta(persona: Long?, f: Formulario): String? = when {
        persona == null -> "Elige a la persona"
        f.fecha.isBlank() -> "Elige la fecha"
        f.calificacion == null -> "Elige la calificación"
        else -> null
    }

    /** Lo borrado viaja vacío, no nulo: nulo dejaría el texto anterior. */
    fun cuerpo(persona: Long?, f: Formulario) = EvaluacionBody(
        userId = persona,
        period = f.periodo,
        reviewDate = "${f.fecha}T00:00:00.000Z",
        overallRating = f.calificacion,
        strengths = f.fortalezas.trim(),
        areasOfImprovement = f.mejora.trim(),
        goals = f.metas.trim(),
        comments = f.comentarios.trim(),
    )

    /** «4 de 5»; la web acepta decimales. */
    fun calificacion(valor: Double?): String? = valor?.let { (if (it % 1.0 == 0.0) "${it.toInt()}" else "$it") + " de 5" }

    fun estado(clave: String?): String = when (clave) {
        "DRAFT" -> "Borrador"
        "SUBMITTED" -> "Enviada"
        "ACKNOWLEDGED" -> "Recibida"
        else -> "Sin estado"
    }
}
