package mx.nexara.mobile.nativeapp.ui.console.comidas

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ComidaFilaDto
import mx.nexara.mobile.nativeapp.data.api.ComidaMiDiaDto
import mx.nexara.mobile.nativeapp.data.api.ComidaRegistroDto
import mx.nexara.mobile.nativeapp.data.api.ComidaResumenDto
import mx.nexara.mobile.nativeapp.data.api.ComidaVentanaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.Tone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Reglas de la hora de comida sin Android — espejo de
 * apps/web/components/asistencias/ComidasPanel.tsx (ComidasRulesTest).
 */
object ComidasRules {
    /**
     * La ventana depende del horario (29-10): oficina de 15:00 a 16:00; cuadrilla, una hora libre entre
     * 13:00 y 17:00 y regreso según a qué hora salió. Para el jefe, que ve a los dos. Horas en 24 h.
     */
    const val VENTANAS_DEL_EQUIPO =
        "Oficina de 15:00 a 16:00; cuadrilla, una hora libre entre 13:00 y 17:00. Lo que sea fuera de su ventana trae justificación y lo apruebas o rechazas."

    /** Igual, para quien solo mira (Tere, `decide = false`): lo de destiempo lo revisa el jefe de cada quien. */
    fun ventanasDelEquipo(decide: Boolean?): String =
        if (decide == false) VENTANAS_DEL_EQUIPO.replace(" y lo apruebas o rechazas.", " y la revisa su jefe.") else VENTANAS_DEL_EQUIPO

    /** La ventana de oficina cuando el API no manda la suya. */
    const val VENTANA_OFICINA = "15:00 a 16:00"

    /** «Ya pasó la hora de regreso (16:05)…» con el límite que manda la API (`ventana.regresoLimite`). */
    fun avisoRegresoTarde(regresoLimite: String?): String {
        val limite = hora(regresoLimite)
        val cuando = if (limite != null) " ($limite)" else ""
        return "Ya pasó la hora de regreso$cuando: al registrar tendrás que escribir por qué."
    }

    /** ISO → «16:05» (24 h) en hora de México; null si no se entiende. */
    fun hora(iso: String?): String? = NxFormatoCampo.horaIso(iso)

    /**
     * «15:00 a 16:00»: de las horas reales de la ventana; si no vienen, del texto del API pasado a
     * 24 h; y si tampoco, la de oficina.
     */
    fun ventanaTexto(v: ComidaVentanaDto?): String {
        val ini = hora(v?.inicio)
        val fin = hora(v?.fin)
        if (ini != null && fin != null) return "$ini a $fin"
        return v?.texto?.takeIf { it.isNotBlank() }?.let(::horasEn24) ?: VENTANA_OFICINA
    }

    private val RANGO_12H = Regex("""(\d{1,2}):(\d{2})\s*(?:([ap])\.?\s?m\.?)?\s+a\s+(\d{1,2}):(\d{2})\s*([ap])\.?\s?m\.?""", RegexOption.IGNORE_CASE)
    private val HORA_12H = Regex("""(\d{1,2}):(\d{2})\s*([ap])\.?\s?m\.?""", RegexOption.IGNORE_CASE)

    /**
     * Pasa a 24 h las horas «3:00 a 4:00 p.m.» o «4:05 p.m.» de un texto (los mensajes del API vienen
     * en 12 h): «15:00 a 16:00», «16:05». Lo que no es una hora se deja igual.
     */
    fun horasEn24(texto: String): String {
        fun a24(h: Int, m: String, tarde: Boolean): String {
            val h24 = when {
                tarde && h < 12 -> h + 12
                !tarde && h == 12 -> 0
                else -> h
            }
            return "%02d:%s".format(h24, m)
        }
        val conRango = RANGO_12H.replace(texto) { r ->
            val (h1, m1, s1, h2, m2, s2) = r.destructured
            val tarde2 = s2.equals("p", ignoreCase = true)
            // La primera hora hereda la mañana/tarde de la segunda, salvo que así quedara después de ella.
            val tarde1 = if (s1.isNotEmpty()) s1.equals("p", ignoreCase = true) else if (h1.toInt() % 12 > h2.toInt() % 12) false else tarde2
            "${a24(h1.toInt(), m1, tarde1)} a ${a24(h2.toInt(), m2, tarde2)}"
        }
        return HORA_12H.replace(conRango) { r ->
            val (h, m, s) = r.destructured
            a24(h.toInt(), m, s.equals("p", ignoreCase = true))
        }
    }

