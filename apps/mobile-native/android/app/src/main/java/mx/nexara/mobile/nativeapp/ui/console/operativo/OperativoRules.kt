package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.data.api.ClienteFinalActividadDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalBody
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalParecidoDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.data.api.OperativoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.UltimoMovimientoDto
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

    /** El área que está a la vista: da el título («Comercial» u «Operativo») y el dibujo de la barra. */
    val areaVisible = androidx.compose.runtime.mutableStateOf(Area.entries.first())

    /** Lo que abre cada tarjeta del Inicio dentro de Operativo; null = no es de este módulo. */
    fun areaDeTarjeta(v: mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente): Area? = when (v) {
        mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente.COMERCIAL -> Area.COMERCIAL
        mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente.OPERATIVO -> Area.INTERNA
        else -> null
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** El día de México de una fecha con hora: «2026-12-28T05:59Z» es el 27. La medianoche UTC es una fecha sola y se queda en su día. */
    fun fechaMexico(iso: String?): String? {
        val t = iso?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (t.length <= 10 || t.startsWith("T00:00", 10)) return t.take(10)
        return runCatching {
            java.time.OffsetDateTime.parse(t).atZoneSameInstant(java.time.ZoneId.of("America/Mexico_City")).toLocalDate().toString()
        }.getOrDefault(t.take(10))
    }

    /** Días desde el 1-1-1970 de una fecha `aaaa-mm-dd` (algoritmo civil, sin `java.time`). null si no se lee. */
    fun diaDe(iso: String?): Long? {
        val t = fechaMexico(iso) ?: return null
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
                val p = deDia(dia).split("-")
                "Para el ${p[2].toInt()} ${MESES[p[1].toInt() - 1]}" to NxTone.Neutral
            }
        }
    }

    /** Lo vencido primero, luego por fecha; sin fecha al final, en el orden de la API. */
    fun ordenar(lista: List<OperativoActividadDto>): List<OperativoActividadDto> =
        lista.withIndex().sortedWith(compareBy({ diaDe(it.value.entrega) ?: Long.MAX_VALUE }, { it.index })).map { it.value }

    fun subtitulo(a: OperativoActividadDto): String =
        listOfNotNull(a.folio, a.clienteFinal?.nombre, a.cotizacion?.total?.let(::pesos), a.responsable?.nombre)
            .map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ")

    private fun sinAcentos(t: String): String =
        java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()

    /** Sin acentos, con las palabras en cualquier orden; un teléfono se encuentra aunque lleve espacios. Como `coincideCliente`. */
    fun filtrarClientes(lista: List<ClienteFinalFilaDto>, consulta: String): List<ClienteFinalFilaDto> {
        val palabras = sinAcentos(consulta).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (palabras.isEmpty()) return lista
        val digitos = consulta.filter(Char::isDigit)
        if (digitos.length >= 4 && consulta.trim().all { it.isDigit() || it in " ()+.-" }) {
            return lista.filter { it.telefono.orEmpty().filter(Char::isDigit).contains(digitos) }
        }
        return lista.filter { c ->
            val texto = sinAcentos(listOfNotNull(c.nombre, c.contacto, c.correo, c.rfc).joinToString(" "))
            palabras.all { it in texto }
        }
    }

    private val MEXICO = java.time.ZoneId.of("America/Mexico_City")

    /** El día en México de un momento del servidor. */
    private fun fechaMexico(iso: String?): java.time.LocalDate? =
        iso?.let { runCatching { java.time.Instant.parse(it).atZone(MEXICO).toLocalDate() }.getOrNull() }

    /** «15 dic», en hora de México; vacío si no se lee. */
    fun diaCorto(iso: String?): String = fechaMexico(iso)?.let { "${it.dayOfMonth} ${MESES[it.monthValue - 1]}" }.orEmpty()

    /** «última venta 12 dic», «cotización enviada 10 dic»: lo más reciente con ese cliente. */
    fun loUltimo(u: UltimoMovimientoDto?): String? {
        if (u == null) return null
        val que = when {
            u.que == "venta" -> "última venta"
            u.estado == "DRAFT" -> "cotización en borrador"
            else -> estadoCotizacion(u.estado)?.let { "cotización ${it.texto.lowercase()}" } ?: "cotización"
        }
        return "$que ${diaCorto(u.fecha)}".trim()
    }

    fun detalleCliente(c: ClienteFinalFilaDto): String =
        listOfNotNull(c.contacto?.trim()?.ifEmpty { null } ?: c.telefono?.trim()?.ifEmpty { null }, loUltimo(c.ultimo))
            .joinToString(" · ").ifEmpty { "Sin contacto ni ventas todavía" }

    private val MESES_LARGOS =
        listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")

    /** «Cliente final desde octubre», y con el año si no es este. */
    fun desdeCuando(iso: String?, hoy: String): String {
        val f = fechaMexico(iso) ?: return "Cliente final"
        val anio = if (hoy.take(4) == f.year.toString()) "" else " de ${f.year}"
        return "Cliente final desde ${MESES_LARGOS[f.monthValue - 1]}$anio"
    }

    data class Marca(val texto: String, val tono: NxTone)

    fun estadoCotizacion(estado: String?): Marca? = when (estado) {
        "DRAFT" -> Marca("Borrador", NxTone.Warning)
        "SENT" -> Marca("Enviada", NxTone.Info)
        "APPROVED" -> Marca("Ganada", NxTone.Success)
        "REJECTED" -> Marca("Perdida", NxTone.Neutral)
        "EXPIRED" -> Marca("Vencida", NxTone.Neutral)
        else -> null
    }

    fun estadoDocumento(estado: String?): Marca =
        if (estado == "EMITIDO") Marca("Emitido", NxTone.Success) else Marca("Borrador", NxTone.Warning)

    /** Con su estado si ya cerró; abierta, con lo que falta para entregarla. */
    fun marcaDeVenta(abierta: Boolean?, estatus: String?, entrega: String?, hoy: String): Marca? = when {
        abierta != false -> entrega(entrega, hoy)?.let { (t, tono) -> Marca(t, tono) }
        estatus == "Finalizada" -> Marca("Finalizada", NxTone.Success)
        else -> estatus?.trim()?.ifEmpty { null }?.let { Marca(it, NxTone.Neutral) }
    }

    /** «Entregada el 12 dic» o quién la lleva. */
    fun detalleVenta(a: ClienteFinalActividadDto): String? {
        val cerrada = if (a.abierta == false && a.cuenta != false) diaCorto(a.fechaFinalizacion).ifEmpty { null }?.let { "Entregada el $it" } else null
        return listOfNotNull(a.anNumber, cerrada ?: a.responsable?.nombre).joinToString(" · ").ifEmpty { null }
    }

    /** «$48,720 · enviada el 3 dic». */
    fun detalleCotizacion(q: ClienteFinalCotizacionDto): String {
        val dia = diaCorto(q.sentAt ?: q.issueDate).ifEmpty { null }
        val cuando = dia?.let { if (q.sentAt != null) "enviada el $it" else "del $it" }
        return listOfNotNull(q.total?.let(::pesos), cuando).joinToString(" · ")
    }

    /** Las canceladas se ven, pero no se cuentan. */
    fun ventasQueCuentan(c: ClienteFinalDto): Int = c.actividades.orEmpty().count { it.cuenta != false }

    fun datosDe(c: ClienteFinalDto): ClienteFinalBody =
        ClienteFinalBody(c.nombre.orEmpty(), c.contacto.orEmpty(), c.telefono.orEmpty(), c.correo.orEmpty(), c.rfc.orEmpty(), c.notas.orEmpty())

    private val CORREO = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    private val RFC = Regex("^[A-ZÑ&]{3,4}\\d{6}[A-Z0-9]{3}$")

    /** Lo mismo que revisa `limpiarClienteFinal`, para decirlo antes de mandarlo. */
    fun faltaCliente(d: ClienteFinalBody): String? = when {
        d.nombre.trim().length < 2 -> "Escribe el nombre del cliente"
        d.telefono.isNotBlank() && d.telefono.count(Char::isDigit) < 7 -> "El teléfono lleva al menos 7 dígitos"
        d.correo.isNotBlank() && !CORREO.matches(d.correo.trim()) -> "El correo no se ve bien escrito"
        d.rfc.isNotBlank() && !RFC.matches(d.rfc.uppercase().filterNot(Char::isWhitespace)) -> "El RFC no tiene la forma de un RFC"
        else -> null
    }

    /** Con el mismo nombre no se ofrece crear otro: el servidor no lo deja. */
    fun esElMismo(parecidos: List<ClienteFinalParecidoDto>): Boolean = parecidos.any { it.porque == "Es el mismo nombre" }

    fun detalleParecido(p: ClienteFinalParecidoDto): String =
        listOfNotNull(p.contacto?.trim()?.ifEmpty { null }, "archivado".takeIf { p.archivado == true }, p.porque).joinToString(" · ")

    /** Una venta suelta o una tarea que se está escribiendo. */
    data class Nueva(
        val comercial: Boolean,
        val fecha: String,
        val titulo: String = "",
        val clienteId: Long? = null,
        val clienteNombre: String? = null,
        val responsableId: Long? = null,
        val nota: String = "",
    )

    /** A quién se le puede dar. Sin lista (no gestiona actividades), solo a uno mismo. */
    fun quienLaLleva(asignables: List<OperativoPersonaDto>, yo: Long): List<Pair<Long, String>> {
        val lista = asignables.mapNotNull { p -> p.id?.let { it to (p.nombre.orEmpty() + if (it == yo) " (yo)" else "") } }
        return lista.ifEmpty { listOf(yo to "Yo") }
    }

    /** Uno mismo, si puede llevarla; si no lleva actividades propias tiene que elegir a alguien. */
    fun responsableInicial(asignables: List<OperativoPersonaDto>, yo: Long): Long? =
        yo.takeIf { id -> quienLaLleva(asignables, yo).any { it.first == id } }

    /** `gente` null = todavía no se sabe a quién se le puede dar. */
    fun faltaNueva(n: Nueva, gente: List<OperativoPersonaDto>?): String? = when {
        n.titulo.trim().length < 4 -> if (n.comercial) "Escribe qué se vende" else "Escribe qué hay que hacer"
        n.comercial && n.clienteId == null -> "Elige el cliente final"
        gente == null -> "Espera a que cargue quién la puede llevar"
        n.responsableId == null -> "Elige quién la lleva"
        diaDe(n.fecha) == null -> "Pon la fecha"
        else -> null
    }

    /** Sin folio quedó guardada en el teléfono, esperando señal. */
    fun avisoCreada(comercial: Boolean, folio: String?): String {
        val que = if (comercial) "Venta" else "Tarea"
        return if (folio.isNullOrBlank()) "$que guardada. Se manda cuando haya señal." else "$que $folio creada."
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
