package mx.nexara.mobile.nativeapp.data.offline

import kotlin.math.min
import kotlin.math.pow

/** Qué se hace con lo encolado después de reenviarlo (iOS `OfflineReplayVeredicto`). */
enum class Veredicto {
    /** El servidor lo recibió: sale de la cola. */
    ENVIADA,

    /** El servidor lo negó. No se borra: se queda con el motivo para que la persona decida. */
    RECHAZADA,

    /** Falló por algo pasajero: espera otro turno. Nunca se da por perdido por cansancio. */
    REINTENTAR,

    /** La sesión ya no existe: se deja de reenviar y no se toca nada. */
    DETENER,
}

/** Cómo salió la renovación de sesión que se intentó al recibir un 401. */
enum class Renovacion { NO_HIZO_FALTA, RENOVADA, FALLIDA, REVOCADA }

/**
 * Las reglas de la cola sin conexión, sin Android ni red (gemelo de `ReglasDeCola.swift`).
 *
 * Lo que alguien hizo sin señal no se borra solo: antes, un rechazo del servidor o el octavo intento fallido lo sacaban de la
 * cola con todo y fotos, y nadie se enteraba.
 */
object ReglasDeCola {
    /** Cada cuánto se vuelve a intentar mientras quede algo por enviar y haya señal. */
    const val REVISAR_CADA_MS = 30_000L

    fun veredicto(estado: Int, renovacion: Renovacion, definitivos: Set<Int>): Veredicto = when {
        estado in 200..299 -> Veredicto.ENVIADA
        estado == 401 -> when (renovacion) {
            Renovacion.REVOCADA -> Veredicto.DETENER
            Renovacion.RENOVADA -> Veredicto.RECHAZADA
            Renovacion.FALLIDA, Renovacion.NO_HIZO_FALTA -> Veredicto.REINTENTAR
        }
        estado in definitivos -> Veredicto.RECHAZADA
        else -> Veredicto.REINTENTAR
    }

    /** 2 s, 4 s, 8 s… hasta 5 minutos entre un intento y otro. */
    fun esperaMs(intentos: Int): Long =
        if (intentos <= 0) 0L else min(300_000L, (2.0.pow(intentos.coerceAtMost(9)) * 1000).toLong())

    fun leToca(m: QueuedMutation, ahora: Long): Boolean {
        val ultimo = m.lastAttemptAt ?: return true
        return ahora - ultimo >= esperaMs(m.attempts)
    }

    /**
     * De qué trata un envío, para no adelantar uno a otro: las fotos de una actividad no salen antes que su foto de entrada, ni
     * la salida de la jornada antes que la entrada. Es la ruta hasta el primer número; sin número, el módulo.
     */
    fun asunto(url: String): String {
        val partes = url.substringBefore('?').substringBefore('#').substringAfter("/api/").split('/').filter { it.isNotEmpty() }
        val n = partes.indexOfFirst { p -> p.all { it.isDigit() } }
        return if (n >= 0) partes.take(n + 1).joinToString("/") else partes.firstOrNull().orEmpty()
    }

    /** Las notas del Historial tienen su propio aviso y devuelven el texto a su campo: esas sí salen de la cola. */
    fun avisaPorSuCuenta(url: String): Boolean = NOTA.containsMatchIn(url.substringBefore('?'))

    /** Por qué no se pudo, con las palabras del servidor si las mandó. */
    fun motivo(estado: Int, cuerpo: String?): String {
        val dicho = cuerpo?.let { MENSAJE.find(it) }?.groupValues?.get(1)
            ?.replace("\\\"", "\"")?.replace("\\n", " ")?.trim()
            ?.takeIf { it.isNotEmpty() && !it.startsWith("Cannot ") && it != "Forbidden" && it != "Not Found" && it != "Bad Request" }
        if (dicho != null) return dicho.take(240)
        return when (estado) {
            401 -> "Tu sesión venció. Entra de nuevo y vuelve a intentarlo."
            403 -> "Ya no tienes permiso para hacer este cambio."
            404, 410 -> "Lo que cambiaste ya no existe."
            409 -> "Alguien lo cambió antes de que saliera."
            else -> "El servidor no aceptó este cambio."
        }
    }

    private val NOTA = Regex("""/expediente/[^/?#]+/\d+/notas/?$""")
    private val MENSAJE = Regex(""""message"\s*:\s*\[?\s*"((?:[^"\\]|\\.)*)"""")
}
