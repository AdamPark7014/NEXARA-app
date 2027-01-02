package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Lo que las pantallas de vehículos dicen y ofrecen de un préstamo: en qué va, hasta cuándo, qué falta para pedirlo o extenderlo. Quién
 * puede y si la unidad está libre lo decide la API. Web: `lib/vehiculos-prestamos.ts`; espejo iOS: `PrestamosReglas.swift`.
 */
object PrestamosRules {
    private val ZONA: ZoneId = ZoneId.of("America/Mexico_City")
    private val CAMPO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")
    private val HORA = DateTimeFormatter.ofPattern("HH:mm")
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    const val MAX_FOTOS = 6
    const val MIN_DESCRIPCION = 5

    // ── Fechas ──────────────────────────────────────────────────────────────

    fun instante(iso: String?): Instant? = iso?.trim()?.takeIf { it.isNotEmpty() }?.let { t ->
        runCatching { Instant.parse(t) }.getOrNull() ?: runCatching { OffsetDateTime.parse(t).toInstant() }.getOrNull()
    }

    /** Valor de un campo de fecha y hora, con la hora de México. */
    fun aCampo(i: Instant): String = CAMPO.format(i.atZone(ZONA))

    fun deCampo(campo: String): Instant? =
        runCatching { LocalDateTime.parse(campo.trim().take(16), CAMPO).atZone(ZONA).toInstant() }.getOrNull()

    /** Lo que espera la API; `null` si el campo está vacío o no se entiende. */
    fun aIso(campo: String): String? = deCampo(campo)?.toString()

    private fun dia(d: LocalDate, hoy: LocalDate): String = when (ChronoUnit.DAYS.between(hoy, d)) {
        0L -> "hoy"
        1L -> "mañana"
        -1L -> "ayer"
        else -> "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
    }

    /** «hoy, 19:00» · «vie 18 dic, 09:00». */
    fun momento(i: Instant, ahora: Instant): String {
        val z = i.atZone(ZONA)
        return "${dia(z.toLocalDate(), ahora.atZone(ZONA).toLocalDate())}, ${HORA.format(z)}"
    }

    /** «mañana, de 07:00 a 18:00» · «de mié 16 dic, 07:00 a vie 18 dic, 18:00». */
    fun periodo(desde: String?, hasta: String?, ahora: Instant): String {
        val a = instante(desde)
        val b = instante(hasta)
        return when {
            a == null && b == null -> "sin fecha"
            a == null -> "hasta ${momento(b!!, ahora)}"
            b == null -> "desde ${momento(a, ahora)}"
            a.atZone(ZONA).toLocalDate() == b.atZone(ZONA).toLocalDate() ->
                "${dia(a.atZone(ZONA).toLocalDate(), ahora.atZone(ZONA).toLocalDate())}, de ${HORA.format(a.atZone(ZONA))} a ${HORA.format(b.atZone(ZONA))}"
            else -> "de ${momento(a, ahora)} a ${momento(b, ahora)}"
        }
    }

    /** «Otra persona lo pidió: mañana, de 07:00 a 18:00» (que está sin autorizar lo dice el título del grupo); a quien los lleva, con nombre y si falta la firma final. Null si nadie, si no se sabe para cuándo o si ya pasó. */
    fun pedidaPorOtro(v: VehiculoFlotaDto, ahora: Instant): String? {
        if (v.pedidaPorOtro != true || (instante(v.pedidaDesde) == null && instante(v.pedidaHasta) == null)) return null
        if (instante(v.pedidaHasta)?.let { it < ahora } == true) return null
        val quien = v.pedidaPor?.trim()?.takeIf { it.isNotEmpty() } ?: "Otra persona"
        val falta = if (v.pedidaFirmada == true) " · falta la firma final" else ""
        return "$quien lo pidió: ${periodo(v.pedidaDesde, v.pedidaHasta, ahora)}$falta"
    }

    /** La siguiente media hora en punto, para no empezar la salida en el pasado. */
    fun salidaSugerida(ahora: Instant): String {
        val z = ahora.atZone(ZONA)
        return CAMPO.format(z.truncatedTo(ChronoUnit.HOURS).plusMinutes(if (z.minute < 30) 30 else 60))
    }

