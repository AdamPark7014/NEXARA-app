package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.llamadas.VozAsistente
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Lo más importante de la minuta (`LoQueSeDijo.tsx`): con varios asuntos, cada uno se ve por separado al tocarlo. Lo demás está a
 * un toque, en la minuta completa.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun LoQueSeDijo(m: MinutaDto, asunto: String?, bajando: Boolean, onAsunto: (String?) -> Unit, onVerCompleta: () -> Unit, onPdf: (String) -> Unit) {
    val asuntos = remember(m) { PanelReunion.asuntosDe(m) }
    val elegido = asuntos.find { PanelReunion.mismoAsunto(it.nombre, asunto) }
    val puntos = remember(m, elegido) { PanelReunion.puntos(m, elegido?.nombre) }
    var todos by rememberSaveable(elegido?.nombre) { mutableStateOf(false) }
    val visibles = if (todos) puntos else puntos.take(PanelReunion.MAX_PUNTOS)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (asuntos.size > 1) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                asuntos.forEach { a ->
                    val activo = a == elegido
                    NxFilterChip(selected = activo, onClick = { onAsunto(if (activo) null else a.nombre) }, label = { Text(a.minutos?.let { "${a.nombre} · $it min" } ?: a.nombre) })
                }
            }
        }
        Puntos(visibles)
        // A plomo con el texto: se come el margen propio de los botones de texto.
        FlowRow(Modifier.offset(x = (-14).dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (puntos.size > visibles.size) NxTextButton(text = "Ver ${puntos.size - visibles.size} más", onClick = { todos = true })
            NxTextButton(text = "Ver la minuta completa", onClick = onVerCompleta)
            elegido?.let { NxTextButton(text = "PDF solo de ${it.nombre}", onClick = { onPdf(it.nombre) }, enabled = !bajando) }
        }
    }
}

/** Todo lo que escribió la IA, para leerlo de corrido. Es lo que sale en el PDF. */
@Composable
internal fun HojaMinutaCompleta(titulo: String, m: MinutaDto, bajando: Boolean, onDismiss: () -> Unit, onPdf: (String?) -> Unit, onEditar: (() -> Unit)?) {
    NxSheet(
        onDismiss = onDismiss,
        titulo = titulo,
        subtitulo = m.organizaciones.orEmpty().filter { it.isNotBlank() }.joinToString(", ").ifEmpty { null }?.let { "Con $it" } ?: "La minuta completa",
        fraccionDeAlto = 0.95f,
        etiquetaAccion = "Descargar PDF",
        onAccion = { onPdf(null) },
        accionCargando = bajando,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            if (onEditar != null) NxSecondaryButton(text = "Editar", onClick = onEditar, icon = Icons.Outlined.Edit, compacto = true)
            MinutaCompleta(m, bajando) { onPdf(it) }
        }
    }
}

@Composable
internal fun ColumnScope.MinutaCompleta(m: MinutaDto, bajando: Boolean, onPdfDe: (String) -> Unit) {
    val asuntos = remember(m) { PanelReunion.asuntosDe(m) }
    Seccion("Resumen") {
        m.descripcion?.takeIf { it.isNotBlank() }?.let { Apoyo(it) }
        Text(m.resumenEjecutivo.orEmpty(), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
    }
    val hablaron = m.participantes.orEmpty().mapNotNull { p ->
        p.nombre?.takeIf { it.isNotBlank() }?.let { n -> listOfNotNull(n, p.organizacion?.takeIf { it.isNotBlank() && it != "NEXARA" }).joinToString(", de ") }
    }
    if (hablaron.isNotEmpty()) Seccion("Quiénes hablaron") { Apoyo(hablaron.joinToString(" · ")) }
    Lista("Lo más importante", m.loMasImportante)
    if (asuntos.size > 1) {
        Seccion("Los asuntos, cada uno con su PDF") {
            asuntos.forEach { a ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Nombre(a.nombre, Modifier.weight(1f))
                        NxTextButton(text = "PDF", onClick = { onPdfDe(a.nombre) }, enabled = !bajando, icon = Icons.Outlined.PictureAsPdf)
                    }
                    if (a.resumen.isNotBlank()) Apoyo(a.resumen)
                }
            }
        }
    }
    val temas = m.temas.orEmpty().filter { !it.titulo.isNullOrBlank() }
    if (temas.isNotEmpty()) {
        Seccion("Temas") {
            temas.forEach { t ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Nombre(t.titulo.orEmpty(), Modifier.weight(1f))
                        ESTADO_TEMA[t.estado]?.let { (texto, tono) -> NxStatusChip(texto, tono) }
                    }
                    if (asuntos.size > 1) t.asunto?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted) }
                    t.resumen?.takeIf { it.isNotBlank() }?.let { Apoyo(it) }
                    Puntos(t.puntos.orEmpty())
                    t.conclusion?.takeIf { it.isNotBlank() }?.let { Apoyo("Cómo quedó: $it") }
                }
            }
        }
    }
    Lista("Decisiones", m.decisiones)
    Lista("Pendientes sin responsable", m.pendientes)
    Lista("Preguntas abiertas", m.preguntasAbiertas)
    Lista("Riesgos", m.riesgos.orEmpty().mapNotNull { r -> r.riesgo?.takeIf { it.isNotBlank() }?.let { if (r.mitigacion.isNullOrBlank()) it else "$it. Para evitarlo: ${r.mitigacion}" } })
    Lista("Lecciones", m.lecciones)
    Lista("Cifras y datos", m.cifras.orEmpty().mapNotNull { c -> c.dato?.takeIf { it.isNotBlank() }?.let { if (c.contexto.isNullOrBlank()) it else "$it: ${c.contexto}" } })
    Lista("Lo que sigue", m.proximosPasos)
    val antes = m.seguimiento.orEmpty().filter { !it.acuerdo.isNullOrBlank() }
    if (antes.isNotEmpty()) {
        Seccion("Lo que quedó de la reunión anterior") {
            antes.forEach { x ->
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Nombre(x.acuerdo.orEmpty(), Modifier.weight(1f))
                        ESTADO_PREVIO[x.estado]?.let { (texto, tono) -> NxStatusChip(texto, tono) }
                    }
                    listOfNotNull(x.responsable, x.detalle).filter { it.isNotBlank() }.joinToString(" · ").takeIf { it.isNotEmpty() }?.let { Apoyo(it) }
                }
            }
        }
    }
}

