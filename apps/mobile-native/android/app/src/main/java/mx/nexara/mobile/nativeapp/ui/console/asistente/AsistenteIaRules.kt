package mx.nexara.mobile.nativeapp.ui.console.asistente

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.ZonedDateTime
import mx.nexara.mobile.nativeapp.data.api.PropuestaActividadDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.TiempoEstandar

/**
 * Reglas de «Asignar con IA y por voz» (Adam, 04-12-2026). Sin Android: se prueban en la JVM
 * (`AsistenteIaRulesTest`). La IA solo PROPONE; aquí se arma lo que la persona puede corregir en la tarjeta
 * y el cuerpo final de `POST activities`, con las mismas reglas de «Asignar» (espejo de `payloadFinal` y
 * `bloqueos` de `apps/web/lib/asistente-ia-api.ts`). La regla de negocio vive en la API: aquí solo se evita
 * mandar lo que ya se sabe que ella rechaza.
 */
object AsistenteIaRules {

    /** Tope de 12 h por actividad, como la rueda de la web. */
    const val TOPE_MIN = 720

    /** Las duraciones de la lista de la tarjeta (el formulario va de 5 en 5 hasta 12 h). */
    val DURACIONES_MIN = listOf(15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720)

    /** La grabación se corta sola a los 2 minutos (el API admite 10 MB; un encargo no pasa de ahí). */
    const val MAX_GRABACION_MS = 120_000L

    /** Menos de esto no es un encargo, es un toque sin querer. */
    const val MIN_GRABACION_MS = 700L

    /** Cuántas barras de onda se muestran. */
    const val BARRAS_ONDA = 28

    val TIPOS_SERVICIO = listOf(
        "PREVENTIVO" to "Preventivo",
        "CORRECTIVO" to "Correctivo",
        "EMERGENCIA" to "Emergencia",
        "INSTALACION" to "Instalación",
    )

    // ── La propuesta editable ───────────────────────────────────────────────

    /** Cómo va la creación de UNA propuesta. */
    sealed interface Creacion {
        data object Pendiente : Creacion
        data object Creando : Creacion
        data class Creada(val id: Long?) : Creacion

        /** Sin señal: quedó en la cola y se manda al volver. */
        data object EnCola : Creacion
        data class Fallo(val mensaje: String) : Creacion
    }

