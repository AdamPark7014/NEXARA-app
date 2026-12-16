package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.DesvioDto
import mx.nexara.mobile.nativeapp.data.api.PasoRutaDto
import mx.nexara.mobile.nativeapp.data.api.RutaTrayectoDto
import mx.nexara.mobile.nativeapp.data.api.TrayectoDto
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules

/**
 * Traslados con ruta (Adam, 16-12-2026): «que contemple tiempos de autobuses, de caminata… que te enseñe el
 * trayecto… que si se desvía te diga… cuánto va a costar… y que se le genere en viáticos». La API calcula todo
 * (`me/activities/:id/trayectos/ruta` y `/punto`); aquí solo se dice con palabras y se decodifica la línea para el
 * mapa. Sin Android: `TrayectoRutaRulesTest`.
 */
object TrayectoRutaRules {
    const val AUTO = "AUTO"
    const val TRANSPORTE = "TRANSPORTE"

    enum class Modo(val api: String, val etiqueta: String) { TRANSPORTE("TRANSPORTE", "Transporte"), AUTO("AUTO", "Auto") }

    /** Cada cuánto se manda la ubicación durante el trayecto (la API ignora lo repetido en 30 s). */
    const val CADA_MS = 90_000L

    /** Decodifica la polilínea de Google (precisión 5), igual que `decodificarPolilinea` de la API. Rota o vacía: lista vacía. */
    fun decodificar(texto: String?): List<Pair<Double, Double>> {
        if (texto.isNullOrEmpty()) return emptyList()
        val puntos = ArrayList<Pair<Double, Double>>()
        var i = 0
        var lat = 0
        var lng = 0
        fun siguiente(): Int? {
            var resultado = 0
            var corrimiento = 0
            while (true) {
                if (i >= texto.length) return null
                val b = texto[i++].code - 63
                if (b < 0) return null
                resultado = resultado or ((b and 0x1f) shl corrimiento)
                corrimiento += 5
                if (b < 0x20) break
                if (corrimiento > 30) return null
            }
            return if (resultado and 1 != 0) (resultado shr 1).inv() else resultado shr 1
        }
        while (i < texto.length) {
            val dLat = siguiente() ?: return emptyList()
            val dLng = siguiente() ?: return emptyList()
            lat += dLat
            lng += dLng
            puntos.add(lat / 1e5 to lng / 1e5)
        }
        return puntos
    }

    private fun minutos(m: Double?): String = CoreActivityRules.formatMinutes(m)

    private fun distancia(km: Double?): String? {
        val k = km?.takeIf { it > 0 } ?: return null
        return if (k < 1) "${Math.round(k * 1000)} m" else String.format(java.util.Locale.ROOT, "%.1f km", k)
    }

    /** «35 min · 4.2 km · caminas 12 min». */
    fun resumen(r: RutaTrayectoDto): String = listOfNotNull(
        r.minutos?.takeIf { it > 0 }?.let(::minutos),
        distancia(r.km),
        r.caminataMin?.takeIf { it >= 1 && r.modo == TRANSPORTE }?.let { "caminas ${minutos(it)}" },
    ).joinToString(" · ")

    /** «Pasaje $17 · 2 camiones», con de dónde salió el monto. null en auto o sin monto. */
    fun pasaje(r: RutaTrayectoDto): String? {
        if (r.modo != TRANSPORTE) return null
        val p = r.pasaje ?: return null
        val monto = p.monto?.takeIf { it > 0 } ?: return null
        val camiones = p.abordajes?.takeIf { it > 0 }?.let { if (it == 1) "1 camión" else "$it camiones" }
        val fuente = when (p.fuente) {
            "google" -> "tarifa de Google"
            "tarifa" -> "tarifa de la empresa"
            else -> "aproximado"
        }
        return listOfNotNull("Pasaje ${OperativoRules.pesos(monto)}", camiones, fuente).joinToString(" · ")
    }

    /** Lo que se le dice cuando la ruta no vino de Google: no hay pasos de camión ni línea. */
    fun avisoAproximada(r: RutaTrayectoDto): String? =
        if (r.aproximada == true) "Ruta aproximada: sin pasos de camión por ahora. El tiempo es de calles o en línea recta." else null

    /** El ícono del paso: caminar, camión o auto. */
    enum class TipoPaso { CAMINAR, CAMION, AUTO }

    fun tipoPaso(p: PasoRutaDto): TipoPaso = when (p.tipo) {
        "CAMINAR" -> TipoPaso.CAMINAR
        "CAMION" -> TipoPaso.CAMION
        else -> TipoPaso.AUTO
    }

    /** El texto del paso como lo arma la API; si faltara, uno mínimo. */
    fun textoPaso(p: PasoRutaDto): String = p.texto?.trim()?.ifEmpty { null } ?: when (tipoPaso(p)) {
        TipoPaso.CAMINAR -> "Camina ${minutos(p.minutos)}"
        TipoPaso.CAMION -> listOfNotNull("Toma ${p.linea ?: "el camión"}", p.sube?.let { "en $it" }, p.baja?.let { "y baja en $it" }).joinToString(" ")
        TipoPaso.AUTO -> "Maneja ${minutos(p.minutos)}"
    }

    /** «Te saliste de la ruta: vas a 420 m de ella.» null mientras vas en la ruta. */
    fun avisoDesvio(d: DesvioDto?): String? {
        if (d?.fuera != true) return null
        val m = d.metros?.takeIf { it > 0 } ?: return "Te saliste de la ruta."
        val texto = if (m >= 1000) String.format(java.util.Locale.ROOT, "%.1f km", m / 1000) else "${Math.round(m)} m"
        return "Te saliste de la ruta: vas a $texto de ella."
    }

    /** Lo que se agrega al resumen de un tramo cerrado: el pasaje, si se fue a viáticos, y si se desvió. */
    fun extrasDeTramo(t: TrayectoDto): List<String> = buildList {
        val monto = t.pasaje?.takeIf { it > 0 && t.modo == TRANSPORTE }
        if (monto != null) {
            add(
                if (t.viaticoId != null) "Pasaje ${OperativoRules.pesos(monto)} · ya está en tus viáticos por comprobar"
                else "Pasaje ${OperativoRules.pesos(monto)}",
            )
        }
        if (t.desviado == true) {
            val lejos = t.desvioMaxM?.takeIf { it > 0 }?.let { " (hasta ${Math.round(it)} m)" }.orEmpty()
            add("Se salió de la ruta$lejos")
        }
    }

    /** El modo que se ofrece primero: el del tramo de la actividad si ya lo trae; si no, transporte. */
    fun modoInicial(previo: String?): Modo = if (previo == AUTO) Modo.AUTO else Modo.TRANSPORTE
}
