package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesUx
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.SesionActividad
import mx.nexara.mobile.nativeapp.ui.console.activities.SesionActividadRules
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Reloj de esta persona en una actividad de «Mis actividades». */
fun MyActivityItemDto.sesion(): SesionActividad = SesionActividad(
    enCurso = enCurso,
    enPausa = enPausa,
    pausaTipo = pausaTipo,
    pausadaAt = pausadaAt,
    pausadaPor = pausadaPor,
    motivoPausa = motivoPausa,
    sesionAbiertaDesde = sesionAbiertaDesde,
)

/**
 * Reglas de la pantalla Inicio (rediseño v2): qué actividad es «la de ahora»,
 * qué botón lleva, cuáles van después y qué aviso importa hoy. Todo sale de lo
 * que la app ya consulta (`GET me/activities`, `attendance/current`,
 * `attendance/history`); no hay endpoint nuevo.
 *
 * Sin Android: se prueba en la JVM (`InicioRulesTest`).
 */
object InicioRules {

    enum class AccionKind { INICIAR, CONTINUAR, REANUDAR, CORREGIR, VER, REPARTIR, ABRIR }

    data class Accion(
        val kind: AccionKind,
        val label: String,
        /** Pestaña del detalle que abre (`evidencias`) o null para Detalle. */
        val tab: String?,
        /** Abre directo la cámara del paso: un toque menos (`EvidenciaApertura`). */
        val abreCamara: Boolean = false,
        /** Antes de abrir, guarda la hora real de inicio (`me/activities/:id/iniciar`). */
        val marcaInicio: Boolean = false,
    )

    /** Tono del chip de estado y del aviso (color con significado, no decorativo). */
    enum class Tono { INFO, WARNING, DANGER, SUCCESS, NEUTRAL }

    data class Estado(val label: String, val tono: Tono)

    data class Aviso(
        val titulo: String,
        val detalle: String,
        /** Actividad que abre al tocarlo; null = solo informa. */
        val activityId: Long?,
        val tono: Tono,
    )

    enum class Jornada { EN_JORNADA, COMPLETADA, SIN_ENTRADA }

    const val SIGUIENTES_MAX = 3

    /** ¿Ya la empezó? Hora real de inicio, evidencia más allá de la entrada o estatus «En Proceso». */
    fun empezada(a: MyActivityItemDto): Boolean {
        if (!a.inicioRealAt.isNullOrBlank()) return true
        val step = a.evidenceStatus
        if (step != null && step != CoreActivityRules.STEP_ENTRY) return true
        return a.estatus.orEmpty().contains("proceso", ignoreCase = true)
    }

    /** Pasó su fecha límite y sigue abierta. */
    fun atrasada(a: MyActivityItemDto): Boolean =
        a.semaforo?.trim()?.lowercase() == ActivitySemaforo.ROJO && !SesionActividadRules.cerrada(a.estatus)

    /** Le queda poco para su hora: va antes que otra con tiempo de sobra. */
    fun porVencer(a: MyActivityItemDto): Boolean =
        a.semaforo?.trim()?.lowercase() == ActivitySemaforo.AMARILLO && !SesionActividadRules.cerrada(a.estatus)

    /** Ya mandó toda su evidencia y espera a su jefe: no le queda nada por hacer (si se la devuelven, vuelve a la cola). */
    fun yaEnviada(a: MyActivityItemDto): Boolean =
        a.evidenceStatus == CoreActivityRules.STEP_COMPLETED && !a.estatus.orEmpty().contains("rechazada", ignoreCase = true)

    /**
     * La actividad «de ahora»: la que tiene el reloj corriendo; si no, la que
     * está en pausa; si no, la primera ya empezada; si no, la que ya va tarde; si no, la que está por vencer; si no, la #1 de la cola (el
     * orden de `me/activities` ya es el orden de trabajo). Las ya enviadas a revisión
     * no estorban: solo son «ahora» si no queda otra.
     */
    fun actividadActual(open: List<MyActivityItemDto>): MyActivityItemDto? {
        if (open.isEmpty()) return null
        open.firstOrNull { it.enCurso == true }?.let { return it }
        open.firstOrNull { it.enPausa == true }?.let { return it }
        val porHacer = open.filterNot(::yaEnviada)
        porHacer.firstOrNull { empezada(it) }?.let { return it }
        return porHacer.firstOrNull(::atrasada) ?: porHacer.firstOrNull(::porVencer) ?: porHacer.firstOrNull() ?: open.first()
    }

