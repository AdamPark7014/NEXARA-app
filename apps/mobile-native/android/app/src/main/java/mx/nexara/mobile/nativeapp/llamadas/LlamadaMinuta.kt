package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto

/**
 * Las reglas de la minuta y de la sala de espera, iguales que en la web (`LlamadasProvider.tsx`): todos los aparatos
 * calculan lo mismo, así que nunca graban dos a la vez ni se queda una llamada sin quien la grabe.
 */
object LlamadaMinuta {
    /** Graba el primero del equipo que entró y sigue dentro, sea en la web o en el teléfono. */
    fun meTocaGrabar(l: LlamadaDto?, yoId: Long, minuta: Boolean): Boolean {
        if (!minuta || l?.estado != "EN_CURSO") return false
        val primero = l.participantes.orEmpty()
            .filter { it.estado == "DENTRO" && it.userId != null && it.id != null }
            .minByOrNull { it.id ?: Long.MAX_VALUE }
        return primero?.userId == yoId
    }

    /** El número sale del tiempo (uno cada 6 s): si a media llamada sigue grabando otra persona, no se encima. */
    fun numeroDeParte(ahoraMs: Long, contestadaMs: Long): Int =
        ((ahoraMs - contestadaMs).coerceAtLeast(0) / 6_000 + 1).coerceAtMost(9_999).toInt()

    /** Invitados del enlace que esperan a que alguien de dentro los deje pasar. */
    fun esperando(l: LlamadaDto?): List<ParticipanteDto> =
        l?.participantes.orEmpty().filter { it.rol == "INVITADO" && it.estado == "ESPERANDO" && it.id != null }

    /** «de Farmacias Aurora pide entrar con el enlace de invitados»: va después del nombre. */
    fun pideEntrar(p: ParticipanteDto): String =
        listOfNotNull(p.empresa?.takeIf { it.isNotBlank() }?.let { "de $it" }, "pide entrar con el enlace de invitados").joinToString(" ")

    /** Lo que se va acordando, sin repetir y con lo más nuevo arriba. */
    fun notasEnVivo(notas: List<NotasGuardadasDto>?, max: Int = 8): List<String> {
        val salida = LinkedHashSet<String>()
        for (n in notas.orEmpty().asReversed()) {
            val t = n.notas ?: continue
            t.decisiones.orEmpty().forEach { salida += "Decisión: $it" }
            t.acuerdos.orEmpty().forEach { a ->
                if (!a.que.isNullOrBlank()) salida += "Acuerdo: ${a.que}" + (a.responsable?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: "")
            }
            t.temas.orEmpty().forEach { tema -> tema.puntos.orEmpty().take(2).forEach { salida += "${tema.titulo.orEmpty()}: $it" } }
            t.pendientes.orEmpty().forEach { salida += "Pendiente: $it" }
        }
        return salida.take(max)
    }
}
