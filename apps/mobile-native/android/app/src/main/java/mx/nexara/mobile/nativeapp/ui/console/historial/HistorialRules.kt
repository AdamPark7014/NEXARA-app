package mx.nexara.mobile.nativeapp.ui.console.historial

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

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

    private val DIAS = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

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
     * «Hoy, sábado 28 de noviembre» · «Viernes 27 de noviembre». Con año distinto al de hoy
     * lo lleva: «Viernes 28 de noviembre de 2025».
     */
    fun etiquetaDia(fecha: LocalDate, hoy: LocalDate): String {
        val base = "${DIAS[fecha.dayOfWeek.value - 1]} ${fecha.dayOfMonth} de ${MESES[fecha.monthValue - 1]}"
        val conAnio = if (fecha.year != hoy.year) "$base de ${fecha.year}" else base
        return if (fecha == hoy) "Hoy, $conAnio" else conAnio.replaceFirstChar { it.uppercaseChar() }
    }

    /** «4:12 p.m.» · «12:05 a.m.» (sin depender del idioma del teléfono). */
    fun hora(instante: Instant?, zona: ZoneId = ZONA_MEXICO): String {
        if (instante == null) return ""
        val t = instante.atZone(zona)
        val h12 = (t.hour % 12).let { if (it == 0) 12 else it }
        val sufijo = if (t.hour < 12) "a.m." else "p.m."
        return "$h12:${t.minute.toString().padStart(2, '0')} $sufijo"
    }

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
        OrigenEntrada.REGLA -> e.motor?.let { "Regla $it" } ?: "Regla automática"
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
     * ¿Ya está arriba la nota que se intentó mandar? Si un envío se cortó sin saber si llegó
     * (señal mala), antes de repetirlo se mira si la misma persona ya dejó ese mismo texto.
     * Un minuto de margen hacia atrás por si los relojes no coinciden.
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

    /**
     * Qué hacer antes de mandar una nota, según lo que se sabe de un envío anterior.
     *
     * Un envío que se corta a media petición pudo haber llegado al servidor sin que la respuesta
     * volviera. Antes de repetirlo se lee el historial: si la nota ya está, no se manda otra; si no
     * está, se manda. Y si **no se puede leer** (otra vez sin señal), tampoco se manda: la nota
     * podría quedar guardada dos veces, y guardarla en el teléfono para después no lo evita.
     *
     * @param dudosoDesde cuándo empezó el envío que se cortó; `null` = no hay ninguna duda.
     * @param historial el historial recién leído; `null` = no se pudo leer.
     */
    fun revisarAntesDeEnviar(
        dudosoDesde: Instant?,
        historial: Historial?,
        texto: String,
        autorId: Long?,
    ): RevisionEnvio {
        if (dudosoDesde == null) return RevisionEnvio.Mandar
        if (historial == null || autorId == null) return RevisionEnvio.NoSePudoVerificar
        return if (yaEnviada(historial.entradas, texto, autorId, dudosoDesde)) {
            RevisionEnvio.YaEsta(historial)
        } else {
            RevisionEnvio.Mandar
        }
    }
}

/** Lo que se decide antes de mandar una nota (ver [HistorialRules.revisarAntesDeEnviar]). */
sealed interface RevisionEnvio {
    /** No hay duda, o la nota de un envío anterior no está: se manda. */
    data object Mandar : RevisionEnvio

    /** La nota ya está arriba: se toma esta lista y no se manda otra. */
    data class YaEsta(val historial: Historial) : RevisionEnvio

    /** Un envío anterior pudo llegar y no se pudo comprobar: no se manda; el texto se queda. */
    data object NoSePudoVerificar : RevisionEnvio
}