    /** Hoy a las seis de la tarde; si ya casi es hora, mañana. */
    fun regresoSugerido(ahora: Instant): String {
        val hoy = ahora.atZone(ZONA).truncatedTo(ChronoUnit.DAYS).plusHours(18)
        val falta = Duration.between(ahora, hoy.toInstant())
        return CAMPO.format(if (falta < Duration.ofHours(1)) hoy.plusDays(1) else hoy)
    }

    /**
     * Salida y regreso de entrada: el día de la actividad si es otro; si no, la siguiente media hora y las seis de la tarde, o la
     * entrega de la actividad si es hoy más tarde (en la noche proponía regresar al día siguiente y apartaba la unidad de más).
     */
    fun fechasSugeridas(fechaDeActividad: String?, ahora: Instant): Pair<String, String> =
        AsignarRules.fechasDeActividad(fechaDeActividad, ahora)?.let { (a, b) -> CAMPO.format(a) to CAMPO.format(b) }
            ?: entregaDeHoy(fechaDeActividad, ahora)?.let { salidaSugerida(ahora) to it }
            ?: manana(ahora)
            ?: (salidaSugerida(ahora) to regresoSugerido(ahora))

    /** De noche o de madrugada nadie sale en media hora: se propone la mañana que sigue, de nueve a seis. */
    private fun manana(ahora: Instant): Pair<String, String>? {
        val z = ahora.atZone(ZONA)
        val dia = when {
            z.hour >= 20 -> z.toLocalDate().plusDays(1)
            z.hour < 7 -> z.toLocalDate()
            else -> return null
        }
        return "${dia}T09:00" to "${dia}T18:00"
    }

    /** La entrega de hoy, a la media hora siguiente, si cae después de las seis y deja al menos media hora de uso. */
    private fun entregaDeHoy(fecha: String?, ahora: Instant): String? {
        val z = instante(fecha)?.atZone(ZONA) ?: return null
        val hoy = ahora.atZone(ZONA)
        if (z.toLocalDate() != hoy.toLocalDate() || z.hour < 18) return null
        val fin = z.truncatedTo(ChronoUnit.HOURS).plusMinutes(if (z.minute == 0) 0 else if (z.minute <= 30) 30 else 60)
        return CAMPO.format(fin).takeIf { !fin.isBefore(hoy.plusMinutes(60)) }
    }

    /** Desde el regreso que tiene, o desde ahora si ya se pasó. */
    fun atajos(hasta: String?, ahora: Instant): List<Pair<String, String>> {
        val base = instante(hasta)?.takeIf { it > ahora } ?: ahora
        return listOf("3 horas más" to 3L, "Un día más" to 24L, "Una semana más" to 168L)
            .map { (texto, horas) -> texto to aCampo(base.plus(Duration.ofHours(horas))) }
    }

    // ── Lo mío ──────────────────────────────────────────────────────────────

    /** [viva]: todavía falta algo; las demás se guardan abajo, en «Anteriores». */
    data class Estado(val texto: String, val tono: NxTone, val viva: Boolean)

    private fun llano(x: String?) = x?.trim()?.lowercase(Locale.ROOT).orEmpty()

    fun aprobada(s: SolicitudResumenDto): Boolean = llano(s.estatusAprobacion).startsWith("aprobad")

    fun estadoDeSolicitud(s: SolicitudResumenDto): Estado {
        val estatus = llano(s.estatusAprobacion)
        val entrega = llano(s.entregaEstatus)
        return when {
            estatus.startsWith("rechazad") -> Estado("Rechazada", NxTone.Danger, false)
            estatus.startsWith("cancelad") -> Estado("Cancelada", NxTone.Neutral, false)
            !aprobada(s) -> Estado(s.espera?.trim()?.takeIf { it.isNotEmpty() }?.let { "En espera de $it" } ?: "Por aprobar", NxTone.Warning, true)
            entrega == "devuelto" -> Estado("Devuelto", NxTone.Neutral, false)
            entrega == "en uso" -> Estado("Lo traes", NxTone.Info, true)
            else -> Estado("Aprobada", NxTone.Success, true)
        }
    }

