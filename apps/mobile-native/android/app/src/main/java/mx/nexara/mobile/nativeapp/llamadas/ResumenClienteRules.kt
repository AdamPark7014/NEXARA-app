package mx.nexara.mobile.nativeapp.llamadas

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** El resumen corto que se le manda al cliente después de su llamada: mismas reglas y textos que la web. */
object ResumenClienteRules {
    const val MAXIMO = 2_000
    private const val MINIMO = 10

    fun sePuedeMandar(texto: String): Boolean = texto.trim().length >= MINIMO

    /** El guardia vio algo delicado (precios, contraseñas, notas internas): se pregunta si se manda así. */
    fun esGuardia(status: Int?, mensaje: String?): Boolean = status == 409 && !mensaje.orEmpty().contains("ya se mandó")

    fun explicacion(minuta: String?): String =
        if (minuta == "LISTA") {
            "Sale de la minuta. Revísalo: el cliente lo verá en su sala; la minuta completa se queda interna."
        } else {
            "La minuta aún no está lista; puedes esperar a que termine o mandarlo así."
        }

    /** `null` si todavía no se le manda. */
    fun yaSeMando(enviadoAt: String?, carril: String?, zona: TimeZone = TimeZone.getDefault()): String? {
        if (!carril.isNullOrBlank()) return "Ya se le mandó en «$carril»."
        if (enviadoAt.isNullOrBlank()) return null
        val ms = LlamadaTextos.isoAMs(enviadoAt) ?: return "Ya se le mandó."
        val f = SimpleDateFormat("d MMM yyyy, H:mm", Locale.forLanguageTag("es-MX")).apply { timeZone = zona }
        return "Ya se le mandó el ${f.format(Date(ms)).replace(".", "")}."
    }
}