    /** Lo que sigue después de [actual], en el orden de la cola y sin las ya enviadas (esperan a su jefe, no a la persona), como mucho [max]. */
    fun siguientes(
        open: List<MyActivityItemDto>,
        actual: MyActivityItemDto?,
        max: Int = SIGUIENTES_MAX,
    ): List<MyActivityItemDto> = open.filter { it.id != actual?.id && !yaEnviada(it) }.take(max)

    /**
     * Botón grande de la tarjeta «Ahora». En pausa → «Reanudar» (llama al API
     * directo); lo demás sale de [ActividadesUx.primaryAction] con etiquetas
     * cortas para un botón de 52 dp.
     */
    fun accion(a: MyActivityItemDto): Accion {
        val sesion = a.sesion()
        if (SesionActividadRules.puedeReanudar(sesion, despachador = a.despachador == true, estatus = a.estatus)) {
            return Accion(AccionKind.REANUDAR, "Reanudar", ActividadesUx.TAB_EVIDENCIAS)
        }
        val p = ActividadesUx.primaryAction(a)
        return when (p.kind) {
            ActividadesUx.PrimaryKind.REPARTIR -> Accion(AccionKind.REPARTIR, "Repartir", null)
            ActividadesUx.PrimaryKind.ABRIR -> Accion(AccionKind.ABRIR, "Abrir", null)
            ActividadesUx.PrimaryKind.INICIAR ->
                Accion(AccionKind.INICIAR, ActivitySemaforo.ACCION_INICIAR, p.tab, abreCamara = true, marcaInicio = p.marcaInicio)
            // Lo mismo se llama igual en todas partes (la lista de Actividades usa la misma palabra): la salida de la actividad no es la de la jornada.
            ActividadesUx.PrimaryKind.CONTINUAR -> Accion(
                AccionKind.CONTINUAR, p.label, p.tab,
                // La hoja de servicio en PDF no abre la cámara: se carga un archivo.
                abreCamara = a.evidenceStatus != CoreActivityRules.STEP_PDF,
            )
            ActividadesUx.PrimaryKind.CORREGIR -> Accion(AccionKind.CORREGIR, "Corregir evidencias", p.tab)
            ActividadesUx.PrimaryKind.VER -> Accion(AccionKind.VER, "Ver evidencias", p.tab)
        }
    }

    /** Chip de estado de la tarjeta «Ahora»: el reloj manda sobre el estatus. */
    fun estado(a: MyActivityItemDto): Estado {
        if (a.enPausa == true) return Estado("En pausa", Tono.WARNING)
        if (a.enCurso == true) return Estado("En curso", Tono.SUCCESS)
        val ui = CoreActivityRules.estatusUi(a.estatus)
        val tono = when (ui.color) {
            CoreActivityRules.ROJO -> Tono.DANGER
            CoreActivityRules.VERDE -> Tono.SUCCESS
            CoreActivityRules.AZUL, CoreActivityRules.MORADO -> Tono.INFO
            else -> Tono.NEUTRAL
        }
        return Estado(ui.label, tono)
    }

    /**
     * Avance de evidencia como «hechos de total» (pasos del tipo), o null si no
     * ha empezado a capturar. Con `COMPLETED` está todo hecho.
     */
    fun avance(a: MyActivityItemDto): Pair<Int, Int>? {
        val steps = CoreActivityRules.evidenceStepsForKind(a.coreKind)
        val step = a.evidenceStatus ?: return null
        if (step == CoreActivityRules.STEP_COMPLETED) return steps.size to steps.size
        val i = steps.indexOf(step)
        return if (i < 0) null else i to steps.size
    }

    /** Cliente o proyecto: dónde es el trabajo. */
    fun lugar(a: MyActivityItemDto): String? =
        a.cliente?.trim()?.takeIf { it.isNotEmpty() } ?: a.proyecto?.trim()?.takeIf { it.isNotEmpty() }