    /** A quien pidió, lo mismo que ya se le dice a quien autoriza: su hora pasó y nadie ha firmado. Null si aún no llega. */
    fun horaVencida(s: SolicitudResumenDto, ahora: Instant): String? {
        if (!SolicitudVehiculoRules.estaPendiente(s)) return null
        if (instante(s.fechaFinSolicitada)?.let { it <= ahora } == true) return "ya pasó hasta el regreso: cámbiale la hora"
        return if (instante(s.fechaInicioSolicitada)?.let { it < ahora } == true) "ya pasó tu hora de salida" else null
    }

    /** Al cambiar la hora se propone la siguiente media hora, con lo que iba a durar. */
    fun horarioSugerido(s: SolicitudResumenDto, ahora: Instant): Pair<String, String> {
        val media = 30 * 60L
        val desde = Instant.ofEpochSecond(((ahora.epochSecond + 60) / media + 1) * media)
        val inicio = instante(s.fechaInicioSolicitada)
        val fin = instante(s.fechaFinSolicitada)
        val dura = if (inicio != null && fin != null && fin > inicio) Duration.between(inicio, fin) else Duration.ofHours(2)
        return aCampo(desde) to aCampo(desde.plus(dura))
    }

    fun fallaDeHorario(desde: String, hasta: String, ahora: Instant): String? {
        val sale = deCampo(desde) ?: return "Elige cuándo sales."
        val regresa = deCampo(hasta) ?: return "Elige cuándo regresas."
        return when {
            sale.plusSeconds(60) < ahora -> "Esa hora de salida ya pasó."
            regresa <= sale -> "El regreso tiene que ser después de la salida."
            else -> null
        }
    }

    /** Aprobada y sin salir: «Ya no lo ocupo» la deja libre para alguien más. */
    fun seSuelta(s: SolicitudResumenDto): Boolean = (s.id ?: 0L) > 0L && aprobada(s) && llano(s.entregaEstatus) == "pendiente"

    /** Lo dice la API; con una vieja, la regla de siempre. */
    fun puedeCancelar(s: SolicitudResumenDto): Boolean =
        (s.id ?: 0L) > 0L && (s.puedeCancelar ?: SolicitudVehiculoRules.puedeCancelar(s))

    /** Lo pedido sin lo que ya sale en la tarjeta de arriba. */
    fun pendientes(filas: List<SolicitudResumenDto>, activa: AsignacionActivaDto?): List<SolicitudResumenDto> =
        filas.filter { estadoDeSolicitud(it).viva && !(activa != null && !activa.esInventario && it.id == activa.id) }

    /** ¿Ya hay una solicitud pendiente de esta unidad? Por placas y, si falta alguna de las dos, por nombre (igual que iOS). */
    fun tieneSolicitudPendiente(v: VehiculoFlotaDto, solicitudes: List<SolicitudResumenDto>): Boolean {
        fun limpio(t: String?) = t.orEmpty().trim().lowercase()
        val placas = limpio(v.placas)
        val nombre = limpio(v.nombre)
        return solicitudes.any { s ->
            if (!SolicitudVehiculoRules.estaPendiente(s)) return@any false
            val suyas = limpio(s.placasVehiculo)
            if (placas.isNotEmpty() && suyas.isNotEmpty()) placas == suyas else nombre.isNotEmpty() && nombre == limpio(s.nombreVehiculo)
        }
    }

    /** «Te lo asignó Lizeth Antonio · «Lleva la escalera»». */
    fun quienLoAsigno(por: String?, nota: String? = null): String? = por?.trim()?.takeIf { it.isNotEmpty() }?.let {
        listOfNotNull("Te lo asignó $it", nota?.trim()?.takeIf { n -> n.isNotEmpty() }?.let { n -> "«$n»" }).joinToString(" · ")
    }

    fun anteriores(filas: List<SolicitudResumenDto>): List<SolicitudResumenDto> = filas.filterNot { estadoDeSolicitud(it).viva }

