package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.BoardAsignadaPorMiDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Actividades en lenguaje de lista (maqueta v4, 24-12-2026): qué chip lleva cada lista y qué dice cada renglón de actividad y de persona.
 * Reglas puras; prueba: `ActividadesListaRulesTest`. El mismo contrato en iOS (`ActividadesListaReglas.swift`): si algo cambia aquí,
 * cambia allá.
 */
object ActividadesListaRules {

    // ── Chips de «Mis actividades» ──────────────────────────────────────────

    const val CHIP_PROXIMAS = "proximas"

    /** [clave] `null` = «Hoy», que enseña todo. */
    data class Chip(val clave: String?, val etiqueta: String, val conteo: Int?)

    /** «Hoy 4 · Próximas 2 · Hechas 1 · En seguimiento 1». «Hoy» siempre; las demás solo si tienen algo. */
    fun chips(hoy: Int, proximas: Int, hechas: Int, seguimiento: Int): List<Chip> = buildList {
        add(Chip(null, "Hoy", hoy.takeIf { it > 0 }))
        if (proximas > 0) add(Chip(CHIP_PROXIMAS, "Próximas", proximas))
        if (hechas > 0) add(Chip(ActividadesUx.METRICA_HECHAS, "Hechas", hechas))
        if (seguimiento > 0) add(Chip(ActividadesUx.METRICA_SEGUIMIENTO, "En seguimiento", seguimiento))
    }

    // ── Renglón de una actividad ────────────────────────────────────────────

    private fun dia(i: Instant) = i.atZone(NxFormat.ZONA_MEXICO).toLocalDate()

    /** Empieza después de hoy y nadie la ha tocado. Las de varios días y las que ya corren son de hoy. */
    fun esProxima(a: MyActivityItemDto, ahora: Instant = NxReloj.ahora()): Boolean {
        if (a.enCurso == true || a.enPausa == true || a.periodo != null) return false
        val inicio = CoreActivityRules.parseInstant(a.fechaInicio, NxFormat.ZONA_MEXICO) ?: return false
        return dia(inicio).isAfter(dia(ahora))
    }

    /** «10:30» si es de hoy; «Mañana 10:30» o «vie 25 dic 10:30» si no; «Día 3 de 10…» en las de varios días. */
    fun cuando(a: MyActivityItemDto, ahora: Instant = NxReloj.ahora()): String? {
        ActivityPeriodo.cuandoTexto(a.periodo, null)?.let { return it }
        val inicio = CoreActivityRules.parseInstant(a.fechaInicio, NxFormat.ZONA_MEXICO) ?: return null
        val hora = CoreActivityRules.formatClock(a.fechaInicio)
        return when (dia(inicio)) {
            dia(ahora) -> hora
            dia(ahora).plusDays(1) -> "Mañana $hora"
            else -> EquipoEstado.cuandoMx(a.fechaInicio, ahora)
        }
    }

    /** «Entrega hoy 15:09»: sin hora de inicio el renglón salía solo con el título. */
    private fun entrega(a: MyActivityItemDto, ahora: Instant): String? =
        EquipoEstado.entrega(a.fechaInicio, a.fechaMaxima, a.periodo != null, ahora).ifEmpty { null }?.let { "Entrega $it" }

    /** «10:30 · IPADE Santa Fe»: cuándo y dónde, sin folio. Ya entregada, «En revisión · IPADE Santa Fe»: la hora ya no importa. */
    fun detalle(a: MyActivityItemDto, ahora: Instant = NxReloj.ahora()): String =
        listOfNotNull(if (InicioRules.yaEnviada(a)) "En revisión" else cuando(a, ahora) ?: entrega(a, ahora), InicioRules.lugar(a)).joinToString(" · ")

    /** Una línea con su color; [tono] `null` = gris. */
    data class Linea(val texto: String, val tono: NxTone? = null)

    /** Lo único que merece una palabra de color: primero un estado malo, luego por repartir, el semáforo y la urgencia. */
    fun alerta(a: MyActivityItemDto): Linea? {
        ActividadesUx.colorEstatus(a.estatus)?.let { return Linea(CoreActivityRules.estatusUi(a.estatus).label, ActividadesUx.tonoDe(it)) }
        if (a.porRepartir == true) return Linea("Por repartir", NxTone.Warning)
        val luz = ActivitySemaforo.luz(a.semaforo)
        if (luz != null && luz.clave != ActivitySemaforo.VERDE) return Linea(luz.etiqueta, ActividadesUx.tonoDe(luz.color))
        if (CoreActivityRules.isUrgent(a.prioridad)) return Linea(CoreActivityRules.priorityUi(a.prioridad).label, NxTone.Danger)
        return null
    }

