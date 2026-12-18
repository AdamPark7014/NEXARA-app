package mx.nexara.mobile.nativeapp.data.viaticos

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

    /** Lo que se dice al guardar un ticket. Sin red no hay avance: se dice que sale al volver la señal. */
    fun alGuardar(r: TicketSubidoDto): String = when {
        r.queued == true -> "Sin conexión: el ticket se sube al volver la señal."
        r.avance?.completo == true -> r.avance.mensaje ?: "Ya comprobaste todos tus gastos, gracias."
        else -> listOfNotNull("Ticket de ${pesos(r.monto)} guardado.", r.avance?.mensaje).joinToString(" ")
    }

    /** Varios tickets de un mismo escaneo: cuántos se guardaron y cuánto falta (del último avance). */
    fun alGuardarVarios(guardados: Int, ultimo: TicketSubidoDto): String = when {
        guardados <= 1 || ultimo.queued == true -> alGuardar(ultimo)
        else -> listOfNotNull("Se guardaron $guardados tickets.", ultimo.avance?.mensaje).joinToString(" ")
    }

    enum class Tono { Bien, Aviso, Mal, Neutro }
}
