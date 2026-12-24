package mx.nexara.mobile.nativeapp.data.viaticos

import java.time.Instant
import java.time.ZoneId
import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Lo poco que la app decide al comprobar con tickets: palabras y formato. Las cuentas (cuánto falta, si un ticket es
 * dudoso) son de la API; aquí solo se pintan. Espejo de `ComprobarConTickets.tsx` de la web.
 */
object ComprobacionTicketsRules {
    /** El código con el que la API pide escribir el total porque la IA no lo leyó. */
    const val SIN_TOTAL = "TICKET_SIN_TOTAL"

    /** Centavos → «1234.50» para el multipart (sin comas ni notación científica). */
    fun importe(centavos: Long): String {
        val signo = if (centavos < 0) "-" else ""
        val c = abs(centavos)
        return "$signo${c / 100}.${(c % 100).toString().padStart(2, '0')}"
    }

    /** Pesos de la API → «$1,234.50». */
    fun pesos(monto: Double?): String {
        val c = ((monto ?: 0.0) * 100).roundToLong()
        val entero = (abs(c) / 100).toString().reversed().chunked(3).joinToString(",").reversed()
        return (if (c < 0) "-" else "") + "$" + entero + "." + (abs(c) % 100).toString().padStart(2, '0')
    }

    fun estado(estado: String?): Pair<String, Tono> = when (estado?.uppercase()) {
        "PENDIENTE" -> "En revisión" to Tono.Aviso
        "APROBADO", "NO_FACTURABLE" -> "Aprobado" to Tono.Bien
        "FACTURADO" -> "Facturado" to Tono.Bien
        "RECHAZADO" -> "Rechazado" to Tono.Mal
        "RESPALDO" -> "No se suma" to Tono.Neutro
        else -> (estado ?: "—") to Tono.Neutro
    }

    fun tipo(tipo: String?): String = when (tipo?.uppercase()) {
        "GASOLINA" -> "Gasolina"
        "CASETA" -> "Caseta"
        "COMIDA" -> "Comida"
        "HOSPEDAJE" -> "Hotel"
        "ESTACIONAMIENTO" -> "Estacionamiento"
        else -> "Gasto"
    }

    /** El texto bajo un ticket: por qué se rechazó o qué tiene que revisar administración. */
    fun nota(t: TicketComprobacionDto): String? = when {
        t.estado.equals("RECHAZADO", ignoreCase = true) && !t.motivoRechazo.isNullOrBlank() ->
            "Rechazado: ${t.motivoRechazo}. Sube otro en su lugar."
        t.estado.equals("PENDIENTE", ignoreCase = true) && !t.dudas.isNullOrEmpty() ->
            "Por revisar: ${t.dudas.joinToString(" ")}"
        else -> null
    }

    /** Bajo el total de la foto suelta: que se está leyendo, qué leyó la IA o por qué «Aprobar» está apagado. */
    fun notaDeLectura(leyendo: Boolean, lectura: LecturaDeFotoDto?, centavos: Long?): String? {
        val leido = lectura?.importe?.let { (it * 100).roundToLong() }
        return when {
            leyendo -> "Leyendo el total de la foto… Si prefieres, escríbelo."
            centavos == null || centavos <= 0 ->
                lectura?.mensaje?.takeIf { leido == null && it.isNotBlank() } ?: "Escribe el total para aprobar."
            leido != null && leido != centavos -> "La IA leyó ${pesos(lectura?.importe)}. Se aprueba con lo que escribiste."
            leido != null -> lectura?.mensaje
            else -> null
        }
    }

    /** Lo que se dice al guardar un ticket. Sin red no hay avance: se dice que sale al volver la señal. */
    fun alGuardar(r: TicketSubidoDto): String = when {
        r.queued == true -> "Sin conexión: el ticket se sube al volver la señal."
        // Un reenvío de la misma foto, u otro papel del mismo gasto: no se sumó, y la API dice por qué.
        noSumo(r) -> r.dudas?.joinToString(" ")?.ifBlank { null } ?: "Ese papel ya estaba: no se sumó otra vez."
        r.avance?.completo == true -> r.avance.mensaje ?: "Ya comprobaste todos tus gastos, gracias."
        else -> listOfNotNull("Ticket de ${pesos(r.monto)} guardado.", r.avance?.mensaje).joinToString(" ")
    }

    /**
     * Varios tickets de un mismo escaneo: cuántos se guardaron y cuánto falta (del último avance). `sinSumar`: los que
     * resultaron otro papel de un gasto ya subido.
     */
    fun alGuardarVarios(guardados: Int, ultimo: TicketSubidoDto, sinSumar: Int = 0): String = when {
        guardados <= 1 || ultimo.queued == true -> alGuardar(ultimo)
        sinSumar > 0 -> listOfNotNull(
            "Se guardaron $guardados papeles; " +
                (if (sinSumar == 1) "1 es del mismo gasto que otro y no se sumó." else "$sinSumar son del mismo gasto que otro y no se sumaron."),
            ultimo.avance?.mensaje,
        ).joinToString(" ")
        else -> listOfNotNull("Se guardaron $guardados tickets.", ultimo.avance?.mensaje).joinToString(" ")
    }