    /** La palabra del botón chico de la primera de la cola cuando otra va corriendo; `null` = solo se abre. */
    fun botonDeFila(tipo: ActividadesUx.PrimaryKind): String? = when (tipo) {
        ActividadesUx.PrimaryKind.INICIAR -> "Iniciar"
        ActividadesUx.PrimaryKind.REPARTIR -> "Repartir"
        ActividadesUx.PrimaryKind.CORREGIR -> "Corregir"
        ActividadesUx.PrimaryKind.CONTINUAR -> "Seguir"
        ActividadesUx.PrimaryKind.VER, ActividadesUx.PrimaryKind.ABRIR -> null
    }

    /** «IPADE · AN-0156» bajo el título de una ya hecha. */
    fun clienteYFolio(a: MyActivityItemDto): String =
        listOfNotNull(InicioRules.lugar(a), a.anNumber?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" · ")

    // ── Renglón de una persona ──────────────────────────────────────────────

    private fun haceDe(iso: String?, ahora: Instant): String? {
        val inicio = CoreActivityRules.parseInstant(iso, NxFormat.ZONA_MEXICO) ?: return null
        val minutos = (ahora.toEpochMilli() - inicio.toEpochMilli()) / 60_000
        return if (minutos >= 1) CoreActivityRules.formatBoardMinutes(minutos.toDouble()) else null
    }

    /** Qué decir de esa persona en UNA línea: el atraso y con qué, desde cuándo no tiene nada, o dónde y en qué está. */
    fun persona(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): Linea = when (EquipoEstado.aro(user.status)) {
        EquipoAro.ATRASADO -> {
            val tarde = user.currentLateMinutes?.takeIf { it > 0 }?.let { " ${CoreActivityRules.formatBoardMinutes(it)}" }.orEmpty()
            Linea("Atrasada$tarde · ${EquipoEstado.queHace(user)}", NxTone.Danger)
        }
        EquipoAro.TRABAJANDO -> {
            val abierta = EquipoEstado.vigente(user)
            val lugar = abierta?.cliente?.trim()?.takeIf { it.isNotEmpty() } ?: abierta?.proyecto?.trim()?.takeIf { it.isNotEmpty() }
            val texto = listOfNotNull(lugar, EquipoEstado.queHace(user)).joinToString(" · ")
            if ((user.enCorreccion ?: 0) > 0) Linea("Corrigiendo · $texto", NxTone.Warning) else Linea(
                when {
                    esperaRevision(user) -> "En revisión · $texto"
                    porEmpezar(user) -> "Por empezar · $texto"
                    else -> texto
                },
            )
        }
        EquipoAro.LIBRE -> Linea(haceDe(user.idleSinceAt, ahora)?.let { "Terminó hace $it" } ?: "Acaba de terminar")
        EquipoAro.SIN_ACTIVIDAD -> when (EquipoEstado.motivoSinActividad(user)) {
            EquipoEstado.MotivoSinActividad.SIN_ENTRADA -> Linea("Sin entrada hoy", NxTone.Warning)
            EquipoEstado.MotivoSinActividad.YA_SALIO -> Linea("Salió ${CoreActivityRules.formatClock(user.salidaHoyAt)}")
            else -> Linea(haceDe(user.idleSinceAt, ahora)?.let { "Sin actividad hace $it" } ?: "Sin actividad", NxTone.Warning)
        }
    }

    /** Todo lo que tiene abierto ya lo entregó y espera a su jefe: tampoco está «trabajando». */
    fun esperaRevision(user: TeamBoardUserDto): Boolean {
        val abiertas = user.openActivities.orEmpty()
        return EquipoEstado.aro(user.status) == EquipoAro.TRABAJANDO && abiertas.isNotEmpty() && (user.enCorreccion ?: 0) == 0 &&
            abiertas.all(EquipoEstado::entregada)
    }

