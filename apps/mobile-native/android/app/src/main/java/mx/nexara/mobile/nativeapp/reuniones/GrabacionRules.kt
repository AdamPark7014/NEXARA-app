package mx.nexara.mobile.nativeapp.reuniones

import kotlin.math.sqrt

/**
 * Las reglas de la grabación que no necesitan Android (se prueban en la JVM: `GrabacionRulesTest`). Mismos topes
 * que la web (`useMotorGrabacion.ts`): máximo 3 horas, aviso 10 minutos antes, silencio a los 5 segundos.
 */
object GrabacionRules {
    /** Tope de una grabación: el servidor no recibe partes que empiecen después de las 3 horas. */
    const val MAX_MS = 3L * 60 * 60 * 1000

    /** Se avisa cuando faltan 10 minutos. */
    const val AVISO_ANTES_MS = 10L * 60 * 1000

    /** Cinco segundos seguidos con el micrófono en cero = no se está oyendo nada. */
    const val SILENCIO_MS = 5_000L

    fun sinSonido(msSeguidosEnCero: Long): Boolean = msSeguidosEnCero >= SILENCIO_MS

    /** Para el medidor: la raíz de la amplitud (0…32767) se ve mejor con voz baja. */
    fun nivelDe(amplitud: Int): Float = sqrt((amplitud / 32767f).coerceIn(0f, 1f))

    /** Se acabó el tiempo: se termina y se concluye solo (5 s antes del tope, para dejar subir la última parte). */
    fun llegoAlTope(transcurridoMs: Long): Boolean = transcurridoMs >= MAX_MS - 5_000L

    /** «Faltan 8 min para el tope». */
    fun aviso(transcurridoMs: Long): String? {
        val falta = MAX_MS - transcurridoMs
        if (falta > AVISO_ANTES_MS) return null
        val min = ((falta + 59_999L) / 60_000L).coerceAtLeast(0L)
        return if (min <= 0) "Se acaba el tiempo: la junta se concluye en unos segundos."
        else "Faltan ${if (min == 1L) "1 min" else "$min min"} para el tope de 3 horas; después se concluye sola."
    }

    /**
     * Cada cuánto preguntar al servidor mientras se mira la pantalla de la reunión (como la web: 6 s grabando, 4 s
     * mientras escribe la minuta); `null` = no hace falta preguntar.
     */
    fun intervaloDeConsultaMs(grabandoAqui: Boolean, concluyendo: Boolean): Long? = when {
        concluyendo -> 4_000L
        grabandoAqui -> 6_000L
        else -> null
    }

    /** Qué hacer con lo que el servidor dice de la grabación de esta reunión. */
    enum class Situacion {
        /** Nunca se ha grabado. */
        SIN_GRABACION,

        /** Quedó grabando (la app se cerró o se salió antes de terminar): se puede seguir o concluir con lo que hay. */
        RETOMAR,

        /** Todo subido; el servidor escribe la minuta. */
        ESCRIBIENDO,
        LISTA,
        ERROR,

        /** El servidor no tiene la grabación activada (no hay transcriptor o IA configurada). */
        NO_DISPONIBLE,
    }

    fun situacion(disponible: Boolean?, existe: Boolean?, estado: String?): Situacion = when {
        disponible == false -> Situacion.NO_DISPONIBLE
        existe != true -> Situacion.SIN_GRABACION
        estado == "GRABANDO" -> Situacion.RETOMAR
        estado == "CONCLUYENDO" -> Situacion.ESCRIBIENDO
        estado == "LISTA" -> Situacion.LISTA
        estado == "ERROR" -> Situacion.ERROR
        else -> Situacion.SIN_GRABACION
    }
}
