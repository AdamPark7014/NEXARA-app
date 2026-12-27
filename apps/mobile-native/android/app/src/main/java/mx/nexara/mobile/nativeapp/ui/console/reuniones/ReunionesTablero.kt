package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.AccesoTableroDto
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.CifrasReunionesDto
import mx.nexara.mobile.nativeapp.data.api.FaltaEnReunionDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.TableroReunionesDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Lo que se lee en la pantalla de Reuniones, sin Android (se prueba en la JVM: `ReunionesTableroTest`). Espejo de
 * `apps/web/lib/reuniones-tablero.ts`: el día de cada renglón, su línea de apoyo, su insignia, lo que está pasando ahora
 * y los filtros. Las fechas de una reunión son un día (medianoche UTC) y «hoy» lo dice el servidor en hora de México.
 */
object ReunionesTablero {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val ES: Locale = Locale.forLanguageTag("es-MX")

    /** Hasta dónde se asoma la agenda (lo mismo que `DIAS_AGENDA` del servidor). */
    private const val DIAS_AGENDA = 45L

    /** El servidor corta la lista de reuniones aquí: si llega llena, hay más antiguas. */
    const val TOPE_LISTA = 200

    /** Las llamadas llegan de 30 en 30. */
    const val TANDA_LLAMADAS = 30

    data class Insignia(val texto: String, val tono: NxTone)

    // ── El día ──────────────────────────────────────────────────────────────────────────────────

    fun claveDia(iso: String?): String = iso.orEmpty().take(10)

    private fun fecha(clave: String): LocalDate? = runCatching { LocalDate.parse(clave) }.getOrNull()

    private fun formato(d: LocalDate, patron: String): String = d.format(DateTimeFormatter.ofPattern(patron, ES)).replace(".", "").replace(",", "")

    /** «vie 18 dic»; vacío si no hay fecha. */
    fun diaCorto(clave: String): String = fecha(clave)?.let { formato(it, "EEE d MMM") }.orEmpty()

    /** «Hoy», «Mañana», «Ayer» o «Jueves 17 dic» (con año si no es el de hoy). */
    fun rotuloDia(clave: String, hoy: String): String {
        val d = fecha(clave) ?: return "Sin fecha"
        val h = fecha(hoy)
        return when (d) {
            h -> "Hoy"
            h?.plusDays(1) -> "Mañana"
            h?.minusDays(1) -> "Ayer"
            else -> formato(d, if (h == null || h.year == d.year) "EEEE d MMM" else "EEEE d MMM yyyy").replaceFirstChar { it.titlecase(ES) }
        }
    }

    /** «9:00» a partir de «09:00». */
    fun horaCorta(hora: String?): String = hora?.trim().orEmpty().replace(Regex("^0(?=\\d)"), "")

    data class GrupoDeDia<T>(val clave: String, val titulo: String, val filas: List<T>)

    fun <T> porDia(filas: List<T>, hoy: String, clave: (T) -> String): List<GrupoDeDia<T>> =
        filas.groupBy(clave).map { (k, v) -> GrupoDeDia(k, rotuloDia(k, hoy), v) }

    private fun contar(n: Int, uno: String, varios: String = "${uno}s"): String = if (n == 1) "1 $uno" else "$n $varios"

    /** El primer nombre, con mayúscula. */
    fun primerNombre(nombre: String?): String =
        nombre?.trim()?.split(Regex("\\s+"))?.firstOrNull().orEmpty().replaceFirstChar { it.titlecase(ES) }

    // ── Las cifras de arriba ────────────────────────────────────────────────────────────────────

    const val CIFRA_AGENDA = "agenda"
    const val CIFRA_LLAMADAS = "llamadas"
    const val CIFRA_POR_APROBAR = "por-aprobar"
    const val CIFRA_ACUERDOS = "acuerdos"

    /** Las de hoy; cada una lleva a su lista. Las minutas por aprobar solo le tocan a quien convoca. */
    fun cifras(t: TableroReunionesDto?): List<NxMetric> {
        val c = t?.cifras ?: return emptyList()
        fun cifra(clave: String, n: Int?, uno: String, varios: String) = NxMetric(clave = clave, etiqueta = if (n == 1) uno else varios, valor = "${n ?: 0}")
        return listOfNotNull(
            cifra(CIFRA_AGENDA, c.reunionesHoy, "reunión hoy", "reuniones hoy"),
            cifra(CIFRA_LLAMADAS, c.llamadasAtendidasHoy, "llamada atendida", "llamadas atendidas"),
            cifra(CIFRA_POR_APROBAR, c.minutasPorAprobar, "minuta por aprobar", "minutas por aprobar").takeIf { t.acceso?.convocar == true },
            cifra(CIFRA_ACUERDOS, c.acuerdosAbiertos, "acuerdo abierto", "acuerdos abiertos"),
        )
    }

