package mx.nexara.mobile.nativeapp.ui.console.inicio

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.LocalGasStation
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Checkbox
import mx.nexara.mobile.nativeapp.ui.console.activities.BotonPausar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.activities.SesionActividadRules
import mx.nexara.mobile.nativeapp.ui.console.activities.sesion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.punto
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.texto

/*
 * Inicio del técnico (dirección v2, punto 2): UN protagonista, la tarjeta «Ahora», con la acción principal
 * adentro; la jornada baja a una línea; sin anillo ni segundo reloj; sin botón flotante. En otras pestañas, un
 * mini-reproductor persistente sobre la barra. Lo que sigue hoy y accesos rápidos editables.
 *
 * Cómo se conecta (ya hecho en InicioScreen.kt y ConsoleNavHost.kt):
 *   InicioScreen  → JornadaLinea(...) bajo el saludo, AhoraTarjeta(...) en lugar de ActualCard, AccesosRapidos(...) al pie.
 *   ConsoleNavHost → MiniReproductor(...) encima de NxBottomTabBar, con inicioState.actual y PausarPropiaDialog.
 */

// ── Jornada en una línea ────────────────────────────────────────────────────

/** «En jornada desde 08:52», «GPS activo» y a la derecha lo trabajado: una fila de «Tu día» (maqueta v4). */
@Composable
fun JornadaLinea(
    titulo: String,
    detalle: String,
    trabajado: String?,
    modifier: Modifier = Modifier,
    alerta: Boolean = false,
) {
    val c = NxTheme.colors
    NxFilaMaqueta(
        titulo = titulo,
        subtitulo = detalle,
        colorSubtitulo = if (alerta) c.warningText else c.muted,
        izquierda = { NxIconoTintado("asistencia") },
        derecha = if (trabajado != null) ({ NxValorFila(trabajado, nota = "hoy") }) else null,
        modifier = modifier.semantics(mergeDescendants = true) {
            contentDescription = listOfNotNull(titulo, detalle, trabajado?.let { "llevas $it" }).joinToString(", ")
        },
    )
}

/** «Tu meta de hoy · 1 de 5 actividades hechas · 20 %»: una fila de «Tu día», igual que iOS (`InicioMetaDeHoyFila`). */
@Composable
internal fun MetaDeHoyFila(hechas: Int, total: Int, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val porcentaje = if (total > 0) Math.round(hechas.toFloat() / total * 100f).coerceIn(0, 100) else 0
    val texto = if (hechas >= total) (if (total == 1) "Terminaste la de hoy" else "Terminaste las $total de hoy") else "$hechas de $total ${if (total == 1) "actividad hecha" else "actividades hechas"}"
    NxFilaMaqueta(
        titulo = "Tu meta de hoy",
        subtitulo = texto,
        izquierda = { NxIconoTintado("actividades") },
        derecha = { NxValorFila("$porcentaje %", color = if (hechas >= total) c.successText else c.fg) },
        modifier = modifier.semantics(mergeDescendants = true) { contentDescription = "Tu meta de hoy: $texto" },
    )
}

// ── La tarjeta «Ahora» ──────────────────────────────────────────────────────

/**
 * El protagonista: la actividad de ahora (maqueta v4, igual que iOS). Dibujo de color, línea de estado, título y cliente; la evidencia
 * con su barra; la acción principal y «Pausar» en la misma fila. Lo que se usa de vez en cuando («Terminar», «Cómo llegar») va en «…».
 */
