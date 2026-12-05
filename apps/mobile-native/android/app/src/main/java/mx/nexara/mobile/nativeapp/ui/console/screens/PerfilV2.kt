package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.fillMaxWidth
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.console.FirmaLocalReglas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.theme.NxPreferencias
import mx.nexara.mobile.nativeapp.ui.theme.NxTema

/**
 * Reglas del Perfil v2 (dirección v2, punto 6). Sin Android: `PerfilV2RulesTest`.
 */
object PerfilV2Rules {
    data class DiaSemana(val letra: String, val minutos: Int, val esHoy: Boolean, val futuro: Boolean)

    // Tres letras: «M» y «M» (martes y miércoles) eran el mismo renglón; así se leen los cinco días.
    private val LETRAS = listOf("Lun", "Mar", "Mié", "Jue", "Vie")

    /** Lunes de la semana de [hoy]. */
    fun lunesDe(hoy: LocalDate): LocalDate = hoy.minusDays((hoy.dayOfWeek.value - 1).toLong())

    /** Las barras L–V: lo que checó cada día (de `attendance/range`), con hoy marcado y lo que viene vacío. */
    fun semana(dias: List<AttendanceDayDto>?, hoy: LocalDate): List<DiaSemana> {
        val lunes = lunesDe(hoy)
        val porFecha = dias.orEmpty().associate { it.date.take(10) to it.totalMinutes }
        return LETRAS.mapIndexed { i, letra ->
            val d = lunes.plusDays(i.toLong())
            DiaSemana(letra, porFecha[d.toString()] ?: 0, esHoy = d == hoy, futuro = d.isAfter(hoy))
        }
    }

    fun totalMinutos(semana: List<DiaSemana>): Int = semana.sumOf { it.minutos }

    /** «32 h esta semana» · «5 h 30 min esta semana» · «Aún sin horas esta semana». */
    fun textoTotal(minutos: Int): String = when {
        minutos <= 0 -> "Aún sin horas esta semana"
        minutos < 60 -> "$minutos min esta semana"
        minutos % 60 == 0 -> "${minutos / 60} h esta semana"
        else -> "${minutos / 60} h ${minutos % 60} min esta semana"
    }

    /** «8 h», «7 h 45», «—»: las horas de un día para ponerlas bajo su barra. */
    fun horasCorto(minutos: Int): String = when {
        minutos <= 0 -> "—"
        minutos < 60 -> "$minutos min"
        minutos % 60 == 0 -> "${minutos / 60} h"
        else -> "${minutos / 60} h ${minutos % 60}"
    }

    /** Altura de una barra (0–1) respecto al día más largo; un día con horas nunca queda invisible. */
    fun alturaBarra(minutos: Int, maximo: Int): Float =
        if (minutos <= 0 || maximo <= 0) 0f else (minutos.toFloat() / maximo).coerceIn(0.08f, 1f)

    /** Índice del deslizador de letra (0…4) para una escala guardada. */
    fun pasoDeEscala(escala: Float): Int = NxPreferencias.ESCALAS.indexOf(NxPreferencias.escalaValida(escala)).coerceAtLeast(0)

    /** Una barra de la semana L–V: la letra, la altura (en [valor]), lo que se escribe bajo ella y si es hoy. */
    data class BarraDia(val letra: String, val valor: Int, val etiqueta: String, val esHoy: Boolean)

    /** Las horas de cada día como barras (el perfil de quien checa). */
    fun barrasDeHoras(semana: List<DiaSemana>): List<BarraDia> =
        semana.map { BarraDia(it.letra, it.minutos, horasCorto(it.minutos), it.esHoy) }

    /** Lo aprobado o rechazado cada día de la semana como barras (el perfil de dirección): bajo cada barra, cuántas; «—» si ninguna. */
    fun barrasDeAprobaciones(porDia: List<Int>, hoy: LocalDate): List<BarraDia> {
        val lunes = lunesDe(hoy)
        return LETRAS.mapIndexed { i, letra ->
            val n = porDia.getOrElse(i) { 0 }
            BarraDia(letra, n, if (n <= 0) "—" else n.toString(), esHoy = lunes.plusDays(i.toLong()) == hoy)
        }
    }

    /** La frase de «Tus aprobaciones»: a cuántas personas se destrabó y la espera mayor; sin personas conocidas, cuántas solicitudes se aprobaron. */
    fun titularFirma(r: FirmaLocalReglas.Resumen): String = when {
        r.aprobadas > 0 && r.personas > 0 ->
            "Esta semana destrabaste a ${r.personas} ${if (r.personas == 1) "persona" else "personas"}." +
                (r.maxEsperaHoras?.let { " La espera mayor fue de $it h." } ?: "")
        r.aprobadas > 0 -> "Esta semana aprobaste ${r.aprobadas} ${if (r.aprobadas == 1) "solicitud" else "solicitudes"}."
        else -> "Esta semana rechazaste ${r.rechazadas} ${if (r.rechazadas == 1) "solicitud" else "solicitudes"}."
    }