    fun vaTarde(a: AsignacionActivaDto, ahora: Instant): Boolean = !a.pideSalida && (instante(a.fin)?.let { it < ahora } ?: false)

    // ── Pedir ───────────────────────────────────────────────────────────────

    /** Primero lo libre, luego por nombre. */
    fun ordenar(filas: List<VehiculoPedibleDto>): List<VehiculoPedibleDto> =
        filas.sortedWith(compareByDescending<VehiculoPedibleDto> { it.disponible == true }.thenBy { llano(it.nombre) })

    fun nombreDe(v: VehiculoPedibleDto): String = v.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Vehículo ${v.id}"

    const val LIBRES = "Libres"
    const val NO_LIBRES = "Afuera, apartados o en revisión"

    /** Lo que dice la fila del vehículo mientras no hay uno elegido (web: `rotuloDeApoyo`). [flotilla] es `null` mientras carga. */
    fun sinVehiculo(flotilla: List<VehiculoPedibleDto>?, fallo: Boolean): String = when {
        flotilla == null -> if (fallo) "No cargaron" else "Cargando…"
        flotilla.isEmpty() -> "Sin vehículos"
        else -> "Elige el vehículo"
    }

    /**
     * La lista para elegir, en dos grupos: lo libre y lo demás, que también se puede apartar para después. [consulta] busca por
     * nombre o placas.
     */
    fun paraElegir(flotilla: List<VehiculoPedibleDto>, consulta: String): Pair<List<VehiculoPedibleDto>, List<VehiculoPedibleDto>> {
        val q = llano(consulta)
        val visibles = if (q.isEmpty()) flotilla else flotilla.filter { llano("${it.nombre.orEmpty()} ${it.placas.orEmpty()}").contains(q) }
        return ordenar(visibles).partition { it.disponible == true && it.enRevision != true }
    }

    /** Las que hoy no se pueden sacar: antes desaparecían de la pantalla sin decir por qué. */
    fun noDisponibles(
        flotilla: List<VehiculoPedibleDto>,
        disponibles: List<Long?>,
        activa: Long?,
        /** Las que quien gestiona ya ve arriba, en «Prestados y apartados»: cada unidad sale una vez. */
        yaArriba: Set<Long> = emptySet(),
    ): List<VehiculoPedibleDto> =
        ordenar(flotilla.filter { it.disponible != true && it.id !in disponibles && it.id != activa && it.id !in yaArriba })

    /** «TXA-12-34 · afuera hasta mañana, 18:00», bajo el nombre de la unidad. */
    fun porQueNo(v: VehiculoPedibleDto, ahora: Instant): String =
        listOfNotNull(v.placas?.trim()?.takeIf { it.isNotEmpty() }, anda(v, ahora)).joinToString(" · ")

    /** «Frontier · TXA-12-34 · afuera hasta mañana, 18:00». */
    fun opcion(v: VehiculoPedibleDto, ahora: Instant): String =
        listOfNotNull(nombreDe(v), v.placas?.trim()?.takeIf { it.isNotEmpty() }, anda(v, ahora)).joinToString(" · ")

    private fun anda(v: VehiculoPedibleDto, ahora: Instant): String? =
        when {
            v.enRevision == true -> "en revisión"
            v.disponible == true -> null
            else -> instante(v.ocupadoHasta)?.let { "afuera hasta ${momento(it, ahora)}" }
                ?: instante(v.apartadoDesde)?.let { "apartado ${periodo(v.apartadoDesde, v.apartadoHasta, ahora)}" }
                ?: "afuera"
        }

