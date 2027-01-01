package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Decisiones de presentación de Actividades que no dependen de Compose: qué
 * filtros de la pizarra se ofrecen y cuál es el botón principal de cada
 * actividad propia. No cambia quién ve qué ni cómo se captura la evidencia.
 */
object ActividadesUx {

    /** El texto de la acción de tomar trabajo uno mismo, en el encabezado y en el estado vacío. */
    const val TEXTO_AUTOASIGNAR = "Asignarme una actividad"
    const val TEXTO_AUTOASIGNAR_UNA = "Asignarme una actividad"

    /**
     * El tono del chip de estado para un color de las reglas (ARGB): rojo = alarma, verde = hecho,
     * azul y morado = en marcha, ámbar = pide mirar; todo lo demás, neutro.
     */
    fun tonoDe(color: Long?): NxTone = when (color) {
        CoreActivityRules.ROJO -> NxTone.Danger
        CoreActivityRules.VERDE -> NxTone.Success
        CoreActivityRules.NARANJA -> NxTone.Warning
        CoreActivityRules.AZUL, CoreActivityRules.MORADO, CoreActivityRules.CIAN -> NxTone.Info
        else -> NxTone.Neutral
    }

    /**
     * El tono del chip de estatus de una actividad. «En curso» es el verde de marca en TODAS las pantallas (Inicio, lista, detalle y pizarra):
     * antes era azul en unas y verde en otras y parecían estados distintos.
     */
    fun tonoDeEstatus(estatus: CoreActivityRules.Tone): NxTone = if (estatus.label == "En curso") NxTone.Brand else tonoDe(estatus.color)

    /** El chip de una persona en la pizarra: «Trabajando» verde, «Atrasado» rojo, «Sin actividad» ámbar, «Libre» azul. */
    fun tonoDeAro(aro: EquipoAro): NxTone = when (aro) {
        EquipoAro.TRABAJANDO -> NxTone.Success
        EquipoAro.ATRASADO -> NxTone.Danger
        EquipoAro.SIN_ACTIVIDAD -> NxTone.Warning
        EquipoAro.LIBRE -> NxTone.Info
    }

    /** Estado de la pizarra con el mismo respaldo que la leyenda: sin estado = sin actividad. */
    fun boardStatusKey(user: TeamBoardUserDto): String = user.status ?: "sin_actividad"

    /** Conteo por estado para los chips de filtro. */
    fun boardCounts(users: List<TeamBoardUserDto>): Map<String, Int> =
        users.groupingBy { boardStatusKey(it) }.eachCount()

    /**
     * Chips de filtro, en el orden de la leyenda web. `inactivo` solo aparece si
     * una API vieja lo manda; un estado ya elegido nunca desaparece de la fila.
     */
    fun boardFilterOptions(counts: Map<String, Int>, selected: String? = null): List<String> =
        CoreActivityRules.BOARD_STATUS_ORDER +
            listOfNotNull("inactivo".takeIf { (counts["inactivo"] ?: 0) > 0 || selected == "inactivo" })

    /** `null` = todos. */
    fun filterBoard(users: List<TeamBoardUserDto>, status: String?): List<TeamBoardUserDto> =
        if (status == null) users else users.filter { boardStatusKey(it) == status }

    enum class PrimaryKind {
        /** Despachador que aún no la pasa a nadie. */
        REPARTIR,

        /** Sin iniciar: «Iniciar actividad» (marca la hora real y abre Evidencias). */
        INICIAR,

        /** Ya empezó: le faltan pasos de evidencia. */
        CONTINUAR,

        /** Se la regresaron para corregir. */
        CORREGIR,

        /** Evidencia enviada o actividad en revisión: solo consultar. */
        VER,

        /** Solo reparte (no captura) o no hay nada que capturar. */
        ABRIR,
    }

    data class PrimaryAction(
        val kind: PrimaryKind,
        val label: String,
        /** Pestaña del detalle que abre (`evidencias`) o null para Detalle. */
        val tab: String?,
        /**
         * Antes de abrir, guarda la hora real de inicio (`me/activities/:id/iniciar`).
         * false con una API anterior al contrato: ahí la foto de entrada marca el inicio.
         */
        val marcaInicio: Boolean = false,
    )

