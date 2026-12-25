package mx.nexara.mobile.nativeapp.data.offline

import java.time.Instant
import java.time.ZoneId

/**
 * La entrada o salida de hoy que espera señal en el teléfono. Se lee de la cola, no de la memoria: si la app se cerró, al volver a abrirla
 * sigue diciendo «Entrada por enviar» y no ofrece checar otra vez. Gemela de `ChecadaEnCola.swift`.
 */
object ChecadaEnCola {
    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")
    private val RUTA = Regex("""/attendance/?(\?|$)""")
    private val TIPO = Regex(""""type"\s*:\s*"(entrada|salida)"""")
    private val CUANDO = Regex(""""capturedAt"\s*:\s*"([^"]+)"""")

    /** «entrada», «salida» o null. [hoy] = `AAAA-MM-DD` en México: lo de ayer que siga en la cola no apaga el botón de hoy. */
    fun de(cola: List<QueuedMutation>, hoy: String): String? = cola
        .filter { it.rechazo == null && it.method.equals("POST", true) && RUTA.containsMatchIn(it.url) }
        .mapNotNull { m ->
            val tipo = TIPO.find(m.body.orEmpty())?.groupValues?.get(1) ?: return@mapNotNull null
            val cuando = CUANDO.find(m.body.orEmpty())?.groupValues?.get(1)
                ?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return@mapNotNull null
            (tipo to cuando).takeIf { cuando.atZone(MEXICO).toLocalDate().toString() == hoy }
        }
        .maxByOrNull { it.second }?.first

    /** Lo que dice el botón de checar. */
    fun letrero(tipo: String, registrando: Boolean, enCola: Boolean): String = when {
        registrando -> "Registrando…"
        enCola && tipo == "entrada" -> "Entrada por enviar"
        enCola -> "Salida por enviar"
        tipo == "entrada" -> "Registrar entrada"
        else -> "Terminar jornada"
    }
}
