package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.MinutaParaLeerDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Una reunión de cerca, sin Android (se prueba en la JVM: `PanelReunionTest`). Espejo de la web (`PanelReunion.tsx`,
 * `LoQueSeDijo.tsx`, `PorAprobar.tsx` y `reuniones-tablero.ts`): qué se lee de la minuta, qué se le puede hacer y cómo
 * salió «Aprobar y repartir».
 */
object PanelReunion {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val ES: Locale = Locale.forLanguageTag("es-MX")

    /** Lo que da el servidor para arrepentirse (`DESHACER_SEG` de la web). La cuenta la lleva el teléfono. */
    const val SEGUNDOS_PARA_DESHACER = 10

    /** Puntos que se ven antes de «Ver más». */
    const val MAX_PUNTOS = 6

    /** Cuánto se queda dicho «Minuta repartida» a quien vuelve a abrirla. */
    private val RECIEN: Duration = Duration.ofMinutes(5)

    /** Lo que hace falta saber para decidir la insignia y las acciones. */
    data class Contexto(
        val conduce: Boolean,
        val estado: String?,
        /** AAAA-MM-DD. */
        val dia: String,
        val hoy: String,
        /** Ya hay minuta escrita (borrador o aprobada). */
        val minuta: Boolean = false,
        val aprobada: Boolean = false,
        /** Aprobada y contando los segundos para repartirse. */
        val repartiendo: Boolean = false,
        /** Se está grabando en este teléfono. */
        val enVivo: Boolean = false,
        val enCurso: Boolean = false,
        /** Hay grabación en el servidor. */
        val existe: Boolean = false,
        val partes: Int = 0,
        val tramos: Int = 0,
        /** El `minuta` de la fila: GRABANDO, POR_APROBAR… */
        val estadoMinuta: String? = null,
        val puedeBorrar: Boolean = false,
        /** El servidor dice en qué va la minuta; uno anterior al 24-12-2026, no. */
        val conMinuta: Boolean = true,
    ) {
        val porAprobar: Boolean get() = minuta && !aprobada && estado != "CANCELADA"

        /** Conduce, no está cancelada y nada la tiene ocupada. */
        val puedeTocar: Boolean get() = conduce && estado != "CANCELADA" && !enVivo && !repartiendo
        val porVenir: Boolean get() = estado == "PROGRAMADA" && dia >= hoy
    }

    // ── De lo que contesta el servidor a lo que se ve ───────────────────────────────────────────

    /** La minuta escrita: la de la grabación para quien conduce, la de solo leer para los demás. */
    fun minutaDe(g: EstadoGrabacionDto?, leer: MinutaParaLeerDto?): MinutaDto? =
        if (g?.existe == true) g.minuta.takeIf { g.estado == "LISTA" } else leer?.takeIf { it.existe == true }?.minuta

    fun aprobadaAt(g: EstadoGrabacionDto?, leer: MinutaParaLeerDto?): String? =
        if (g?.existe == true) g.acuerdosConfirmadosAt else leer?.takeIf { it.existe == true }?.acuerdosConfirmadosAt

    fun contexto(
        r: ReunionDetalleDto,
        g: EstadoGrabacionDto?,
        leer: MinutaParaLeerDto?,
        hoy: String,
        conduce: Boolean,
        enVivo: Boolean,
        puedeBorrar: Boolean,
    ): Contexto {
        val existente = g?.takeIf { it.existe == true }
        val ahora = estadoDeLaGrabacion(existente?.estado ?: leer?.takeIf { it.existe == true }?.estado)
        return Contexto(
            conduce = conduce,
            estado = r.estado,
            dia = ReunionesTablero.claveDia(r.fecha),
            hoy = hoy,
            minuta = minutaDe(g, leer) != null,
            aprobada = aprobadaAt(g, leer) != null,
            repartiendo = existente?.repartirAt != null,
            enVivo = enVivo,
            // Se abrió mientras se grababa en persona y ya se concluyó: no sigue en curso.
            enCurso = r.enCurso == true && !(ahora != null && r.minuta == "GRABANDO" && r.medio == "PERSONA"),
            existe = existente != null,
            partes = existente?.total ?: 0,
            tramos = existente?.totalNotas ?: 0,
            estadoMinuta = ahora ?: r.minuta,
            puedeBorrar = puedeBorrar,
            conMinuta = r.acceso != null,
        )
    }