    /**
     * Botón principal de una actividad en «Mis actividades». Todo lleva a la
     * pestaña Evidencias, donde viven la foto de entrada, la geocerca y los
     * pasos; aquí solo se elige la palabra que describe el siguiente paso.
     *
     * Quien la recibe no la acepta ni la rechaza (regla del 18-09): mientras no
     * tenga inicio real, lo único que se le ofrece es «Iniciar actividad».
     */
    fun primaryAction(a: MyActivityItemDto): PrimaryAction {
        if (a.porRepartir == true) return PrimaryAction(PrimaryKind.REPARTIR, "Repartir", null)
        if (a.despachador == true) return PrimaryAction(PrimaryKind.ABRIR, "Abrir", null)

        val estatus = a.estatus.orEmpty().lowercase()
        val step = a.evidenceStatus
        return when {
            estatus.contains("rechazada") ->
                PrimaryAction(PrimaryKind.CORREGIR, "Corregir evidencias", TAB_EVIDENCIAS)
            step == CoreActivityRules.STEP_COMPLETED || estatus.contains("validar") ->
                PrimaryAction(PrimaryKind.VER, "Ver evidencias", TAB_EVIDENCIAS)
            // Aunque un compañero ya la tenga en curso, cada quien marca su propio inicio.
            (step == null || step == CoreActivityRules.STEP_ENTRY) &&
                ActivitySemaforo.puedeIniciar(a.aceptacion, a.inicioRealAt, a.despachador, a.estatus) ->
                PrimaryAction(PrimaryKind.INICIAR, ActivitySemaforo.ACCION_INICIAR, TAB_EVIDENCIAS, marcaInicio = true)
            (step != null && step != CoreActivityRules.STEP_ENTRY) || estatus.contains("proceso") ->
                PrimaryAction(PrimaryKind.CONTINUAR, etiquetaContinuar(step, a.deEscritorio == true, CoreActivityRules.esComercial(a.coreKind)), TAB_EVIDENCIAS)
            else -> PrimaryAction(PrimaryKind.INICIAR, ActivitySemaforo.ACCION_INICIAR, TAB_EVIDENCIAS)
        }
    }

    /**
     * Lo que dice el botón de una actividad que ya empezó, según el paso en que va: la MISMA palabra en Inicio y en la lista
     * (antes Inicio decía «Tomar fotos» y la lista «Continuar evidencias» para el mismo botón).
     */
    fun etiquetaContinuar(step: String?, deEscritorio: Boolean = false, comercial: Boolean = false): String = when (step) {
        CoreActivityRules.STEP_DATA, CoreActivityRules.STEP_EXIT -> "Terminar actividad"
        // De escritorio la evidencia puede ser un archivo y no hay foto de inicio.
        CoreActivityRules.STEP_PHOTOS -> if (deEscritorio) "Adjuntar evidencia" else "Tomar fotos"
        CoreActivityRules.STEP_ENTRY, null -> if (deEscritorio) "Continuar" else if (comercial) "Tomar foto de inicio" else "Tomar foto de entrada"
        else -> "Continuar evidencia"
    }

    /** «3 por hacer · 1 urgente · 2 hechas hoy» — el resumen del encabezado. */
    fun resumenDia(porHacer: Int, urgentes: Int, hechasHoy: Int, seguimiento: Int): String =
        buildList {
            add(if (porHacer == 0) "Nada por hacer" else "$porHacer por hacer")
            if (urgentes > 0) add(if (urgentes == 1) "1 urgente" else "$urgentes urgentes")
            if (hechasHoy > 0) add(if (hechasHoy == 1) "1 hecha hoy" else "$hechasHoy hechas hoy")
            if (seguimiento > 0) add("$seguimiento en seguimiento")
        }.joinToString(" · ")

    // ── Color con significado (reglas 3 y 6) ────────────────────────────────
    //
    // El contrato de diseño dice que el estado es un punto y una palabra, y que
    // el color entra **solo** cuando el renglón pide acción o algo salió mal.
    // Antes cada estado traía su propio color de relleno: una actividad normal
    // llegaba a enseñar seis pastillas de colores y ninguna destacaba.