    data class Propuesta(
        val indice: Int,
        val tipo: String,
        val razon: String,
        val titulo: String,
        val responsableId: Long?,
        val responsableNombre: String?,
        /** Lo que la persona dijo del responsable cuando la IA no lo encontró («Chava»). */
        val textoResponsable: String?,
        val clienteId: Long?,
        val clienteNombre: String?,
        val textoCliente: String?,
        val clienteNuevo: String?,
        val proyectoId: Long?,
        val proyectoNombre: String?,
        /** AAAA-MM-DD en hora de México, o `null` si nadie dijo cuándo. */
        val dia: String?,
        /** HH:MM */
        val hora: String?,
        val horaDicha: Boolean,
        /** Hora compromiso («a más tardar a las 2»), HH:MM; vale solo si es después del inicio. */
        val compromiso: String? = null,
        val duracionMin: Int?,
        val duracionOrigenEstimada: Boolean,
        val duracionOriginalMin: Int?,
        val duracionDetalle: String?,
        val prioridad: String,
        val complejidad: String?,
        val indicaciones: String,
        /** Subtipo de Tarea (etiqueta del catálogo) o tipo de servicio (`PREVENTIVO`…). */
        val subtipo: String?,
        val motivoCambioTiempo: String,
        val avisos: List<String>,
        val faltantes: List<String>,
        val herramientas: List<String>,
        val ayudantes: List<String>,
        /** Los ayudantes que la IA reconoció (id + nombre): entran al equipo como TECNICO. */
        val ayudantesRef: List<ReferenciaDto> = emptyList(),
        /** Herramientas con cantidad, para el checklist de la OT. */
        val herramientasRef: List<mx.nexara.mobile.nativeapp.data.api.HerramientaPropuestaDto> = emptyList(),
        val camposEvidencia: List<mx.nexara.mobile.nativeapp.data.api.CampoEvidenciaPropuestaDto> = emptyList(),
        val cupo: Int? = null,
        val payload: Map<String, Any?>,
        val creacion: Creacion = Creacion.Pendiente,
        /**
         * Pregunta de la API cuando la actividad es ambigua («curso» → «¿De qué es el curso…?», Adam 18-12-2026).
         * Mientras siga abierta no se crea: se vuelve a dictar con lo que falta o se reescribe el título.
         */
        val duda: String? = null,
        /** Título con que llegó la propuesta: si la persona lo reescribe bien, la duda se da por respondida. */
        val tituloOriginal: String = titulo,
        /** La respuesta a la duda se está reinterpretando (no se puede crear mientras). */
        val aclarando: Boolean = false,
        /** Por qué no se pudo usar la respuesta (sin señal, la IA tardó…). */
        val falloAclaracion: String? = null,
        /** Cliente comercial (área Comercial): la actividad se liga a él después de crearla. */
        val clienteComercial: ReferenciaDto? = null,
        /** Lo que pasó después de crear (no se pudo ligar al cliente comercial). */
        val avisoPosterior: String? = null,
        /** Último día si la IA entendió varios (AAAA-MM-DD, `agenda.hasta`); null = un solo día. Solo lo lee «Escribe el atajo». */
        val hasta: String? = null,
    ) {
        val yaCreada: Boolean get() = creacion is Creacion.Creada || creacion is Creacion.EnCola
    }

    fun aPropuesta(dto: PropuestaActividadDto, indice: Int): Propuesta {
        val payload = dto.payload.orEmpty()
        val tipo = dto.tipo?.trim()?.lowercase()?.takeIf { it in CoreActivityKinds.ALL } ?: CoreActivityKinds.TAREA
        val agenda = dto.agenda
        val duracion = dto.duracionMin?.toInt()?.takeIf { it > 0 } ?: (payload["tiempoEstimadoMin"] as? Number)?.toInt()?.takeIf { it > 0 }
        val responsableId = (payload["responsableId"] as? Number)?.toLong() ?: dto.responsable?.id?.takeIf { it > 0 }
        val clienteId = (payload["clientId"] as? Number)?.toLong() ?: dto.cliente?.id?.takeIf { it > 0 }
        val proyectoId = (payload["projectId"] as? Number)?.toLong() ?: dto.proyecto?.id?.takeIf { it > 0 }
        return Propuesta(
            indice = indice,
            tipo = tipo,
            razon = dto.razonTipo.orEmpty(),
            titulo = (dto.titulo ?: payload["titulo"] as? String).orEmpty().trim(),
            responsableId = responsableId,
            responsableNombre = dto.responsable?.nombre?.takeIf { it.isNotBlank() },
            textoResponsable = dto.textoResponsable?.takeIf { it.isNotBlank() },
            clienteId = clienteId,
            clienteNombre = dto.cliente?.nombre?.takeIf { it.isNotBlank() },
            textoCliente = dto.textoCliente?.takeIf { it.isNotBlank() },
            clienteNuevo = dto.clienteNuevo?.takeIf { it.isNotBlank() },
            proyectoId = proyectoId,
            proyectoNombre = dto.proyecto?.nombre?.takeIf { it.isNotBlank() },
            dia = agenda?.dia?.takeIf { it.length == 10 },
            hora = agenda?.hora?.takeIf { Regex("""\d{2}:\d{2}""").matches(it) },
            hasta = agenda?.hasta?.takeIf { it.length == 10 },
            horaDicha = agenda?.horaDicha == true,
            // Como la web (`agendaFinal`): con varios días no hay hora compromiso.
            compromiso = agenda?.compromiso?.takeIf { c -> Regex("""\d{2}:\d{2}""").matches(c) && !(agenda.hasta != null && agenda.dia != null && agenda.hasta > agenda.dia) },
            duracionMin = duracion,
            duracionOrigenEstimada = dto.duracionOrigen == "estimada",
            duracionOriginalMin = duracion,
            duracionDetalle = dto.duracionDetalle?.takeIf { it.isNotBlank() },
            prioridad = dto.prioridad?.takeIf { p -> CoreActivityKinds.PRIORIDADES.any { it.value == p } } ?: CoreActivityKinds.DEFAULT_PRIORIDAD,
            complejidad = dto.complejidad?.uppercase()?.takeIf { c -> mx.nexara.mobile.nativeapp.ui.console.activities.Complejidad.esComplejidad(c) },
            indicaciones = dto.indicaciones.orEmpty().trim(),
            subtipo = subtipoInicial(tipo, payload),
            motivoCambioTiempo = (payload["estandarCambiadoMotivo"] as? String).orEmpty(),
            avisos = dto.avisos.orEmpty(),
            faltantes = dto.faltantes.orEmpty(),
            herramientas = dto.herramientas.orEmpty().map { h -> if (h.cantidad > 1) "${h.cantidad} × ${h.descripcion}" else h.descripcion },
            ayudantes = dto.ayudantes.orEmpty().map { it.nombre }.filter { it.isNotBlank() },
            ayudantesRef = dto.ayudantes.orEmpty().filter { it.id > 0 },
            herramientasRef = dto.herramientas.orEmpty().filter { it.descripcion.isNotBlank() && it.cantidad > 0 },
            camposEvidencia = dto.camposEvidencia.orEmpty().filter { it.nombre.isNotBlank() && it.momentos.isNotEmpty() },
            cupo = dto.cupo?.toInt()?.takeIf { it > 0 },
            payload = payload,
            duda = dto.duda?.trim()?.takeIf { it.isNotBlank() },
            clienteComercial = dto.clienteComercial?.takeIf { it.id > 0 && it.nombre.isNotBlank() },
        )
    }

