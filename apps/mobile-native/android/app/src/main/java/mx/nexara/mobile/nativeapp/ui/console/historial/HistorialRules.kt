package mx.nexara.mobile.nativeapp.ui.console.historial

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo

/** Un día del historial con sus entradas, de la más reciente a la más vieja. */
data class DiaHistorial(
    /** `null` = entradas cuya fecha no se pudo leer. */
    val fecha: LocalDate?,
    val etiqueta: String,
    val entradas: List<EntradaHistorial>,
)

/** Lo que la fila necesita ya resuelto: quién, qué frase, qué se pinta debajo. */
data class VistaEntrada(
    val id: Long,
    val quien: String,
    val frase: String,
    val iniciales: String,
    /** La hizo Nexara sola: el sello va en el color de información. */
    val automatico: Boolean,
    val hora: String,
    val campos: List<CampoHistorial>,
    /** Texto de un comentario (caja hundida). */
    val comentario: String?,
    /** Explicación de una entrada que no es comentario (p. ej. «Salió de…»). */
    val textoSuelto: String?,
    /** «Regla R7 · El responsable anterior se dio de baja.» */
    val origen: String?,
    /** Una nota escrita sin señal que todavía no llegó al servidor: su línea de abajo va en color de aviso. */
    val porEnviar: Boolean = false,
)

enum class ErrorNota { VACIA, LARGA }

/**
 * Reglas del Historial en el teléfono: filtro, agrupado por día, textos y la nota.
 *
 * Todo es puro (sin Android) para probarlo en la JVM. Los días y las horas son **de México**:
 * lo que dice «hoy» aquí es lo mismo que dice en la web, aunque el teléfono tenga otra zona.
 */
object HistorialRules {

    val ZONA_MEXICO: ZoneId = ZoneId.of("America/Mexico_City")

    /** La API acepta de 1 a 500 caracteres tras recortar. */
    const val NOTA_MAX = 500

    private const val SIN_FECHA = "Sin fecha"
    private const val NEXARA = "Nexara"

    /** «sáb 28 nov»: las abreviaturas fijas de la app (no dependen del idioma del teléfono). */
    private val DIA_CORTO = NxFormat.patron("EEE d MMM")

    // ── Filtro y orden ──────────────────────────────────────────────────────

    /** «Cambios» es todo lo que no es un comentario (altas y avisos del sistema incluidos). */
    fun filtrar(entradas: List<EntradaHistorial>, filtro: FiltroHistorial): List<EntradaHistorial> = when (filtro) {
        FiltroHistorial.TODOS -> entradas
        FiltroHistorial.CAMBIOS -> entradas.filter { it.clase != ClaseEntrada.COMENTARIO }
        FiltroHistorial.NOTAS -> entradas.filter { it.clase == ClaseEntrada.COMENTARIO }
    }

    /**
     * De la más reciente a la más vieja; sin fecha al final; a igual hora, la de id mayor primero.
     * Un id repetido se queda una sola vez (la lista de la pantalla los usa como llave).
     */
    fun ordenar(entradas: List<EntradaHistorial>): List<EntradaHistorial> =
        entradas
            .sortedWith(
                compareByDescending<EntradaHistorial> { it.instante ?: Instant.MIN }.thenByDescending { it.id },
            )
            .distinctBy { it.id }

    /** Una entrada nueva (o corregida) entra en su sitio sin repetirse. */
    fun conNueva(entradas: List<EntradaHistorial>, nueva: EntradaHistorial): List<EntradaHistorial> =
        ordenar(entradas.filter { it.id != nueva.id } + nueva)

    // ── Días ────────────────────────────────────────────────────────────────

    fun agrupar(
        entradas: List<EntradaHistorial>,
        hoy: LocalDate,
        zona: ZoneId = ZONA_MEXICO,
    ): List<DiaHistorial> {
        val porDia = LinkedHashMap<LocalDate?, MutableList<EntradaHistorial>>()
        for (e in ordenar(entradas)) {
            val dia = e.instante?.atZone(zona)?.toLocalDate()
            porDia.getOrPut(dia) { mutableListOf() }.add(e)
        }
        return porDia.map { (dia, lista) ->
            DiaHistorial(
                fecha = dia,
                etiqueta = if (dia == null) SIN_FECHA else etiquetaDia(dia, hoy),
                entradas = lista,
            )
        }
    }