    /** Rojo si urge, ámbar si va justa; en verde (todo en orden) no se tiñe nada. */
    fun colorSemaforo(semaforo: String?): Long? = when (semaforo?.trim()?.lowercase()) {
        ActivitySemaforo.ROJO -> CoreActivityRules.ROJO
        ActivitySemaforo.AMARILLO -> CoreActivityRules.NARANJA
        else -> null
    }

    /**
     * «Te la regresaron» en rojo porque hay que corregirla hoy, «No cumplida» en
     * rojo porque se cerró sin entregarse y «Terminada» en verde porque cierra el
     * asunto. «En curso» y «En revisión» son el flujo normal: van en gris.
     */
    fun colorEstatus(estatus: String?): Long? = when (CoreActivityRules.estatusUi(estatus).color) {
        CoreActivityRules.ROJO -> CoreActivityRules.ROJO
        CoreActivityRules.VERDE -> CoreActivityRules.VERDE
        else -> null
    }

    /**
     * Solo lo urgente se pinta. «Esta semana» y «Puede esperar» se leen, no se
     * gritan: si toda la lista va en color, el color deja de significar algo.
     */
    fun colorPrioridad(prioridad: String?): Long? =
        if (CoreActivityRules.isUrgent(prioridad)) CoreActivityRules.ROJO else null

    /**
     * Lo que dice el encabezado bajo el saludo. No repite las cifras de la tira
     * —para eso está la tira— sino qué hacer ahora, que es lo que el técnico
     * necesita leer en dos segundos.
     */
    fun instruccionDia(porHacer: Int, cargando: Boolean): String = when {
        cargando -> "Cargando tus actividades…"
        porHacer <= 0 -> "Nada pendiente por ahora."
        porHacer == 1 -> "Tienes 1 actividad. Empieza por ella."
        else -> "Tienes $porHacer por hacer. Empieza por la #1."
    }

    /**
     * Auto-asignarse se ofrece a quien ya puede, con cola o sin ella.
     * No depende del rol: la API manda `canSelfAssign` para todo el personal.
     */
    fun muestraAutoasignar(puede: Boolean): Boolean = puede

    /**
     * Con la cola vacía el botón es el primario, aunque haya hechas hoy o
     * seguimiento (eso ya no es la pantalla vacía y antes se tragaba el botón).
     * Con algo por hacer, el primario es empezar la #1 y este queda en el encabezado.
     */
    fun autoasignarProminente(puede: Boolean, porHacer: Int): Boolean = puede && porHacer <= 0

    const val METRICA_POR_HACER = "por_hacer"
    const val METRICA_HECHAS = "hechas_hoy"
    const val METRICA_SEGUIMIENTO = "seguimiento"

    /**
     * La tira de cifras de «Mis actividades»: por hacer, hechas hoy y —solo si
     * las hay— las que repartió y sigue vigilando.
     *
     * Regla 7 del contrato de diseño: un día sin nada **no pinta ceros**. Tres
     * celdas en `0` encima de un «Todo al día» le quitan el sitio a lo único
     * útil en esa pantalla, que es el botón para auto-asignarse algo. La
     * condición es el conteo real, no que las cifras den cero.
     *
     * «En seguimiento» tampoco se pinta en cero: solo aparece cuando la persona
     * de verdad repartió trabajo.
     */
    fun metricas(porHacer: Int, urgentes: Int, hechasHoy: Int, seguimiento: Int): List<NxMetric> {
        if (porHacer == 0 && hechasHoy == 0 && seguimiento == 0) return emptyList()
        return buildList {
            add(
                NxMetric(
                    clave = METRICA_POR_HACER,
                    etiqueta = "Por atender",
                    valor = porHacer.toString(),
                    pista = when {
                        urgentes == 1 -> "1 urgente"
                        urgentes > 1 -> "$urgentes urgentes"
                        porHacer == 0 -> "nada en tu cola"
                        else -> "en tu cola"
                    },
                    // El rojo es la alarma de que algo no aguanta hasta mañana.
                    color = CoreActivityRules.ROJO.takeIf { urgentes > 0 },
                ),
            )
            add(
                NxMetric(
                    clave = METRICA_HECHAS,
                    etiqueta = "Hechas hoy",
                    valor = hechasHoy.toString(),
                    pista = if (hechasHoy == 0) "aún ninguna" else "terminadas hoy",
                ),
            )
            if (seguimiento > 0) {
                add(
                    NxMetric(
                        clave = METRICA_SEGUIMIENTO,
                        etiqueta = "En seguimiento",
                        valor = seguimiento.toString(),
                        pista = "ya las repartiste",
                    ),
                )
            }
        }
    }

