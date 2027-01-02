package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ComidaMiDiaDto
import mx.nexara.mobile.nativeapp.ui.console.comidas.ComidasRules
import mx.nexara.mobile.nativeapp.ui.console.incidencias.IncidenciasRhRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila

/*
 * Asistencia en listas (maqueta v4, 24-12-2026), igual que en iPhone: «Hoy» (entrada, comida, salida, ubicación y «Corregir mi
 * jornada»), «Esta semana» con su historial, y el equipo en una tira de cifras y secciones por estado. Nada se recalcula: todo sale
 * de lo que la API ya manda.
 */

/** Reglas de las listas, sin pantalla (`AsistenciaEquipoListas` y `AsistenciaPremiumReglas.filasHoy` de iPhone). */
internal object AsistenciaEquipoListas {
    const val CON_ENTRADA = "con"
    const val SIN_ENTRADA = "sin"
    const val TARDE = "tarde"
    const val EN_COMIDA = "comida"
    const val SALIERON = "salieron"

    /** Cuántas personas se ven por sección antes de «Ver los N». */
    const val LIMITE = 6

    /** A cuántos de los que faltan se nombra en Inicio; con más, la cifra «sin entrada» abre la lista. */
    const val NOMBRES_DE_QUIEN_FALTA = 3

    /** Desde Inicio («2 sin entrada»): la cifra con la que abre la lista del equipo. */
    var filtroPedido: String? = null

    /** La cifra pedida desde Inicio, y se olvida. */
    fun tomarFiltroPedido(): String? = filtroPedido.also { filtroPedido = null }

    /** El orden de las secciones: primero lo que pide atención. */
    enum class Seccion(val titulo: String) {
        SIN_ENTRADA("Sin entrada"),
        SIN_SALIDA("Sin salida"),
        EN_JORNADA("En jornada"),
        YA_SALIERON("Ya salieron"),
        JUSTIFICADA("Falta justificada"),
    }

    fun seccionDe(p: AttendancePersona, ahora: Instant): Seccion = when (p.estado) {
        AttendanceEstado.AUSENTE -> Seccion.SIN_ENTRADA
        AttendanceEstado.PRESENTE -> if (AttendanceUx.jornadaVencida(p, ahora)) Seccion.SIN_SALIDA else Seccion.EN_JORNADA
        AttendanceEstado.COMPLETO -> Seccion.YA_SALIERON
        AttendanceEstado.JUSTIFICADA -> Seccion.JUSTIFICADA
    }

    fun secciones(filtro: String?): List<Seccion> = when (filtro) {
        CON_ENTRADA -> Seccion.entries.filter { it != Seccion.SIN_ENTRADA && it != Seccion.JUSTIFICADA }
        SIN_ENTRADA -> listOf(Seccion.SIN_ENTRADA)
        SALIERON -> listOf(Seccion.YA_SALIERON)
        else -> Seccion.entries.toList()
    }

    /** Quién entra en la lista con esa cifra tocada: solo «tarde» aparta personas; las demás apartan secciones. */
    fun conFiltro(equipo: List<AttendancePersona>, filtro: String?): List<AttendancePersona> =
        if (filtro == TARDE) equipo.filter { (it.minutosTarde ?: 0) > 0 } else equipo

