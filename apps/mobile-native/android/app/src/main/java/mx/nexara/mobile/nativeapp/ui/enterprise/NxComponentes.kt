package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Componentes únicos de la ronda 3 del capataz (04-12-2026), además de los de [NxDesign]:
 * pestañas de vista, navegador de periodo, nota de solo consulta, hoja modal y estado vacío.
 * Una pantalla no inventa su versión: usa estas.
 */

// ── Pestañas de vista (subrayado) ───────────────────────────────────────────

/**
 * Pestañas internas con subrayado, hasta 4, de igual ancho: sirven para elegir QUÉ vista del módulo
 * se ve (Existencias · Movimientos). Los chips quedan solo para filtrar DENTRO de la vista y nunca
 * hay dos filas de chips. La activa va en `brand-text` seminegrita con 2 dp de `brand` debajo; el
 * resto en `fg-2`. Divisor neutro de 1 px al pie. Alto táctil de 48. Con más de cuatro, la fila se desliza de lado
 * y cada pestaña toma el ancho de su nombre: ninguno se corta con «…».
 */
@Composable
fun NxTabs(
    options: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    /** Recuento opcional de cada pestaña, pegado a la etiqueta («Préstamos 3»). */
    conteos: List<Int?> = emptyList(),
) {
    // Línea aprobada 21-12 («Exacto de eso hablo», igual que iOS `NxUnderlineTabs`): chips como los de Chat, el elegido
    // en tinta; se deslizan si no caben.
    val c = NxTheme.colors
    Row(
        modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEachIndexed { i, label ->
            val on = i == selectedIndex
            val texto = conteos.getOrNull(i)?.let { "$label $it" } ?: label
            Box(
                modifier = Modifier
                    .heightIn(min = NxMedidas.AltoChip)
                    .clip(androidx.compose.foundation.shape.CircleShape)
                    .background(if (on) c.fg else c.card)
                    .border(1.dp, if (on) androidx.compose.ui.graphics.Color.Transparent else c.border, androidx.compose.foundation.shape.CircleShape)
                    .selectable(selected = on, role = Role.Tab, onClick = { onSelect(i) })
                    .padding(horizontal = 14.dp, vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    texto,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (on) c.surface else c.fg2,
                    maxLines = 1,
                )
            }
        }
    }
}

// ── Navegador de periodo ────────────────────────────────────────────────────

/**
 * «‹ periodo ›» centrado: el MISMO navegador de semana y de mes en toda la app. Flechas con área de
 * 48 dp; la que no se puede usar sigue visible en `fg-3` y dice por qué ([motivoSiguiente] /
 * [motivoAnterior], que lee TalkBack). [detalle] es una frase de apoyo de 13 bajo el periodo.
 */
@Composable
fun NxPeriodNavigator(
    etiqueta: String,
    onAnterior: () -> Unit,
    onSiguiente: () -> Unit,
    modifier: Modifier = Modifier,
    anteriorHabilitado: Boolean = true,
    siguienteHabilitado: Boolean = true,
    motivoAnterior: String? = null,
    motivoSiguiente: String? = null,
    detalle: String? = null,
    onEtiqueta: (() -> Unit)? = null,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        FlechaDePeriodo(
            icono = Icons.AutoMirrored.Outlined.KeyboardArrowLeft,
            descripcion = "Periodo anterior",
            habilitada = anteriorHabilitado,
            motivo = motivoAnterior,
            onClick = onAnterior,
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 4.dp)
                .clip(NxShapes.Pill)
                .then(
                    if (onEtiqueta != null) {
                        Modifier.clickable(onClickLabel = "Elegir fecha", role = Role.Button, onClick = onEtiqueta)
                    } else {
                        Modifier
                    },
                )
                .heightIn(min = NxMedidas.Tactil),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                // Una línea como en iPhone: «Esta semana · 30 nov – 6 dic»; si no cabe, baja a la segunda.
                val tenue = NxColors.Muted
                Text(
                    buildAnnotatedString {
                        append(etiqueta)
                        detalle?.takeIf { it.isNotBlank() }?.let {
                            withStyle(SpanStyle(color = tenue, fontWeight = FontWeight.Normal, fontSize = 13.sp)) { append(" · $it") }
                        }
                    },
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false).semantics { heading() },
                )
                // Si el periodo se puede elegir, lo dice un triangulito junto al rótulo (como un menú).
                if (onEtiqueta != null) {
                    Icon(
                        Icons.Outlined.ArrowDropDown,
                        contentDescription = null,
                        tint = NxColors.BrandDark,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
        FlechaDePeriodo(
            icono = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
            descripcion = "Periodo siguiente",
            habilitada = siguienteHabilitado,
            motivo = motivoSiguiente,
            onClick = onSiguiente,
        )
    }
}