    // ── Un renglón ──────────────────────────────────────────────────────────────────────────────

    /** «Videollamada», «Llamada» o «En persona»; `null` si el servidor todavía no lo dice. */
    fun textoMedio(medio: String?): String? = when (medio) {
        "VIDEO" -> "Videollamada"
        "LLAMADA" -> "Llamada"
        "PERSONA" -> "En persona"
        else -> null
    }

    /** «En persona · 34 min · 6 personas», «Timbra a 6 personas en su app a las 17:00». */
    fun lineaDeFila(r: ReunionDto, hoy: String, ahora: AhoraReunionDto? = null, yo: Long? = null): String {
        val medio = textoMedio(r.medio)
        val gente = r.asistentes?.takeIf { it > 0 }?.let { contar(it, "persona") }
        if (ahora != null) return junta(medio, if (ahora.llamadaId != null) "${ahora.dentro.orEmpty().size} dentro" else gente)
        val clave = claveDia(r.fecha)
        val deQue = r.deQueEs?.takeIf { it.destino != null && it.destino != "INTERNA" }?.nombre?.trim()?.ifEmpty { null }
        if (r.estado == "PROGRAMADA" && clave >= hoy) {
            if (clave == hoy && r.medio == "VIDEO" && !r.horaInicio.isNullOrBlank() && gente != null) {
                return "Timbra a $gente en su app a las ${horaCorta(r.horaInicio)}"
            }
            if (deQue == null && yo != null && r.facilitador?.id == yo) return junta(medio, gente, "la convocaste tú")
            return junta(medio, gente, deQue ?: primerNombre(r.facilitador?.nombre).ifEmpty { null }?.let { "la convocó $it" })
        }
        return junta(medio, r.duracionMin?.takeIf { it > 0 }?.let { "$it min" }, gente, deQue)
    }

    private fun junta(vararg partes: String?): String = partes.filterNot { it.isNullOrBlank() }.joinToString(" · ")

    /** Lo que el título del día y la hora ya dicen: en la agenda no se repite. */
    val SOBRAN_EN_AGENDA = setOf("Mañana", "Programada")

    fun insigniaDeFila(r: ReunionDto, hoy: String): Insignia = insignia(r.estado, r.minuta, r.enCurso == true, claveDia(r.fecha), hoy, conMinuta = r.medio != null)

    /** [conMinuta] en falso: el servidor es anterior y no dice en qué va la minuta, así que no se afirma que no la tiene. */
    fun insignia(estado: String?, minuta: String?, enCurso: Boolean, clave: String, hoy: String, conMinuta: Boolean = true): Insignia {
        if (estado == "CANCELADA") return Insignia("Cancelada", NxTone.Neutral)
        if (enCurso) return Insignia("En curso", NxTone.Success)
        when (minuta) {
            "POR_APROBAR" -> return Insignia("Minuta por aprobar", NxTone.Warning)
            "REPARTIENDO" -> return Insignia("Repartiéndose", NxTone.Info)
            "ESCRIBIENDO" -> return Insignia("Escribiendo la minuta", NxTone.Info)
            "SIN_CONCLUIR" -> return Insignia("Sin concluir", NxTone.Warning)
            "ERROR" -> return Insignia("Minuta con error", NxTone.Danger)
            "APROBADA", "A_MANO" -> return Insignia("Minuta lista", NxTone.Success)
        }
        if (estado == "PROGRAMADA") {
            if (clave.isNotEmpty() && clave == fecha(hoy)?.plusDays(1)?.toString()) return Insignia("Mañana", NxTone.Neutral)
            return if (clave >= hoy) Insignia("Programada", NxTone.Info) else Insignia("Sin cerrar", NxTone.Neutral)
        }
        return if (conMinuta) Insignia("Sin minuta", NxTone.Neutral) else Insignia("Realizada", NxTone.Neutral)
    }

