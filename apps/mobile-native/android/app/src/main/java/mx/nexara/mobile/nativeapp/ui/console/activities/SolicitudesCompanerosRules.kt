package mx.nexara.mobile.nativeapp.ui.console.activities

import java.text.Normalizer
import mx.nexara.mobile.nativeapp.data.api.CompaneroDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudCompaneroDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Pedirle una actividad a un compañero, en palabras (web `SolicitudesEquipoView.tsx`). Espejo iOS: `SolicitudesCompanerosRules.swift`. */
object SolicitudesCompanerosRules {
    const val MINIMO = 3

    fun pendiente(s: SolicitudCompaneroDto): Boolean = s.status == "PENDING"

    /** «1 por contestar · 2 enviadas esperando». */
    fun resumen(recibidas: List<SolicitudCompaneroDto>, enviadas: List<SolicitudCompaneroDto>): String {
        val mias = recibidas.count(::pendiente)
        val esperando = enviadas.count(::pendiente)
        return listOfNotNull(
            "$mias por contestar".takeIf { mias > 0 },
            "$esperando ${if (esperando == 1) "enviada" else "enviadas"} esperando".takeIf { esperando > 0 },
        ).joinToString(" · ").ifEmpty { "Todas contestadas" }
    }

    fun estado(s: SolicitudCompaneroDto): String = when (s.status) {
        "ACCEPTED" -> "Aceptada"
        "REJECTED" -> "Rechazada"
        else -> "Pendiente"
    }

    /** Ámbar solo si me toca contestarla. */
    fun tono(s: SolicitudCompaneroDto, recibida: Boolean): NxTone = when (s.status) {
        "ACCEPTED" -> NxTone.Success
        "REJECTED" -> NxTone.Danger
        else -> if (recibida) NxTone.Warning else NxTone.Neutral
    }

    fun faltaPedir(para: CompaneroDto?, titulo: String): String? = when {
        para == null -> "Elige a quién se la pides"
        titulo.trim().length < MINIMO -> "Escribe qué le pides"
        else -> null
    }

    fun faltaRechazar(motivo: String): String? = "Escribe por qué no puedes".takeIf { motivo.trim().length < MINIMO }

    /** Por nombre o puesto, sin importar acentos ni mayúsculas. */
    fun buscar(lista: List<CompaneroDto>, texto: String): List<CompaneroDto> {
        val q = plano(texto)
        return if (q.isEmpty()) lista else lista.filter { plano("${it.nombre.orEmpty()} ${it.puesto.orEmpty()}").contains(q) }
    }

    private fun plano(s: String): String =
        Normalizer.normalize(s.trim().lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")
}