    /** Bajo el título en Inicio: de quién es y para cuándo, «Colegio Montebello · entrega hoy 17:00». Sin ninguno de los dos, el folio. */
    fun dondeYCuando(a: MyActivityItemDto, ahora: java.time.Instant = mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj.ahora()): String {
        val entrega = if (yaEnviada(a)) null else mx.nexara.mobile.nativeapp.ui.console.activities.EquipoEstado.entrega(a.fechaInicio, a.fechaMaxima, a.periodo != null, ahora).takeIf { it.isNotEmpty() }?.let { "entrega $it" }
        val texto = listOfNotNull(lugar(a), entrega).joinToString(" · ")
        return texto.ifEmpty { a.anNumber?.trim().orEmpty() }.replaceFirstChar { it.uppercaseChar() }
    }

    /** «Cómo llegar» a la vista: solo antes de empezar, con lugar y si no es de escritorio. Después queda en «…». */
    fun comoLlegarALaVista(a: MyActivityItemDto, accion: Accion, conPunto: Boolean): Boolean =
        accion.kind == AccionKind.INICIAR && a.deEscritorio != true && (conPunto || lugar(a) != null)

    /**
     * El único aviso de Inicio, por orden de urgencia: una actividad devuelta,
     * una que un jefe te pausó, una atrasada (semáforo rojo). Nada más: un aviso
     * por pantalla o deja de ser aviso.
     */
    fun aviso(open: List<MyActivityItemDto>, miId: Long?): Aviso? {
        open.firstOrNull { it.estatus.orEmpty().contains("rechazada", ignoreCase = true) }?.let {
            return Aviso(
                titulo = "Te regresaron «${titulo(it)}»",
                detalle = "Corrige las evidencias que te marcaron y vuelve a enviarla.",
                activityId = it.id,
                tono = Tono.DANGER,
            )
        }
        open.firstOrNull { a ->
            a.enPausa == true && a.pausaTipo == "PAUSA" &&
                a.pausadaPor?.id != null && a.pausadaPor.id != miId
        }?.let {
            return Aviso(
                titulo = "Te pausaron «${titulo(it)}»",
                detalle = SesionActividadRules.textoPausa(it.sesion(), miId = miId, propia = true)
                    ?: "Reanúdala cuando vuelvas a ella.",
                activityId = it.id,
                tono = Tono.WARNING,
            )
        }
        open.firstOrNull { a ->
            a.semaforo?.trim()?.lowercase() == ActivitySemaforo.ROJO && !SesionActividadRules.cerrada(a.estatus)
        }?.let {
            return Aviso(
                titulo = "«${titulo(it)}» va atrasada",
                detalle = "Pasó su fecha límite: empiézala ya o avisa a tu jefe.",
                activityId = it.id,
                tono = Tono.DANGER,
            )
        }
        return null
    }

    /** Dirección ve el tablero del equipo; si además tiene una actividad suya, se le dice en un renglón (salía solo en Actividades). */
    fun avisoDeDireccion(open: List<MyActivityItemDto>, miId: Long?): Aviso? = aviso(open, miId) ?: actividadActual(open)?.takeIf { !yaEnviada(it) }?.let {
        Aviso(
            titulo = titulo(it),
            detalle = if (it.enCurso == true) "La tienes en curso." else "Es tuya y sigue abierta.",
            activityId = it.id,
            tono = Tono.INFO,
        )
    }

    /** El folio entre paréntesis se cortaba a media clave en la fila («(NEX-HP00002402-…»); completo está en la actividad. */
    private val FOLIO = Regex("""\s*\([A-Z]{2,5}-[A-Z0-9-]+\)""")

    /** Lo de hoy: sin fecha, de hoy o vencida; lo que ya corre también. «Para mañana» no cuenta en la meta de hoy. */
    fun esDeHoy(a: MyActivityItemDto, hoy: java.time.LocalDate): Boolean {
        if (a.enCurso == true || a.enPausa == true || yaEnviada(a)) return true
        val vence = a.fechaMaxima?.let { iso ->
            runCatching { java.time.Instant.parse(iso).atZone(java.time.ZoneId.of("America/Mexico_City")).toLocalDate() }.getOrNull()
        } ?: return true
        return !vence.isAfter(hoy)
    }

