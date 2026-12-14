package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.Duration
import java.time.Instant
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Decisiones de presentación de Asistencias que no dependen de Compose: qué
 * cifras se pintan, cuáles NO, qué dice la barra de filtros y cuánto suma la
 * jornada del equipo. No cambia quién ve a quién ni cómo se registra la checada.
 *
 * Sin Android: se prueba en la JVM (`AttendanceUxTest`).
 */
object AttendanceUx {

    /**
     * Lo que pide atención primero (capataz 13-12): sin entrada, con avisos; después la falta justificada,
     * quien está en jornada y quien ya completó. Dentro de cada grupo se respeta el orden del servidor.
     */
    fun prioridad(p: AttendancePersona): Int = when (p.estado) {
        AttendanceEstado.AUSENTE -> 0
        AttendanceEstado.JUSTIFICADA -> 3
        AttendanceEstado.PRESENTE -> if ((p.avisosEntrada + p.avisosSalida).isEmpty()) 4 else 2
        AttendanceEstado.COMPLETO -> if ((p.avisosEntrada + p.avisosSalida).isEmpty()) 5 else 2
    }

    fun excepcionesPrimero(personas: List<AttendancePersona>): List<AttendancePersona> =
        personas.sortedBy { prioridad(it) }

    /**
     * Ya no se pinta en la tira (sobraba: el encabezado y la pastilla «Todos»
     * dicen lo mismo), pero la constante se queda porque `estadoDeMetrica`
     * tiene que seguir sabiendo que «total» no filtra por ningún estado.
     */
    const val METRICA_TOTAL = "total"
    const val METRICA_EN_JORNADA = "en_jornada"
    const val METRICA_COMPLETARON = "completaron"
    const val METRICA_SIN_CHECADA = "sin_checada"

    /** Los colores del estado como ARGB, para no arrastrar Compose a las pruebas. */
    const val VERDE = 0xFF16A34AL
    const val AZUL = 0xFF2563EBL
    const val MORADO = 0xFF7C3AEDL
    const val GRIS = 0xFF94A3B8L
    const val ROJO = 0xFFDC2626L
    const val AMBAR = 0xFFD97706L

    fun colorDe(estado: AttendanceEstado): Long = when (estado) {
        AttendanceEstado.PRESENTE -> VERDE
        AttendanceEstado.COMPLETO -> AZUL
        AttendanceEstado.JUSTIFICADA -> MORADO
        AttendanceEstado.AUSENTE -> GRIS
    }

    /**
     * La tira de cifras del día.
     *
     * Regla 7 del contrato de diseño: sin nadie en el alcance **no se pinta
     * nada**. Cuatro celdas en `0` encima de un «Sin registros» tapan lo único
     * que ayuda ahí, que es la frase que explica de dónde saldría la primera
     * fila. Un día real en el que faltaron todos SÍ se enseña, porque eso es
     * información.
     */
    fun metricas(personas: List<AttendancePersona>, ahora: Instant = NxReloj.ahora()): List<NxMetric> {
        if (personas.isEmpty()) return emptyList()
        val porEstado = personas.groupingBy { it.estado }.eachCount()
        // Una jornada abierta de más de 24 h es un olvido de salida: no cuenta como «En jornada».
        val vencidas = personas.count { jornadaVencida(it, ahora) }
        val enJornada = (porEstado[AttendanceEstado.PRESENTE] ?: 0) - vencidas
        val completaron = porEstado[AttendanceEstado.COMPLETO] ?: 0
        val sinChecada = porEstado[AttendanceEstado.AUSENTE] ?: 0
        // Tres y no cuatro: `NxMetricStrip` pasa a dos filas a partir de la
        // cuarta, y dos filas empujaban a la primera persona fuera de la
        // pantalla. El total del equipo no se pierde —lo dicen el encabezado
        // de la lista y la pastilla «Todos»—, así que la celda que se va es la
        // única que no aportaba nada que no estuviera ya escrito dos veces.
        return listOf(
            NxMetric(
                clave = METRICA_EN_JORNADA,
                etiqueta = "En jornada",
                valor = enJornada.toString(),
                pista = buildString {
                    append(if (enJornada == 0) "nadie dentro" else "registraron entrada")
                    if (vencidas > 0) append("\n$vencidas sin salida")
                },
            ),
            NxMetric(
                clave = METRICA_COMPLETARON,
                etiqueta = "Completaron",
                valor = completaron.toString(),
                pista = "entrada y salida",
            ),
            NxMetric(
                clave = METRICA_SIN_CHECADA,
                etiqueta = "Sin entrada",
                valor = sinChecada.toString(),
                // Solo se tiñe si alguien falta: si no falta nadie, la tira va en gris y tranquila.
                pista = if (sinChecada == 0) "todos registrados" else "sin entrada registrada",
                color = ROJO.takeIf { sinChecada > 0 },
            ),
        )
    }