    /**
     * «Hoy, sáb 28 nov» · «Vie 27 nov». Con año distinto al de hoy lo lleva: «Vie 28 nov 2025».
     * El formato de fechas de la app: día corto, número y mes corto; nunca el mes en letra completa.
     */
    fun etiquetaDia(fecha: LocalDate, hoy: LocalDate): String {
        val base = DIA_CORTO.format(fecha).replace(".", "")
        val conAnio = if (fecha.year != hoy.year) "$base ${fecha.year}" else base
        return if (fecha == hoy) "Hoy, $conAnio" else conAnio.replaceFirstChar { it.uppercaseChar() }
    }

    /** «16:12» · «00:05»: 24 h, hora de México. Una sola hora por entrada, nunca «4:12 p.m.». */
    fun hora(instante: Instant?, zona: ZoneId = ZONA_MEXICO): String {
        if (instante == null) return ""
        return NxFormatoCampo.hora(instante, zona)
    }

    // ── Textos que llegan escritos por la API ───────────────────────────────

    private val HORA_12 = Regex("""\b(\d{1,2}):(\d{2})\s*([aApP])\.?\s*[mM]\.?""")

    /** «sáb 28 nov, 6:00 p.m.» → «sáb 28 nov, 18:00». Lo que no trae hora de 12 h se deja igual. */
    fun horasA24(texto: String): String = HORA_12.replace(texto) { m ->
        NxFormatoCampo.aHora24("${m.groupValues[1]}:${m.groupValues[2]} ${m.groupValues[3]}m") ?: m.value
    }

    /** Un estatus escrito por la API, dicho con el vocabulario único de la app. */
    private val ESTATUS = listOf(
        Regex("""\ben proceso\b""", RegexOption.IGNORE_CASE) to ("En curso" to "en curso"),
        Regex("""\bpor validar\b""", RegexOption.IGNORE_CASE) to ("En revisión" to "en revisión"),
        Regex("""\bfinalizada\b""", RegexOption.IGNORE_CASE) to ("Terminada" to "terminada"),
    )

    fun vocabulario(texto: String): String {
        var salida = texto
        for ((patron, par) in ESTATUS) {
            salida = patron.replace(salida) { m -> if (m.value.first().isUpperCase()) par.first else par.second }
        }
        return salida
    }

    /** Lo que se enseña de un texto de la API: horas en 24 h y estatus con el vocabulario único. */
    fun presentar(texto: String): String = vocabulario(horasA24(texto))

    // ── Una entrada ─────────────────────────────────────────────────────────

    /** «LG» para «Luis García»; «MR» para «Marco Antonio Rosales» (primera y última palabra). */
    fun iniciales(nombre: String?): String {
        val palabras = nombre?.trim()?.split(Regex("\\s+"))?.filter { it.isNotEmpty() }.orEmpty()
        return when {
            palabras.isEmpty() -> "?"
            palabras.size == 1 -> palabras[0].take(2).uppercase()
            else -> "${palabras.first().first()}${palabras.last().first()}".uppercase()
        }
    }

    /** Sin autor, la hizo Nexara. */
    fun quien(e: EntradaHistorial): String = when {
        e.autorNombre != null -> e.autorNombre
        e.hayAutor -> "Alguien del equipo"
        else -> NEXARA
    }

    /**
     * La línea de origen de lo automático: «Regla R7 · El responsable anterior se dio de baja.».
     * Lo hecho por una persona desde la web o la app no lleva línea de origen.
     */
    private fun prefijoDeOrigen(e: EntradaHistorial): String? = when (e.origen) {
        // El código interno de la regla («R7») no le dice nada a quien lo lee: solo «automático».
        OrigenEntrada.REGLA -> "Regla automática"
        OrigenEntrada.IA -> "Asistente de Nexara" + (e.motor?.let { " ($it)" } ?: "")
        OrigenEntrada.SISTEMA -> e.motor?.let { "Proceso $it" }
        else -> null
    }