    /** La grabación se consulta sola cada pocos segundos: si ya se escribe o falló, manda sobre lo que traía la reunión al abrirla. */
    private fun estadoDeLaGrabacion(estado: String?): String? = when (estado) {
        "CONCLUYENDO" -> "ESCRIBIENDO"
        "ERROR" -> "ERROR"
        else -> null
    }

    fun duracionMin(r: ReunionDetalleDto, g: EstadoGrabacionDto?): Int? =
        g?.duracionMs?.takeIf { it > 0 }?.let { (it / 60_000.0).roundToInt() } ?: r.duracionMin

    /** En qué va, para quien no conduce; nada si ya se puede leer o si nadie la grabó. */
    fun textoParaLector(leer: MinutaParaLeerDto?): String? = when {
        leer?.existe != true || leer.estado == "LISTA" -> null
        leer.estado == "ERROR" -> "La minuta no se pudo escribir. Quien conduce la reunión puede volver a intentarlo."
        leer.estado == "GRABANDO" -> "La minuta se escribe al concluir la reunión."
        else -> "NEXARA está escribiendo la minuta."
    }

    /** Cuánto de la grabación ya está en texto, de 0 a 1. */
    fun avance(g: EstadoGrabacionDto): Float {
        val total = g.total ?: 0
        return if (total <= 0) 1f else ((g.listas ?: 0).toFloat() / total).coerceIn(0f, 1f)
    }

    fun textoEscribiendo(g: EstadoGrabacionDto?): String =
        if ((g?.pendientes ?: 0) > 0) {
            "Pasando a texto lo último de la grabación."
        } else {
            "NEXARA está ordenando los temas y los acuerdos. Suele tardar uno o dos minutos; puedes ver otra cosa y volver."
        }

    /** En qué va la grabación, cuando no se está grabando en este teléfono. */
    enum class Momento {
        /** Nada que decir: ya hay minuta, es una llamada o nadie la ha grabado. */
        NADA,

        /** Se puede grabar, o usar las notas. */
        SIN_MINUTA,

        /** La están grabando en otro teléfono o en la web. */
        EN_OTRO_LADO,

        /** Quedó abierta (la app se cerró, se salió antes): se sigue o se concluye con lo que hay. */
        RETOMAR,
        ESCRIBIENDO,
        FALLA,

        /** Hay minuta, pero en el teléfono quedó audio sin subir. */
        FALTA_SUBIR,
    }

    fun momento(r: ReunionDetalleDto, g: EstadoGrabacionDto?, partesEnTelefono: Int): Momento = when {
        r.estado == "CANCELADA" -> Momento.NADA
        g?.existe == true -> when {
            g.estado == "GRABANDO" -> if (r.enCurso == true && partesEnTelefono == 0) Momento.EN_OTRO_LADO else Momento.RETOMAR
            g.estado == "CONCLUYENDO" -> Momento.ESCRIBIENDO
            g.estado == "ERROR" || g.minuta == null -> Momento.FALLA
            partesEnTelefono > 0 -> Momento.FALTA_SUBIR
            else -> Momento.NADA
        }
        partesEnTelefono > 0 -> Momento.RETOMAR
        g == null || r.medio == "LLAMADA" || r.enCurso == true -> Momento.NADA
        else -> Momento.SIN_MINUTA
    }

    // ── Encabezado ──────────────────────────────────────────────────────────────────────────────

    fun insignia(c: Contexto): ReunionesTablero.Insignia = when {
        c.enVivo -> ReunionesTablero.Insignia("Grabando", NxTone.Danger)
        c.minuta && c.repartiendo -> ReunionesTablero.Insignia("Repartiéndose", NxTone.Info)
        c.porAprobar -> ReunionesTablero.Insignia("Por aprobar", NxTone.Warning)
        else -> ReunionesTablero.insignia(c.estado, c.estadoMinuta, c.enCurso, c.dia, c.hoy, c.conMinuta)
    }

