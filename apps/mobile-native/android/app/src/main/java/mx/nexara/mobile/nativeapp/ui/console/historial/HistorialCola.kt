package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest
import mx.nexara.mobile.nativeapp.data.offline.DuenoDeCola
import mx.nexara.mobile.nativeapp.data.offline.QueuedMutation
import java.time.Instant

/** Una nota que se escribió sin señal y espera, guardada en el teléfono, a que vuelva la conexión. */
data class NotaPendiente(
    /** El id de la mutación en la cola sin conexión de la app. */
    val id: String,
    val texto: String,
    /** Cuándo se escribió (reloj del teléfono). */
    val creadaMs: Long,
    val intentos: Int = 0,
    /** Por qué falló el último reintento, tal como lo anota la cola («HTTP 401»); `null` si aún no se intentó. */
    val ultimoError: String? = null,
)

/**
 * Las notas del Historial que esperan en la **cola sin conexión que ya tiene la app**
 * (`OfflineMutationQueue`): no hay una segunda cola. Aquí solo se leen de ella y se dicen con
 * palabras; quien las manda al volver la señal es `OfflineSyncCoordinator`.
 *
 * Todo es puro (sin Android) para probarlo en la JVM.
 */
object HistorialCola {

    private val ruta = Regex("""/expediente/([^/?#]+)/(\d+)/notas/?$""")

    private val notaAdapter by lazy {
        Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(NotaExpedienteRequest::class.java)
    }

    /** ¿Esta mutación de la cola es una nota de **este** registro? (`POST …/expediente/:tipo/:id/notas`). */
    fun esNotaDe(m: QueuedMutation, tipo: String, registroId: Long): Boolean {
        if (!m.method.equals("POST", ignoreCase = true)) return false
        val encontrada = ruta.find(m.url.substringBefore('?').substringBefore('#')) ?: return false
        return encontrada.groupValues[1] == tipo && encontrada.groupValues[2].toLongOrNull() == registroId
    }

    /** El texto de la nota que va en el cuerpo de la mutación; `null` si el cuerpo no se puede leer. */
    fun textoDe(cuerpo: String?): String? {
        if (cuerpo.isNullOrBlank()) return null
        return runCatching { notaAdapter.fromJson(cuerpo) }.getOrNull()
            ?.nota?.trim()?.takeIf { it.isNotEmpty() }
    }

    /**
     * Las notas de este registro que siguen en la cola, de la más vieja a la más nueva.
     *
     * @param duenoClave quién tiene la sesión ([DuenoDeCola.clave]). La cola es una por teléfono:
     *   la nota que escribió otra persona no se enseña ni se pinta como propia. La cola ya filtra
     *   por sesión; esto lo asegura aquí, donde se escribe el nombre de quien comentó.
     */
    fun pendientes(
        cola: List<QueuedMutation>,
        tipo: String,
        registroId: Long,
        duenoClave: String? = null,
    ): List<NotaPendiente> =
        cola.asSequence()
            .filter { DuenoDeCola.esDe(it, duenoClave) }
            .filter { esNotaDe(it, tipo, registroId) }
            .mapNotNull { m ->
                textoDe(m.body)?.let { NotaPendiente(m.id, it, m.createdAt, m.attempts, m.lastError) }
            }
            .sortedBy { it.creadaMs }
            .toList()

    /**
     * Quita las que ya aparecen en el historial. Entre que el servidor guarda la nota y la cola
     * la borra de sí misma hay un instante en que está en los dos lados: sin esto se vería doble.
     * Sin saber quién soy, no se puede asegurar y se dejan todas.
     */
    fun sinLasYaVistas(
        notas: List<NotaPendiente>,
        entradas: List<EntradaHistorial>,
        miId: Long?,
    ): List<NotaPendiente> =
        if (miId == null) {
            notas
        } else {
            notas.filterNot { HistorialRules.yaEnviada(entradas, it.texto, miId, Instant.ofEpochMilli(it.creadaMs)) }
        }

    // ── Textos ──────────────────────────────────────────────────────────────

    const val ENCABEZADO = "Por enviar"
    const val FRASE = "comentó"

    /** Con el nombre propio se dice «Marco comentó»; sin él, «Tú comentaste». */
    const val FRASE_PROPIA = "comentaste"
    const val CONFIRMANDO = "Confirmando que llegó…"

