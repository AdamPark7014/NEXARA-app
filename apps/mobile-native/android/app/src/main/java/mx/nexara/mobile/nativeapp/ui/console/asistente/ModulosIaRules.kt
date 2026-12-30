package mx.nexara.mobile.nativeapp.ui.console.asistente

import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Pregunta
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Propuesta

/**
 * Los módulos de «Asignar con IA» (Adam, 24-12-2026: «como la encuesta que hace Claude… modulitos que tienen que
 * llenarse»): una pregunta a la vez, se toca una opción o se escribe otra, y al final se manda todo junto. Las mismas
 * reglas que `apps/web/lib/asistente-ia-modulos.ts`. En las respuestas, `null` = se la saltó y sin entrada = no ha llegado.
 */
object ModulosIaRules {
    const val OPCIONES = "opciones"
    const val NUMERO = "numero"
    const val TEXTO = "texto"
    val CANTIDADES = listOf(1, 2, 4, 8, 16)
    private const val MAX_TEXTO = 2000

    private val titulos = mapOf(
        "que" to "Qué se hace", "quien" to "Quién lo hace", "cliente" to "Cliente", "proyecto" to "Proyecto", "lugar" to "Lugar", "dias" to "Días",
    )

    fun clave(q: Pregunta): String = "${q.clave}|${q.texto}"

    /** Cómo se contesta. Una API anterior no lo dice: con opciones se toca, sin ellas se escribe. */
    fun entradaDe(q: Pregunta): String = when {
        q.entrada == NUMERO -> NUMERO
        q.entrada == TEXTO || q.opciones.isEmpty() -> TEXTO
        else -> OPCIONES
    }

    /** Con una sola opción lo normal es escribir otra cosa: el campo ya sale abierto, sin tocar «Otra respuesta». */
    fun campoAbierto(q: Pregunta): Boolean = entradaDe(q) == OPCIONES && q.opciones.size == 1

    fun tituloDe(q: Pregunta): String = q.titulo ?: titulos[q.clave] ?: "Dato"

    private fun limpia(r: String?): String = r.orEmpty().trim().replace(Regex("""\s+"""), " ")

    fun estaContestada(q: Pregunta, r: Map<String, String?>): Boolean = limpia(r[clave(q)]).isNotEmpty()

    /** Se puede mandar cuando lo obligatorio está contestado y hay algo que decir. */
    fun sePuedeMandar(preguntas: List<Pregunta>, r: Map<String, String?>): Boolean =
        preguntas.all { !it.obligatoria || estaContestada(it, r) } && preguntas.any { estaContestada(it, r) }

    /** «Enviar» solo al final: antes, «Siguiente» lleva a lo que falta. */
    fun esFinal(preguntas: List<Pregunta>, actual: Int, r: Map<String, String?>): Boolean =
        sePuedeMandar(preguntas, r) && preguntas.withIndex().none { (i, q) -> i != actual && clave(q) !in r }

    /** Queda alguna sin ver, o una obligatoria sin contestar. */
    fun quedaPendiente(preguntas: List<Pregunta>, r: Map<String, String?>): Boolean =
        preguntas.any { clave(it) !in r || (it.obligatoria && !estaContestada(it, r)) }

    /** A cuál ir: la siguiente sin contestar ni saltar; si ya no hay, la misma. */
    fun siguiente(preguntas: List<Pregunta>, actual: Int, r: Map<String, String?>): Int =
        ((actual + 1 until preguntas.size) + (0 until actual)).firstOrNull { clave(preguntas[it]) !in r } ?: actual

    /** Lo que se manda: un renglón por respuesta, que se entienda sin ver la pregunta. */
    fun componer(preguntas: List<Pregunta>, r: Map<String, String?>): String = preguntas.mapIndexedNotNull { n, q ->
        val dicho = limpia(r[clave(q)])
        when {
            dicho.isEmpty() -> null
            q.frase != null -> q.frase.replace("{r}", dicho)
            // Si dos preguntas ofrecen lo mismo («Sin traslado»), dice de cuál es.
            dicho in q.opciones -> if (preguntas.count { dicho in it.opciones } > 1) "En la ${n + 1}: $dicho" else dicho
            preguntas.size > 1 -> "${tituloDe(q)}: $dicho"
            else -> dicho
        }
    }.joinToString("\n").take(MAX_TEXTO)

    /** Las opcionales que dejó sin contestar. */
    fun omitidas(preguntas: List<Pregunta>, r: Map<String, String?>): List<String> =
        preguntas.filter { !it.obligatoria && !estaContestada(it, r) }.map(::clave)

    /** Encabezado de las preguntas: lo opcional se dice opcional, porque con eso pendiente ya se puede asignar. */
    fun tituloDeFaltantes(preguntas: List<Pregunta>): String {
        val faltan = preguntas.count { it.obligatoria }
        val opcionales = preguntas.size - faltan
        if (faltan == 0) return if (opcionales == 1) "1 dato opcional" else "$opcionales datos opcionales"
        val base = if (faltan == 1) "Me falta un dato" else "Me faltan $faltan datos"
        return if (opcionales == 0) base else "$base y $opcionales ${if (opcionales == 1) "opcional" else "opcionales"}"
    }

    /** Solo dígitos, sin ceros a la izquierda y hasta 9999. */
    fun cantidadEscrita(texto: String): String = texto.filter { it in '0'..'9' }.trimStart('0').take(4)

    fun conLoEscrito(caja: String, respuestas: String): String = when {
        caja.isBlank() || respuestas in caja -> caja.ifBlank { respuestas }
        else -> "$respuestas\n${caja.trim()}".take(MAX_TEXTO)
    }

    /** «Cambiar cámara · Diego Ramírez»: de qué actividades es la pregunta, si no es de todas. */
    fun deQuien(q: Pregunta, propuestas: List<Propuesta>): String? {
        val suyas = propuestas.filter { q in it.preguntas }
        if (suyas.isEmpty() || suyas.size == propuestas.size) return null
        return suyas.map { p -> listOfNotNull(p.titulo.takeIf { it.isNotBlank() }, p.responsableNombre).joinToString(" · ") }
            .filter { it.isNotEmpty() }.distinct().joinToString(", ").takeIf { it.isNotEmpty() }
    }
}