    /**
     * En cuál de las cuatro áreas de Nexara queda (Adam, 18-12-2026: Operativo, Proyectos, Servicios y Comercial), con lo
     * elegido ahora en la tarjeta: mismo texto que la web.
     */
    fun quedaEn(p: Propuesta): String = when {
        p.proyectoId != null && p.proyectoNombre != null -> "Proyectos · «${p.proyectoNombre}»"
        p.clienteId != null && p.clienteNombre != null -> "Servicios · «${p.clienteNombre}»"
        p.clienteNuevo != null -> "Servicios · «${p.clienteNuevo}» (se da de alta al confirmar)"
        p.clienteComercial != null -> "Comercial · «${p.clienteComercial.nombre}»"
        else -> "Operativo"
    }

    /** Se liga al cliente comercial al crear solo si sigue sin proyecto ni cliente de servicio. */
    fun ligaComercial(p: Propuesta): Long? =
        p.clienteComercial?.id?.takeIf { p.proyectoId == null && p.clienteId == null && p.clienteNuevo == null }

    /** Avisos para la tarjeta: la duda ya sale arriba con su caja de respuesta, no se repite. */
    fun avisosVisibles(p: Propuesta): List<String> =
        (p.avisos.filterNot { it.startsWith("Falta claridad:") } + p.faltantes.filterNot { it == "aclaración" }).distinct()

    /** La pregunta que sigue abierta (espejo de `dudaPendiente` de la web): se cierra con un título de 3+ palabras nuevo. */
    fun dudaPendiente(p: Propuesta): String? {
        val duda = p.duda ?: return null
        val nuevo = p.titulo.trim()
        val palabras = nuevo.split(Regex("\\s+")).count { it.length > 2 }
        return if (nuevo.isNotEmpty() && nuevo != p.tituloOriginal.trim() && palabras >= 3) null else duda
    }