    /**
     * Sin conexión y sin haberse intentado: al volver la señal la cola la manda sola, pero solo con la
     * app abierta (la cola corre dentro de la app; con la app cerrada espera a que se abra).
     */
    const val GUARDADA = "Guardado en el teléfono. Se enviará al volver la señal, con la app abierta."

    /**
     * Con señal y sin haberse intentado (por ejemplo, la señal se cortó a media petición): nada la
     * manda sola hasta que cambie la conexión o se abra la app. Lo que sí hace es el botón.
     */
    const val GUARDADA_CON_SENAL = "Guardado en el teléfono. Toca «Enviar ahora» para mandarla."

    /** Sin conexión y con un intento ya fallido: la cola espera un rato entre intentos; el botón no. */
    const val GUARDADA_YA_INTENTADA = "Guardado en el teléfono. Al volver la señal, toca «Enviar ahora»."

    /** Debajo del campo de nota cuando no hay conexión: lo que va a pasar con lo que se escriba. */
    const val SIN_SENAL =
        "Sin conexión. Tu nota se guarda en el teléfono y se envía al volver la señal, con la app abierta."

    const val TITULO_PERDIDA = "No se pudo enviar una nota"
    const val MENSAJE_PERDIDA =
        "Puede que el registro ya no exista o que ya no tengas permiso para escribir aquí. Tu texto sigue aquí."

    /** Lo que se dice cuando hay señal y la nota no salió: la cola no reintenta sola por tiempo, solo este botón. */
    const val REINTENTAR = "No se pudo enviar. Toca «Enviar ahora» para intentarlo de nuevo."

    /**
     * Lo que se dice debajo de una nota que espera. Solo promete lo que la cola de verdad hace:
     * reenviar al volver la conexión (con la app abierta), al abrir la app, con el botón del aviso
     * global o con «Enviar ahora». **Nunca** reintenta por tiempo.
     *
     * - Sin señal y sin intentos: «se enviará al volver la señal».
     * - Sin señal y con un intento fallido: la cola espera entre intentos y puede saltarse la nota
     *   al volver la señal; se dice que toque el botón.
     * - Con señal: nada la manda sola. Se dice la causa en palabras (sin «HTTP 401») y qué tocar.
     */
    fun aviso(n: NotaPendiente, enLinea: Boolean = true): String {
        val error = n.ultimoError?.trim().orEmpty()
        val yaIntentada = error.isNotEmpty() || n.intentos > 0
        if (!enLinea) return if (yaIntentada) GUARDADA_YA_INTENTADA else GUARDADA
        return when {
            error == "HTTP 401" -> "Tu sesión venció. Inicia sesión de nuevo y toca «Enviar ahora»."
            error == "HTTP 429" -> "Mandaste muchas notas seguidas. Espera un minuto y toca «Enviar ahora»."
            error.startsWith("HTTP 5") -> "El servidor no respondió. Toca «Enviar ahora» para intentarlo de nuevo."
            // Un corte de red con su mensaje, u otro error: ya se intentó y no salió.
            yaIntentada -> REINTENTAR
            else -> GUARDADA_CON_SENAL
        }
    }

    /** Cómo se llama a quien escribió, en su propia nota por enviar. */
    fun quien(nombre: String?): String = nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Tú"

    /** La nota por enviar como una fila más del historial (la hora es la del teléfono, en México). */
    fun vista(n: NotaPendiente, nombre: String?, confirmando: Boolean, enLinea: Boolean = true): VistaEntrada {
        val limpio = nombre?.trim()?.takeIf { it.isNotEmpty() }
        return VistaEntrada(
            id = n.id.hashCode().toLong(),
            quien = quien(nombre),
            frase = if (limpio != null) FRASE else FRASE_PROPIA,
            iniciales = limpio?.let { HistorialRules.iniciales(it) } ?: "TÚ",
            automatico = false,
            hora = HistorialRules.hora(Instant.ofEpochMilli(n.creadaMs)),
            campos = emptyList(),
            comentario = n.texto,
            textoSuelto = null,
            origen = if (confirmando) CONFIRMANDO else aviso(n, enLinea),
            porEnviar = true,
        )
    }
}
