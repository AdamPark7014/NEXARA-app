package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.ui.console.screens.fmtHoraCorta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa

/**
 * Reglas del mapa del equipo a pantalla completa (Adam, 24-12-2026: «que embebido en la aplicación te muestre la ubicación de todos y su
 * trayectoria si la picas»). Mismo contrato que iOS (`MapaEquipoRules` en `AsistenciasMapaEquipo.swift`): sin pantalla ni Google Maps.
 */
object MapaEquipoRules {
    /** Cada cuánto se vuelven a pedir las posiciones con el mapa abierto. */
    const val REFRESCO_MS = 30_000L

    /** Renglones de la línea de tiempo: el inicio, el último y los intermedios repartidos. */
    const val MAX_PARADAS = 12

    const val PISTA = "Toca a alguien para ver su recorrido de hoy."
    const val NADIE = "Nadie comparte su ubicación ahora"
    const val NADIE_DETALLE = "Aquí sale cada persona al registrar su entrada con la ubicación encendida."
    const val SIN_PUNTOS = "Todavía no hay puntos de su recorrido de hoy."

    data class Parada(val id: Int, val hora: String, val titulo: String, val punto: NxPuntoMapa)

    /** La línea de tiempo: primer punto «Inicio», último «Último punto», y entre ellos un renglón por punto. */
    fun paradas(puntos: List<GpsLocationDto>): List<Parada> {
        val validos = puntos.mapNotNull { p -> InicioMapaRules.punto(p.latitud, p.longitud)?.let { p to it } }
        return validos.mapIndexed { i, (fila, punto) ->
            val titulo = when (i) {
                0 -> "Inicio"
                validos.lastIndex -> "Último punto"
                else -> "Punto ${i + 1}"
            }
            Parada(i, fmtHoraCorta(fila.ultimaActualizacion), titulo, punto)
        }
    }

    fun visibles(paradas: List<Parada>): List<Parada> {
        if (paradas.size <= MAX_PARADAS) return paradas
        val paso = (paradas.size - 1).toDouble() / (MAX_PARADAS - 1)
        return (0 until MAX_PARADAS).map { paradas[Math.round(it * paso).toInt()] }
    }

    fun puntosTexto(cantidad: Int): String = if (cantidad == 1) "1 punto" else "$cantidad puntos"

    /** «Última señal 14:32 · 18 puntos hoy»; sin hora o sin puntos, solo lo que se sabe. */
    fun detalle(actualizado: String?, puntos: Int?): String = listOfNotNull(
        actualizado?.takeIf { it.isNotBlank() }?.let { "Última señal ${fmtHoraCorta(it)}" },
        puntos?.takeIf { it > 0 }?.let { "${puntosTexto(it)} hoy" },
    ).joinToString(" · ").ifEmpty { "Sin señal reciente" }
}