    fun titulo(a: MyActivityItemDto): String =
        a.titulo?.replace(FOLIO, "")?.trim()?.takeIf { it.isNotEmpty() } ?: a.anNumber?.trim()?.takeIf { it.isNotEmpty() } ?: "Actividad #${a.id}"

    fun jornada(abierta: Boolean, hayEntrada: Boolean, haySalida: Boolean): Jornada = when {
        abierta -> Jornada.EN_JORNADA
        hayEntrada && haySalida -> Jornada.COMPLETADA
        else -> Jornada.SIN_ENTRADA
    }

    /** Tiempo trabajado de la jornada: «6 h 41 min», «45 min», «13 h» (formato de campo, sin «6:41 h»). */
    fun horasMinutos(ms: Long): String = NxFormatoCampo.duracionMs(ms)

    /** «Hola, Fernanda» · sin nombre, «Hola». */
    fun saludo(nombre: String?): String {
        val first = CoreActivityRules.firstName(nombre)
        return if (first.isBlank()) "Hola" else "Hola, $first"
    }

    private val FECHA_LARGA: DateTimeFormatter =
        DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", Locale.forLanguageTag("es-MX"))

    /** «Viernes 2 de octubre». */
    fun fechaLarga(dia: LocalDate): String {
        val texto = dia.format(FECHA_LARGA).replace(".", "")
        return texto.replaceFirstChar { it.titlecase(Locale.forLanguageTag("es-MX")) }
    }

    /** Hora programada de una actividad («16:00»), o null si no trae. */
    fun horaDe(iso: String?): String? = CoreActivityRules.formatClock(iso).takeIf { it != "—" }

    /** Detalle de «Después, hoy»: lugar y tiempo, cada uno en su renglón. */
    fun detalleSiguiente(a: MyActivityItemDto): String {
        val plan = a.minutosPlan?.takeIf { it > 0 } ?: a.tiempoEstimadoMin?.takeIf { it > 0 }
        return listOfNotNull(
            lugar(a),
            plan?.let { CoreActivityRules.formatMinutes(it) },
        ).joinToString("\n").ifBlank { CoreActivityRules.kindLabel(a.coreKind, a.ticketTypeCustom) }
    }

    /** Lo mismo en un renglón, sin lo que ya dice el título (igual que en iPhone). */
    fun detalleSinRepetir(a: MyActivityItemDto): String {
        val titulo = titulo(a)
        return detalleSiguiente(a).replace("\n", " · ").split(" · ")
            .map { it.trim() }
            .filter { it.isNotEmpty() && !titulo.contains(it, ignoreCase = true) }
            .joinToString(" · ")
    }

    /** Insignia de la pestaña Actividades: lo que falta por hacer; lo ya entregado espera a otra persona. */
    fun pendientes(open: List<MyActivityItemDto>): Int = open.count { !yaEnviada(it) }

    // ── Banda oscura de la actividad de ahora (canvas «App · Mi día», 28-10) ──

    /** «En curso · AN-0418», «En pausa · AN-0418», «Por iniciar · AN-0418» o «Sigue · …». */
    fun etiquetaBanda(a: MyActivityItemDto): String {
        val estado = when {
            a.enPausa == true -> "En pausa"
            a.enCurso == true -> "En curso"
            a.inicioRealAt.isNullOrBlank() && (a.minutosReales ?: 0.0) <= 0.0 -> "Por iniciar"
            else -> "Sigue"
        }
        return listOfNotNull(estado, a.anNumber?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" · ")
    }

    /**
     * Segundos trabajados para el reloj grande. `minutosReales` llega calculado al momento de
     * la consulta ([cargadoMs]); con el reloj corriendo se le suma lo que pasó desde entonces.
     * Null si todavía no hay nada trabajado.
     */
    fun segundosTrabajados(a: MyActivityItemDto, cargadoMs: Long, ahoraMs: Long): Long? {
        val base = a.minutosReales?.takeIf { it > 0 }?.let { (it * 60).toLong() }
        if (a.enCurso != true) return base
        return (base ?: 0L) + ((ahoraMs - cargadoMs) / 1000L).coerceAtLeast(0L)
    }