    /** El encargo que se vuelve a interpretar con la respuesta: mismo formato que la web. */
    fun textoAclarado(p: Propuesta, respuesta: String, paraMi: Boolean = false): String {
        val quien = if (paraMi) null else (p.responsableNombre ?: p.textoResponsable)
        val cliente = (p.clienteNombre ?: p.textoCliente)?.takeIf { it.isNotBlank() && !p.titulo.contains(it) }
        return listOfNotNull(quien?.let { "Que $it:" }, p.titulo, cliente?.let { "de $it" }, "—", respuesta.trim())
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .take(2000)
    }

    private fun subtipoInicial(tipo: String, payload: Map<String, Any?>): String? = when (tipo) {
        CoreActivityKinds.TAREA -> (payload["ticketTypeCustom"] as? String)?.takeIf { s -> CoreActivityKinds.TAREA_TIPOS.any { it.label == s } }
        CoreActivityKinds.SERVICIO -> (payload["ticketType"] as? String)?.takeIf { s -> TIPOS_SERVICIO.any { it.first == s } } ?: "PREVENTIVO"
        else -> null
    }

    // ── Reglas de tipo ──────────────────────────────────────────────────────

    fun conProyecto(tipo: String): Boolean = tipo == CoreActivityKinds.OBRA || tipo == CoreActivityKinds.PROYECTO

    /** Cambiar el tipo reinicia el subtipo (el de tarea no vale para un servicio). */
    fun conTipo(p: Propuesta, tipo: String): Propuesta =
        if (tipo == p.tipo) p else p.copy(tipo = tipo, subtipo = if (tipo == CoreActivityKinds.SERVICIO) "PREVENTIVO" else null)

    /** Los tipos que esta persona puede asignar a esa otra (los mismos del formulario normal). */
    fun tiposPermitidos(creadorEmail: String?, destinoEmail: String?, roleKey: String?, esSuperAdmin: Boolean): List<String> =
        CoreActivityKinds.kindsForAssignment(creadorEmail, destinoEmail, roleKey, esSuperAdmin)

    // ── Cuándo ──────────────────────────────────────────────────────────────

    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic")

    /** «Hoy, 9:00» · «Mañana, 9:00» · «vie 6 nov, 16:30» · «Sin día». Hora de 24 h, como toda la app. */
    fun textoCuando(dia: String?, hora: String?, hoy: LocalDate): String {
        val d = dia?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return "Sin día"
        val nombre = when (d) {
            hoy -> "Hoy"
            hoy.plusDays(1) -> "Mañana"
            else -> "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
        }
        return if (hora.isNullOrBlank()) nombre else "$nombre, $hora"
    }

    /** «30 min» · «1 h» · «1 h 30 min». */
    fun textoDuracion(min: Int?): String = when {
        min == null || min <= 0 -> "Sin tiempo"
        min < 60 -> "$min min"
        min % 60 == 0 -> "${min / 60} h"
        else -> "${min / 60} h ${min % 60} min"
    }

    // ── El cuerpo de POST /activities ───────────────────────────────────────

    private val CAMPOS_FECHA = listOf("fechaInicio", "fechaEntregaEsperada", "fechaMaxima", "periodoInicio", "periodoFin")

    /** Día y hora de México → instante ISO en UTC (México no tiene horario de verano desde 2022). */
    fun aIso(dia: String, hora: String?): String? {
        val d = runCatching { LocalDate.parse(dia) }.getOrNull() ?: return null
        val h = runCatching { LocalTime.parse(hora?.takeIf { it.isNotBlank() } ?: CoreActivityKinds.horaDeOficina()) }.getOrNull() ?: return null
        return ZonedDateTime.of(d, h, CoreActivityKinds.MEXICO).withZoneSameInstant(ZoneOffset.UTC)
            .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"))
    }