@Composable
internal fun AhoraTarjeta(
    a: MyActivityItemDto,
    accionEnCurso: Boolean,
    accionError: String?,
    onPrimary: (InicioRules.Accion) -> Unit,
    onDetalle: () -> Unit,
    onPausar: () -> Unit,
    /** «Terminar actividad» a la vista (abre Evidencias sin cámara, con lo que falta); null = no se ofrece. */
    onTerminar: (() -> Unit)? = null,
    /** La unidad que sigue fuera («Nissan Frontier · TXA-12-34») y el atajo «Registrar regreso»; null = no hay unidad por regresar. */
    vehiculo: String? = null,
    onRegresoVehiculo: (() -> Unit)? = null,
    /** El lugar con coordenadas (el `destino` del detalle de la actividad): «Cómo llegar» va al punto exacto; sin él, al nombre del lugar. */
    destino: NxPuntoMapa? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    val accion = InicioRules.accion(a)
    val lugar = InicioRules.lugar(a)
    val pausable = a.despachador != true && SesionActividadRules.puedePausar(a.sesion(), a.estatus)
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a, a.enCurso) {
        while (a.enCurso == true) {
            delay(1_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    // «Terminar actividad» siempre a la vista cuando ya empezó la captura y la principal es otra (fotos, hoja): lleva a Evidencias,
    // sin abrir la cámara, y dice qué falta. Cuando la principal YA es terminar, no se repite.
    val conTerminar = onTerminar != null && InicioRules.terminarAparte(a, accion)
    // Con evidencia incompleta el botón está apagado y DICE por qué (cuántos pasos faltan): no se puede cerrar a medias.
    val motivo = if (conTerminar) InicioRules.motivoNoTerminar(a) else null
    val horizontal = mx.nexara.mobile.nativeapp.ui.enterprise.nxDosColumnas()
    var anotando by remember(a.id) { mutableStateOf(false) }
    if (anotando) {
        // El historial de la actividad con su campo de nota, como en iPhone; el API decide si esta persona puede escribir.
        mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet(onDismiss = { anotando = false }, titulo = "Notas e historial", desplazable = false) {
            mx.nexara.mobile.nativeapp.ui.console.historial.HistorialScreen(
                tipo = mx.nexara.mobile.nativeapp.ui.console.historial.HISTORIAL_TIPO_ACTIVIDAD,
                registroId = a.id,
                referencia = InicioRules.titulo(a),
                sujeto = "esta actividad",
            )
        }
    }
    val info: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit = {
            val linea = mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules.lineaAhora(a, segundos)
            // «Atrasada» y «por vencer» en verde se contradecían.
    val colorLinea = when {
        a.semaforo?.trim()?.lowercase() == mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo.ROJO -> c.dangerText
        a.enPausa == true || a.semaforo?.trim()?.lowercase() == mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo.AMARILLO -> c.warningText
        else -> c.brandText
    }
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onDetalle),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(
                    mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules.dibujo(a),
                    lado = 44.dp,
                )
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(Modifier.size(6.dp).clip(CircleShape).background(colorLinea))
                        Text(
                            linea,
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = colorLinea,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        InicioRules.titulo(a),
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 16.sp),
                        color = c.fg,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val secundaria = InicioRules.dondeYCuando(a)
                    if (secundaria.isNotEmpty()) {
                        Text(secundaria, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
                run {
                    var abierto by remember { mutableStateOf(false) }
                    Box(
                        Modifier
                            .requiredSize(NxMedidas.Tactil)
                            .clip(CircleShape)
                            .clickable(onClickLabel = "Más acciones de la actividad", role = Role.Button) { abierto = true },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Outlined.MoreHoriz, contentDescription = "Más acciones de la actividad", tint = c.muted, modifier = Modifier.size(22.dp))
                        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
                            if (conTerminar) {
                                DropdownMenuItem(
                                    // Con la evidencia incompleta no se puede cerrar a medias: dice cuántos pasos faltan.
                                    text = {
                                        Column {
                                            Text("Terminar")
                                            motivo?.let { Text(it.substringBefore(":"), style = MaterialTheme.typography.bodySmall, color = c.fg2) }
                                        }
                                    },
                                    leadingIcon = { Icon(Icons.Outlined.TaskAlt, contentDescription = null) },
                                    enabled = motivo == null,
                                    onClick = { abierto = false; onTerminar?.invoke() },
                                )
                            }
                            if (destino != null || lugar != null) {
                                DropdownMenuItem(
                                    text = { Text("Cómo llegar") },
                                    leadingIcon = { Icon(Icons.Outlined.Navigation, contentDescription = null) },
                                    onClick = {
                                        abierto = false
                                        if (destino != null) comoLlegar(context, destino, lugar) else lugar?.let { abrirMapa(context, it) }
                                    },
                                )
                            }
                            DropdownMenuItem(
                                text = { Text("Agregar nota") },
                                leadingIcon = { Icon(Icons.Outlined.EditNote, contentDescription = null) },
                                onClick = { abierto = false; anotando = true },
                            )
                            DropdownMenuItem(
                                text = { Text("Abrir la actividad") },
                                leadingIcon = { Icon(Icons.Outlined.Info, contentDescription = null) },
                                onClick = { abierto = false; onDetalle() },
                            )
                        }
                    }
                }
            }
            val evidenciaPasos = InicioRules.avance(a)
            if (evidenciaPasos != null && evidenciaPasos.second > 0) {
                val (hechos, total) = evidenciaPasos
                // Sin empezar, «Sigue: Empezar» repetía el botón de abajo.
                val sigue = InicioRules.pasosQueFaltan(a).firstOrNull()?.takeIf { hechos > 0 }?.replaceFirstChar { it.uppercaseChar() }?.let { "Sigue: $it" }
                Column(
                    Modifier.clearAndSetSemantics { contentDescription = listOfNotNull("Evidencia: $hechos de $total pasos", sigue).joinToString(", ") },
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Evidencia: $hechos de $total pasos", style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1)
                        Spacer(Modifier.weight(1f))
                        sigue?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(c.sunken)) {
                        Box(
                            Modifier
                                .fillMaxWidth((hechos.toFloat() / total).coerceIn(0f, 1f))
                                .fillMaxHeight()
                                .clip(CircleShape)
                                .background(mx.nexara.mobile.nativeapp.ui.enterprise.NxColors.Brand),
                        )
                    }
                }
            }
    }
    val acciones: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit = {
            accionError?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText) }
            val principal: @Composable (Modifier) -> Unit = { m ->
                // Ya enviada, ver las evidencias no es lo que toca: deja de ser el botón fuerte.
                if (accion.kind == InicioRules.AccionKind.VER) mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton(
                    text = InicioRules.etiquetaCorta(accion),
                    onClick = { onPrimary(accion) },
                    loading = accionEnCurso,
                    icon = Icons.Outlined.PhotoLibrary,
                    modifier = m,
                ) else NxBotonMarca(
                    text = InicioRules.etiquetaCorta(accion),
                    onClick = { onPrimary(accion) },
                    loading = accionEnCurso,
                    icon = when (accion.kind) {
                        InicioRules.AccionKind.INICIAR, InicioRules.AccionKind.REANUDAR -> Icons.Filled.PlayArrow
                        InicioRules.AccionKind.CONTINUAR -> mx.nexara.mobile.nativeapp.ui.console.activities.iconoDeContinuar(accion.label)
                        InicioRules.AccionKind.CORREGIR -> Icons.Outlined.PhotoCamera
                        else -> null
                    },
                    modifier = m,
                )
            }
            val pausar: @Composable (Modifier) -> Unit = { m ->
                BotonPausar(onClick = onPausar, modifier = m)
            }
            // La principal y «Pausar» en la misma fila, a la altura del pulgar; con letra grande o acostado se apilan para que no se corten.
            if (!pausable && InicioRules.comoLlegarALaVista(a, accion, destino != null)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    principal(Modifier.weight(1f))
                    BotonLlegar(lugar) { if (destino != null) comoLlegar(context, destino, lugar) else lugar?.let { abrirMapa(context, it) } }
                }
            } else if (!pausable) {
                principal(Modifier.fillMaxWidth())
            } else if (horizontal || LocalDensity.current.fontScale >= 1.3f) {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) { principal(Modifier.fillMaxWidth()); pausar(Modifier.fillMaxWidth()) }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    principal(Modifier.weight(1f))
                    pausar(Modifier)
                }
            }
            // La unidad sigue fuera: «Registrar regreso» en la misma tarjeta, en una fila (con la tinta de Vehículos) y a un toque del
            // checklist de regreso. Antes el texto mandaba a navegar a Módulos › Vehículos.
            if (vehiculo != null && onRegresoVehiculo != null) {
                androidx.compose.material3.HorizontalDivider(color = c.border, thickness = 0.5.dp)
                val fuenteRegreso = remember { MutableInteractionSource() }
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .nxPresion(fuenteRegreso)
                        .clickable(interactionSource = fuenteRegreso, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onRegresoVehiculo)
                        .heightIn(min = 56.dp)
                        .semantics(mergeDescendants = true) { contentDescription = "Registrar regreso de $vehiculo. La unidad sigue en uso." },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    NxMosaico(mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, c.isDark), Icons.Outlined.DirectionsCar, lado = 40.dp, clave = "vehiculos")
                    Column(Modifier.weight(1f)) {
                        Text("Registrar regreso", style = MaterialTheme.typography.titleSmall, color = c.brandText)
                        Text("$vehiculo sigue en uso", style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                }
            }
            InicioRules.notaAccion(accion, a)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
    }
    NxTarjetaVidrio(contentPadding = androidx.compose.foundation.layout.PaddingValues(14.dp)) {
        if (horizontal) {
            // Acostado: la actividad a la izquierda y sus acciones a la derecha; la tarjeta cabe en ~200 dp de alto.
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { info() }
                Column(Modifier.width(280.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { acciones() }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { info(); acciones() }
        }
    }
}

/** «Cómo llegar» junto a «Iniciar»: un cuadro del alto del botón, a un toque, para quien todavía no sale al sitio. */
@Composable
private fun BotonLlegar(lugar: String?, onClick: () -> Unit) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(16.dp)
    Box(
        Modifier
            .size(56.dp)
            .clip(forma)
            .background(c.sunken)
            .border(1.dp, c.border, forma)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Outlined.Navigation, contentDescription = "Cómo llegar a ${lugar ?: "la actividad"}", tint = c.brandText, modifier = Modifier.size(22.dp))
    }
}