private val ESTADO_TEMA: Map<String?, Pair<String, NxTone>> = mapOf(
    "decidido" to ("Decidido" to NxTone.Success),
    "en_seguimiento" to ("En seguimiento" to NxTone.Info),
    "abierto" to ("Abierto" to NxTone.Warning),
    "informativo" to ("Informativo" to NxTone.Neutral),
)
private val ESTADO_PREVIO: Map<String?, Pair<String, NxTone>> = mapOf(
    "cumplido" to ("Cumplido" to NxTone.Success),
    "en_proceso" to ("En proceso" to NxTone.Info),
    "sin_avance" to ("Sin avance" to NxTone.Warning),
    "bloqueado" to ("Bloqueado" to NxTone.Danger),
    "cancelado" to ("Cancelado" to NxTone.Neutral),
    "sin_mencion" to ("No se mencionó" to NxTone.Neutral),
)

@Composable
private fun Seccion(titulo: String, contenido: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(titulo, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = NxColors.Slate, modifier = Modifier.semantics { heading() })
        contenido()
    }
}

@Composable
private fun Lista(titulo: String, items: List<String>?) {
    val l = items.orEmpty().filter { it.isNotBlank() }
    if (l.isNotEmpty()) Seccion(titulo) { Puntos(l) }
}

@Composable
private fun Nombre(texto: String, modifier: Modifier = Modifier) {
    Text(texto, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, modifier = modifier)
}

@Composable
private fun Apoyo(texto: String) {
    Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
}

@Composable
private fun Puntos(items: List<String>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.filter { it.isNotBlank() }.forEach { t ->
            Row(Modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("•", style = MaterialTheme.typography.bodyLarge, color = NxColors.Muted)
                Text(t, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
            }
        }
    }
}

/**
 * Lee la minuta en voz alta con la voz del teléfono, frase por frase. Se calla al salir. Si el teléfono no trae voz en español, lo
 * dice en vez de quedarse callado.
 */
@Composable
internal fun BotonEscuchar(guion: () -> String, onSinVoz: () -> Unit, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val lector = remember { LectorDeMinuta() }
    var leyendo by remember { mutableStateOf(false) }
    DisposableEffect(lector) { onDispose { lector.cerrar() } }
    NxSecondaryButton(
        text = if (leyendo) "Callar" else "Escuchar",
        icon = if (leyendo) Icons.Outlined.Stop else Icons.AutoMirrored.Outlined.VolumeUp,
        onClick = {
            if (leyendo) {
                lector.callar()
            } else {
                leyendo = true
                val voz = lector.voz ?: VozAsistente(ctx.applicationContext).also { lector.voz = it }
                lector.leer(PanelReunion.enFrases(guion())) {
                    leyendo = false
                    if (voz.sinVoz) onSinVoz()
                }
            }
        },
        modifier = modifier,
    )
}

/** Las frases en orden, con una sola voz para toda la pantalla. */
private class LectorDeMinuta {
    var voz: VozAsistente? = null
    private var pendientes: ArrayDeque<String> = ArrayDeque()
    private var alTerminar: (() -> Unit)? = null

    fun leer(frases: List<String>, alTerminar: () -> Unit) {
        pendientes = ArrayDeque(frases)
        this.alTerminar = alTerminar
        seguir()
    }

    private fun seguir() {
        val v = voz
        val frase = if (v == null || v.sinVoz) null else pendientes.removeFirstOrNull()
        if (v == null || frase == null) {
            val fin = alTerminar
            alTerminar = null
            fin?.invoke()
        } else {
            v.decir(frase, ::seguir)
        }
    }

    fun callar() {
        pendientes.clear()
        voz?.callar()
    }

    fun cerrar() {
        pendientes.clear()
        alTerminar = null
        voz?.cerrar()
        voz = null
    }
}

/** Una nota de apoyo con su espacio, para lo que no lleva tarjeta. */
@Composable
internal fun NotaDeReunion(texto: String, modifier: Modifier = Modifier) {
    Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = modifier.padding(horizontal = 4.dp))
}