    fun vista(e: EntradaHistorial, zona: ZoneId = ZONA_MEXICO): VistaEntrada {
        val quien = quien(e)
        val prefijo = prefijoDeOrigen(e)
        val esComentario = e.clase == ClaseEntrada.COMENTARIO
        return VistaEntrada(
            id = e.id,
            quien = quien,
            frase = e.titulo,
            iniciales = if (e.hayAutor) iniciales(e.autorNombre) else "N",
            automatico = !e.hayAutor,
            hora = hora(e.instante, zona),
            campos = e.campos,
            comentario = if (esComentario) e.nota else null,
            textoSuelto = if (!esComentario && prefijo == null) e.nota else null,
            origen = when {
                prefijo == null -> null
                esComentario -> prefijo
                else -> listOfNotNull(prefijo, e.nota).joinToString(" · ")
            },
        )
    }

    /** Para el lector de pantalla: el campo se dice completo, sin flecha ni tachado. */
    fun descripcionDeCampo(c: CampoHistorial): String =
        "${c.etiqueta}: antes ${c.antes ?: "sin dato"}, ahora ${c.despues ?: "sin dato"}"

    // ── Encabezado ──────────────────────────────────────────────────────────

    private const val REFERENCIA_MAX = 80

    /** «AN-0407 · Instalar 14 cámaras»: lo que ubica de qué registro es el historial. `null` si no hay nada. */
    fun referencia(folio: String?, titulo: String?): String? {
        val partes = listOfNotNull(folio?.trim()?.takeIf { it.isNotEmpty() }, titulo?.trim()?.takeIf { it.isNotEmpty() })
        if (partes.isEmpty()) return null
        val texto = partes.joinToString(" · ")
        return if (texto.length <= REFERENCIA_MAX) texto else texto.take(REFERENCIA_MAX - 1).trimEnd() + "…"
    }

    /** «6 movimientos» · «1 movimiento» · con filtro, «2 de 6 movimientos». Sin entradas, vacío. */
    fun contador(total: Int, mostradas: Int): String = when {
        total <= 0 -> ""
        mostradas != total -> "$mostradas de $total movimientos"
        total == 1 -> "1 movimiento"
        else -> "$total movimientos"
    }

    /** Qué decir cuando el filtro no deja nada pero sí hay historial. */
    fun sinResultados(filtro: FiltroHistorial, puedeComentar: Boolean): String = when (filtro) {
        FiltroHistorial.NOTAS ->
            if (puedeComentar) "Todavía no hay notas. Escribe la primera abajo." else "Todavía no hay notas."
        FiltroHistorial.CAMBIOS -> "No hay cambios registrados."
        FiltroHistorial.TODOS -> ""
    }

    // ── La nota ─────────────────────────────────────────────────────────────

    fun notaParaEnviar(texto: String): String = texto.trim()

    fun validarNota(texto: String): ErrorNota? {
        val limpia = texto.trim()
        return when {
            limpia.isEmpty() -> ErrorNota.VACIA
            limpia.length > NOTA_MAX -> ErrorNota.LARGA
            else -> null
        }
    }

    /** Solo cuando se pasa del tope: una nota en blanco no se avisa, simplemente no se puede mandar. */
    fun mensajeDeNota(texto: String): String? =
        if (validarNota(texto) == ErrorNota.LARGA) {
            "Máximo $NOTA_MAX caracteres: llevas ${texto.trim().length}."
        } else {
            null
        }

    /**
     * ¿Ya está arriba la nota que salió de la cola? Se usa para saber si una nota guardada en el
     * teléfono llegó (la misma persona dejó ese mismo texto) o si la cola la desechó.
     *
     * [desde] es cuándo se guardó en el teléfono. Si el envío se cortó a media petición, el servidor
     * pudo guardarla unos segundos **antes** (hasta lo que tarda en agotarse la espera, 22 s):
     * por eso el minuto de margen hacia atrás, que también cubre relojes que no coinciden.
     */
    fun yaEnviada(
        entradas: List<EntradaHistorial>,
        texto: String,
        autorId: Long?,
        desde: Instant,
    ): Boolean {
        if (autorId == null) return false
        val buscado = notaParaEnviar(texto)
        if (buscado.isEmpty()) return false
        val limite = desde.minusSeconds(60)
        return entradas.any { e ->
            e.clase == ClaseEntrada.COMENTARIO &&
                e.autorId == autorId &&
                e.nota?.trim() == buscado &&
                (e.instante == null || !e.instante.isBefore(limite))
        }
    }
}