    /**
     * El tiempo de una actividad en curso como se dice en el sistema: «36 min», «1 h 05 min», «2 h» (sin segundos: la
     * jornada de arriba habla en «0:49 h» y la lista en minutos; un reloj con segundos era un segundo formato).
     */
    fun tiempoCorrido(segundos: Long): String {
        val min = (segundos.coerceAtLeast(0L) / 60).toInt()
        return when {
            min < 60 -> "$min min"
            min % 60 == 0 -> "${min / 60} h"
            else -> "${min / 60} h %02d min".format(min % 60)
        }
    }

    /** «5:40:12». */
    fun reloj(segundos: Long): String {
        val s = segundos.coerceAtLeast(0L)
        return "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
    }

    /** «Plan 7 h 30 min · entrega antes de las 17:00» (lo que haya de los dos). */
    fun pieBanda(a: MyActivityItemDto): String? {
        val plan = (a.minutosPlan?.takeIf { it > 0 } ?: a.tiempoEstimadoMin?.takeIf { it > 0 })
            ?.let { "Plan ${CoreActivityRules.formatMinutes(it)}" }
        val compromiso = CoreActivityKinds.horaCompromisoDe(a.fechaInicio, a.fechaMaxima, a.periodo != null)
            ?.let { "entrega antes de las $it" }
        return listOfNotNull(plan, compromiso).joinToString(" · ").ifEmpty { null }
            ?.replaceFirstChar { it.uppercaseChar() }
    }

    /** El botón principal de la banda, corto para que quepa a la mitad del ancho. */
    fun etiquetaCorta(accion: Accion): String = when (accion.kind) {
        AccionKind.INICIAR -> "Iniciar"
        AccionKind.CONTINUAR -> accion.label
        AccionKind.CORREGIR -> "Corregir"
        AccionKind.VER -> "Evidencias"
        else -> accion.label
    }

    /** Lo que aclara el mockup bajo el botón: terminar la actividad no toca la jornada. */
    fun notaAccion(accion: Accion, a: MyActivityItemDto? = null): String? = when {
        accion.label == "Terminar actividad" && a?.deEscritorio == true ->
            if (a.evidenceStatus == CoreActivityRules.STEP_DATA) "Falta el formulario. Terminas sin foto." else "Solo falta «Terminar», sin foto."
        accion.label == "Terminar actividad" -> "Te pide la foto final. No toca tu jornada."
        // Con la evidencia completa la actividad ya salió a revisión (la foto final la manda): se dice, no se pide nada más.
        accion.kind == AccionKind.VER -> "Ya la mandaste a revisión. Te avisamos cuando tu jefe la valide."
        else -> null
    }

    /** Cómo se llama cada paso de evidencia en una frase («Faltan fotos en sitio y foto de salida»). */
    private val PASO_EN_FRASE = mapOf(
        CoreActivityRules.STEP_ENTRY to "foto de entrada",
        CoreActivityRules.STEP_PHOTOS to "fotos en sitio",
        CoreActivityRules.STEP_PDF to "hoja de servicio",
        CoreActivityRules.STEP_DATA to "formulario",
        CoreActivityRules.STEP_EXIT to "foto de salida",
    )

    /** De escritorio no hay foto de inicio ni de salida. */
    private val PASO_DE_ESCRITORIO = mapOf(
        CoreActivityRules.STEP_ENTRY to "empezar",
        CoreActivityRules.STEP_PHOTOS to "evidencia de lo que hiciste",
        CoreActivityRules.STEP_EXIT to "terminar",
    )

    private fun pasoEnFrase(paso: String, deEscritorio: Boolean, comercial: Boolean): String? = when {
        deEscritorio -> PASO_DE_ESCRITORIO[paso]
        // El mismo nombre que dan la cámara y el detalle: «entrada», y en las comerciales «inicio».
        comercial && paso == CoreActivityRules.STEP_ENTRY -> "foto de inicio"
        else -> null
    } ?: PASO_EN_FRASE[paso]