    /**
     * La celda de la tira que corresponde a cada filtro de la lista, y al revés:
     * tocar «Sin checada» en la tira y tocar la pastilla «Sin checada» de la
     * barra tienen que hacer lo mismo y quedar marcadas las dos.
     */
    fun estadoDeMetrica(clave: String): AttendanceEstado? = when (clave) {
        METRICA_EN_JORNADA -> AttendanceEstado.PRESENTE
        METRICA_COMPLETARON -> AttendanceEstado.COMPLETO
        METRICA_SIN_CHECADA -> AttendanceEstado.AUSENTE
        else -> null
    }

    fun metricaDeEstado(estado: AttendanceEstado?): String? = when (estado) {
        AttendanceEstado.PRESENTE -> METRICA_EN_JORNADA
        AttendanceEstado.COMPLETO -> METRICA_COMPLETARON
        AttendanceEstado.AUSENTE -> METRICA_SIN_CHECADA
        // «Falta justificada» no tiene celda propia: vive solo en la barra de filtros.
        else -> null
    }

    /**
     * Más de 24 h con la jornada abierta: no es «En jornada», es «Sin salida desde el 5 oct». Una sola
     * definición para la tira, las pastillas, la lista y la fila.
     */
    fun jornadaVencida(p: AttendancePersona, ahora: Instant): Boolean {
        if (p.estado != AttendanceEstado.PRESENTE) return false
        val entrada = parseInstante(p.entradaIso) ?: return false
        return Duration.between(entrada, ahora).toHours() >= HORAS_MAX_JORNADA
    }

    /**
     * ¿Esta persona entra en el filtro de la lista? «En jornada» deja fuera las jornadas vencidas, para
     * que la lista cuente lo mismo que la pastilla y la tira. `null` = todos.
     */
    fun coincide(p: AttendancePersona, filtro: AttendanceEstado?, ahora: Instant = NxReloj.ahora()): Boolean =
        filtro == null || (p.estado == filtro && !(filtro == AttendanceEstado.PRESENTE && jornadaVencida(p, ahora)))

    data class Filtro(val estado: AttendanceEstado?, val etiqueta: String, val conteo: Int, val color: Long?)

    /**
     * La única barra de filtros (regla 8). «Falta justificada» solo aparece si
     * ese día hay alguna: un filtro que siempre da cero es ruido.
     */
    fun filtros(personas: List<AttendancePersona>, ahora: Instant = NxReloj.ahora()): List<Filtro> {
        if (personas.isEmpty()) return emptyList()
        val porEstado = personas.groupingBy { it.estado }.eachCount()
        val vencidas = personas.count { jornadaVencida(it, ahora) }
        return buildList {
            add(Filtro(null, "Todos", personas.size, null))
            AttendanceEstado.entries.forEach { estado ->
                val n = (porEstado[estado] ?: 0) - if (estado == AttendanceEstado.PRESENTE) vencidas else 0
                val siempre = estado != AttendanceEstado.JUSTIFICADA
                if (siempre || n > 0) add(Filtro(estado, etiquetaFiltro(estado), n, colorDe(estado)))
            }
        }
    }

    /**
     * Suma de las jornadas del día («Productividad del día» de la web): las
     * cerradas por su duración y las abiertas contra la hora actual.
     */
    fun jornadaEquipoMs(
        personas: List<AttendancePersona>,
        ahoraMs: Long,
        entradaMs: (AttendancePersona) -> Long?,
        salidaMs: (AttendancePersona) -> Long?,
    ): Long = personas.sumOf { p ->
        val inicio = entradaMs(p) ?: return@sumOf 0L
        val fin = when (p.estado) {
            AttendanceEstado.PRESENTE -> ahoraMs
            else -> salidaMs(p) ?: return@sumOf 0L
        }
        (fin - inicio).coerceAtLeast(0L)
    }

    /** Mientras alguien tenga la jornada abierta, el reloj tiene que latir. */
    fun hayJornadaAbierta(personas: List<AttendancePersona>, miJornadaAbierta: Boolean): Boolean =
        miJornadaAbierta || personas.any { it.estado == AttendanceEstado.PRESENTE }

    /**
     * Título de la sección con su recuento adentro: «Equipo del día · 8» o «Sin checada · 2» cuando hay
     * filtro. Un solo encabezado: el número no va suelto ni entre paréntesis.
     */
    fun tituloLista(filtro: AttendanceEstado?, visibles: Int): String =
        if (filtro == null) "Equipo del día · $visibles" else "${etiquetaFiltro(filtro)} · $visibles"

    /** Lo que dice la pastilla del filtro: en plural, porque cuenta personas («Completaron 3»). */
    fun etiquetaFiltro(estado: AttendanceEstado): String = when (estado) {
        AttendanceEstado.COMPLETO -> "Completaron"
        else -> estado.etiqueta
    }