    /** No lo impide: avisa que quizá no se pueda. */
    fun avisoDeUnidad(v: VehiculoPedibleDto?, sale: String, ahora: Instant, asigna: Boolean = false, regresa: String = ""): String? {
        if (v == null) return null
        if (v.enRevision == true) {
            return if (asigna) "${nombreDe(v)} está en revisión. Asígnalo solo si ya se puede manejar."
            else "${nombreDe(v)} está en revisión. Puedes pedirlo; quien aprueba te dice si ya estará listo."
        }
        val salida = deCampo(sale) ?: return null
        val desde = instante(v.apartadoDesde)
        if (desde != null) {
            // Ya es de otra persona en ese rato: se dice antes de mandarla, no después de que la rechacen.
            val hasta = instante(v.apartadoHasta)
            val seEnciman = (deCampo(regresa) ?: salida) > desde && (hasta == null || salida < hasta)
            if (!seEnciman) return null
            return "${nombreDe(v)} está apartado ${periodo(v.apartadoDesde, v.apartadoHasta, ahora)}. Mueve las fechas o elige otro."
        }
        val libre = instante(v.ocupadoHasta) ?: return null
        return if (libre > salida) "${nombreDe(v)} anda afuera hasta ${momento(libre, ahora)}. Mueve la salida o elige otro." else null
    }

    /** Si la unidad está ocupada a esa hora, desde cuándo se puede (a los 5 minutos siguientes); `null` si no choca o no se sabe. */
    fun libreDesde(v: VehiculoPedibleDto?, sale: String, ahora: Instant, regresa: String = ""): Instant? {
        if (v == null || v.enRevision == true || avisoDeUnidad(v, sale, ahora, regresa = regresa) == null) return null
        val libre = (if (instante(v.apartadoDesde) != null) instante(v.apartadoHasta) else instante(v.ocupadoHasta)) ?: return null
        if (libre <= ahora) return null
        val cinco = 5 * 60L
        return Instant.ofEpochSecond((libre.epochSecond + cinco - 1) / cinco * cinco)
    }

    fun fallaDePeriodo(sale: String, regresa: String, ahora: Instant): String? {
        val a = deCampo(sale) ?: return "Di cuándo sale."
        val b = deCampo(regresa) ?: return "Di cuándo regresa."
        return when {
            b <= a -> "El regreso tiene que ser después de la salida."
            b <= ahora -> "La hora de regreso ya pasó."
            else -> null
        }
    }

    /** Mover el regreso: [hasta] es el acordado hoy. */
    fun fallaDeExtension(nueva: String, hasta: String?, ahora: Instant): String? {
        val n = deCampo(nueva) ?: return "Elige el nuevo regreso."
        val actual = instante(hasta)
        return when {
            n <= ahora -> "Esa hora ya pasó."
            actual != null && n <= actual -> "Tiene que ser después del regreso de hoy."
            else -> null
        }
    }

    // ── Reportar ────────────────────────────────────────────────────────────

    data class TipoReporte(val clave: String, val etiqueta: String, val ejemplo: String)

    val TIPOS_DE_REPORTE = listOf(
        TipoReporte("DANO", "Golpe", "Ej. raspón en la puerta derecha, lo vi al regresar"),
        TipoReporte("FALLA", "Falla", "Ej. se prende el testigo de frenos"),
        TipoReporte("MULTA", "Multa", "Ej. multa por velocidad en la autopista a Puebla"),
        TipoReporte("OTRO", "Otra cosa", "Cuenta qué pasó"),
    )

    fun reporteListo(descripcion: String): Boolean = descripcion.trim().length >= MIN_DESCRIPCION

    // ── Quien gestiona ──────────────────────────────────────────────────────

    fun nombreDe(v: FilaVehiculoDto): String = v.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Vehículo ${v.id}"

    fun afuera(v: FilaVehiculoDto): Boolean = v.estado == "PRESTADO"

    fun prestado(v: FilaVehiculoDto): Boolean = afuera(v) || v.estado == "APARTADO"

    /** El acceso «Pedir vehículo» de Inicio: Vehículos abre directo la hoja. */
    var pedirAlAbrir: Boolean = false

    /** Arriba lo que pide atención: va tarde, pide más tiempo; después lo que anda afuera y lo que está por salir. */
    fun prestados(filas: List<FilaVehiculoDto>): List<FilaVehiculoDto> {
        fun peso(v: FilaVehiculoDto) = when {
            v.atrasado == true -> 0
            v.extension != null -> 1
            afuera(v) -> 2
            else -> 3
        }
        return filas.filter(::prestado).sortedWith(compareBy(::peso).thenBy { llano(it.nombre) })
    }