    /**
     * El cuerpo final: el de la IA con lo que la persona corrigió. Mismo mapeo que el API y que «Asignar»
     * para `coreKind`, `activityType`, `ticketType` y `ticketTypeCustom`.
     */
    fun payloadFinal(p: Propuesta, entradaDelResponsable: String? = null): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>(p.payload)
        if (p.responsableId != null) out["responsableId"] = p.responsableId
        out["coreKind"] = p.tipo
        out["activityType"] = if (conProyecto(p.tipo)) "CLIENT" else "INTERNAL"
        out["ticketType"] = when (p.tipo) {
            CoreActivityKinds.OBRA -> "INSTALACION"
            CoreActivityKinds.SERVICIO -> p.subtipo ?: "PREVENTIVO"
            CoreActivityKinds.PROYECTO -> p.payload["ticketType"] ?: "PREVENTIVO"
            else -> "OTRO"
        }
        when (p.tipo) {
            CoreActivityKinds.COMERCIAL -> out["ticketTypeCustom"] = "COMERCIAL"
            CoreActivityKinds.ADMINISTRATIVA -> out["ticketTypeCustom"] = "ADMINISTRATIVA"
            CoreActivityKinds.TAREA -> out["ticketTypeCustom"] = p.subtipo
            else -> out.remove("ticketTypeCustom")
        }
        if (p.clienteId != null) out["clientId"] = p.clienteId else out.remove("clientId")
        if (conProyecto(p.tipo) || p.tipo == CoreActivityKinds.SERVICIO) {
            if (p.proyectoId != null) out["projectId"] = p.proyectoId else out.remove("projectId")
        } else {
            out.remove("projectId")
            out.remove("projectMilestoneId")
        }
        out["titulo"] = p.titulo.trim().take(200)
        if (p.indicaciones.isNotBlank()) out["indicaciones"] = p.indicaciones.trim().take(4000) else out.remove("indicaciones")
        out["prioridad"] = p.prioridad
        if (p.duracionMin != null && p.duracionMin > 0) out["tiempoEstimadoMin"] = p.duracionMin.coerceAtMost(TOPE_MIN) else out.remove("tiempoEstimadoMin")
        if (p.complejidad != null) {
            out["complejidad"] = p.complejidad
            out["complejidadSugerida"] = p.payload["complejidadSugerida"] ?: p.complejidad
        }
        if (p.duracionOrigenEstimada && p.duracionMin != p.duracionOriginalMin && p.motivoCambioTiempo.isNotBlank()) {
            out["estandarCambiadoMotivo"] = p.motivoCambioTiempo.trim().take(300)
        }
        // Fechas como el formulario: inicio = entrega = máxima. Sin día no se manda ninguna.
        if (p.dia != null) {
            val hora = p.hora ?: entradaDelResponsable
            val iso = aIso(p.dia, hora)
            if (iso != null) {
                for (k in CAMPOS_FECHA) out.remove(k)
                // La entrega es la hora compromiso si la hay (como la web); si no, el inicio.
                val limite = p.compromiso?.takeIf { hora != null && CoreActivityKinds.compromisoValido(hora, it) }?.let { aIso(p.dia, it) } ?: iso
                out["fechaInicio"] = iso
                out["fechaEntregaEsperada"] = limite
                out["fechaMaxima"] = limite
            }
        }
        return out
    }

    /** Un integrante del equipo que se suma después de crear (igual que «Asignar actividad»). */
    data class PasoEquipo(val userId: Long, val rol: String, val horasPlan: Double, val indicaciones: String?)

    /**
     * Como la web y iOS: el responsable entra como LEAD con el tiempo estimado (y el cupo si es despacho) y cada
     * ayudante reconocido como TECNICO. Sin responsable o sin tiempo no se arma equipo.
     */
    fun pasosEquipo(p: Propuesta, payload: Map<String, Any?>, destinoEmail: String?): List<PasoEquipo> {
        val responsable = (payload["responsableId"] as? Number)?.toLong()?.takeIf { it > 0 } ?: return emptyList()
        val minutos = (payload["tiempoEstimadoMin"] as? Number)?.toDouble()?.takeIf { it > 0 } ?: return emptyList()
        val horas = Math.round(minutos / 60.0 * 100) / 100.0
        val nota = if (CoreActivityKinds.forcesDespachoOnly(destinoEmail, p.tipo)) CoreActivityKinds.formatDispatchHeadcountNote(p.cupo ?: 1, null) else null
        val pasos = mutableListOf(PasoEquipo(responsable, "LEAD", horas, nota))
        for (a in p.ayudantesRef) {
            if (a.id != responsable && pasos.none { it.userId == a.id }) pasos += PasoEquipo(a.id, "TECNICO", horas, null)
        }
        return pasos
    }

    // ── Qué impide crearla ──────────────────────────────────────────────────

    /** Lo que falta para poder crearla, con las reglas de «Asignar». Vacío = lista para crear. */
    /** Quién puede usar el asistente (3.17): con gente a cargo reparte; sin ella, solo se autoasigna. */
    enum class Modo { EQUIPO, PROPIO }

    fun modo(e: mx.nexara.mobile.nativeapp.data.api.EstadoAsistenteDto?): Modo? = when {
        e == null -> null
        e.disponible -> Modo.EQUIPO
        e.paraMi == true -> Modo.PROPIO
        else -> null
    }

    /**
     * Lo que impide crear la propuesta. En la autoasignación ([paraMi]) el responsable es quien escribe y el tiempo lo
     * fija el sistema al crearla, como en el formulario de autoasignación: no se piden.
     */
    fun bloqueos(p: Propuesta, permitidos: List<String>? = null, paraMi: Boolean = false): List<String> = buildList {
        dudaPendiente(p)?.let { add("Antes de crearla: $it Respóndela aquí abajo o escribe un título que diga de qué es.") }
        if (p.aclarando) add("Entendiendo tu respuesta…")
        if (p.responsableId == null && !paraMi) add("Elige a quién se le asigna.")
        if (p.tipo == CoreActivityKinds.SERVICIO && p.clienteId == null) {
            add(if (p.clienteNuevo != null) "«${p.clienteNuevo}» no está registrado: dalo de alta en Clientes o elige otro." else "Un servicio necesita un cliente registrado.")
        }
        if (conProyecto(p.tipo) && p.proyectoId == null) add("Elige el proyecto (hazlo en el formulario normal).")
        if ((p.tipo == CoreActivityKinds.SERVICIO || p.tipo == CoreActivityKinds.OBRA) && p.dia == null) {
            add(if (p.tipo == CoreActivityKinds.SERVICIO) "Indica el día del servicio." else "Indica el día de la obra.")
        }
        if (!paraMi && (p.duracionMin == null || p.duracionMin <= 0)) add("Indica cuánto tiempo toma.")
        if (!paraMi && p.duracionOrigenEstimada && p.duracionMin != null && p.duracionMin != p.duracionOriginalMin &&
            !TiempoEstandar.motivoValido(p.motivoCambioTiempo)
        ) {
            add("Indica por qué cambias el tiempo estimado.")
        }
        if (p.titulo.isBlank()) add("Escribe el título.")
        if (p.tipo == CoreActivityKinds.TAREA && p.subtipo.isNullOrBlank()) add("Elige qué tarea es.")
        if (permitidos != null && p.responsableId != null && p.tipo !in permitidos) {
            add("Esa persona no puede recibir una actividad de tipo ${CoreActivityKinds.meta(p.tipo)?.title?.lowercase() ?: p.tipo}.")
        }
    }

    /** Pide el motivo solo cuando la persona cambió un tiempo que había estimado la tabla. */
    fun pideMotivoDeTiempo(p: Propuesta): Boolean =
        p.duracionOrigenEstimada && p.duracionMin != null && p.duracionMin != p.duracionOriginalMin

    // ── Voz ─────────────────────────────────────────────────────────────────

    /** Qué hizo el dedo sobre el micrófono: soltó, deslizó arriba (bloquear) o a un lado (cancelar). */
    enum class GestoMicrofono { MANTENER, BLOQUEAR, CANCELAR }

    const val UMBRAL_GESTO_DP = 72f

    fun gestoDeMicrofono(dxDp: Float, dyDp: Float): GestoMicrofono = when {
        -dxDp > UMBRAL_GESTO_DP && -dxDp > -dyDp -> GestoMicrofono.CANCELAR
        -dyDp > UMBRAL_GESTO_DP -> GestoMicrofono.BLOQUEAR
        else -> GestoMicrofono.MANTENER
    }

    /** Amplitud cruda de MediaRecorder (0…32767) → 0…1, con curva suave para que se vea la voz y no el ruido. */
    fun nivelDeOnda(amplitud: Int): Float {
        val x = (amplitud / 32767f).coerceIn(0f, 1f)
        return Math.sqrt(x.toDouble()).toFloat().coerceIn(0.06f, 1f)
    }

    /** «0:07» · «1:32». */
    fun temporizador(ms: Long): String {
        val s = (ms / 1000).coerceAtLeast(0)
        return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
    }

    /** ¿Vale la pena subirla? Un toque sin querer no se transcribe. */
    fun grabacionUtil(ms: Long): Boolean = ms >= MIN_GRABACION_MS

    /** Lo que se interpreta: el texto escrito o dictado, sin espacios de sobra; vacío = no se manda. */
    fun textoParaInterpretar(texto: String): String? = texto.trim().replace(Regex("""\s+"""), " ").takeIf { it.length >= 3 }

    /** El dictado se SUMA a lo ya escrito, no lo borra. */
    fun unirDictado(actual: String, dictado: String): String {
        val a = actual.trim()
        val d = dictado.trim()
        return when {
            d.isEmpty() -> a
            a.isEmpty() -> d
            else -> "$a $d"
        }
    }

    // ── Mensajes de error ───────────────────────────────────────────────────

    enum class Falla { SIN_IA, SIN_CONEXION, TARDO, SIN_MICROFONO, GRABACION, OTRA }

    /** Frases en español; la de la API (403/«IA no disponible») va tal cual cuando existe. */
    fun mensaje(falla: Falla, delServidor: String? = null): String = when (falla) {
        Falla.SIN_IA -> delServidor?.takeIf { it.isNotBlank() } ?: "La IA no está disponible ahora. Puedes asignar con el formulario normal."
        Falla.SIN_CONEXION -> "Sin conexión. Tu texto se guardó: reintenta cuando tengas señal."
        Falla.TARDO -> "La IA tardó demasiado en contestar. Inténtalo de nuevo."
        Falla.SIN_MICROFONO -> "Sin permiso del micrófono. Puedes escribir el encargo o dar el permiso en Ajustes."
        Falla.GRABACION -> "No se pudo grabar. Escribe el encargo o inténtalo otra vez."
        Falla.OTRA -> delServidor?.takeIf { it.isNotBlank() } ?: "No se pudo interpretar. Inténtalo de nuevo."
    }

    /** Ejemplos que se enseñan vacío: dicen cómo hablarle sin explicar nada. */
    val EJEMPLOS = listOf(
        "Asigna a Diego revisar las cámaras de Santa Elena mañana a las 9",
        "Mariana hace el levantamiento de Plaza Norte el viernes, dos horas",
        "Que Joel instale el lector de huella en el Hotel Casa Azul el lunes",
    )

    /** Autoasignación (3.17), el mismo ejemplo que la web. */
    const val EJEMPLO_PARA_MI = "mañana a las 9 voy a Tox a revisar las cámaras de la entrada; y el viernes entrego el reporte de Banorte"
}