    /** «Ayer 9:00 · 34 min · videollamada · transcrita en nuestro servidor». */
    fun linea(dia: String, hora: String?, hoy: String, duracionMin: Int?, medio: String?, fuente: String?): String = listOfNotNull(
        listOf(ReunionesTablero.rotuloDia(dia, hoy), ReunionesTablero.horaCorta(hora)).filter { it.isNotEmpty() }.joinToString(" "),
        duracionMin?.takeIf { it > 0 }?.let { "$it min" },
        ReunionesTablero.textoMedio(medio)?.lowercase(ES),
        when (fuente) {
            null -> null
            "transcripcion" -> "transcrita en nuestro servidor"
            else -> "escrita con las notas"
        },
    ).joinToString(" · ")

    // ── Lo que se puede hacer ───────────────────────────────────────────────────────────────────

    enum class Accion(val etiqueta: String, val peligro: Boolean = false) {
        PDF("Descargar PDF"),
        EDITAR("Editar la reunión"),
        CORREO("Mandar por correo"),
        TRANSCRIPCION("Ver la transcripción"),
        NOTAS("Notas por tramo"),
        REESCRIBIR("Volver a escribir la minuta"),
        REALIZADA("Marcar como realizada"),
        CANCELAR("Cancelar la reunión", peligro = true),
        BORRAR("Borrar la grabación", peligro = true),
    }

    fun etiqueta(a: Accion, conMinuta: Boolean): String = if (a == Accion.PDF && !conMinuta) "Descargar la hoja en PDF" else a.etiqueta

    fun acciones(c: Contexto): List<Accion> = buildList {
        val programada = c.estado == "PROGRAMADA" && !c.enCurso
        add(Accion.PDF)
        if (c.puedeTocar) add(Accion.EDITAR)
        if (c.conduce && c.minuta && c.aprobada) add(Accion.CORREO)
        if (c.conduce && c.existe && !c.enVivo && c.partes > 0) add(Accion.TRANSCRIPCION)
        if (c.conduce && c.existe && c.tramos > 0 && c.minuta) add(Accion.NOTAS)
        if (c.puedeTocar && c.minuta && !c.aprobada) add(Accion.REESCRIBIR)
        if (c.puedeTocar && programada && c.dia <= c.hoy) add(Accion.REALIZADA)
        if (c.puedeTocar && programada) add(Accion.CANCELAR)
        if (c.puedeTocar && c.existe && c.puedeBorrar) add(Accion.BORRAR)
    }

    // ── La minuta ───────────────────────────────────────────────────────────────────────────────

    data class Asunto(val nombre: String, val resumen: String, val minutos: Int?)

    fun mismoAsunto(a: String?, b: String?): Boolean = !a.isNullOrBlank() && a.trim().equals(b?.trim(), ignoreCase = true)

    /** Cada empresa o proyecto que se trató; las minutas viejas no los traen y se sacan de sus temas. */
    fun asuntosDe(m: MinutaDto): List<Asunto> {
        val todos = m.asuntos.orEmpty().map { Asunto(it.nombre.orEmpty().trim(), it.resumen.orEmpty(), it.minutos?.takeIf { n -> n > 0 }) } +
            (m.temas.orEmpty().map { it.asunto } + m.acuerdos.orEmpty().map { it.asunto }).map { Asunto(it.orEmpty().trim(), "", null) }
        return todos.filter { it.nombre.isNotEmpty() }.distinctBy { it.nombre.lowercase(ES) }
    }

    /** Lo que se lee primero: lo más importante o, con un asunto elegido, solo lo de ese. */
    fun puntos(m: MinutaDto, asunto: String?): List<String> {
        val elegido = asunto?.let { q -> asuntosDe(m).find { mismoAsunto(it.nombre, q) } }
        if (elegido != null) {
            val temas = m.temas.orEmpty().filter { mismoAsunto(it.asunto, elegido.nombre) }
                .map { t -> if (t.conclusion.isNullOrBlank()) t.titulo.orEmpty() else "${t.titulo.orEmpty()}: ${t.conclusion}" }
            return (listOf(elegido.resumen) + temas).filter { it.isNotBlank() }
        }
        return m.loMasImportante.orEmpty().filter { it.isNotBlank() }.ifEmpty { listOfNotNull(m.resumenEjecutivo?.trim()?.ifEmpty { null }) }
    }