    /**
     * «2 de 3 libres ahora» y cuáles: arriba solo salía lo prestado. Null sin unidades activas. La que está en revisión no cuenta, ni
     * la que alguien ya pidió ([pedidas]): abajo «Disponibles» tampoco la suma.
     */
    fun libres(filas: List<FilaVehiculoDto>, pedidas: Set<Long> = emptySet()): Pair<String, String?>? {
        val activas = asignables(filas)
        if (activas.isEmpty()) return null
        val (yaPedidas, sinPedir) = activas.filter { it.disponible == true }.partition { it.id in pedidas }
        val libres = sinPedir.map(::nombreDe).sorted()
        val titulo = if (libres.isEmpty()) "Ninguna libre ahora" else "${libres.size} de ${activas.size} ${if (libres.size == 1) "libre" else "libres"} ahora"
        val enRevision = activas.count { it.enRevision == true }
        val detalle = (libres + listOfNotNull(yaPedidas.size.takeIf { it > 0 }?.let { if (it == 1) "1 pedida" else "$it pedidas" }, enRevision.takeIf { it > 0 }?.let { "$it en revisión" })).joinToString(" · ")
        return titulo to detalle.takeIf { it.isNotEmpty() }
    }

    /** Lo mismo en una línea, para el pie de «Prestados y apartados»: «1 de 3 libre ahora: Hilux · 1 pedida». */
    fun pieDeLibres(filas: List<FilaVehiculoDto>, pedidas: Set<Long> = emptySet()): String? =
        libres(filas, pedidas)?.let { (titulo, cuales) -> if (cuales == null) titulo else "$titulo: $cuales" }

    /** Todas las activas, como las ve quien pide: la que anda afuera se puede apartar para después. */
    fun asignables(filas: List<FilaVehiculoDto>): List<VehiculoPedibleDto> = filas.filter { it.estado != "INACTIVO" }.map {
        VehiculoPedibleDto(
            id = it.id,
            nombre = it.nombre,
            placas = it.placas,
            disponible = it.estado == "DISPONIBLE" && it.revision == null,
            enRevision = it.revision != null,
            ocupadoHasta = it.hasta.takeIf { _ -> afuera(it) },
            apartadoDesde = it.desde.takeIf { _ -> it.estado == "APARTADO" },
            apartadoHasta = it.hasta.takeIf { _ -> it.estado == "APARTADO" },
        )
    }

    /** Apartada, y ya pasó la hora de recogerla: lo que sigue es entregarla (o cancelar). */
    fun faltaEntregar(v: FilaVehiculoDto, ahora: Instant): Boolean =
        v.estado == "APARTADO" && v.atrasado != true && v.extension == null && FlotillaRules.sinRecoger(instante(v.desde), ahora)

    /** Apartada y sale hoy (o ya debía): Inicio dice «por entregar hoy» y aquí tiene que estar el botón. */
    fun tocaEntregar(v: FilaVehiculoDto, ahora: Instant): Boolean =
        v.estado == "APARTADO" && v.atrasado != true && v.extension == null &&
            instante(v.desde)?.let { !it.atZone(ZONA).toLocalDate().isAfter(ahora.atZone(ZONA).toLocalDate()) } == true

    /** Antes de pedir otro: el que ya trae, tiene apartado o espera respuesta. null si no tiene ninguno. Se avisa, no se impide. */
    fun yaTengo(activa: AsignacionActivaDto?, solicitudes: List<SolicitudResumenDto>): String? {
        fun limpio(n: String?) = n?.trim()?.ifEmpty { null }
        limpio(activa?.vehiculo?.nombre)?.let { return if (activa?.requiereSalida == true) "Ya tienes apartado: $it." else "Ya traes: $it." }
        val apartada = solicitudes.firstOrNull { it.estatusAprobacion == "Aprobado" && it.entregaEstatus == "Pendiente" }
        limpio(apartada?.nombreVehiculo)?.let { return "Ya tienes apartado: $it." }
        return limpio(solicitudes.firstOrNull { it.estatusAprobacion == "Pendiente" }?.nombreVehiculo)?.let { "Ya pediste: $it. Falta que te contesten." }
    }