    /** Con entrada, sin entrada, cuántos llegaron tarde (solo si hubo) y «en comida» si se sabe (solo hoy); si no, cuántos ya salieron. */
    fun cifras(equipo: List<AttendancePersona>, enComida: Int?): List<NxMetric> {
        if (equipo.isEmpty()) return emptyList()
        val sin = equipo.count { it.estado == AttendanceEstado.AUSENTE }
        val con = equipo.count { it.estado == AttendanceEstado.PRESENTE || it.estado == AttendanceEstado.COMPLETO }
        val tarde = conFiltro(equipo, TARDE).size
        return listOfNotNull(
            NxMetric(clave = CON_ENTRADA, etiqueta = "Con entrada", valor = "$con"),
            NxMetric(clave = SIN_ENTRADA, etiqueta = "Sin entrada", valor = "$sin", color = if (sin > 0) 0xFFC8321F else null),
            if (tarde > 0) NxMetric(clave = TARDE, etiqueta = "Tarde", valor = "$tarde", color = AttendanceBadges.AMBAR) else null,
            if (enComida != null) {
                NxMetric(clave = EN_COMIDA, etiqueta = "En comida", valor = "$enComida")
            } else {
                NxMetric(clave = SALIERON, etiqueta = "Ya salieron", valor = "${equipo.count { it.estado == AttendanceEstado.COMPLETO }}")
            },
        )
    }

    /**
     * «Asistencia de hoy» en Inicio: las cifras que dicen cómo va el día (con entrada, sin entrada y tarde si hubo). Son las mismas
     * de [cifras]; tocar una abre esta lista ya filtrada.
     */
    fun cifrasDeHoy(equipo: List<AttendancePersona>): List<NxMetric> = cifras(equipo, enComida = null).filter { it.clave != SALIERON }

    /**
     * Quién falta, sin abrir nada: «Aún sin entrada: Ana Solís y Marco Ruiz». Con más de [NOMBRES_DE_QUIEN_FALTA], o mientras no
     * llega nadie (temprano, un domingo), no se nombra a nadie: esa lista se abre al tocar la cifra.
     */
    fun quienFalta(equipo: List<AttendancePersona>): String? {
        val sin = equipo.filter { it.estado == AttendanceEstado.AUSENTE }
        val con = equipo.count { it.estado == AttendanceEstado.PRESENTE || it.estado == AttendanceEstado.COMPLETO }
        if (sin.isEmpty() || sin.size > NOMBRES_DE_QUIEN_FALTA || con == 0) return null
        val nombres = sin.map { InicioV2Rules.nombreCorto(it.nombre) }.sortedBy { it.lowercase() }
        return "Aún sin entrada: " + IncidenciasRhRules.enLista(nombres)
    }

    /** Las horas a la derecha de cada persona («4 h 33 min»); null si no hay nada que contar o la jornada quedó sin salida. */
    fun horasDeFila(p: AttendancePersona, ahora: Instant): String? {
        val inicio = parseInstante(p.entradaIso) ?: return null
        val lapso = when (p.estado) {
            AttendanceEstado.PRESENTE -> Duration.between(inicio, ahora)
            AttendanceEstado.COMPLETO -> Duration.between(inicio, parseInstante(p.salidaIso) ?: return null)
            else -> return null
        }
        if (lapso.toMinutes() < 1 || lapso.toHours() >= 24) return null
        return NxFormatoCampo.duracionMs(lapso.toMillis())
    }

    /** «Fuera de sitio · 8.4 km»: se lee en la lista, sin abrir a la persona. El sitio exacto va en su detalle. */
    fun fueraDeSitio(p: AttendancePersona): String? = (p.avisosEntrada + p.avisosSalida)
        .firstOrNull { it.texto.startsWith("Fuera de sitio") }?.texto?.split(" · ")
        ?.let { partes -> listOfNotNull(partes[0], partes.getOrNull(1)?.substringBefore(" de ")).joinToString(" · ") }

    /** Al pie de las cifras: cuántos checaron lejos, sin contarlos renglón por renglón. Null si nadie. */
    fun pieDeCifras(equipo: List<AttendancePersona>): String? = when (val lejos = equipo.count { fueraDeSitio(it) != null }) {
        0 -> null
        1 -> "1 persona checó fuera de sitio"
        else -> "$lejos personas checaron fuera de sitio"
    }

    /** «47 min tarde» · «1 h 20 min tarde»; `null` si llegó a tiempo. */
    fun tarde(minutos: Int?): String? = minutos?.takeIf { it > 0 }?.let {
        listOfNotNull("${it / 60} h".takeIf { _ -> it >= 60 }, "${it % 60} min".takeIf { _ -> it % 60 > 0 }).joinToString(" ") + " tarde"
    }