    // ── Pestaña Minutas ─────────────────────────────────────────────────────────────────────────

    enum class FiltroMinutas(val etiqueta: String, val pasa: (ReunionDto) -> Boolean) {
        TODAS("Todas", { true }),
        POR_APROBAR("Por aprobar", { it.estado != "CANCELADA" && it.minuta in setOf("POR_APROBAR", "REPARTIENDO") }),
        POR_TERMINAR("Por terminar", { it.estado != "CANCELADA" && it.minuta in setOf("SIN_CONCLUIR", "ERROR", "ESCRIBIENDO", "GRABANDO") }),
        LISTAS("Listas", { it.minuta == "APROBADA" || it.minuta == "A_MANO" }),
        SIN_MINUTA("Sin minuta", { it.estado != "CANCELADA" && it.minuta == null }),
    }

    /** Los filtros con cuántas hay; los que no tienen ninguna no se enseñan (salvo «Todas» y el elegido). */
    fun filtrosDeMinutas(filas: List<ReunionDto>, elegido: FiltroMinutas): List<Pair<FiltroMinutas, Int>> =
        FiltroMinutas.entries.map { f -> f to filas.count(f.pasa) }.filter { (f, n) -> n > 0 || f == FiltroMinutas.TODAS || f == elegido }

    /** En Minutas van las que ya pasaron; las de hoy que faltan están en la agenda. */
    fun yaPaso(r: ReunionDto, hoy: String): Boolean = r.minuta != null || r.estado != "PROGRAMADA" || claveDia(r.fecha) < hoy

    private fun plano(t: String): String = Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()

    /** Por título, de qué fue, quién la condujo o quién estuvo. */
    fun buscar(filas: List<ReunionDto>, texto: String): List<ReunionDto> {
        val q = plano(texto.trim())
        if (q.isEmpty()) return filas
        return filas.filter { r ->
            plano((listOf(r.titulo, r.deQueEs?.nombre, r.facilitador?.nombre) + r.personas.orEmpty().map { it.nombre }).filterNotNull().joinToString(" ")).contains(q)
        }
    }

    /** Refrescar trae las más nuevas: las antiguas que ya se pidieron se quedan, sin repetir. */
    fun juntarMinutas(previas: List<ReunionDto>, nuevas: List<ReunionDto>): List<ReunionDto> {
        val corte = nuevas.lastOrNull()?.let { claveDia(it.fecha) } ?: ""
        val ids = nuevas.mapTo(HashSet()) { it.id }
        return nuevas + previas.filter { it.id !in ids && claveDia(it.fecha) <= corte }
    }

    /** Lo que falta aprobar y no se ve en la agenda porque fue otro día. */
    fun avisoDeOtrosDias(porAprobar: Int?, agenda: List<ReunionDto>): String? {
        val n = (porAprobar ?: 0) - agenda.count { it.minuta == "POR_APROBAR" }
        return when {
            n <= 0 -> null
            n == 1 -> "1 minuta de otro día está por aprobar."
            else -> "$n minutas de otros días están por aprobar."
        }
    }

    // ── Ahora ───────────────────────────────────────────────────────────────────────────────────

    /** Algo está pasando o escribiéndose: se mira cada pocos segundos; si no, de vez en cuando. */
    fun seMueve(ahora: List<AhoraReunionDto>, agenda: List<ReunionDto>): Boolean =
        ahora.isNotEmpty() || agenda.any { it.minuta == "ESCRIBIENDO" || it.minuta == "REPARTIENDO" }

    /** Minutos desde que empezó; con el reloj del teléfono atrasado, cero. */
    fun minutosDesde(desde: String?, ahora: Instant): Long =
        desde?.let { runCatching { Duration.between(Instant.parse(it), ahora).toMinutes() }.getOrNull() }?.coerceAtLeast(0) ?: 0

    fun insigniaAhora(a: AhoraReunionDto, ahora: Instant): Insignia = when {
        a.sonando == true -> Insignia("Sonando", NxTone.Info)
        a.grabando == true && a.llamadaId == null -> Insignia("Grabando · ${minutosDesde(a.desde, ahora)} min", NxTone.Success)
        else -> Insignia("En curso · ${minutosDesde(a.desde, ahora)} min", NxTone.Success)
    }