    /** «Póliza vencida el 12 ene» si es una; «2 unidades con papeles por renovar» si son más. null si todo está al día. */
    fun papelesPorRenovar(filas: List<FilaVehiculoDto>): String? {
        val urgen = filas.filter { !it.papel?.texto.isNullOrBlank() }
        return when (urgen.size) {
            0 -> null
            1 -> "${nombreDe(urgen[0])}: ${urgen[0].papel?.texto.orEmpty().replaceFirstChar { it.lowercase() }}"
            else -> "${urgen.size} unidades con papeles por renovar"
        }
    }

    /** «No ha salido: 29 min tarde». null si va a tiempo. */
    fun tardeDeSalida(v: FilaVehiculoDto, ahora: Instant): String? {
        if (!faltaEntregar(v, ahora)) return null
        val minutos = instante(v.desde)?.let { java.time.Duration.between(it, ahora).toMinutes() } ?: return null
        return "No ha salido: ${mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo.duracion(minutos)} tarde"
    }

    fun estadoDeFila(v: FilaVehiculoDto, ahora: Instant = NxReloj.ahora()): Pair<String, NxTone> = when {
        v.atrasado == true -> "Va tarde" to NxTone.Danger
        v.extension != null -> "Pide más tiempo" to NxTone.Warning
        afuera(v) -> "Prestado" to NxTone.Info
        // Ya pasó su hora y la unidad sigue apartada: alguien más la puede necesitar.
        v.estado == "APARTADO" && FlotillaRules.sinRecoger(instante(v.desde), ahora) -> "Sin recoger" to NxTone.Warning
        v.estado == "APARTADO" -> "Por recoger" to NxTone.Info
        v.revision != null -> "En revisión" to NxTone.Warning
        else -> "Disponible" to NxTone.Success
    }

    private fun mismoDia(a: Instant, b: Instant): Boolean = a.atZone(ZONA).toLocalDate() == b.atZone(ZONA).toLocalDate()

    /** «Oscar Muñoz · regresa hoy, 18:00». */
    fun resumenDeFila(v: FilaVehiculoDto, ahora: Instant): String {
        val fin = instante(v.hasta)
        // Todavía no lo recogen: primero cuándo sale, y hasta cuándo queda ocupada.
        val sale = instante(v.desde).takeIf { v.estado == "APARTADO" }
        val cuando = when {
            sale != null -> (if (sale < ahora) "debía salir " else "sale ") + momento(sale, ahora) +
                fin?.let { " · regresa " + if (mismoDia(sale, it)) HORA.format(it.atZone(ZONA)) else momento(it, ahora) }.orEmpty()
            fin == null -> "sin fecha de regreso"
            v.atrasado == true -> "debía regresar ${momento(fin, ahora)}"
            else -> "regresa ${momento(fin, ahora)}"
        }
        return listOfNotNull(v.conQuien?.nombre?.trim()?.takeIf { it.isNotEmpty() }, cuando).joinToString(" · ")
    }

    /** La persona elegida ya trae otra unidad: se avisa, no se impide. */
    fun yaTrae(filas: List<FilaVehiculoDto>, vehiculoId: Long?, personaId: Long?): String? =
        personaId?.let { p -> filas.firstOrNull { it.id != vehiculoId && it.conQuien?.id == p }?.let(::nombreDe) }

    /**
     * Registrar por quien lo trae la salida o el regreso. Sin préstamo (salida directa del inventario) el regreso va contra la unidad.
     */
    fun flujoDeQuienGestiona(v: FilaVehiculoDto, devolucion: Boolean): FlujoChecklist? {
        val nombre = listOfNotNull(nombreDe(v), v.placas?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" · ")
        val prestamo = v.prestamoId?.takeIf { it > 0L }
        return when {
            devolucion && !afuera(v) -> null
            !devolucion && (v.estado != "APARTADO" || prestamo == null) -> null
            else -> FlujoChecklist(id = prestamo ?: v.id, vehiculo = nombre, devolucion = devolucion, inventario = prestamo == null)
        }
    }
}