    /** La línea de cada persona: «Entrada 08:31 · Operaciones», «Entrada 10:47 · 47 min tarde», «08:31 a 18:02», «Aún sin entrada hoy». */
    fun lineaDeFila(p: AttendancePersona, ahora: Instant, esHoy: Boolean): String {
        // Quien llegó tarde lo dice en lugar del área: es lo que se busca al revisar la lista.
        val lugar = listOfNotNull(tarde(p.minutosTarde), fueraDeSitio(p)).joinToString(" · ").ifEmpty { p.departamento }
        val entrada = parseInstante(p.entradaIso)?.let { AttendanceUx.hora(it) }
        val salida = parseInstante(p.salidaIso)?.let { AttendanceUx.hora(it) }
        val partes = when (seccionDe(p, ahora)) {
            Seccion.SIN_ENTRADA -> return when {
                p.trabajandoSinEntrada -> "Con actividad en curso, sin entrada"
                esHoy -> "Aún sin entrada hoy"
                else -> "No registró entrada"
            }
            Seccion.JUSTIFICADA -> return "Con justificación"
            Seccion.EN_JORNADA -> listOf(entrada?.let { "Entrada $it" } ?: "Jornada abierta", lugar)
            Seccion.SIN_SALIDA -> listOf(entrada?.let { "Entrada $it" }, "no registró su salida")
            Seccion.YA_SALIERON -> listOf(if (entrada != null && salida != null) "$entrada a $salida" else "Jornada cerrada", lugar)
        }
        return partes.filterNot { it.isNullOrBlank() }.joinToString(" · ")
    }

    // ── Hoy ─────────────────────────────────────────────────────────────────

    enum class Tono { MARCA, NORMAL, APAGADO }

    data class Fila(val dibujo: String, val titulo: String, val subtitulo: String, val valor: String, val tono: Tono)

    fun filasHoy(entrada: Instant?, comida: ComidaMiDiaDto?, salida: Instant?, ahora: Instant): List<Fila> {
        val desde = parseInstante(comida?.registro?.checkinTime)
        val hasta = parseInstante(comida?.registro?.checkoutTime)
        return listOf(
            if (entrada != null) {
                Fila("asistencia", "Entrada", "Registrada", AttendanceUx.hora(entrada), Tono.MARCA)
            } else {
                Fila("asistencia", "Entrada", "Aún sin registrar", "—", Tono.APAGADO)
            },
            when {
                desde != null && hasta != null -> Fila(
                    "comida", "Comida", "De ${AttendanceUx.hora(desde)} a ${AttendanceUx.hora(hasta)}",
                    "${Duration.between(desde, hasta).toMinutes().coerceAtLeast(0)} min", Tono.NORMAL,
                )
                desde != null -> Fila(
                    "comida", "Comida",
                    "En comida desde las ${AttendanceUx.hora(desde)} · ${Duration.between(desde, ahora).toMinutes().coerceAtLeast(0)} min",
                    AttendanceUx.hora(desde), Tono.MARCA,
                )
                comida?.debeRegistrar == true -> {
                    // «Te toca de 15:00 a 16:00» seguía saliendo a las seis de la tarde.
                    val yaPaso = parseInstante(comida.ventana?.fin)?.let { ahora > it } == true
                    val horas = ComidasRules.ventanaTexto(comida.ventana)
                    Fila("comida", "Comida", if (yaPaso) "Era de $horas · sin registrar" else "Te toca de $horas", "—", Tono.APAGADO)
                }
                else -> Fila("comida", "Comida", "Sin registrar todavía", "—", Tono.APAGADO)
            },
            if (salida != null) {
                Fila("salida", "Salida", "Registrada", AttendanceUx.hora(salida), Tono.NORMAL)
            } else {
                Fila("salida", "Salida", if (entrada == null) "Después de tu entrada" else "Al terminar tu jornada", "—", Tono.APAGADO)
            },
        )
    }

