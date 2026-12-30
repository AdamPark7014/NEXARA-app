package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoLugarMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPalette
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

/*
 * Piezas del detalle de actividad v2 (`.ai/ui-maquetas/movil-actividad.html`):
 * cabecera compacta, tarjeta del sitio, tira de datos, lista de pasos de evidencia
 * y el dock inferior. Todas leen el tema ([NxTheme]) para que el modo oscuro funcione.
 */

/** Color de categoría por tipo de actividad (acentos del logotipo; es color de TIPO, no de estado). */
fun categoryColor(coreKind: String?, c: NxPalette): Color = when (coreKind?.trim()?.lowercase()) {
    "obra" -> c.categoryOrange
    "proyecto" -> c.categorySky
    "comercial" -> c.categoryMagenta
    "servicio" -> c.categoryCctv
    else -> c.brand
}

/**
 * Chip plano de color libre (lo importa Inicio). Para estados usa [NxStatusChip]: este no
 * garantiza contraste, así que el texto va en el color que se le pase y el fondo al 12 %.
 */
@Composable
fun NxChip(
    text: String,
    color: Color,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    dot: Boolean = false,
) {
    Row(
        modifier = modifier
            .clip(NxShapes.Pill)
            .background(color.copy(alpha = 0.12f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (dot) Box(Modifier.size(7.dp).clip(CircleShape).background(color))
        if (icon != null) Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
        Text(text, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = color, maxLines = 1)
    }
}

/**
 * Cabecera compacta: título, una fila con la señal de estado (y, si aplica, «Urgente» o
 * «Despacho») y una sola línea de datos (tipo · folio · quién la asignó). Antes eran tres
 * renglones de chips, un título de hasta tres líneas y dos renglones de metadatos: una quinta
 * parte de la pantalla antes de ver el trabajo. El plan contra el real vive en la tira de datos.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ActivityHeaderV2(
    detail: ActivityDto,
    sesion: SesionActividad?,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val estado: Pair<String, NxTone> = when {
        sesion?.enPausa == true -> "En pausa" to NxTone.Warning
        sesion?.enCurso == true -> "En curso" to NxTone.Brand
        else -> {
            val ui = CoreActivityRules.estatusUi(detail.estatus)
            ui.label to ActividadesUx.tonoDeEstatus(ui)
        }
    }
    // Solo lo que pide mirar: en tiempo no necesita un chip más.
    val luz = ActivitySemaforo.luz(detail.semaforo)?.takeIf { it.clave != ActivitySemaforo.VERDE }
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            detail.titulo?.takeIf { it.isNotBlank() }
                ?: detail.anNumber?.takeIf { it.isNotBlank() }
                ?: "Actividad #${detail.id}",
            style = MaterialTheme.typography.titleMedium,
            color = c.fg,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            NxStatusChip(estado.first, estado.second)
            luz?.let { NxStatusChip(it.etiqueta, ActividadesUx.tonoDe(it.color)) }
            if (CoreActivityRules.isUrgent(detail.prioridad)) NxStatusChip("Urgente", NxTone.Danger)
            if (detail.assignmentCharge == "despacho") NxStatusChip("Despacho", NxTone.Brand, icon = NxGlyph.DISPATCH.icon)
        }
        val meta = listOfNotNull(
            CoreActivityRules.kindLabel(detail.coreKind, detail.ticketTypeCustom),
            detail.anNumber?.takeIf { it.isNotBlank() }?.let { "Folio $it" },
            ActivitySemaforo.asignadaPorTexto(detail.asignadoPor?.nombre),
        ).joinToString(" · ")
        if (meta.isNotBlank()) {
            NxIconText(
                text = meta,
                icon = CoreActivityRules.kindGlyph(detail.coreKind).icon,
                fontSize = 13.sp,
                color = c.muted,
                iconSize = 16.dp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Dónde es el trabajo (A1 «Obra», Adam 20-12-2026): con coordenadas en `destino`, el mapa del lugar con tu posición si la app ya la tiene,
 * la dirección y «Cómo llegar» con el botón de marca; sin ellas, la tarjeta de antes (cliente, sucursal y «Cómo llegar» a la búsqueda por
 * dirección). Si el cliente trae teléfono o correo, «Contacto en sitio» con Llamar, WhatsApp y Correo (los mismos botones de Cliente).
 */
@Composable
fun ActivityPlaceCard(
    detail: ActivityDto,
    onOpenMap: (String) -> Unit,
    modifier: Modifier = Modifier,
    /** Última posición conocida de la persona (si ya dio permiso); null = solo el pin del lugar. */
    posicion: NxPuntoMapa? = null,
) {
    val c = NxTheme.colors
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val titulo = detail.client?.name?.takeIf { it.isNotBlank() } ?: detail.branchName?.takeIf { it.isNotBlank() } ?: return
    val sub = listOfNotNull(
        detail.branchName?.takeIf { it.isNotBlank() && it != titulo },
        detail.branchCity?.takeIf { it.isNotBlank() },
        detail.branchState?.takeIf { it.isNotBlank() },
    ).joinToString(" · ").ifBlank { detail.branchAddress?.takeIf { it.isNotBlank() } ?: "" }
    // Coordenadas de la sucursal si las hay; si no, su dirección o el nombre del lugar: «Cómo llegar» siempre que haya algo que buscar.
    val direccion = listOfNotNull(detail.branchAddress, detail.branchCity, detail.branchState).filter { it.isNotBlank() }.joinToString(", ")
    val mapa = CoreActivityRules.mapsUrl(detail.branchLatitude, detail.branchLongitude)
        ?: ContactoRules.comoLlegar(null, null, direccion, titulo)
    val destino = InicioMapaRules.destinoDe(detail)
    val telefono = detail.client?.contactPhone?.takeIf { it.isNotBlank() }
    val correo = detail.client?.contactEmail?.takeIf { it.isNotBlank() }
    NxCard(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        if (destino != null) {
            val pines = remember(destino, posicion) {
                InicioMapaRules.puntosAhora(destino.punto, posicion).map { p ->
                    if (p == destino.punto) NxPinMapa(p, NxPinTipo.LUGAR, titulo = titulo) else NxPinMapa(p, NxPinTipo.PROPIA, titulo = "Tu posición")
                }
            }
            val cerca = ActividadesPremiumRules.distanciaDeTi(posicion, destino.punto)
            Box(Modifier.fillMaxWidth().height(148.dp)) {
                NxMapaModulo(
                    spec = NxMapaModuloSpec(pines = pines),
                    modifier = Modifier.matchParentSize().clearAndSetSemantics { },
                    relleno = PaddingValues(top = 12.dp, bottom = 40.dp),
                )
                Box(
                    Modifier
                        .matchParentSize()
                        .clickable(onClickLabel = InicioMapaRules.etiquetaComoLlegar(titulo), role = Role.Button) { abrirComoLlegar(contexto, destino.punto, titulo) }
                        .semantics { contentDescription = "Mapa de $titulo${cerca?.let { ". $it" }.orEmpty()}" },
                )
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp).align(Alignment.BottomStart),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    (destino.direccion ?: direccion.ifBlank { null })?.let {
                        NxChipMapa(it, Modifier.weight(1f, fill = false).clearAndSetSemantics { }, icono = NxIconoLugarMapa)
                    }
                    Spacer(Modifier.weight(1f))
                    cerca?.let { NxChipMapa(it, Modifier.clearAndSetSemantics { }) }
                }
            }
        }
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (destino == null) {
                    Box(
                        modifier = Modifier.size(44.dp).background(c.infoSoft, RoundedCornerShape(NxDimens.ControlRadius)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Outlined.Place, contentDescription = null, tint = c.infoText, modifier = Modifier.size(22.dp))
                    }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(titulo, style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (sub.isNotBlank()) {
                        Text(sub, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
                if (mapa != null && destino == null) {
                    Button(
                        onClick = { onOpenMap(mapa) },
                        colors = ButtonDefaults.buttonColors(containerColor = c.brandSoft, contentColor = c.brandText),
                        shape = NxShapes.Button,
                        modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                        contentPadding = PaddingValues(horizontal = 14.dp),
                    ) {
                        Icon(Icons.Outlined.Navigation, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Cómo llegar", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            if (destino != null) {
                NxBotonMarca(
                    text = "Cómo llegar",
                    onClick = { abrirComoLlegar(contexto, destino.punto, titulo) },
                    icon = Icons.Outlined.Navigation,
                    compacto = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (telefono != null || correo != null) {
                Text(
                    "CONTACTO EN SITIO",
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.8.sp, fontWeight = FontWeight.SemiBold),
                    color = c.fg2,
                )
                contactoEnSitio(detail.client?.contactName, conTelefono = telefono != null, cliente = detail.client?.name)?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                mx.nexara.mobile.nativeapp.ui.console.util.NxContactoAcciones(telefono = telefono, correo = correo, direccion = null)
            }
        }
    }
}

/** A quién buscar al llegar: «Laura Ríos», «Laura Ríos · sin teléfono registrado» o «Sin teléfono registrado». Null si el teléfono va sin nombre. */
internal fun contactoEnSitio(nombre: String?, conTelefono: Boolean, cliente: String? = null): String? {
    // El nombre del cliente ya está arriba: repetirlo no dice a quién buscar.
    val quien = nombre?.trim()?.takeIf { it.isNotEmpty() && !it.equals(cliente?.trim(), ignoreCase = true) }
    return when {
        conTelefono -> quien
        quien != null -> "$quien · sin teléfono registrado"
        else -> "Sin teléfono registrado"
    }
}

/** Plan, real y entrega (o la hora de inicio real). Vacía si no se sabe ninguno. */
internal fun datosDeLaTira(detail: ActivityDto, sesion: SesionActividad?, conTiempo: Boolean): List<Pair<String, String>> {
    val plan = CoreActivityRules.formatMinutes(detail.minutosPlan)
    val real = CoreActivityRules.formatMinutes(detail.minutosReales)
    // Con hora compromiso («Entregar a más tardar»), la hora es lo que importa en el día.
    val entrega = CoreActivityKinds.horaCompromisoDe(detail.fechaInicio, detail.fechaMaxima, detail.periodo != null)
        ?.let { "Antes de $it" }
        // Lo mismo que dice Inicio («hoy 17:00»).
        ?: EquipoEstado.entrega(detail.fechaInicio, detail.fechaMaxima, detail.periodo != null).takeIf { it.isNotEmpty() }
        ?: detail.fechaEntregaEsperada?.takeIf { it.isNotBlank() }?.let { NxFormat.date(it) }
    val desde = sesion?.sesionAbiertaDesde?.let { CoreActivityRules.formatClock(it) }?.takeIf { it != "—" }
    val corriendo = desde.takeIf { sesion?.enCurso == true }
    val celdas = listOfNotNull(
        ("Plan" to plan).takeIf { !conTiempo },
        if (corriendo != null) "Desde" to corriendo else ("Real" to real).takeIf { !conTiempo },
        "Entrega" to (entrega ?: "—"),
    )
    return if (celdas.all { it.second == "—" }) emptyList() else celdas
}

/** Tira de tres datos: plan, real y entrega (o la hora de inicio real). */
@Composable
fun ActivityFactsStrip(
    detail: ActivityDto,
    sesion: SesionActividad?,
    modifier: Modifier = Modifier,
    /** La tarjeta «Tiempo» ya enseña plan y real: aquí queda desde cuándo corre y la entrega. */
    conTiempo: Boolean = false,
) {
    val c = NxTheme.colors
    val celdas = datosDeLaTira(detail, sesion, conTiempo)
    if (celdas.isEmpty()) return
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(c.card)
            .border(1.dp, c.border, shape)
            .height(IntrinsicSize.Min),
    ) {
        celdas.forEachIndexed { i, (etiqueta, valor) ->
            if (i > 0) VerticalDivider(color = c.borderSubtle)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(etiqueta, style = MaterialTheme.typography.labelSmall, color = c.fg2, maxLines = 1)
                Text(
                    valor,
                    style = MaterialTheme.typography.titleSmall,
                    color = if (valor == "—") c.muted else c.fg,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Lista de pasos de evidencia: hecho · actual · pendiente, con avance arriba. */
@Composable
fun ActivityStepsCard(
    pasos: List<ActivityDockRules.Paso>,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (pasos.isEmpty()) return
    val c = NxTheme.colors
    val hechos = ActivityDockRules.hechos(pasos)
    NxCard(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Pasos de evidencia", style = MaterialTheme.typography.titleMedium, color = c.fg, modifier = Modifier.weight(1f))
                Text("$hechos de ${pasos.size}", style = MaterialTheme.typography.labelMedium, color = c.fg2)
            }
            LinearProgressIndicator(
                progress = { if (pasos.isEmpty()) 0f else hechos.toFloat() / pasos.size },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(999.dp)),
                color = c.brand,
                trackColor = c.sunken,
                drawStopIndicator = {},
            )
        }
        pasos.forEachIndexed { i, paso ->
            HorizontalDivider(color = c.borderSubtle)
            val actual = paso.estado == ActivityDockRules.PasoEstado.ACTUAL
            val hecho = paso.estado == ActivityDockRules.PasoEstado.HECHO
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = NxMedidas.Tactil)
                    .background(if (actual) c.brandSoft.copy(alpha = 0.6f) else Color.Transparent)
                    .clickable(onClick = onOpen)
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // Indicador de PASO, no de opción: círculo con el número (pendiente y actual) o la
                // palomita (hecho). Un círculo vacío se lee como un botón de radio.
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(
                            when {
                                hecho -> c.successSoft
                                actual -> c.brand
                                else -> c.sunken
                            },
                        )
                        .then(if (!hecho && !actual) Modifier.border(1.dp, c.borderStrong, CircleShape) else Modifier),
                    contentAlignment = Alignment.Center,
                ) {
                    when {
                        hecho -> Icon(Icons.Outlined.Check, contentDescription = "Hecho", tint = c.successText, modifier = Modifier.size(18.dp))
                        else -> Text(
                            "${i + 1}",
                            style = MaterialTheme.typography.labelLarge,
                            color = if (actual) Color.White else c.fg2,
                        )
                    }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(
                        paso.label,
                        style = MaterialTheme.typography.titleSmall,
                        color = if (hecho || actual) c.fg else c.fg2,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(paso.detalle, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (actual) {
                    NxStatusChip("Sigue", NxTone.Brand)
                } else {
                    Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = c.muted)
                }
            }
        }
    }
}

/** Acción secundaria del dock. */
data class DockSecondary(
    val label: String,
    val icon: ImageVector? = null,
    val enabled: Boolean = true,
    val onClick: () -> Unit,
)

/**
 * Dock inferior fijo, compacto: UNA acción primaria a 50 dp al alcance del pulgar; la secundaria
 * va en contorno (a su lado si su palabra es corta, debajo si no) y la ayuda es una línea
 * pequeña con su ícono. Antes eran dos botones de 56 dp y una frase: una quinta parte de la
 * pantalla.
 */
@Composable
fun ActivityDock(
    label: String,
    onPrimary: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    hint: String? = null,
    error: String? = null,
    secondary: List<DockSecondary> = emptyList(),
) {
    val c = NxTheme.colors
    // Una sola secundaria con palabra corta cabe junto a la primaria: ahorra un renglón entero.
    // Si la primaria trae el avance en un segundo renglón («Tomar fotos / 2 de 4») se dice en una línea
    // («Tomar fotos · 2 de 4») y necesita todo el ancho.
    val textoPrimario = label.replace("\n", " · ")
    // En tableta caben todas al lado: dos pisos de botones se comían el detalle.
    val ancho = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    val ancha = ancho >= 840 || (ancho >= 600 && secondary.size <= 2)
    val enFila = secondary.isNotEmpty() && (ancha || secondary.size == 1 && secondary.first().label.length <= 10 && textoPrimario.length <= 14)
    mx.nexara.mobile.nativeapp.ui.enterprise.NxLosaInferior(modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 12.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // A1 «Obra»: el botón principal del dock lleva el degradado de marca, como el de Inicio.
                NxBotonMarca(
                    text = textoPrimario,
                    onClick = onPrimary,
                    enabled = enabled,
                    loading = loading,
                    icon = icon,
                    modifier = Modifier.weight(if (enFila) 1.5f else 1f),
                )
                if (enFila) secondary.forEach { s ->
                    NxSecondaryButton(
                        text = s.label,
                        onClick = s.onClick,
                        enabled = s.enabled && !loading,
                        icon = s.icon,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            if (!enFila && secondary.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    secondary.forEach { s ->
                        NxSecondaryButton(
                            text = s.label,
                            onClick = s.onClick,
                            enabled = s.enabled && !loading,
                            icon = s.icon,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
            val nota = error ?: hint
            if (!nota.isNullOrBlank()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    if (error == null) {
                        Icon(
                            Icons.Outlined.Info,
                            contentDescription = null,
                            tint = c.muted,
                            modifier = Modifier.padding(top = 1.dp).size(14.dp),
                        )
                    }
                    Text(
                        nota,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (error != null) c.dangerText else c.muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
