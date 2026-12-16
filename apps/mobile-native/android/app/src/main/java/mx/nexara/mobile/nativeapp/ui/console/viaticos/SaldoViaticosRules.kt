package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.SaldoViaticosDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import kotlin.math.roundToLong

/**
 * «Tu saldo de viáticos» (punto 7.3 de la reestructura), igual que `cifrasDeMiSaldo` de la web.
 *
 * Adam, 13-12-2026: «ahí les aparece cuánto tienen para gastar. Si no tienen para gastar, pues van y lo ponen y se les
 * aprueba». La suma la hace la API (`GET viatics/panel/mio` → `saldo`); aquí solo se decide qué dice cada cifra.
 */
object SaldoViaticosRules {
    /** Marca (hay dinero en mano) y ámbar (hay solicitudes esperando), como los tonos `brand` y `warning` de la web. */
    const val MARCA = 0xFF168570L
    const val AMBAR = 0xFFD97706L

    /** Pesos del servidor → centavos enteros, para que el texto cuadre con lo que ve Liz. */
    fun centavos(pesos: Double?): Long = pesos?.takeIf { it.isFinite() }?.let { (it * 100).roundToLong() } ?: 0L

    fun pesos(pesos: Double?): String = "$" + Dinero.formatear(centavos(pesos))

    /** Tres cifras, en el orden en que se mueve el dinero: lo que trae, lo que viene y lo que pidió. */
    fun cifras(s: SaldoViaticosDto): List<NxMetric> {
        val porComprobar = s.porComprobar ?: 0
        val porRecibir = s.porRecibirCuantos ?: 0
        val porAprobar = s.porAprobarCuantos ?: 0
        return listOf(
            NxMetric(
                clave = "paraGastar",
                etiqueta = "Tienes para gastar",
                valor = pesos(s.paraGastar),
                pista = if (porComprobar > 0) {
                    "$porComprobar ${if (porComprobar == 1) "viático" else "viáticos"} por comprobar con ticket"
                } else {
                    "Si necesitas, solicita un viático"
                },
                color = if (centavos(s.paraGastar) > 0) MARCA else null,
            ),
            NxMetric(
                clave = "porRecibir",
                etiqueta = "Por recibir",
                valor = pesos(s.porRecibir),
                pista = if (porRecibir > 0) {
                    "$porRecibir ${if (porRecibir == 1) "aprobado" else "aprobados"}, falta que te lo entreguen"
                } else {
                    "Nada aprobado en espera"
                },
            ),
            NxMetric(
                clave = "porAprobar",
                etiqueta = "Por aprobar",
                valor = pesos(s.porAprobar),
                pista = if (porAprobar > 0) {
                    "$porAprobar ${if (porAprobar == 1) "solicitud" else "solicitudes"} esperando respuesta"
                } else {
                    "Sin solicitudes en espera"
                },
                color = if (porAprobar > 0) AMBAR else null,
            ),
        )
    }
}