    // ── Semana ──────────────────────────────────────────────────────────────

    /** El promedio de las horas de entrada, «08:54». */
    fun entradaMedia(dias: List<AsistenciaPremiumRules.DiaSemana>): String? {
        val minutos = dias.mapNotNull { it.entrada }.map { it.atZone(NxFormat.ZONA_MEXICO).let { z -> z.hour * 60 + z.minute } }
        if (minutos.isEmpty()) return null
        val media = Math.round(minutos.average()).toInt()
        return "%02d:%02d".format(media / 60, media % 60)
    }

    fun filasSemana(dias: List<AsistenciaPremiumRules.DiaSemana>): List<Fila> {
        val (conJornada, transcurridos) = AsistenciaPremiumRules.diasConJornada(dias)
        return listOfNotNull(
            Fila(
                "asistencia", "Horas trabajadas", "De ${AsistenciaPremiumRules.META_SEMANA_MIN / 60} h de la semana",
                AsistenciaPremiumRules.minutosTexto(AsistenciaPremiumRules.totalSemana(dias)), Tono.NORMAL,
            ),
            Fila(
                "desempeno", "Días con jornada", if (transcurridos == 1) "De 1 día que va" else "De $transcurridos días que van",
                "$conJornada de $transcurridos", if (transcurridos > 0 && conJornada == transcurridos) Tono.MARCA else Tono.NORMAL,
            ),
            entradaMedia(dias)?.let { Fila("actividades", "Entrada promedio", "Tu hora media de llegada", it, Tono.NORMAL) },
        )
    }

    private val ABREVIADOS = listOf("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")

    /** «Lun 14», «Vie 18 · hoy». */
    fun nombreDelDia(d: AsistenciaPremiumRules.DiaSemana): String =
        "${ABREVIADOS[d.fecha.dayOfWeek.value - 1]} ${d.fecha.dayOfMonth}" + if (d.esHoy) " · hoy" else ""

    /** «08:52 a 18:04», «Entrada 08:52» o null si no checó. */
    fun tramoDelDia(d: AsistenciaPremiumRules.DiaSemana): String? {
        val entrada = d.entrada ?: return null
        return d.salida?.let { "${AttendanceUx.hora(entrada)} a ${AttendanceUx.hora(it)}" } ?: "Entrada ${AttendanceUx.hora(entrada)}"
    }

    /** Lo que se dice de un día sin horas que contar. */
    fun estadoDelDia(d: AsistenciaPremiumRules.DiaSemana): String = when {
        d.futuro -> "Por venir"
        d.abierto || d.entrada != null && d.salida == null -> if (d.esHoy) "En jornada" else "Sin salida"
        d.entrada != null || d.minutos > 0 -> "Completa"
        d.justificada -> FaltasJustificadas.ETIQUETA
        else -> "Sin registro"
    }

    /** De lunes a viernes; el fin de semana solo si se trabajó. */
    fun diasALaVista(dias: List<AsistenciaPremiumRules.DiaSemana>): List<AsistenciaPremiumRules.DiaSemana> =
        dias.filter { it.fecha.dayOfWeek.value <= 5 || it.minutos > 0 || it.entrada != null }

    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    /** «14 – 18 de diciembre»; si cruza de mes, «29 dic – 2 ene». */
    fun etiquetaSemana(lunes: LocalDate): String {
        val fin = lunes.plusDays(4)
        val a = MESES[lunes.monthValue - 1]
        val b = MESES[fin.monthValue - 1]
        return if (a == b) "${lunes.dayOfMonth} – ${fin.dayOfMonth} de $b" else "${lunes.dayOfMonth} ${a.take(3)} – ${fin.dayOfMonth} ${b.take(3)}"
    }
}