    const val MIN_JUSTIFICACION = 5
    /** Lo que pide la API para una foto personal. */
    const val MIN_MOTIVO_FUERA = 3
    const val FOTO_ESCRITORIO = "escritorio"
    const val FOTO_PERSONAL = "personal"
    /** Motivos de un toque para quien no está en oficina (Adam, 04-11). */
    val MOTIVOS_FUERA = listOf("En obra", "Con un cliente", "En ruta", "Trabajando en casa")
    const val SALIDA = "salida"
    const val REGRESO = "regreso"

    enum class Filtro(val label: String) {
        TODOS("Todos"),
        PENDIENTES("Por aprobar"),
        DESTIEMPO("Fuera de horario"),
        COMIENDO("En comida"),
        SIN("Sin registrar"),
    }

    fun conteo(filtro: Filtro, resumen: ComidaResumenDto?): Int? {
        val r = resumen ?: return null
        return when (filtro) {
            Filtro.TODOS -> r.total
            Filtro.PENDIENTES -> r.pendientes
            Filtro.DESTIEMPO -> r.aDestiempo
            Filtro.COMIENDO -> r.enComida
            Filtro.SIN -> if (r.total != null && r.registraron != null) r.total - r.registraron else null
        }
    }

    fun filtrar(filas: List<ComidaFilaDto>, filtro: Filtro): List<ComidaFilaDto> = when (filtro) {
        Filtro.TODOS -> filas
        Filtro.PENDIENTES -> filas.filter { it.registro?.revisionEstado == "PENDIENTE" }
        Filtro.DESTIEMPO -> filas.filter { !it.registro?.revisionEstado.isNullOrBlank() }
        Filtro.COMIENDO -> filas.filter { it.registro != null && it.registro.checkoutTime.isNullOrBlank() }
        Filtro.SIN -> filas.filter { it.registro == null }
    }

    /** null cuando fue a tiempo (no requiere aprobación). */
    fun estadoRevision(estado: String?): Tone? = when {
        estado.isNullOrBlank() -> null
        estado == "APROBADA" -> Tone("Justificación aprobada", CoreActivityRules.VERDE, NxGlyph.APPROVED)
        estado == "RECHAZADA" -> Tone("Justificación rechazada", CoreActivityRules.ROJO, NxGlyph.REJECTED)
        else -> Tone("Por aprobar", CoreActivityRules.NARANJA, NxGlyph.WAITING)
    }

    fun estadoFila(registro: ComidaRegistroDto?): Tone = when {
        registro == null -> Tone("Sin registrar")
        registro.checkoutTime.isNullOrBlank() -> Tone("En comida", CoreActivityRules.AZUL, NxGlyph.MEAL)
        else -> Tone("Completa", CoreActivityRules.VERDE, NxGlyph.DONE)
    }

    /** Desfase entre el reloj del servidor y el del teléfono. */
    fun offsetMs(ahoraServidor: String?, nowMs: Long): Long =
        CoreActivityRules.parseInstant(ahoraServidor)?.toEpochMilli()?.minus(nowMs) ?: 0L

    /** La ventana se evalúa con la hora del servidor; sin ventana, manda la bandera del API. */
    fun salidaADestiempo(mi: ComidaMiDiaDto, serverNowMs: Long): Boolean {
        val inicio = CoreActivityRules.parseInstant(mi.ventana?.inicio)?.toEpochMilli()
        val fin = CoreActivityRules.parseInstant(mi.ventana?.fin)?.toEpochMilli()
        if (inicio == null || fin == null) return mi.salidaADestiempo == true
        return serverNowMs < inicio || serverNowMs > fin
    }