    /** «Aprobaste 5 · Rechazaste 1» y, si se supo, «18 min de respuesta promedio». */
    fun detalleFirma(r: FirmaLocalReglas.Resumen): String = listOfNotNull(
        listOfNotNull(
            r.aprobadas.takeIf { it > 0 }?.let { "Aprobaste $it" },
            r.rechazadas.takeIf { it > 0 }?.let { "Rechazaste $it" },
        ).joinToString(" · ").ifBlank { null },
        r.minutosPromedio?.let { "${mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo.duracion(it)} de respuesta promedio" },
    ).joinToString("\n")

    fun puestoYEquipo(role: String?, department: String?): Pair<String, String?> =
        (role?.takeIf { it.isNotBlank() } ?: "Equipo NEXARA") to department?.takeIf { it.isNotBlank() }
}

/** Foto grande (iniciales de respaldo), nombre, puesto y equipo. Sin banda, sin hexágonos, sin insignias. */
@Composable
fun PerfilHero(nombre: String, fotoUrl: String?, puesto: String, equipo: String?, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        NxAvatar(nombre, fotoUrl = fotoUrl, lado = 112.dp)
        Text(
            nombre.ifBlank { "Usuario" },
            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp),
        )
        Text(puesto, style = MaterialTheme.typography.bodyLarge, color = NxColors.Fg2, textAlign = TextAlign.Center)
        if (equipo != null) Text(equipo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, textAlign = TextAlign.Center)
    }
}

/** La semana en barras L–V de 40: cuántas horas checó cada día, hoy en la tinta de marca. */
@Composable
fun PerfilSemana(semana: List<PerfilV2Rules.DiaSemana>, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val total = PerfilV2Rules.totalMinutos(semana)
    val descripcion = PerfilV2Rules.textoTotal(total) + ": " + semana.joinToString(", ") { "${it.letra} ${it.minutos / 60} h" }
    NxGrupo(modifier = modifier, titulo = "Tu semana") {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            BarrasLV(PerfilV2Rules.barrasDeHoras(semana), descripcion)
            Text(PerfilV2Rules.textoTotal(total), style = MaterialTheme.typography.titleSmall, color = c.fg)
        }
    }
}

/**
 * Cinco barras (lunes a viernes) con su letra y su etiqueta debajo; la altura es relativa al día mayor, hoy va en negrita. Las usan «Tu semana» (horas) y
 * «Tus aprobaciones» (cuántas aprobó o rechazó cada día): una sola forma de leer la semana.
 */