    /** «17:00 · videollamada · la convocó Christian». */
    fun lineaAhora(a: AhoraReunionDto): String =
        junta(horaCorta(a.horaInicio), textoMedio(a.medio)?.lowercase(ES), primerNombre(a.convoco).ifEmpty { null }?.let { "la convocó $it" })

    /** «2 dentro · Karen no ha entrado». */
    fun quienesAhora(a: AhoraReunionDto): String {
        val faltan = a.faltan.orEmpty().map { primerNombre(it.nombre) }
        val falta = when (faltan.size) {
            0 -> null
            1 -> "${faltan[0]} no ha entrado"
            2 -> "${faltan[0]} y ${faltan[1]} no han entrado"
            else -> "faltan ${faltan.size}"
        }
        val dentro = a.dentro.orEmpty().size
        return junta(if (a.llamadaId != null) "$dentro dentro" else contar(dentro, "persona"), falta)
    }

    fun textoTimbrar(p: FaltaEnReunionDto, faltan: Int): String = when {
        p.sonando == true -> "Sonando a ${primerNombre(p.nombre)}"
        faltan == 1 -> "Timbrarle otra vez"
        else -> "Timbrar a ${primerNombre(p.nombre)}"
    }

    // ── Pestaña Llamadas ────────────────────────────────────────────────────────────────────────

    private fun enMexico(iso: String?) = iso?.let { runCatching { Instant.parse(it).atZone(MX) }.getOrNull() }

    /** El día de una llamada en México, `AAAA-MM-DD`. */
    fun diaDeLlamada(iso: String?): String = enMexico(iso)?.toLocalDate()?.toString().orEmpty()

    fun horaDeLlamada(iso: String?): String = enMexico(iso)?.format(DateTimeFormatter.ofPattern("H:mm")).orEmpty()

    /** «6 min», «1 h 5 min», «40 s». */
    fun duracionDe(seg: Int?): String? {
        if (seg == null) return null
        if (seg < 60) return "$seg s"
        val min = (seg / 60.0).roundToInt()
        return if (min < 60) "$min min" else "${min / 60} h" + if (min % 60 > 0) " ${min % 60} min" else ""
    }

    fun viva(f: LlamadaHistorialDto): Boolean = f.estado == "SONANDO" || f.estado == "EN_CURSO" || f.estado == "RECEPCION"

    /** De quién es la llamada: la reunión, el cliente o los demás que estuvieron. */
    fun tituloDeLlamada(f: LlamadaHistorialDto, yo: Long): String {
        if (f.origen == "REUNION") return f.reunion?.trim()?.ifEmpty { null } ?: "Videollamada de una reunión"
        if (f.origen == "CLIENTE") return "Llamada de ${f.cliente?.trim()?.ifEmpty { null } ?: "un cliente"}"
        val otros = f.personas.orEmpty().filter { it.userId != yo }.mapNotNull { it.nombre?.trim()?.ifEmpty { null } }
        return when {
            otros.isEmpty() -> "Llamada"
            otros.size <= 2 -> otros.joinToString(" y ")
            else -> "${primerNombre(otros[0])}, ${primerNombre(otros[1])} y ${otros.size - 2} más"
        }
    }

    /** «Videollamada · 6 min», «Contestó NEXARA · la tomó Carolina · 6 min». */
    fun lineaDeLlamada(f: LlamadaHistorialDto): String {
        val tomo = f.takeIf { it.origen == "CLIENTE" }?.personas.orEmpty().find { it.rol != "CLIENTE" && (it.estado == "DENTRO" || it.estado == "SALIO") }
        return junta(
            if (f.origen == "CLIENTE") "Contestó NEXARA" else if (f.video == true) "Videollamada" else "Llamada",
            tomo?.let { "la tomó ${primerNombre(it.nombre)}" },
            duracionDe(f.duracionSeg),
            f.ticketFolio,
        )
    }

    fun insigniaDeLlamada(f: LlamadaHistorialDto): Insignia {
        val cliente = f.origen == "CLIENTE"
        return when {
            f.estado == "EN_CURSO" -> Insignia("En curso", NxTone.Success)
            viva(f) -> Insignia("Sonando", NxTone.Info)
            f.contestadaAt == null -> if (cliente) Insignia("Perdida", NxTone.Danger) else Insignia("Sin contestar", NxTone.Warning)
            else -> insignia("REALIZADA", f.minuta, enCurso = false, clave = "", hoy = "")
        }
    }