    fun regresoADestiempo(mi: ComidaMiDiaDto, serverNowMs: Long): Boolean {
        val limite = CoreActivityRules.parseInstant(mi.ventana?.regresoLimite)?.toEpochMilli()
            ?: return mi.regresoADestiempo == true
        return serverNowMs > limite
    }

    fun minutosDesde(iso: String?, serverNowMs: Long): Long {
        val desde = CoreActivityRules.parseInstant(iso)?.toEpochMilli() ?: return 0
        return ((serverNowMs - desde) / 60_000.0).let { Math.round(it) }.coerceAtLeast(0)
    }

    fun motivoFueraValido(texto: String?): Boolean = (texto?.trim()?.length ?: 0) >= MIN_MOTIVO_FUERA

    fun fotoTipo(enOficina: Boolean): String = if (enOficina) FOTO_ESCRITORIO else FOTO_PERSONAL

    fun tituloCamara(momento: String, enOficina: Boolean): String = when {
        enOficina && momento == SALIDA -> "Foto de tu escritorio limpio"
        enOficina -> "Foto de tu escritorio en orden"
        momento == SALIDA -> "Foto de salida a comer"
        else -> "Foto de regreso de comer"
    }

    fun subtituloCamara(momento: String, enOficina: Boolean): String = when {
        enOficina && momento == SALIDA -> "Déjalo en orden antes de salir: se guarda con la hora en que sales."
        enOficina -> "Al volver a tu lugar: se guarda con la hora en que regresas."
        momento == SALIDA -> "Acomódate y toma la foto: se guarda con la hora en que sales."
        else -> "Toma la foto al volver a tu lugar: se guarda con la hora en que regresas."
    }

    fun justificacionValida(texto: String?): Boolean = (texto?.trim()?.length ?: 0) >= MIN_JUSTIFICACION

    /** El API decide con su hora: si contesta que ya es a destiempo, se pide el motivo. */
    fun pideMotivoPorError(mensaje: String?): Boolean =
        Regex("horario|hora de regreso|por qué", RegexOption.IGNORE_CASE).containsMatchIn(mensaje.orEmpty())

    fun mensajeRegistro(momento: String, conMotivo: Boolean): String = when {
        momento == SALIDA && conMotivo -> "Registraste tu salida a comer: tu justificación quedó por aprobar."
        momento == SALIDA -> "Registraste tu salida a comer: ¡buen provecho!"
        conMotivo -> "Registraste tu regreso: tu justificación quedó por aprobar."
        else -> "Registraste tu regreso de comer."
    }

    /** «Juan Pérez la aprobó: «…»» para la tarjeta propia. */
    fun decisionPropia(registro: ComidaRegistroDto): String? {
        val estado = registro.revisionEstado
        if (estado != "APROBADA" && estado != "RECHAZADA") return null
        val quien = CoreActivityRules.shortName(registro.revisadoPor).ifBlank { "Tu jefe" }
        val verbo = if (estado == "APROBADA") "la aprobó" else "la rechazó"
        val notas = registro.revisionNotas?.takeIf { it.isNotBlank() }?.let { ": «$it»" } ?: "."
        return "$quien $verbo$notas"
    }

    /** «Juan Pérez aprobó: «…»» para la fila del equipo. */
    fun decisionEquipo(registro: ComidaRegistroDto): String? {
        val estado = registro.revisionEstado
        if (estado != "APROBADA" && estado != "RECHAZADA") return null
        val quien = CoreActivityRules.shortName(registro.revisadoPor).ifBlank { "—" }
        val verbo = if (estado == "APROBADA") "aprobó" else "rechazó"
        val notas = registro.revisionNotas?.takeIf { it.isNotBlank() }?.let { ": «$it»" }.orEmpty()
        return "$quien $verbo$notas"
    }

    fun ahoraIso(now: Instant = NxReloj.ahora()): String = now.toString()
}