/** Abre la app de mapas con el lugar como búsqueda (sin coordenadas ni ETA: la API aún no los manda). */
private fun abrirMapa(context: Context, lugar: String) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=${Uri.encode(lugar)}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(intent) }
}

/**
 * «Cómo llegar» con las coordenadas del lugar: navegación por voz de la app de mapas; si no hay (o falla), cualquier app de mapas con el
 * pin y el nombre; y de último, las indicaciones de Google Maps en el navegador. Nunca revienta: sin ninguna app, no pasa nada.
 */
internal fun comoLlegar(context: Context, punto: NxPuntoMapa, lugar: String?) {
    val uris = listOf(InicioMapaRules.uriNavegacion(punto), InicioMapaRules.uriGeo(punto, lugar), InicioMapaRules.uriWeb(punto))
    for (uri in uris) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (runCatching { context.startActivity(intent) }.isSuccess) return
    }
}

// ── «A dónde vas»: el mapa del técnico ──────────────────────────────────────

/** Alto del mapa «A dónde vas» (el mismo de iOS). */
private val AltoMapaAhora = 170.dp

/**
 * El lugar de la actividad de ahora y tu punto, con «Cómo llegar» a un toque. Hasta el 24-12-2026 era una franja dentro de la tarjeta
 * «Ahora» y empujaba sus botones fuera de la vista. Los chips llevan fondo casi opaco: se leen sobre cualquier mapa, claro u oscuro.
 */
