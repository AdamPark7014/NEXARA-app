package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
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
    private val LETRAS = listOf("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")

    /** Lunes de la semana de [hoy]. */
    fun lunesDe(hoy: LocalDate): LocalDate = hoy.minusDays((hoy.dayOfWeek.value - 1).toLong())

    /** Las barras de lunes a viernes, con hoy marcado y lo que viene vacío. Sábado y domingo solo salen si son hoy o se trabajaron. */
    fun semana(dias: List<AttendanceDayDto>?, hoy: LocalDate): List<DiaSemana> {
        val lunes = lunesDe(hoy)
        val porFecha = dias.orEmpty().associate { it.date.take(10) to it.totalMinutes }
        return LETRAS.mapIndexed { i, letra ->
            val d = lunes.plusDays(i.toLong())
            DiaSemana(letra, porFecha[d.toString()] ?: 0, esHoy = d == hoy, futuro = d.isAfter(hoy))
        }.filterIndexed { i, dia -> i < 5 || dia.esHoy || dia.minutos > 0 }
    }

    /** El puesto como se lee («Directora de operaciones»); un rol técnico («super_admin») nunca se enseña. Igual que iOS `rolLegible`. */
    fun puestoLegible(rol: String?, esSuperAdmin: Boolean): String {
        val r = rol?.trim().orEmpty()
        val tecnico = "_" in r || r.lowercase() in setOf("super administrador", "super admin", "superadmin")
        return if (r.isNotEmpty() && !tecnico) r else if (esSuperAdmin) "Dirección general" else "Colaborador"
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
        // «8 h 3» se leía a medias: los minutos van siempre con dos cifras («8 h 03»).
        else -> "${minutos / 60} h ${(minutos % 60).toString().padStart(2, '0')}"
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

    /** Una cifra del perfil: lo que más dice de la persona, en grande, con su pie. */
    data class Cifra(val valor: String, val pie: String)

    /** Las tres cifras de quien checa: horas de la semana, días con jornada y lo que lleva hoy. Salen de la misma semana de «Tu semana». */
    fun cifrasDeSemana(semana: List<DiaSemana>): List<Cifra> {
        val total = totalMinutos(semana)
        if (total <= 0) return emptyList()
        val dias = semana.count { it.minutos > 0 }
        val hoy = semana.firstOrNull { it.esHoy }?.minutos ?: 0
        return listOf(
            Cifra(horasCorto(total), "esta semana"),
            Cifra(dias.toString(), if (dias == 1) "día con jornada" else "días con jornada"),
            Cifra(horasCorto(hoy), "hoy"),
        )
    }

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

/** Tres cifras con su pie bajo la foto (maqueta v2, pantalla 6): una sola fila, separadas por una línea fina. */
@Composable
fun PerfilCifras(cifras: List<PerfilV2Rules.Cifra>, modifier: Modifier = Modifier, titulo: String? = null) {
    if (cifras.isEmpty()) return
    NxGrupo(titulo = titulo, modifier = modifier.semantics(mergeDescendants = true) { contentDescription = cifras.joinToString(". ") { "${it.valor} ${it.pie}" } }) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            cifras.forEachIndexed { i, c ->
                if (i > 0) VerticalDivider(modifier = Modifier.padding(vertical = 12.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
                Column(
                    // Una cifra larga («$184,500.50») pide más ancho que «10»: el reparto sigue el largo del texto, con tope.
                    Modifier.weight((c.valor.length / 6f).coerceIn(1f, 1.8f)).padding(horizontal = 6.dp, vertical = 14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    // La cifra se achica hasta caber: «$184 mil» o «1 h 45» nunca pierden un dígito (letra grande incluida).
                    var tamano by remember(c.valor) { mutableStateOf(22f) }
                    Text(
                        c.valor,
                        style = MaterialTheme.typography.titleLarge.copy(fontSize = tamano.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                        color = NxColors.Slate,
                        maxLines = 1,
                        softWrap = false,
                        onTextLayout = { if (it.hasVisualOverflow && tamano > 12f) tamano -= 1f },
                    )
                    Text(c.pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, textAlign = TextAlign.Center, maxLines = 2)
                }
            }
        }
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
    val altoBarras = 56
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = descripcion }) {
        // Cada barra lleva su cifra ENCIMA (se lee sin bajar la vista a otra fila) y todas se paran sobre una misma línea de cero que cruza
        // la gráfica: antes cada día tenía su rayita gris suelta y la cifra iba abajo, junto a la letra, y la gráfica no se leía como tal.
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
            dias.forEach { d ->
                val h = PerfilV2Rules.alturaBarra(d.valor, maximo)
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        d.etiqueta,
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                        color = if (d.esHoy) c.fg else c.muted,
                        fontWeight = if (d.esHoy) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                    )
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(if (h > 0f) (altoBarras * h).dp.coerceAtLeast(4.dp) else 0.dp)
                            .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
                            // Todas en el color pleno de marca (≥ 3:1 contra la tarjeta); hoy se distingue por su letra en negrita.
                            .background(c.brand),
                    )
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.borderStrong))
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            dias.forEach { d ->
                Text(
                    d.letra,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (d.esHoy) c.brandText else c.muted,
                    fontWeight = if (d.esHoy) FontWeight.Bold else FontWeight.Normal,
                )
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
    /** Contador de lo que espera algo de ti («2 por firmar»); `null` o 0 = nada que decir. */
    val insignia: Int? = null,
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
                fin = a.insignia?.takeIf { it > 0 }?.let { n ->
                    {
                        mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip(
                            if (n == 1) "1 por firmar" else "$n por firmar",
                            mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning,
                        )
                    }
                },
                flecha = true,
                onClick = a.onClick,
                separador = i < accesos.lastIndex,
                maxLineasSecundario = 1,
            )
        }
    }
}

