package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Operativo en el teléfono (reestructura 14-12): la tercera vertiente, lo que no es de un proyecto ni de un cliente
 * de servicio. Espejo de `operativo-reglas.ts` solo en lo que se pinta. Sin Android: `OperativoRulesTest`.
 * Espejo iOS: `OperativoRules.swift`.
 */
object OperativoRules {
    enum class Vista(val etiqueta: String, val tipoApi: String?) {
        /** Las actividades comerciales: en el área Comercial se llaman «Ventas» (como la web, 18-12-2026). */
        COMERCIAL("Ventas", "comercial"),
        TAREAS("Tareas", "tarea"),
        CLIENTES("Clientes", null),
        /** Quien escribió y sigue esperando; a quien ya es cliente se le manda directo (5.4). */
        PROSPECTOS("Prospectos", null),
    }

    /**
     * Las cuatro áreas de Nexara (Adam, 18-12-2026): Interna, Proyectos, Servicios y Comercial. Proyectos y Servicios
     * tienen su módulo; aquí viven las otras dos, igual que la web (`erp/operativo`). Interna: lo de la oficina (en el
     * teléfono, las tareas; actividades y traslados están en Actividades). Comercial: clientes finales, ventas y
     * prospectos, sin traslados.
     */
    enum class Area(val etiqueta: String, val vistas: List<Vista>) {
        /** En la web el área es `interna`, pero se rotula «Operativo», como su tarjeta del Inicio (18-12-2026). */
        INTERNA("Operativo", listOf(Vista.TAREAS)),
        COMERCIAL("Comercial", listOf(Vista.CLIENTES, Vista.COMERCIAL, Vista.PROSPECTOS)),
    }

    fun areaDe(v: Vista): Area = Area.entries.first { v in it.vistas }

    /**
     * El área que pidió la tarjeta del Inicio que abrió Operativo (Comercial u Operativo). La pantalla la toma una vez
     * al abrir y la borra; sin tarjeta (lanzadera, menú) se queda en el área que ya tenía.
     */
    @Volatile
    var areaPedida: Area? = null

    /** Lo que abre cada tarjeta del Inicio dentro de Operativo; null = no es de este módulo. */
    fun areaDeTarjeta(v: mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente): Area? = when (v) {
        mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente.COMERCIAL -> Area.COMERCIAL
        mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente.OPERATIVO -> Area.INTERNA
        else -> null
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** Días desde el 1-1-1970 de una fecha `aaaa-mm-dd` (algoritmo civil, sin `java.time`). null si no se lee. */
    fun diaDe(iso: String?): Long? {
        val t = iso?.trim()?.take(10) ?: return null
        val p = t.split("-")
        if (p.size != 3) return null
        val y0 = p[0].toIntOrNull() ?: return null
        val m = p[1].toIntOrNull()?.takeIf { it in 1..12 } ?: return null
        val d = p[2].toIntOrNull()?.takeIf { it in 1..31 } ?: return null
        val y = if (m <= 2) y0 - 1 else y0
        val era = (if (y >= 0) y else y - 399) / 400
        val yoe = y - era * 400
        val doy = (153 * (m + (if (m > 2) -3 else 9)) + 2) / 5 + d - 1
        val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097L + doe - 719468L
    }

    /** «Venció hace 2 días», «Para hoy», «Para mañana» o «Para el 18 dic». null sin fecha. */
    fun entrega(iso: String?, hoy: String): Pair<String, NxTone>? {
        val dia = diaDe(iso) ?: return null
        val base = diaDe(hoy) ?: return null
        val n = dia - base
        return when {
            n < 0 -> (if (n == -1L) "Venció ayer" else "Venció hace ${-n} días") to NxTone.Danger
            n == 0L -> "Para hoy" to NxTone.Warning
            n == 1L -> "Para mañana" to NxTone.Neutral
            else -> {
                val p = iso!!.trim().take(10).split("-")
                "Para el ${p[2].toInt()} ${MESES[p[1].toInt() - 1]}" to NxTone.Neutral
            }
        }
    }

    /** Lo vencido primero, luego por fecha; sin fecha al final, en el orden de la API. */
    fun ordenar(lista: List<OperativoActividadDto>): List<OperativoActividadDto> =
        lista.withIndex().sortedWith(compareBy({ diaDe(it.value.entrega) ?: Long.MAX_VALUE }, { it.index })).map { it.value }

    fun subtitulo(a: OperativoActividadDto): String =
        listOfNotNull(a.folio, a.clienteFinal?.nombre, a.responsable?.nombre)
            .map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ")

    fun filtrarClientes(lista: List<ClienteFinalFilaDto>, consulta: String): List<ClienteFinalFilaDto> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return lista
        return lista.filter { c ->
            listOfNotNull(c.nombre, c.contacto, c.telefono).any { it.lowercase().contains(q) }
        }
    }

    /** «3 ventas · 1 cotización». */
    fun conteoCliente(ventas: Int?, cotizaciones: Int?): String? {
        val partes = buildList {
            val v = ventas ?: 0
            val c = cotizaciones ?: 0
            if (v > 0) add(if (v == 1) "1 venta" else "$v ventas")
            if (c > 0) add(if (c == 1) "1 cotización" else "$c cotizaciones")
        }
        return partes.joinToString(" · ").ifEmpty { null }
    }

    /** `tel:` con los dígitos (y el + si lo trae); null si no parece teléfono (menos de 7 dígitos, como la API). */
    fun marcar(telefono: String?): String? {
        val t = telefono?.trim().orEmpty()
        val digitos = t.filter(Char::isDigit)
        if (digitos.length < 7) return null
        return "tel:" + (if (t.startsWith("+")) "+" else "") + digitos
    }

    /** WhatsApp: 10 dígitos son de México (52). */
    fun whatsapp(telefono: String?): String? {
        val digitos = telefono?.filter(Char::isDigit).orEmpty()
        if (digitos.length < 10) return null
        return "https://wa.me/" + (if (digitos.length == 10) "52$digitos" else digitos)
    }

    /** «$12,500» o «$1,234.50»: pesos con comas, centavos solo si los hay. */
    fun pesos(total: Double): String {
        val centavos = Math.round(total * 100)
        val enteros = centavos / 100
        val resto = Math.abs(centavos % 100)
        val conComas = Math.abs(enteros).toString().reversed().chunked(3).joinToString(",").reversed()
        return (if (centavos < 0) "-$" else "$") + conComas + (if (resto != 0L) "." + resto.toString().padStart(2, '0') else "")
    }

    /** El mismo texto que `limpiarActividadOperativa`. */
    fun faltaTarea(titulo: String): String? =
        if (titulo.trim().length < 4) "Escribe qué hay que hacer (al menos 4 letras)." else null

    enum class Cuando(val etiqueta: String, val dias: Int?) { SIN_FECHA("Sin fecha", null), HOY("Hoy", 0), MANANA("Mañana", 1) }

    /** `aaaa-mm-dd` para la API, a partir de hoy. */
    fun fecha(cuando: Cuando, hoy: String): String? {
        val d = cuando.dias ?: return null
        val base = diaDe(hoy) ?: return null
        return deDia(base + d)
    }

    fun deDia(dias: Long): String {
        val z = dias + 719468
        val era = (if (z >= 0) z else z - 146096) / 146097
        val doe = z - era * 146097
        val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        val mp = (5 * doy + 2) / 153
        val d = doy - (153 * mp + 2) / 5 + 1
        val m = if (mp < 10) mp + 3 else mp - 9
        val y = yoe + era * 400 + (if (m <= 2) 1 else 0)
        return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", y, m, d)
    }
}