    /** Los pasos de evidencia que faltan, empezando por el que está en curso; vacío si no se sabe en cuál va. */
    fun pasosQueFaltan(a: MyActivityItemDto): List<String> {
        val pasos = CoreActivityRules.evidenceStepsForKind(a.coreKind)
        val i = pasos.indexOf(a.evidenceStatus)
        if (i < 0) return emptyList()
        return pasos.drop(i).mapNotNull { pasoEnFrase(it, a.deEscritorio == true, CoreActivityRules.esComercial(a.coreKind)) }
    }

    /** «Falta la foto de salida.» · «Faltan fotos en sitio, formulario y foto de salida.»; null si no hay nada que decir. */
    fun textoFaltan(pasos: List<String>): String? = when (pasos.size) {
        0 -> null
        1 -> "Falta ${pasos[0]}."
        else -> "Faltan ${pasos.dropLast(1).joinToString(", ")} y ${pasos.last()}."
    }

    /**
     * Por qué «Terminar actividad» todavía no se puede: «Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.» (los mismos de «Evidencia 1 de 4»).
     * Null = no falta nada (o no se sabe en qué paso va): el botón se habilita.
     */
    fun motivoNoTerminar(a: MyActivityItemDto): String? {
        val (hechos, total) = avance(a) ?: return null
        val pasos = pasosQueFaltan(a)
        if (pasos.isEmpty() || hechos >= total) return null
        val lista = if (pasos.size == 1) pasos[0] else "${pasos.dropLast(1).joinToString(", ")} y ${pasos.last()}"
        return "${if (total - hechos == 1) "Falta" else "Faltan"} ${total - hechos} de $total pasos: $lista."
    }

    /**
     * «Terminar actividad» a la vista aunque la acción principal sea otra: cuando ya pasó la foto de inicio y todavía faltan
     * pasos (fotos en sitio, hoja de servicio). Cuando la principal YA es terminar (formulario o foto de salida) no se repite
     * (un solo primario por pantalla), y antes de la foto de inicio no hay nada que terminar.
     */
    fun terminarAparte(a: MyActivityItemDto, accion: Accion = accion(a)): Boolean =
        accion.kind == AccionKind.CONTINUAR && accion.label != "Terminar actividad" &&
            (a.evidenceStatus == CoreActivityRules.STEP_PHOTOS || a.evidenceStatus == CoreActivityRules.STEP_PDF)

    /**
     * «Registrar regreso» en la tarjeta de ahora: la unidad sigue fuera (la API pide la devolución) y es de ESTA actividad o de
     * una salida directa de inventario (sin actividad). Una unidad cargada a otra actividad se registra desde esa.
     */
    fun regresoDeVehiculo(a: MyActivityItemDto, activa: AsignacionActivaDto?): Boolean {
        if (activa == null || !activa.pideDevolucion) return false
        val deActividad = activa.actividad?.id
        return deActividad == null || deActividad <= 0L || deActividad == a.id
    }

    /** «Nissan Frontier · TXA-12-34», o «la unidad» si la API no manda nombre. */
    fun unidadTexto(activa: AsignacionActivaDto): String = listOfNotNull(
        activa.vehiculo?.nombre?.trim()?.takeIf { it.isNotEmpty() },
        activa.vehiculo?.placas?.trim()?.takeIf { it.isNotEmpty() },
    ).joinToString(" · ").ifEmpty { "la unidad" }

    /** Pastilla de la banda: el semáforo («En tiempo», «Por vencer», «Atrasada») o nada. */
    fun pastillaBanda(a: MyActivityItemDto): String? = ActivitySemaforo.luz(a.semaforo)?.etiqueta

    /** Avance del reloj contra el plan (0–1); null sin plan. */
    fun avancePlan(a: MyActivityItemDto, segundos: Long?): Float? {
        val plan = a.minutosPlan?.takeIf { it > 0 } ?: a.tiempoEstimadoMin?.takeIf { it > 0 } ?: return null
        val s = segundos ?: return 0f
        return (s / (plan * 60)).toFloat().coerceIn(0f, 1f)
    }
}