/**
 * «Tus aprobaciones» (dirección y quien decide aprobaciones): lo que decidiste esta semana y las cinco anteriores, contado por el servidor
 * (`GET workflow/mi-firma`; también entra lo decidido en la computadora). El pie dice el alcance: solo el flujo de aprobaciones. Sin decisiones no se
 * inventa una frase: dice que no hay y lleva a lo que espera tu aprobación. Cargando y con error la tarjeta lo dice, no desaparece.
 */
@Composable
fun PerfilFirma(
    vista: MiFirmaReglas.Vista?,
    modifier: Modifier = Modifier,
    cargando: Boolean = false,
    /** El motivo si no se pudo leer (mensaje del servidor o de red); con [vista] ya pintada se conserva lo último y se avisa. */
    error: String? = null,
    onReintentar: (() -> Unit)? = null,
    /** «Ver lo que espera tu aprobación»: abre Aprobaciones; null = el rol no lo abre. */
    onVerPendientes: (() -> Unit)? = null,
) {
    NxGrupo(modifier = modifier, titulo = "Tus aprobaciones") {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when {
                vista == null && cargando -> Text("Contando tus aprobaciones…", style = MaterialTheme.typography.titleSmall, color = NxColors.Muted)
                vista == null -> {
                    // Un toque vuelve a leer todo lo que falló en la pantalla, y al volver la señal se lee solo.
                    val reintentar = mx.nexara.mobile.nativeapp.ui.enterprise.nxReintentar(onReintentar)
                    Text(error ?: "No se pudieron contar tus aprobaciones.", style = MaterialTheme.typography.titleSmall, color = NxColors.DangerText)
                    if (reintentar != null) {
                        mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(onClick = reintentar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                    }
                }
                else -> {
                    Text(vista.titular, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    if (!vista.sinDecisiones) BarrasLV(vista.barras, vista.descripcionBarras)
                    if (vista.detalle.isNotEmpty()) {
                        Text(vista.detalle.joinToString("\n"), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    }
                    if (error != null) Text("No se pudo actualizar: $error", style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                    Text(vista.pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }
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