@Composable
private fun FlechaDePeriodo(
    icono: ImageVector,
    descripcion: String,
    habilitada: Boolean,
    motivo: String?,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .then(if (habilitada) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .semantics {
                contentDescription = if (habilitada || motivo.isNullOrBlank()) descripcion else "$descripcion, no disponible: $motivo"
                if (!habilitada) disabled()
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icono,
            contentDescription = null,
            tint = if (habilitada) NxTheme.colors.brandText else NxColors.Muted.copy(alpha = 0.75f),
            modifier = Modifier.size(28.dp),
        )
    }
}

// ── Nota de solo consulta ───────────────────────────────────────────────────

/**
 * Lo que esta pantalla NO hace («Aquí solo consultas…»): una tarjeta `info` al pie, con su ícono, en
 * 13. No flota suelta en la lista: es una pieza del sistema, con superficie y borde.
 */
@Composable
fun NxInfoNote(texto: String, modifier: Modifier = Modifier) {
    NxCard(
        modifier = modifier,
        color = NxColors.InfoSoft,
        borderColor = NxColors.Info.copy(alpha = 0.3f),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                Icons.Outlined.Info,
                contentDescription = null,
                tint = NxColors.InfoText,
                modifier = Modifier.size(20.dp),
            )
            Text(
                texto,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Fg2,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

// ── Hoja modal única ────────────────────────────────────────────────────────

/**
 * La hoja modal de TODA la app: esquinas superiores de 16, asa, título de 17 centrado, margen de 16 y,
 * si hay acción, el botón primario abajo a todo lo ancho con «Cancelar» como texto debajo. Se abre en
 * el detent medio cuando el contenido es corto (no obliga a expandir). Las hojas con formulario largo
 * hacen scroll dentro; el botón queda fijo al pie.
 *
 * [titulo] `null` deja que el contenido ponga su propio encabezado (hojas con foto o ficha).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxSheet(
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    titulo: String? = null,
    subtitulo: String? = null,
    /** `true` para hojas con formulario largo que deben abrirse completas; por omisión, detent medio si el contenido es corto. */
    abrirCompleta: Boolean = false,
    /**
     * Alto fijo como fracción de la pantalla (p. ej. 0.88) para formularios cuyo contenido cambia de tamaño al cargar o al elegir: la hoja de Material no
     * vuelve a acomodarse cuando su contenido crece después de abrirse (el contenido se salía por abajo y la acción quedaba fuera de la vista). Con alto
     * fijo la hoja siempre mide lo mismo, no llega a la barra de estado y la acción queda abajo. `null`: se ajusta al contenido.
     */
    fraccionDeAlto: Float? = null,
    etiquetaAccion: String? = null,
    onAccion: (() -> Unit)? = null,
    accionHabilitada: Boolean = true,
    accionCargando: Boolean = false,
    /** Por qué la acción está apagada: se lee sobre el botón mientras no se pueda tocar (iOS `disabledReason`). */
    motivoDeshabilitada: String? = null,
    /** Segunda decisión, en texto de peligro bajo la primaria («Rechazar»). */
    etiquetaDestructiva: String? = null,
    onDestructiva: (() -> Unit)? = null,
    /** La salida, arriba a la izquierda como en iPhone. */
    etiquetaCancelar: String? = if (onAccion != null) "Cancelar" else "Cerrar",
    /** Barra propia fija abajo, para la hoja que no cabe en una sola acción («Asignar con IA»). */
    pie: (@Composable ColumnScope.() -> Unit)? = null,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = abrirCompleta || fraccionDeAlto != null),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        containerColor = NxColors.Card,
        dragHandle = { BottomSheetDefaults.DragHandle(color = NxColors.BorderStrong) },
        modifier = modifier,
    ) {
        NxHojaContenido(
            fraccionDeAlto = fraccionDeAlto,
            onDismiss = onDismiss,
            titulo = titulo,
            subtitulo = subtitulo,
            etiquetaAccion = etiquetaAccion,
            onAccion = onAccion,
            accionHabilitada = accionHabilitada,
            accionCargando = accionCargando,
            motivoDeshabilitada = motivoDeshabilitada,
            etiquetaDestructiva = etiquetaDestructiva,
            onDestructiva = onDestructiva,
            etiquetaCancelar = etiquetaCancelar,
            pie = pie,
            contenido = contenido,
        )
    }
}

/**
 * Lo de adentro de [NxSheet] (título centrado, contenido que se desplaza y la acción fija abajo), aparte del
 * contenedor modal para que las capturas en la JVM pinten la hoja COMPLETA, con su asa, y no solo su contenido.
 */