    enum class FiltroLlamadas(val etiqueta: String, val pasa: (LlamadaHistorialDto) -> Boolean) {
        TODAS("Todas", { true }),
        SIN_CONTESTAR("Sin contestar", { !viva(it) && it.contestadaAt == null }),
        CLIENTES("De clientes", { it.origen == "CLIENTE" }),
        EQUIPO("Del equipo", { it.origen != "CLIENTE" }),
    }

    fun filtrosDeLlamadas(filas: List<LlamadaHistorialDto>, elegido: FiltroLlamadas): List<Pair<FiltroLlamadas, Int>> =
        FiltroLlamadas.entries.map { f -> f to filas.count(f.pasa) }.filter { (f, n) -> n > 0 || f == FiltroLlamadas.TODAS || f == elegido }

    /** Refrescar trae las 30 más nuevas: las antiguas que ya se pidieron se quedan. */
    fun juntarLlamadas(previas: List<LlamadaHistorialDto>, nuevas: List<LlamadaHistorialDto>): List<LlamadaHistorialDto> {
        val minimo = nuevas.lastOrNull()?.id ?: return nuevas
        return nuevas + previas.filter { (it.id ?: 0) < minimo }
    }

    /** «Cliente · Soporte», «Videollamada de una reunión» o «Entre el equipo». */
    fun deQueLlamada(f: LlamadaHistorialDto): String = when (f.origen) {
        "CLIENTE" -> junta("Cliente", LlamadaTextos.carril(f.carril))
        "REUNION" -> "Videollamada de una reunión"
        else -> "Entre el equipo"
    }

    /** «Hoy 9:05 · con video · 6 min». */
    fun lineaCompletaDeLlamada(f: LlamadaHistorialDto, hoy: String): String = junta(
        "${rotuloDia(diaDeLlamada(f.inicio), hoy)} ${horaDeLlamada(f.inicio)}".trim(),
        if (f.video == true) "con video" else "solo voz",
        duracionDe(f.duracionSeg),
    )

    /**
     * A quién se le regresa la llamada; vacío si no toca. A un cliente no se le regresa desde aquí (eso va por su sala),
     * ni una en la que no estuve, ni una que sigue viva.
     */
    fun aQuienRegresar(f: LlamadaHistorialDto, yo: Long): List<Long> =
        if (f.origen != "INTERNA" || f.yo == false || viva(f)) emptyList()
        else f.personas.orEmpty().filter { it.rol != "CLIENTE" && it.userId != yo }.mapNotNull { it.userId }

    /** Qué hizo cada quien en la llamada. */
    fun estadoEnLlamada(estado: String?): Insignia = when (estado) {
        "SONANDO" -> Insignia("Sonando", NxTone.Info)
        "DENTRO" -> Insignia("Dentro", NxTone.Success)
        "SALIO" -> Insignia("Estuvo", NxTone.Success)
        "RECHAZO" -> Insignia("No la tomó", NxTone.Neutral)
        "NO_CONTESTO" -> Insignia("No contestó", NxTone.Warning)
        "ESPERANDO" -> Insignia("En la sala", NxTone.Info)
        else -> Insignia("", NxTone.Neutral)
    }

    // ── Un servidor anterior ────────────────────────────────────────────────────────────────────

    /**
     * Mientras el servidor no tenga `reuniones/tablero` (apareció el 24-12-2026), la agenda se arma con la lista de
     * siempre. Lo que ese servidor no sabe (lo que pasa ahora, las minutas por aprobar) no se inventa.
     */
    fun deRespaldo(lista: List<ReunionDto>, acuerdosAbiertos: Int, hoy: String, convoca: Boolean): TableroReunionesDto {
        val hasta = fecha(hoy)?.plusDays(DIAS_AGENDA)?.toString() ?: hoy
        val agenda = lista
            .filter { claveDia(it.fecha) in hoy..hasta }
            .sortedWith(compareBy({ claveDia(it.fecha) }, { it.horaInicio ?: "99" }, { it.id ?: 0L }))
        return TableroReunionesDto(
            hoy = hoy,
            acceso = AccesoTableroDto(convocar = convoca),
            cifras = CifrasReunionesDto(reunionesHoy = agenda.count { claveDia(it.fecha) == hoy && it.estado != "CANCELADA" }, acuerdosAbiertos = acuerdosAbiertos),
            ahora = emptyList(),
            agenda = agenda,
        )
    }
}