@Composable
internal fun MapaAhora(destino: NxPuntoMapa, posicion: NxPuntoMapa?, lugar: String?, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val onComoLlegar: () -> Unit = { comoLlegar(context, destino, lugar) }
    // El lugar y, si hay y no está encima (ya en el sitio), la posición propia.
    val pines = remember(destino, posicion) {
        InicioMapaRules.puntosAhora(destino, posicion).map { p ->
            if (p == destino) NxPinMapa(p, NxPinTipo.LUGAR, titulo = lugar) else NxPinMapa(p, NxPinTipo.PROPIA, titulo = "Tu posición")
        }
    }
    val descripcion = buildString {
        append("Mapa")
        if (!lugar.isNullOrBlank()) append(": $lugar")
        if (posicion != null) append(". Se ve tu posición")
        append(". Toca para ")
        append(InicioMapaRules.etiquetaComoLlegar(lugar).replaceFirstChar { it.lowercase() })
    }
    Box(modifier.fillMaxWidth().height(AltoMapaAhora).nxVidrio()) {
        // El mapa deja libre abajo la banda de los chips; el logo de Google sube sobre ellos y el pin queda en lo libre.
        NxMapaInicio(
            pines = pines,
            modifier = Modifier.matchParentSize().clearAndSetSemantics { },
            relleno = androidx.compose.foundation.layout.PaddingValues(top = 12.dp, bottom = 40.dp),
        )
        // La capa que se toca: todo el mapa abre «Cómo llegar».
        Box(
            Modifier
                .matchParentSize()
                .clickable(onClickLabel = InicioMapaRules.TITULO_COMO_LLEGAR, role = Role.Button, onClick = onComoLlegar)
                .semantics { contentDescription = descripcion },
        )
        Row(
            Modifier.fillMaxWidth().padding(10.dp).align(Alignment.BottomStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // El lugar toma lo que sobra junto a «Cómo llegar» (sin Spacer con peso: se repartía el ancho a la mitad y cortaba el nombre).
            Box(Modifier.weight(1f)) {
                if (!lugar.isNullOrBlank()) NxChipMapa(lugar, Modifier.clearAndSetSemantics { }, icono = Icons.Outlined.Place)
            }
            NxChipMapa(InicioMapaRules.TITULO_COMO_LLEGAR, Modifier.clearAndSetSemantics { }, icono = Icons.Outlined.Navigation, color = NxTheme.colors.brandText)
        }
    }
}

// ── Mini-reproductor ────────────────────────────────────────────────────────

/**
 * Barra de 56 sobre la barra inferior mientras haya una actividad corriendo y estés en otra pestaña:
 * el título, el cronómetro y «Pausar». Tocarla abre la actividad. El cronómetro no se anuncia cada segundo.
 */
@Composable
fun MiniReproductor(
    a: MyActivityItemDto,
    onAbrir: () -> Unit,
    onPausar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a) {
        while (true) {
            delay(1_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    val pausable = a.despachador != true && SesionActividadRules.puedePausar(a.sesion(), a.estatus)
    val fuente = remember { MutableInteractionSource() }
    val forma = RoundedCornerShape(16.dp)
    // Tarjeta plana sobre la barra, igual que en iPhone (`MiniReproductor`): filo, radio 16 y «Pausar» tintado con su ícono.
    Row(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp)
            .clip(forma)
            .background(c.card)
            .border(1.dp, c.border, forma)
            .nxPresion(fuente)
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onAbrir)
            .heightIn(min = 52.dp)
            .padding(start = 16.dp, end = 8.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "En curso: ${InicioRules.titulo(a)}, llevas ${(segundos ?: 0L) / 60} minutos. Toca para abrir."
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(c.brand))
        Column(Modifier.weight(1f)) {
            Text(InicioRules.titulo(a), style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            InicioRules.lugar(a)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Text(
            segundos?.let { InicioRules.tiempoCorrido(it) } ?: "",
            style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
            modifier = Modifier.clearAndSetSemantics { },
        )
        if (pausable) {
            // En verde de marca aunque el módulo de abajo tenga su tinta. Mide 32; el toque llega a 48 solo.
            Row(
                Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(c.brandSoft)
                    .clickable(role = Role.Button, onClickLabel = "Pausar ${InicioRules.titulo(a)}", onClick = onPausar)
                    .heightIn(min = 32.dp)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Outlined.Pause, contentDescription = null, tint = c.brandText, modifier = Modifier.size(16.dp))
                Text("Pausar", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.brandText, maxLines = 1)
            }
        } else {
            Spacer(Modifier.width(12.dp))
        }
    }
}

// ── Accesos rápidos ─────────────────────────────────────────────────────────

/** El dibujo del módulo de cada acceso; la gasolina lleva su bomba, para no confundirse con «Pedir vehículo». */
@Composable
private fun DibujoDeAcceso(acceso: InicioV2Rules.Acceso, lado: androidx.compose.ui.unit.Dp) {
    if (acceso != InicioV2Rules.Acceso.CARGAR_GASOLINA) {
        // Atender a los demás no lleva el mismo dibujo que pedir para uno: había dos maletas y dos coches en la misma fila.
        val clave = when (acceso) {
            InicioV2Rules.Acceso.DEPOSITAR_VIATICOS -> "aprobaciones"
            InicioV2Rules.Acceso.VER_VEHICULOS -> "operativo"
            InicioV2Rules.Acceso.VER_INCIDENCIAS -> "incidencias"
            InicioV2Rules.Acceso.VER_ASISTENCIA -> "asistencia"
            else -> acceso.modulo.name
        }
        mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(clave, lado = lado)
        return
    }
    val forma = RoundedCornerShape(lado * 0.3f)
    Box(
        Modifier.size(lado).shadow(6.dp, forma, ambientColor = Color(0x33101828), spotColor = Color(0x33101828)).clip(forma).background(NxColors.Card),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Outlined.LocalGasStation, contentDescription = null, tint = Color(0xFFF08A3C), modifier = Modifier.size(lado * 0.66f))
    }
}

/** Alto mínimo de cada acceso: ícono de 34 + dos renglones de 12 sp + márgenes. */
private val AltoAcceso = 78.dp

/** Los accesos elegidos viven en el teléfono. `null` = nunca los tocó: rigen los de omisión. */
class AccesosRapidosStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("nexara_accesos_rapidos", Context.MODE_PRIVATE)
    fun leer(): List<String>? = prefs.getString("claves", null)?.split(",")?.map { it.trim() }?.filter { it.isNotEmpty() }
    fun guardar(claves: List<String>) = prefs.edit().putString("claves", claves.joinToString(",")).apply()
}