    // ── Lo que dice cada fila de la lista ───────────────────────────────────

    /** `16:42` en hora de México (24 h); «—» si no hay hora. */
    fun hora(instante: Instant?): String = instante?.let { NxFormatoCampo.hora(it) } ?: "—"

    /**
     * Estado de una persona escrito para una fila: la palabra, su color y el renglón de horas.
     * Sin segundos y sin cronómetros de cientos de horas: una jornada abierta de más de 24 h es un
     * olvido de salida, no «1428:08:59».
     */
    data class FilaEstado(val etiqueta: String, val color: Long, val detalle: String)

    fun filaEstado(p: AttendancePersona, ahora: Instant, esHoy: Boolean): FilaEstado {
        val entrada = parseInstante(p.entradaIso)
        val salida = parseInstante(p.salidaIso)
        val sinEntrada = if (esHoy) "Aún sin entrada hoy" else "No registró entrada"
        if (p.trabajandoSinEntrada && p.estado == AttendanceEstado.AUSENTE) {
            return FilaEstado(TrabajandoSinEntrada.ETIQUETA, ROJO, sinEntrada)
        }
        return when (p.estado) {
            AttendanceEstado.PRESENTE -> when {
                entrada == null -> FilaEstado(p.estado.etiqueta, VERDE, "Jornada abierta")
                Duration.between(entrada, ahora).toHours() >= HORAS_MAX_JORNADA -> {
                    val hoy = ahora.atZone(NxFormat.ZONA_MEXICO).toLocalDate()
                    val dia = NxFormat.fechaCorta(entrada.atZone(NxFormat.ZONA_MEXICO).toLocalDate(), hoy)
                    FilaEstado("Sin salida desde el $dia", AMBAR, "Entrada ${hora(entrada)}")
                }
                else -> FilaEstado(
                    p.estado.etiqueta,
                    VERDE,
                    "Entrada ${hora(entrada)} · ${NxFormatoCampo.transcurrido(entrada, ahora)}",
                )
            }
            AttendanceEstado.COMPLETO -> FilaEstado(
                p.estado.etiqueta,
                AZUL,
                if (entrada != null && salida != null) {
                    "${hora(entrada)} – ${hora(salida)} · ${NxFormatoCampo.duracionMs(Duration.between(entrada, salida).toMillis())}"
                } else {
                    "Jornada cerrada"
                },
            )
            AttendanceEstado.JUSTIFICADA -> FilaEstado(
                p.estado.etiqueta,
                MORADO,
                p.justificacion?.motivo?.trim()?.takeIf { it.isNotEmpty() } ?: "Con justificación",
            )
            AttendanceEstado.AUSENTE -> FilaEstado(p.estado.etiqueta, GRIS, sinEntrada)
        }
    }

    /** Más de 24 h abiertas ya no es una jornada. */
    private const val HORAS_MAX_JORNADA = 24L

    /**
     * El renglón de «Mi jornada»: «Entrada 16:42 · 2 h 30 min», «08:15 – 17:30 · 9 h 15 min»,
     * «Sin salida desde el 3 dic» o lo que se puede hacer hoy.
     */
    fun detalleMiJornada(
        abierta: Boolean,
        inicio: Instant?,
        fin: Instant?,
        ahora: Instant,
        esHoy: Boolean,
    ): String = when {
        abierta && inicio != null -> {
            val t = NxFormatoCampo.transcurrido(inicio, ahora)
            if (Duration.between(inicio, ahora).toHours() >= HORAS_MAX_JORNADA) t else "Entrada ${hora(inicio)} · $t"
        }
        inicio != null && fin != null ->
            "${hora(inicio)} – ${hora(fin)} · ${NxFormatoCampo.duracionMs(Duration.between(inicio, fin).toMillis())}"
        !esHoy -> "Solo se puede registrar el día de hoy."
        else -> "Se toma una foto y tu ubicación."
    }

    /**
     * La ubicación de alguien en «Trayectoria» sin coordenadas crudas: cuándo se actualizó y, si va
     * en una actividad, cuál. «Actualizada 16:42» · «Actualizada el 3 dic, 16:42 · Instalación».
     */
    fun ubicacionEtiqueta(actualizadaIso: String?, ahora: Instant, actividad: String?): String {
        val cuando = parseInstante(actualizadaIso)?.let { t ->
            val hoy = ahora.atZone(NxFormat.ZONA_MEXICO).toLocalDate()
            val dia = t.atZone(NxFormat.ZONA_MEXICO).toLocalDate()
            if (dia == hoy) "Actualizada ${hora(t)}" else "Actualizada el ${NxFormat.fechaCorta(dia, hoy)}, ${hora(t)}"
        }
        return listOfNotNull(cuando, actividad?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" · ")
            .ifEmpty { "Sin hora de actualización" }
    }
}
