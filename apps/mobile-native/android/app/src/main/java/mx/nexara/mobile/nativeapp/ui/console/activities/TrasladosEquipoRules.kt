package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto
import mx.nexara.mobile.nativeapp.data.api.TrasladoPasoDto
import java.text.NumberFormat
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlin.math.roundToLong

/**
 * Operativo › Traslados (maqueta «Traslados en vivo», aprobada por Adam el 16-12-2026), igual que la web
 * (`apps/web/lib/traslados-equipo-api.ts`): textos del renglón y filtros. Estados y cifras los decide la API.
 */
object TrasladosEquipoRules {

    enum class Estado(val clave: String, val etiqueta: String) {
        FUERA_DE_RUTA("fuera_de_ruta", "Fuera de ruta"),
        EN_RUTA("en_ruta", "En ruta"),
        POR_SALIR("por_salir", "Por salir"),
        LLEGO("llego", "Llegó"),
        TERMINO("termino", "Terminó"),
        ;

        companion object {
            fun de(clave: String?): Estado = entries.firstOrNull { it.clave == clave } ?: POR_SALIR
        }
    }

    enum class Filtro(val etiqueta: String) { TODOS("Todos"), EN_RUTA("En ruta"), FUERA_DE_RUTA("Fuera de ruta"), POR_SALIR("Por salir"), LLEGARON("Llegaron") }

    private val zona = ZoneId.of("America/Mexico_City")

    /** Como el boleto: con centavos ($8.50). */
    fun pasaje(n: Double): String =
        NumberFormat.getCurrencyInstance(Locale.forLanguageTag("es-MX")).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }.format(n)

    /** «9:58», «13:04»: hora de México, sin cero a la izquierda. */
    fun hora(iso: String): String? = runCatching {
        val t = Instant.parse(iso).atZone(zona)
        "${t.hour}:${t.minute.toString().padStart(2, '0')}"
    }.getOrNull()

    private fun modo(m: String?): String? = when (m) {
        "TRANSPORTE" -> "Camión"
        "AUTO" -> "En auto"
        else -> null
    }

    /** «Camión · salió 10:10 · llega 10:42», «En auto · llegó 9:58 · 4 min antes», «Aún no sale». */
    fun lineaDeTiempo(t: TrasladoEquipoDto): String {
        val salio = t.salioAt ?: return "Aún no sale"
        val partes = mutableListOf<String?>(modo(t.modo))
        val llego = t.llegoAt
        if (llego != null) {
            partes += hora(llego)?.let { "llegó $it" }
            val estimada = t.llegadaEstimadaAt
            if (estimada != null) {
                val dif = runCatching {
                    (Duration.between(Instant.parse(estimada), Instant.parse(llego)).seconds / 60.0).roundToLong()
                }.getOrNull()
                partes += when {
                    dif == null -> null
                    dif < 0 -> "${-dif} min antes"
                    dif > 0 -> "$dif min tarde"
                    else -> "a la hora"
                }
            }
        } else {
            partes += hora(salio)?.let { "salió $it" }
            t.llegadaEstimadaAt?.let { hora(it) }?.let { partes += "llega $it" }
        }
        return partes.filterNotNull().joinToString(" · ")
    }

    private fun distancia(m: Int): String = if (m >= 1000) String.format(Locale.US, "%.1f km", m / 1000.0) else "$m m"

    /** Lo que el jefe necesita saber del renglón, en una frase: el desvío o a dónde va el pasaje. */
    fun quePasaCon(t: TrasladoEquipoDto): String? {
        if (Estado.de(t.estado) == Estado.FUERA_DE_RUTA) {
            val hasta = t.desvioMaxM?.takeIf { it > 0 }?.let { " hasta ${distancia(it)}" }.orEmpty()
            return "Se salió$hasta de la ruta. Ya le avisamos en su teléfono."
        }
        val p = t.pasaje?.takeIf { it > 0 } ?: return null
        val aQuien = when {
            !t.proyecto.isNullOrBlank() -> "al proyecto ${t.proyecto}"
            !t.cliente.isNullOrBlank() -> "al servicio de ${t.cliente}"
            else -> "a su actividad"
        }
        val completo = t.persona.nombre.orEmpty()
        val nombre = completo.trim().split(Regex("\\s+")).firstOrNull { it.isNotBlank() } ?: completo
        return "${pasaje(p)} $aQuien. Entra como viático de $nombre: lo confirma al llegar."
    }

    fun filtrar(lista: List<TrasladoEquipoDto>, filtro: Filtro): List<TrasladoEquipoDto> = when (filtro) {
        Filtro.TODOS -> lista
        Filtro.LLEGARON -> lista.filter { Estado.de(it.estado) == Estado.LLEGO || Estado.de(it.estado) == Estado.TERMINO }
        Filtro.EN_RUTA -> lista.filter { Estado.de(it.estado) == Estado.EN_RUTA }
        Filtro.FUERA_DE_RUTA -> lista.filter { Estado.de(it.estado) == Estado.FUERA_DE_RUTA }
        Filtro.POR_SALIR -> lista.filter { Estado.de(it.estado) == Estado.POR_SALIR }
    }

    /** «3 paradas · 12 min», «4 min · 300 m». */
    fun datoDePaso(p: TrasladoPasoDto): String = listOfNotNull(
        p.paradas?.takeIf { it > 0 }?.let { "$it paradas" },
        "${p.minutos ?: 0} min",
        p.metros?.takeIf { it > 0 && (p.paradas ?: 0) == 0 }?.let { "$it m" },
    ).joinToString(" · ")
}