@Composable
private fun FilaDeAsistencia(fila: AsistenciaEquipoListas.Fila) {
    val c = NxTheme.colors
    NxFilaMaqueta(
        titulo = fila.titulo,
        subtitulo = fila.subtitulo,
        izquierda = { NxIconoTintado(fila.dibujo) },
        derecha = {
            NxValorFila(
                fila.valor,
                color = when (fila.tono) {
                    AsistenciaEquipoListas.Tono.MARCA -> c.brandText
                    AsistenciaEquipoListas.Tono.NORMAL -> c.fg
                    AsistenciaEquipoListas.Tono.APAGADO -> c.muted
                },
            )
        },
    )
}

/** «Hoy»: entrada, comida, salida, la ubicación y «Corregir mi jornada». */
@Composable
internal fun AsistenciaListaHoy(
    filas: List<AsistenciaEquipoListas.Fila>,
    gpsActivo: Boolean,
    onDetenerGps: () -> Unit,
    /** Cambia al registrar una checada: la ubicación se vuelve a leer. */
    clave: Any?,
    corregir: @Composable () -> Unit,
) {
    val c = NxTheme.colors
    var lectura by remember { mutableIntStateOf(0) }
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val permiso = androidx.compose.ui.platform.LocalInspectionMode.current || LocalUbicacionPropiaFija.current != null ||
        mx.nexara.mobile.nativeapp.util.DeviceLocation.hasPermission(contexto)
    // «Actualizar» pide una lectura nueva; al abrir basta la que el teléfono ya tiene.
    val ubicacion = rememberUbicacionPropia(clave to lectura, nueva = lectura > 0)
    NxSeccionMaqueta("Hoy") {
        NxGrupo(vidrio = true) {
            filas.forEachIndexed { i, fila ->
                if (i > 0) HorizontalDivider(color = c.borderSubtle)
                FilaDeAsistencia(fila)
            }
            HorizontalDivider(color = c.borderSubtle)
            if (gpsActivo) {
                NxFilaMaqueta(
                    titulo = "Compartiendo tu ubicación",
                    subtitulo = "Se apaga sola al terminar",
                    izquierda = { NxIconoTintado("operativo") },
                    derecha = { NxBotonDeFila("Detener", onClick = onDetenerGps) },
                )
            } else {
                NxFilaMaqueta(
                    titulo = when {
                        !permiso -> "Ubicación apagada"
                        ubicacion == null -> "Buscando ubicación…"
                        AsistenciaPremiumRules.calidad(ubicacion.precisionM) == AsistenciaPremiumRules.Calidad.BAJA -> "Precisión baja"
                        AsistenciaPremiumRules.calidad(ubicacion.precisionM) == AsistenciaPremiumRules.Calidad.REGULAR -> "Ubicación aproximada"
                        else -> "Ubicación lista"
                    },
                    subtitulo = AsistenciaPremiumRules.precisionTexto(ubicacion?.precisionM),
                    izquierda = { NxIconoTintado("operativo") },
                    derecha = { NxBotonDeFila("Actualizar", onClick = { lectura++ }) },
                )
            }
            corregir()
        }
    }
}

/** Bajo «Corregir mi jornada»: salir antes, faltar o vacaciones se piden donde la persona ve su día. */
@Composable
internal fun FilaPedirPermiso(onClick: () -> Unit) {
    HorizontalDivider(color = NxTheme.colors.borderSubtle)
    NxFilaMaqueta(
        titulo = "Pedir permiso o vacaciones",
        subtitulo = "Salir antes, unas horas o varios días",
        modifier = Modifier.clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick),
        izquierda = { NxIconoTintado("asistencia") },
        derecha = {
            androidx.compose.material3.Icon(
                androidx.compose.material.icons.Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null,
                tint = NxTheme.colors.muted,
                modifier = Modifier.size(20.dp),
            )
        },
    )
}