    /**
     * Qué listas de «Mis actividades» se ven según la cifra que se tocó (tanda 1 de «funciones que faltan», 20-12-2026): cada cifra de la
     * tira abre SU lista, filtrada. Sin cifra elegida se ve todo, como siempre; tocar la elegida otra vez la suelta.
     */
    data class Secciones(val porHacer: Boolean, val seguimiento: Boolean, val hechasHoy: Boolean, val hechasHoyAbiertas: Boolean)

    fun seccionesVisibles(seleccion: String?): Secciones = when (seleccion) {
        METRICA_POR_HACER, ActividadesListaRules.CHIP_PROXIMAS -> Secciones(porHacer = true, seguimiento = false, hechasHoy = false, hechasHoyAbiertas = false)
        METRICA_HECHAS -> Secciones(porHacer = false, seguimiento = false, hechasHoy = true, hechasHoyAbiertas = true)
        METRICA_SEGUIMIENTO -> Secciones(porHacer = false, seguimiento = true, hechasHoy = false, hechasHoyAbiertas = false)
        else -> Secciones(porHacer = true, seguimiento = true, hechasHoy = true, hechasHoyAbiertas = false)
    }

    /** Tocar la cifra elegida la suelta (vuelve a verse todo); tocar otra cambia de lista. */
    fun alternarSeleccion(actual: String?, tocada: String): String? = if (actual == tocada) null else tocada

    /** Lo que dice la lista filtrada por cifra cuando no hay nada: «Nada en “Hechas hoy”». */
    fun tituloVacio(seleccion: String?): String = when (seleccion) {
        METRICA_POR_HACER -> "Nada por hacer"
        ActividadesListaRules.CHIP_PROXIMAS -> "Nada próximo"
        METRICA_HECHAS -> "Nada hecho hoy"
        METRICA_SEGUIMIENTO -> "Nada en seguimiento"
        else -> "Nada por mostrar"
    }

    /** Lo que se busca en una actividad propia: título, folio, cliente, proyecto, tipo y quién la asignó. */
    fun camposBusqueda(a: MyActivityItemDto): List<String?> = listOf(
        a.titulo,
        a.anNumber,
        a.cliente,
        a.proyecto,
        CoreActivityRules.kindLabel(a.coreKind, a.ticketTypeCustom),
        a.quienAsigno?.nombre,
    )

    fun buscarMias(lista: List<MyActivityItemDto>, consulta: String): List<MyActivityItemDto> =
        BuscarRules.filtrar(lista, consulta, ::camposBusqueda)

    /** Lo que se busca en una persona de la pizarra: nombre, puesto y lo que tiene abierto (título, folio, cliente). */
    fun camposBusquedaPersona(u: TeamBoardUserDto): List<String?> =
        listOf(u.nombre, u.puesto) + u.openActivities.orEmpty().flatMap { listOf(it.titulo, it.anNumber, it.cliente) }

    fun buscarEquipo(users: List<TeamBoardUserDto>, consulta: String): List<TeamBoardUserDto> =
        BuscarRules.filtrar(users, consulta, ::camposBusquedaPersona)

    /** Reordenar solo con la cola completa a la vista: con una búsqueda o un filtro los lugares no son los de la cola. */
    fun puedeReordenar(canReorder: Boolean, consulta: String, seleccion: String?): Boolean =
        canReorder && consulta.isBlank() && (seleccion == null || seleccion == METRICA_POR_HACER)

    /**
     * Pizarra: la cifra tocada (clave de [EquipoAro]) pasa a ser el filtro de personas; tocarla otra vez lo suelta. `null` = todos.
     */
    fun alternarAro(actual: EquipoAro?, clave: String): EquipoAro? {
        val tocada = EquipoAro.entries.firstOrNull { it.clave == clave } ?: return actual
        return if (actual == tocada) null else tocada
    }

    /** Con menos personas que estas, buscar estorba más de lo que ayuda (iOS `ActividadesFiltro.minimoParaBuscador`). */
    const val MINIMO_PARA_BUSCADOR = 4

    const val TAB_EVIDENCIAS = "evidencias"
}