    /** Lo que dice «Escuchar»: el resumen, lo más importante y los acuerdos (qué y a quién). */
    fun guionDeVoz(titulo: String, m: MinutaDto, acuerdos: List<Pair<String, String?>>): String {
        fun punto(t: String?): String? {
            val limpio = t?.trim().orEmpty()
            return if (limpio.isEmpty()) null else if (limpio.last() in ".!?") limpio else "$limpio."
        }
        val importante = m.loMasImportante.orEmpty().mapNotNull(::punto)
        val dichos = acuerdos.mapNotNull { (que, quien) -> punto(if (quien.isNullOrBlank()) que else "${ReunionesTablero.primerNombre(quien)}: $que") }
        return buildList {
            add(punto(titulo))
            add(punto(m.resumenEjecutivo))
            if (importante.isNotEmpty()) add("Lo más importante.")
            addAll(importante)
            if (dichos.isNotEmpty()) add("Acuerdos.")
            addAll(dichos)
        }.filterNotNull().joinToString(" ")
    }

    /** La voz del teléfono tiene tope por texto: se le da frase por frase, y las muy largas se parten en un espacio. */
    fun enFrases(texto: String, max: Int = 400): List<String> = buildList {
        for (f in texto.replace(Regex("\\s+"), " ").split(Regex("(?<=[.;:!?])\\s+"))) {
            var resto = f.trim()
            while (resto.length > max) {
                val corte = resto.lastIndexOf(' ', max).takeIf { it > 0 } ?: max
                add(resto.take(corte).trim())
                resto = resto.drop(corte).trim()
            }
            if (resto.isNotEmpty()) add(resto)
        }
    }

    // ── Aprobar y repartir ──────────────────────────────────────────────────────────────────────

    data class Aviso(val titulo: String, val texto: String, val tono: NxTone)

    fun textoReparto(quedan: Int, tardada: Boolean): String = when {
        quedan > 0 -> "Se reparte en $quedan ${if (quedan == 1) "segundo" else "segundos"}."
        tardada -> "Sigue repartiéndose. Puedes ver otra cosa: aquí queda cómo salió."
        else -> "Repartiendo los acuerdos, las actividades y el correo."
    }

    private fun contar(n: Int?, uno: String, varios: String): String = "${n ?: 0} ${if (n == 1) uno else varios}"

    /** Cómo salió el reparto. Lo bueno se dice solo recién hecho; lo que falló se queda dicho. */
    fun comoSalio(r: RepartoDto?, aprobadaAt: String?, ahora: Instant): Aviso? {
        if (r == null) return null
        if (r.incompleto == true) {
            return Aviso("El reparto se cortó a la mitad", "Revisa abajo qué acuerdos quedaron y registra los que falten.", NxTone.Warning)
        }
        val res = r.resultado ?: return null
        val errores = res.errores.orEmpty().filter { it.isNotBlank() }
        val recien = aprobadaAt?.let { runCatching { Duration.between(Instant.parse(it), ahora) < RECIEN }.getOrNull() } ?: false
        if (errores.isEmpty() && !recien) return null
        val partes = listOfNotNull(
            contar(res.guardados, "acuerdo guardado", "acuerdos guardados"),
            contar(res.actividades, "actividad creada", "actividades creadas"),
            if (r.correo == true) "correo a ${contar(res.enviados, "persona", "personas")}" else null,
        ).joinToString(", ")
        return if (errores.isEmpty()) {
            Aviso("Minuta repartida", "$partes.", NxTone.Success)
        } else {
            Aviso("Se repartió, con pendientes", "$partes. No se pudo: ${errores.take(3).joinToString("; ")}.", NxTone.Warning)
        }
    }

    /** «La aprobó Christian Pozo el 16 dic, 12:30». */
    fun quienAprobo(quien: String?, at: String?): String? {
        val t = at?.let { runCatching { Instant.parse(it).atZone(MX) }.getOrNull() } ?: return null
        val cuando = t.format(DateTimeFormatter.ofPattern("d MMM, H:mm", ES)).replace(".", "")
        return if (quien.isNullOrBlank()) "Aprobada el $cuando" else "La aprobó ${quien.trim()} el $cuando"
    }
}