/**
 * Los cuatro accesos del día en UNA fila de mosaicos verticales, cada uno con el color de SU módulo (A1 «Obra», Adam 20-12: «debería
 * tener accesos rápidos»): visibles sin bajar en 390×844, justo debajo de la tarjeta «Ahora». Con letra grande, lista de una columna.
 * Editables con «Editar».
 */
@Composable
fun AccesosRapidos(
    extras: List<CoreExtraModule>,
    onAbrir: (InicioV2Rules.Acceso) -> Unit,
    modifier: Modifier = Modifier,
    puedePedirMaterial: Boolean = true,
    puedeFacturar: Boolean = true,
    puesto: InicioV2Rules.Puesto = InicioV2Rules.Puesto.POR_MODULOS,
) {
    val context = LocalContext.current
    val store = remember(context) { AccesosRapidosStore(context) }
    var guardados by remember { mutableStateOf(store.leer()) }
    var editando by remember { mutableStateOf(false) }
    val haptics = rememberNxHaptics()
    val accesos = remember(guardados, extras, puedePedirMaterial, puedeFacturar, puesto) { InicioV2Rules.accesosEfectivos(guardados, extras, puedePedirMaterial, puedeFacturar, puesto) }
    val disponibles = remember(extras, puedePedirMaterial, puedeFacturar, puesto) { InicioV2Rules.accesosDisponibles(extras, puedePedirMaterial, puedeFacturar, puesto) }
    if (disponibles.isEmpty()) return

    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        // Título compacto (26 dp de alto); «Editar» conserva su zona táctil de 48 dp saliéndose del renglón (los mosaicos, que van encima, ganan el toque).
        Row(Modifier.fillMaxWidth().heightIn(min = 26.dp).padding(start = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Accesos rápidos",
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 19.sp),
                color = NxColors.Slate,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            Box(
                Modifier
                    .requiredHeight(NxMedidas.Tactil)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(role = Role.Button) { editando = true }
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Editar", color = NxColors.BrandDark, style = MaterialTheme.typography.labelMedium)
            }
        }
        if (LocalDensity.current.fontScale < 1.15f) {
            // Cuatro columnas de mosaico vertical: el ícono (36) arriba y el verbo en hasta dos renglones de 12 sp. Todos del mismo alto.
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max)) {
                accesos.forEach { acceso ->
                    val fuente = remember { MutableInteractionSource() }
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .heightIn(min = AltoAcceso)
                            .nxPresion(fuente)
                            .nxVidrio()
                            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClickLabel = acceso.etiqueta) {
                                haptics.tick()
                                onAbrir(acceso)
                            }
                            .padding(horizontal = 4.dp, vertical = 10.dp)
                            .semantics(mergeDescendants = true) { contentDescription = acceso.etiqueta },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        // Arriba, no al centro: los cuatro íconos quedan a la misma altura aunque un verbo ocupe un solo renglón.
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        DibujoDeAcceso(acceso, 30.dp)
                        Text(
                            acceso.etiqueta,
                            style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, lineHeight = 14.sp),
                            color = NxColors.Slate,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                    }
                }
                // Tres llenan la fila; con uno o dos, los huecos conservan el ancho de la columna (los mosaicos no se estiran).
                if (accesos.size < 3) repeat(InicioV2Rules.MAX_ACCESOS - accesos.size) { Spacer(Modifier.weight(1f)) }
            }
        } else {
            // Letra grande: una lista de una columna (a 2×2 «herramienta» no cabía y se cortaba a media palabra).
            NxGrupo(vidrio = true) {
                accesos.forEachIndexed { i, acceso ->
                    NxFila(
                        principal = acceso.etiqueta,
                        inicio = { DibujoDeAcceso(acceso, 40.dp) },
                        onClick = { haptics.tick(); onAbrir(acceso) },
                        separador = i < accesos.lastIndex,
                    )
                }
            }
        }
    }

    if (editando) {
        var elegidos by remember { mutableStateOf(accesos.map { it.clave }) }
        NxSheet(
            onDismiss = { editando = false },
            titulo = "Accesos rápidos",
            subtitulo = "Elige hasta ${InicioV2Rules.MAX_ACCESOS}",
            etiquetaAccion = "Listo",
            onAccion = {
                store.guardar(elegidos)
                guardados = elegidos
                editando = false
            },
        ) {
            disponibles.forEach { acceso ->
                val marcado = acceso.clave in elegidos
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = NxMedidas.Tactil)
                        .clickable(role = Role.Checkbox) {
                            elegidos = when {
                                marcado -> elegidos - acceso.clave
                                elegidos.size < InicioV2Rules.MAX_ACCESOS -> elegidos + acceso.clave
                                else -> elegidos
                            }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    DibujoDeAcceso(acceso, 46.dp)
                    Text(acceso.etiqueta, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Checkbox(checked = marcado, onCheckedChange = null)
                }
            }
        }
    }
}
