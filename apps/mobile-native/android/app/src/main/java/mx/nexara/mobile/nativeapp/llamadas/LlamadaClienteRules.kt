package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.InvitacionPortalDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteDto

/** Qué ve el cliente: el asistente que contesta, «le estamos comunicando», la plática o cómo terminó. */
enum class FaseCliente { ASISTENTE, COMUNICANDO, HABLANDO, FIN }

/** La llamada vista desde el portal del cliente: mismos textos que la web (`LlamadaCliente.tsx`, `InvitacionesPortal.tsx`). */
object LlamadaClienteRules {
    const val MAX_HABLA_MS = 20_000L
    const val TEXTO_MAX = 600

    /** Los botones de área, por si no quiere explicarlo. */
    val AREAS = listOf("SOPORTE" to "Falla de un equipo", "COMERCIAL" to "Cotización o compra", "DIRECCION" to "Hablar con la gerencia")

    fun fase(l: LlamadaClienteDto?): FaseCliente = when (l?.estado) {
        "TERMINADA", "PERDIDA" -> FaseCliente.FIN
        "SONANDO" -> if (l.pase == null) FaseCliente.ASISTENTE else FaseCliente.COMUNICANDO
        "EN_CURSO" -> if (l.pase == null) FaseCliente.ASISTENTE else FaseCliente.HABLANDO
        else -> FaseCliente.ASISTENTE
    }

    /** Todavía hay algo que colgar en el servidor. */
    fun sigue(l: LlamadaClienteDto?): Boolean = l?.estado in setOf("RECEPCION", "SONANDO", "EN_CURSO")

    fun texto(l: LlamadaClienteDto?, dice: String): String = when (l?.estado) {
        "PERDIDA" -> "Ahora nadie pudo contestar. Ya avisamos al área y le devolvemos la llamada en cuanto se libere alguien."
        "TERMINADA" -> "La llamada terminó."
        else -> dice.ifBlank { "Conectando…" }
    }

    fun comunicando(area: String?): String = "Le estamos comunicando con ${area?.takeIf { it.isNotBlank() } ?: "el área"}…"

    fun nombre(l: LlamadaClienteDto?): String {
        val quien = l?.takeIf { it.estado == "EN_CURSO" }?.atiende?.firstOrNull()
        val nombre = quien?.nombre?.takeIf { it.isNotBlank() } ?: return "Asistente NEXARA"
        return listOfNotNull(nombre, quien.puesto?.takeIf { it.isNotBlank() }).joinToString(" · ")
    }

    // ── Invitaciones ──

    fun vigentes(lista: List<InvitacionPortalDto>?): List<InvitacionPortalDto> =
        lista.orEmpty().filter { it.termino != true && !it.codigo.isNullOrBlank() }

    /** Con una que aún no empieza se revisa cada 15 s para que se abra sola; si no, cada minuto. */
    fun cadaMs(lista: List<InvitacionPortalDto>): Long = if (lista.any { it.empezo != true }) 15_000L else 60_000L

    fun detalle(i: InvitacionPortalDto): String = when {
        i.empezo == true -> "Ya empezó · te están esperando"
        i.hora.isNullOrBlank() -> "Videollamada con NEXARA · hoy"
        else -> "Videollamada con NEXARA · hoy a las ${i.hora.replace(Regex("^0(\\d)"), "$1")}"
    }

    fun boton(i: InvitacionPortalDto, entrando: Boolean): String = when {
        entrando -> "Entrando…"
        i.empezo == true -> "Entrar a la videollamada"
        else -> "Se abre al empezar"
    }
}
