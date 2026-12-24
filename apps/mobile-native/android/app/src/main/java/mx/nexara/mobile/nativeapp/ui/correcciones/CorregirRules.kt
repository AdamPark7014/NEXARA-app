package mx.nexara.mobile.nativeapp.ui.correcciones

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.correcciones.CorreccionesDto
import mx.nexara.mobile.nativeapp.data.correcciones.CorregirRequest
import mx.nexara.mobile.nativeapp.data.correcciones.OpcionCorreccionDto
import mx.nexara.mobile.nativeapp.data.correcciones.SolicitudCorreccionDto

/** Reglas de la hoja «Corregir». Puro, sin Android: se prueba en la JVM (`CorregirRulesTest`). Espejo de la web. */
object CorregirRules {
    const val MOTIVO_MINIMO = 10
    const val MOTIVO_MAXIMO = 500
    const val SIN_CONEXION = "Sin conexión. Esta corrección se guarda solo con señal."
    const val NADA = "Aquí no hay nada que corregir por ahora."

    data class Dia(val valor: String, val etiqueta: String)

    data class Borrador(val motivo: String = "", val campos: Map<String, String> = emptyMap())

    private val CORTO = DateTimeFormatter.ofPattern("EEE d", Locale.forLanguageTag("es-MX"))

    /** Hoy y los seis días anteriores, para la jornada y la comida. */
    fun dias(hoy: String): List<Dia> {
        val base = runCatching { LocalDate.parse(hoy) }.getOrNull() ?: return emptyList()
        return (0L..6L).map { i ->
            val d = base.minusDays(i)
            val etiqueta = when (i) {
                0L -> "Hoy"
                1L -> "Ayer"
                else -> d.format(CORTO).replace(".", "").replaceFirstChar { it.uppercase() }
            }
            Dia(d.toString(), etiqueta)
        }
    }

    /** Opciones que se pueden pintar: sin clave no hay qué mandar. */
    fun opciones(c: CorreccionesDto?): List<OpcionCorreccionDto> = c?.opciones.orEmpty().filter { !it.clave.isNullOrBlank() }

    /** Lo que sigue esperando y lo que no se aprobó; lo demás ya no le dice nada a la persona. */
    fun solicitudes(c: CorreccionesDto?): List<SolicitudCorreccionDto> =
        c?.solicitudes.orEmpty().filter { it.estado == "pendiente" || it.estado == "rechazada" }

    fun hayAlgo(c: CorreccionesDto?): Boolean = opciones(c).isNotEmpty() || solicitudes(c).isNotEmpty()

    /** Con una sola cosa que corregir se abre directo su formulario: un toque menos. */
    fun directa(c: CorreccionesDto?): OpcionCorreccionDto? = opciones(c).singleOrNull()?.takeIf { solicitudes(c).isEmpty() }

    fun sePide(o: OpcionCorreccionDto): Boolean = o.modo == "pedir"

    fun aQuien(o: OpcionCorreccionDto): String = o.aQuien?.takeIf { it.isNotBlank() } ?: "tu jefe"

    fun detalle(o: OpcionCorreccionDto): String = if (sePide(o)) "Se lo pides a ${aQuien(o)}" else o.detalle.orEmpty()

    fun minimo(c: CorreccionesDto?): Int = c?.motivoMinimo?.takeIf { it > 0 } ?: MOTIVO_MINIMO

    /** Los campos llegan ya llenos con lo registrado: casi siempre solo se corrige un número. */
    fun borrador(o: OpcionCorreccionDto): Borrador =
        Borrador(campos = o.campos.orEmpty().mapNotNull { c -> c.clave?.let { it to c.valor.orEmpty() } }.toMap())

    /** Qué falta para poder mandar; `null` = listo. */
    fun falta(o: OpcionCorreccionDto, b: Borrador, minimo: Int): String? {
        o.campos.orEmpty().forEach { c ->
            if (c.obligatorio == true && b.campos[c.clave].isNullOrBlank()) return if (c.tipo == "hora") "Pon la hora" else "Pon la fecha"
        }
        if (o.pideMotivo == true && b.motivo.trim().length < minimo) return "Cuenta qué pasó en al menos $minimo letras"
        return null
    }

    fun cuerpo(o: OpcionCorreccionDto, b: Borrador): CorregirRequest = CorregirRequest(
        clave = o.clave.orEmpty(),
        motivo = b.motivo.trim().takeIf { o.pideMotivo == true && it.isNotEmpty() },
        hora = b.campos["hora"]?.trim()?.takeIf { it.isNotEmpty() },
        fecha = b.campos["fecha"]?.trim()?.takeIf { it.isNotEmpty() },
        regreso = b.campos["regreso"]?.trim()?.takeIf { it.isNotEmpty() },
    )
}