@Composable
fun BarrasLV(dias: List<PerfilV2Rules.BarraDia>, descripcion: String, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val maximo = dias.maxOfOrNull { it.valor } ?: 0
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = descripcion }, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().height(40.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
            dias.forEach { d ->
                Box(Modifier.weight(1f).height(40.dp), contentAlignment = Alignment.BottomCenter) {
                    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(c.border))
                    val h = PerfilV2Rules.alturaBarra(d.valor, maximo)
                    if (h > 0f) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height((40 * h).dp.coerceAtLeast(6.dp))
                                .clip(RoundedCornerShape(6.dp))
                                // Todas las barras en el color pleno de marca (≥ 3:1 contra la tarjeta); hoy se distingue por su letra y su etiqueta.
                                .background(c.brand),
                        )
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            dias.forEach { d ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        d.letra,
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (d.esHoy) c.brandText else c.muted,
                        fontWeight = if (d.esHoy) FontWeight.Bold else FontWeight.Normal,
                    )
                    // Lo de cada día (13 mínimo): sin esto las barras no dicen cuánto fue.
                    Text(
                        d.etiqueta,
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = if (d.esHoy) c.fg else c.muted,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/** Un acceso del perfil a lo que la persona usa de sí misma: su asistencia, sus viáticos, sus recibos. */
data class PerfilAcceso(
    val titulo: String,
    val detalle: String?,
    val icono: androidx.compose.ui.graphics.vector.ImageVector,
    val tinta: mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta,
    val onClick: () -> Unit,
)

/** «Mis accesos»: tres filas con la tinta de su módulo (la misma de la lanzadera); lo que el rol no abre, no sale. */
@Composable
fun PerfilAccesos(accesos: List<PerfilAcceso>, modifier: Modifier = Modifier) {
    if (accesos.isEmpty()) return
    NxGrupo(modifier = modifier, titulo = "Mis accesos") {
        accesos.forEachIndexed { i, a ->
            NxFila(
                principal = a.titulo,
                secundario = a.detalle,
                inicio = { mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico(a.tinta, a.icono, lado = 40.dp) },
                onClick = a.onClick,
                separador = i < accesos.lastIndex,
                maxLineasSecundario = 1,
            )
        }
    }
}

/**
 * «Tus aprobaciones» (solo dirección): qué destrabaste esta semana, cuántas aprobaste o rechazaste cada día (barras L–V) y en cuánto tiempo respondiste, con lo
 * hecho DESDE ESTE TELÉFONO (`FirmaLocalStore`). La API todavía no cuenta lo aprobado por persona y semana, y lo hecho en la computadora no entra a esta cuenta:
 * la tarjeta lo dice en su pie, para que nadie la tome por el total de la empresa. Sin aprobaciones no se inventa una frase: dice que no hay y lleva a lo que
 * espera tu aprobación.
 */
@Composable
fun PerfilFirma(
    resumen: FirmaLocalReglas.Resumen?,
    modifier: Modifier = Modifier,
    /** Aprobadas y rechazadas de cada día de la semana (lunes a viernes), como barras; null o sin resumen no se pinta. */
    semana: List<PerfilV2Rules.BarraDia>? = null,
    /** «Ver lo que espera tu aprobación»: abre Aprobaciones; null = el rol no lo abre. */
    onVerPendientes: (() -> Unit)? = null,
) {
    NxGrupo(modifier = modifier, titulo = "Tus aprobaciones") {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (resumen == null) {
                Text("Aún no apruebas nada desde este teléfono esta semana.", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            } else {
                Text(PerfilV2Rules.titularFirma(resumen), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                if (semana != null) {
                    BarrasLV(semana, "Aprobaciones por día: " + semana.joinToString(", ") { "${it.letra} ${if (it.valor == 0) "ninguna" else it.valor.toString()}" })
                }
                Text(PerfilV2Rules.detalleFirma(resumen), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            }
            Text(
                "Solo cuenta lo que apruebas o rechazas desde este teléfono; lo de la computadora no entra aquí.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
        if (onVerPendientes != null) {
            androidx.compose.material3.HorizontalDivider(modifier = Modifier.padding(start = 16.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
            NxFila(
                principal = "Ver lo que espera tu aprobación",
                onClick = onVerPendientes,
                separador = false,
            )
        }
    }
}

/**
 * Ajustes de apariencia: «Tamaño de letra» con deslizador y vista previa viva, y el tema. Lo elegido vale
 * para toda la app y se suma al tamaño de letra del teléfono.
 */
@Composable
fun PerfilAjustes(modifier: Modifier = Modifier) {
    val haptics = rememberNxHaptics()
    val escala by NxPreferencias.escala.collectAsState()
    val tema by NxPreferencias.tema.collectAsState()
    val paso = PerfilV2Rules.pasoDeEscala(escala)
    val etiqueta = NxPreferencias.ETIQUETAS_ESCALA[paso]
    val c = NxTheme.colors
    Column(modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        NxGrupo(titulo = "Tamaño de letra") {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("A", fontSize = 13.sp, color = c.fg2)
                    Slider(
                        value = paso.toFloat(),
                        onValueChange = { v ->
                            val nuevo = v.toInt().coerceIn(0, NxPreferencias.ESCALAS.lastIndex)
                            if (nuevo != paso) {
                                haptics.tick()
                                NxPreferencias.cambiarEscala(NxPreferencias.ESCALAS[nuevo])
                            }
                        },
                        valueRange = 0f..NxPreferencias.ESCALAS.lastIndex.toFloat(),
                        steps = NxPreferencias.ESCALAS.size - 2,
                        colors = SliderDefaults.colors(thumbColor = c.brand, activeTrackColor = c.brand),
                        modifier = Modifier.weight(1f).semantics { stateDescription = etiqueta },
                    )
                    Text("A", fontSize = 22.sp, color = c.fg)
                }
                Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
                // La vista previa usa los estilos de la app: se ve exactamente cómo quedará.
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(c.surface).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text("Cableado de nodos, planta baja", style = MaterialTheme.typography.titleSmall, color = c.fg)
                    Text("Clínica Santa Elena · hoy, 09:00", style = MaterialTheme.typography.bodyMedium, color = c.fg2)
                    Text("Así se leerá toda la aplicación.", style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
            }
        }
        NxGrupo(titulo = "Tema") {
            Column(Modifier.fillMaxWidth().padding(16.dp)) {
                NxSegmented(
                    options = NxTema.entries.map { it.etiqueta },
                    selectedIndex = NxTema.entries.indexOf(tema),
                    onSelect = { i ->
                        haptics.tick()
                        NxPreferencias.cambiarTema(NxTema.entries[i])
                    },
                )
            }
        }
    }
}