/** «Esta semana»: horas, días con jornada y entrada promedio, con «Ver historial». */
@Composable
internal fun HistorialSemanaCard(
    dias: List<AsistenciaPremiumRules.DiaSemana>,
    modifier: Modifier = Modifier,
    onHistorial: (() -> Unit)? = null,
) {
    NxSeccionMaqueta("Esta semana", modifier = modifier, accion = onHistorial?.let { "Ver historial" }, onAccion = onHistorial) {
        ListaDeSemana(dias)
    }
}

@Composable
private fun ListaDeSemana(dias: List<AsistenciaPremiumRules.DiaSemana>) {
    NxGrupo(vidrio = true) {
        AsistenciaEquipoListas.filasSemana(dias).forEachIndexed { i, fila ->
            if (i > 0) HorizontalDivider(color = NxTheme.colors.borderSubtle)
            FilaDeAsistencia(fila)
        }
    }
}

/** El historial semana por semana (iPhone `AsistenciaHistorialView`): el resumen y un renglón por día. */
@Composable
internal fun AsistenciaSemanaPanel(
    leer: suspend (LocalDate) -> List<AsistenciaPremiumRules.DiaSemana>?,
    modifier: Modifier = Modifier,
    /** Dentro de una hoja, que ya se desplaza y trae sus márgenes. */
    dentroDeHoja: Boolean = false,
) {
    val c = NxTheme.colors
    val actual = remember { AsistenciaPremiumRules.lunesDe(NxFormat.hoyMexico()) }
    var lunes by remember { mutableStateOf(actual) }
    var intento by remember { mutableIntStateOf(0) }
    var dias by remember { mutableStateOf<List<AsistenciaPremiumRules.DiaSemana>?>(null) }
    var fallo by remember { mutableStateOf(false) }
    LaunchedEffect(lunes, intento) {
        // Los días de la semana anterior no se quedan a la vista bajo el título de la nueva.
        dias = null
        fallo = false
        val leidos = leer(lunes)
        dias = leidos
        fallo = leidos == null
    }
    Column(
        modifier
            .fillMaxWidth()
            .then(if (dentroDeHoja) Modifier else Modifier.verticalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral)),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        NxPeriodNavigator(
            etiqueta = AsistenciaEquipoListas.etiquetaSemana(lunes),
            detalle = if (lunes == actual) "Esta semana" else null,
            onAnterior = { lunes = lunes.minusWeeks(1) },
            onSiguiente = { lunes = lunes.plusWeeks(1) },
            siguienteHabilitado = lunes < actual,
            motivoSiguiente = "Esta es la semana en curso",
        )
        val lista = dias
        when {
            fallo -> NxErrorState(message = "No se pudo cargar tu historial", onRetry = { intento++ })
            lista == null -> repeat(4) { NxSkeletonBlock(Modifier.fillMaxWidth(), height = 56.dp, cornerRadius = 16.dp) }
            else -> {
                ListaDeSemana(lista)
                NxSeccionMaqueta("Días") {
                    NxGrupo(vidrio = true) {
                        AsistenciaEquipoListas.diasALaVista(lista).forEachIndexed { i, dia ->
                            if (i > 0) HorizontalDivider(color = c.borderSubtle)
                            NxFilaMaqueta(
                                titulo = AsistenciaEquipoListas.nombreDelDia(dia),
                                subtitulo = AsistenciaEquipoListas.tramoDelDia(dia),
                                derecha = {
                                    if (dia.minutos > 0) {
                                        NxValorFila(NxFormatoCampo.duracionMs(dia.minutos * 60_000L))
                                    } else {
                                        val estado = AsistenciaEquipoListas.estadoDelDia(dia)
                                        Text(
                                            estado,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = when (estado) {
                                                "Por venir" -> c.muted
                                                "En jornada", "Completa" -> c.successText
                                                FaltasJustificadas.ETIQUETA -> c.brandText
                                                else -> c.warningText
                                            },
                                        )
                                    }
                                },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(NxMedidas.EntreSecciones))
            }
        }
    }
}