    /** El estado en la ficha de la persona, el mismo que en su renglón: con todo entregado no está «Activo». */
    fun estadoDeFicha(user: TeamBoardUserDto, ahora: Instant = NxReloj.ahora()): Linea = when {
        esperaRevision(user) -> Linea("En revisión", NxTone.Info)
        porEmpezar(user) -> Linea("Por empezar", NxTone.Neutral)
        else -> Linea(
            CoreActivityRules.boardEstadoTexto(user.status, user.currentLateMinutes, user.idleSinceAt, ahora),
            ActividadesUx.tonoDe(CoreActivityRules.boardStatusColor(user.status).takeIf { it != CoreActivityRules.GRIS }),
        )
    }

    /** Ya se la asignaron, pero nadie la ha iniciado: no está «trabajando». */
    fun porEmpezar(user: TeamBoardUserDto): Boolean =
        EquipoEstado.aro(user.status) == EquipoAro.TRABAJANDO && !user.openActivities.isNullOrEmpty() && user.activityStartedAt == null && avance(user) == null && !esperaRevision(user)

    /** Lo de la derecha de quien trabaja: «50 %», «en pausa» o «en curso»; `null` si no hay dato. */
    fun avance(user: TeamBoardUserDto): String? {
        val abierta = EquipoEstado.vigente(user) ?: return null
        if (abierta.enPausa == true) return "en pausa"
        // «100 %» de algo que aún puede regresar no dice nada: su línea ya dice «En revisión».
        if (esperaRevision(user)) return null
        val pct = abierta.progressPct?.takeIf { !it.isNaN() && !it.isInfinite() && it > 0 }
        if (pct != null) return "${Math.round(pct.coerceAtMost(100.0))} %"
        return if (abierta.enCurso == true) "en curso" else null
    }

    /**
     * El equipo de hoy en cuatro listas, sin que falte ni se repita nadie: quién necesita algo (primero el más atrasado), quién trabaja,
     * quién tiene trabajo sin iniciar y los demás (libres y quien ya salió).
     */
    data class Grupos(
        val necesitan: List<TeamBoardUserDto>,
        val trabajando: List<TeamBoardUserDto>,
        val porEmpezar: List<TeamBoardUserDto>,
        val demas: List<TeamBoardUserDto>,
    ) {
        val primera: TeamBoardUserDto? get() = (necesitan + trabajando + porEmpezar + demas).firstOrNull()
    }

    fun grupos(users: List<TeamBoardUserDto>, ahora: Instant = NxReloj.ahora()): Grupos {
        val a = EquipoEstado.atencionEquipo(users, ahora)
        val necesitan = a.atrasados.map { it.persona } + a.sinNada.map { it.persona } + a.sinEntrada.map { it.persona }
        val ya = necesitan.map { it.id }.toSet()
        val (conTrabajo, demas) = users.filter { it.id !in ya }.partition { EquipoEstado.aro(it.status) == EquipoAro.TRABAJANDO }
        val (porEmpezar, iniciadas) = conTrabajo.partition(::porEmpezar)
        val (enRevision, trabajando) = iniciadas.partition(::esperaRevision)
        return Grupos(necesitan, trabajando, porEmpezar, enRevision + demas)
    }

    // ── Renglón de una que yo repartí ───────────────────────────────────────

    /** La palabra que manda: rechazada, el semáforo si alerta, «Sin iniciar» o su estado. */
    fun repartida(a: BoardAsignadaPorMiDto): Linea {
        if (ActivitySemaforo.fueRechazada(a.aceptacion)) return Linea(ActivitySemaforo.rechazadaTexto(a.motivoRechazo), NxTone.Danger)
        val luz = ActivitySemaforo.luz(a.semaforo)
        if (luz != null && luz.clave != ActivitySemaforo.VERDE) return Linea(luz.etiqueta, ActividadesUx.tonoDe(luz.color))
        if (ActivitySemaforo.sinIniciar(a.aceptacion, a.inicioRealAt, a.estatus)) return Linea(ActivitySemaforo.CHIP_SIN_INICIAR, NxTone.Warning)
        return Linea(CoreActivityRules.estatusUi(a.estatus).label)
    }

    /** Cuántas se ven antes de «Ver N más»; por una sola no se esconde nada: su renglón ocuparía lo mismo. */
    fun <T> recorte(items: List<T>, visibles: Int, todas: Boolean): List<T> =
        if (todas || items.size <= visibles + 1) items else items.take(visibles)
}