    /** Comprobado sin pasarse: si los tickets suman más que lo entregado, no se pinta como terminado. */
    fun cuadra(a: AvanceComprobacionDto?): Boolean = a?.completo == true && (a.excedente ?: 0.0) <= 0.0

    /** El papel se guardó (o ya estaba) pero no se sumó a lo comprobado. */
    fun noSumo(r: TicketSubidoDto): Boolean = r.yaEstaba == true || r.respaldoDeId != null

    /** Un gasto con los papeles que lo respaldan: el voucher y la nota van juntos y cuentan una vez. */
    data class Gasto(val ticket: TicketComprobacionDto, val respaldos: List<TicketComprobacionDto>)

    /** Los papeles agrupados por gasto. Un respaldo cuyo ticket no venga se enseña suelto: no se esconde nada. */
    fun gastos(tickets: List<TicketComprobacionDto>): List<Gasto> {
        val ids = tickets.map { it.id }.toSet()
        val (papeles, principales) = tickets.partition { it.respaldoDeId != null && it.respaldoDeId in ids }
        return principales.map { t -> Gasto(t, papeles.filter { it.respaldoDeId == t.id }) }
    }

    fun nombre(t: TicketComprobacionDto): String = t.estacionComercio?.trim()?.ifEmpty { null } ?: tipo(t.tipo)

    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")

    /** El día del ticket en México: la API manda la hora en UTC y después de las 6 de la tarde ya es el día siguiente. */
    private fun dia(fechaHora: String?): String? = fechaHora?.trim()?.ifEmpty { null }?.let {
        runCatching { Instant.parse(it).atZone(MEXICO).toLocalDate().toString() }.getOrDefault(it.take(10))
    }

    /** «Cuesta lo mismo que «Gasolinera» del 2026-12-20. ¿Es el mismo gasto?» — nulo si no hay nada que preguntar. */
    fun pregunta(t: TicketComprobacionDto, todos: List<TicketComprobacionDto>): String? {
        // Con cuál se repite ya lo dice la duda del ticket.
        if (!t.yaEstaEn.isNullOrBlank()) return "¿Es el mismo ticket que ya está en el otro viático?"
        if (t.puedeJuntar != true) return null
        val otro = todos.firstOrNull { it.id == t.mismoGastoQue } ?: return null
        val dia = dia(otro.fechaHora)?.let { " del $it" }.orEmpty()
        val parecido = if (pesos(otro.monto) == pesos(t.monto)) "Cuesta lo mismo que" else "Trae el mismo número que"
        return "$parecido «${nombre(otro)}»$dia. ¿Es el mismo gasto?"
    }

    /** Bajo el nombre: qué es, de cuándo y su número. */
    fun detalle(t: TicketComprobacionDto): String =
        listOfNotNull(tipo(t.tipo), dia(t.fechaHora), t.folioTicket?.trim()?.ifEmpty { null }?.let { "Núm. $it" }).joinToString(" · ")

    /** El motivo que lee quien subió la foto, a partir de lo que preguntó la API. */
    fun motivoDeRepetido(aviso: String): String =
        if (aviso.startsWith("Este ticket ya está")) aviso.split(Regex("\\.\\s")).first().removeSuffix(".")
        else "Es el mismo gasto que otro ticket ya aprobado en este viático"

    /** El motivo de un rechazo lo lee quien subió el ticket; la API pide al menos 3 letras. */
    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= 3

    /** Un PDF se abre como PDF; lo demás que se sube como ticket es una foto. */
    fun esPdf(url: String?): Boolean = url.orEmpty().substringBefore('?').substringBefore('#').lowercase().endsWith(".pdf")

    /** Nombre del archivo al guardarlo o compartirlo. */
    fun nombreArchivo(url: String?, numero: Int): String {
        val extension = url.orEmpty().substringBefore('?').substringAfterLast('/').substringAfterLast('.', "").lowercase()
        val valida = extension.takeIf { it in setOf("pdf", "jpg", "jpeg", "png", "webp", "heic", "heif") } ?: "jpg"
        return "Comprobante $numero.$valida"
    }

    /** Al aprobar el segundo ticket del mismo importe, la API pregunta con este código. */
    const val POSIBLE_MISMO_GASTO = "POSIBLE_MISMO_GASTO"

    enum class Tono { Bien, Aviso, Mal, Neutro }
}