@Composable
internal fun NxHojaContenido(
    fraccionDeAlto: Float? = null,
    onDismiss: () -> Unit,
    titulo: String?,
    subtitulo: String?,
    etiquetaAccion: String?,
    onAccion: (() -> Unit)?,
    accionHabilitada: Boolean,
    accionCargando: Boolean,
    etiquetaDestructiva: String?,
    onDestructiva: (() -> Unit)?,
    etiquetaCancelar: String?,
    pie: (@Composable ColumnScope.() -> Unit)? = null,
    motivoDeshabilitada: String? = null,
    contenido: @Composable ColumnScope.() -> Unit,
) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .then(if (fraccionDeAlto != null) Modifier.fillMaxHeight(fraccionDeAlto) else Modifier)
                .navigationBarsPadding(),
        ) {
            if (titulo != null) {
                // Salida a la izquierda y título al centro, igual que la hoja de iPhone (`NxSheet.swift`).
                Box(
                    Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).padding(horizontal = NxMedidas.MargenLateral),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        titulo,
                        style = MaterialTheme.typography.titleMedium,
                        color = NxColors.Slate,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 80.dp).semantics { heading() },
                    )
                    etiquetaCancelar?.let {
                        Box(
                            Modifier
                                .align(Alignment.CenterStart)
                                .heightIn(min = NxMedidas.Tactil)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable(role = Role.Button, enabled = !accionCargando, onClick = onDismiss),
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Text(it, style = MaterialTheme.typography.bodyLarge, color = NxColors.BrandDark, maxLines = 1)
                        }
                    }
                }
                subtitulo?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral),
                    )
                }
                Spacer(Modifier.height(12.dp))
            }
            Column(
                modifier = Modifier
                    .weight(1f, fill = fraccionDeAlto != null)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = NxMedidas.MargenLateral),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                content = contenido,
            )
            if (pie != null) {
                HorizontalDivider(color = NxColors.Border)
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(top = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    content = pie,
                )
            } else if (onAccion != null && etiquetaAccion != null) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(top = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    motivoDeshabilitada?.takeIf { it.isNotBlank() && !accionHabilitada && !accionCargando }?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                        )
                    }
                    NxPrimaryButton(
                        text = etiquetaAccion,
                        onClick = onAccion,
                        enabled = accionHabilitada,
                        loading = accionCargando,
                    )
                    if (etiquetaDestructiva != null && onDestructiva != null) {
                        TextButton(onClick = onDestructiva, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                            Text(etiquetaDestructiva, color = NxColors.DangerText, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            } else if (titulo == null && etiquetaCancelar != null) {
                // Hoja de elegir (sin acción propia): siempre hay una salida a la vista, no solo el gesto de bajarla.
                Box(Modifier.fillMaxWidth().padding(top = 4.dp), contentAlignment = Alignment.Center) {
                    TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                        Text(etiquetaCancelar, color = NxColors.Fg2, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
}

// ── Estado vacío en su sitio ────────────────────────────────────────────────

/**
 * Coloca el contenido de un estado vacío con su ícono hacia el 35 % de la altura de la pantalla,
 * mida lo que mida lo que hay arriba (barra, pestañas, chips). Mide dónde cae el bloque la primera
 * vez y suma el espacio que falta; así el ícono queda al mismo nivel en Almacén, Gastos, Nómina…
 * Cambiar el espacio de arriba no mueve el punto de medida, por eso no hay bucle.
 */
@Composable
fun Modifier.nxCentradoAl35(): Modifier {
    val pantalla = LocalConfiguration.current.screenHeightDp.dp
    val densidad = androidx.compose.ui.platform.LocalDensity.current
    var arribaPx by remember { mutableStateOf<Float?>(null) }
    val objetivo = pantalla * 0.35f - 28.dp
    val falta = arribaPx?.let { with(densidad) { (objetivo - it.toDp()).coerceAtLeast(16.dp) } } ?: 16.dp
    return this
        .onGloballyPositioned { if (arribaPx == null) arribaPx = it.positionInWindow().y }
        .padding(top = falta)
}

/**
 * La misma hoja modal con las formas del sistema (esquinas superiores de 16, asa, superficie de tarjeta)
 * para las hojas que arman su propio contenido (formularios, fichas con foto). Reemplaza a
 * `ModalBottomSheet` suelto: una hoja no inventa su forma ni su color. Las hojas nuevas usan [NxSheet].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxModalSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    sheetState: androidx.compose.material3.SheetState = rememberModalBottomSheetState(),
    content: @Composable ColumnScope.() -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        containerColor = NxColors.Card,
        dragHandle = { BottomSheetDefaults.DragHandle(color = NxColors.BorderStrong) },
        modifier = modifier,
        content = content,
    )
}

/**
 * Del color ARGB que usan las reglas (rojo, ámbar, verde…) al tono del chip de estado. Así un estado que
 * las reglas pintaban como punto de color se escribe como chip con su palabra, sin tocar las reglas.
 */
fun nxTonoDeColor(argb: Long?): NxTone {
    if (argb == null) return NxTone.Neutral
    return when (nxFamiliaDeColor(argb)) {
        NxFamilia.ROJO -> NxTone.Danger
        NxFamilia.AMBAR -> NxTone.Warning
        NxFamilia.VERDE -> NxTone.Success
        NxFamilia.MARCA -> NxTone.Brand
        NxFamilia.AZUL, NxFamilia.MORADO -> NxTone.Info
        NxFamilia.GRIS -> NxTone.Neutral
    }
}
