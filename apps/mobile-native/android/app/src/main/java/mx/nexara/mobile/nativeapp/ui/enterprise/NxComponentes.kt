package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.activity.compose.BackHandler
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
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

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
    val fila = rememberScrollState()
    Row(
        modifier
            .fillMaxWidth()
            .nxDesvaneceSiSigue(fila)
            .horizontalScroll(fila)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEachIndexed { i, label ->
            val on = i == selectedIndex
            val texto = conteos.getOrNull(i)?.let { "$label $it" } ?: label
            Box(
                modifier = Modifier
                    .nxElegidoALaVista(on, fila)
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
                        Icons.Outlined.KeyboardArrowDown,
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

/** Lo que tarda en bajar una hoja que sí se cerró, con margen. */
private const val ESPERA_AL_CERRAR_MS = 600L

/**
 * La hoja modal de TODA la app, igual que la de iPhone (`NxSheet.swift`): fondo de pantalla con los grupos en blanco, asa
 * corta, «Cancelar» a la izquierda, título de 17 centrado, un filo y, si hay acción, el botón primario fijo abajo. Abre al
 * alto de su contenido y crece con él; el formulario largo se desplaza dentro.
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
    /** `false` solo para la hoja que debe detenerse a media pantalla; las demás abren al alto de su contenido, como en iPhone. */
    abrirCompleta: Boolean = true,
    /** Tope de alto como fracción de la pantalla (p. ej. 0.88). Lo corto mide lo que ocupa; `null`: hasta casi toda la pantalla. */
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
    /** Con algo capturado, ni jalar ni tocar afuera la cierran; «Cancelar» y el gesto de atrás llaman a [onDismiss], que pregunta. */
    protegida: Boolean = false,
    /** `false` cuando el contenido trae su propia lista con desplazamiento y márgenes («Nueva cotización»). */
    desplazable: Boolean = true,
    /** El id de lo que enseña esta hoja: en tableta acostada va en el panel derecho, junto a su lista ([NxListaConDetalle]). */
    idEnPanel: Long? = null,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    val muelle = LocalNxMuelle.current
    if (idEnPanel != null && muelle != null) {
        NxEnMuelle(muelle, idEnPanel, onCerrar = onDismiss) {
            NxHojaContenido(
                desplazable = desplazable,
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
                enPanel = true,
                contenido = contenido,
            )
        }
        return
    }
    // Con algo escrito tampoco se cierra sin querer. Las hojas de «Listo» no pierden nada: cambian lo de atrás al momento.
    val escrita = remember { NxHojaEscrita() }
    val pregunta = !protegida && onAccion != null && etiquetaAccion != "Listo" && escrita.conAlgo
    var preguntando by remember { mutableStateOf(false) }
    val salir: () -> Unit = { if (pregunta) preguntando = true else onDismiss() }
    val sinCerrar by rememberUpdatedState(protegida || accionCargando || pregunta)
    val permitir = remember { { valor: SheetValue -> valor != SheetValue.Hidden || !sinCerrar } }
    val estado = rememberModalBottomSheetState(skipPartiallyExpanded = abrirCompleta || fraccionDeAlto != null, confirmValueChange = permitir)
    // Si el contenido cambia de alto mientras la hoja sube (llegaron los datos), Material se queda en el alto viejo y el botón cae fuera,
    // o la da por cerrada sin avisar: no se ve, pero sigue encima y la pantalla no responde. Mientras siga aquí, tiene que verse.
    var alto by remember { mutableIntStateOf(0) }
    LaunchedEffect(estado) {
        snapshotFlow { alto to estado.targetValue }.conflate().collect { (medida, destino) ->
            if (medida == 0) return@collect
            // Bajando porque la cerraron: al terminar, quien la abrió la quita. Si sigue aquí, nadie la cerró.
            if (destino == SheetValue.Hidden) {
                val volvio = withTimeoutOrNull(ESPERA_AL_CERRAR_MS) { snapshotFlow { estado.targetValue }.first { it != SheetValue.Hidden } }
                if (volvio != null) return@collect
            }
            try {
                when (destino) {
                    SheetValue.Expanded -> estado.expand()
                    SheetValue.Hidden -> estado.show()
                    SheetValue.PartiallyExpanded -> Unit
                }
            } catch (e: CancellationException) {
                // La tomó el dedo o la animación de Material: solo se sale si la hoja ya se fue.
                currentCoroutineContext().ensureActive()
            }
        }
    }
    // En tableta la acción va arriba a la derecha, como en iPad: abajo se comía dos renglones del formulario.
    val ventana = nxVentana()
    val accionArriba = nxVentanaDeEscritorio() && titulo != null && pie == null && etiquetaDestructiva == null &&
        onAccion != null && (etiquetaAccion?.length ?: 0) in 1..ACCION_ARRIBA_MAXIMO
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = estado,
        shape = NxFormaHoja,
        containerColor = nxColorDeHoja(),
        dragHandle = { NxAsaDeHoja() },
        modifier = modifier,
        sheetMaxWidth = nxAnchoDeHoja(),
    ) {
        BackHandler(enabled = protegida || accionCargando || pregunta) { if (!accionCargando) salir() }
        if (preguntando) NxPreguntaSalir(onSalir = { preguntando = false; onDismiss() }, onSeguir = { preguntando = false })
        CompositionLocalProvider(LocalNxHojaEscrita provides escrita, LocalConfiguration provides ventana) {
            NxHojaContenido(
                modifier = Modifier.onSizeChanged { alto = it.height },
                desplazable = desplazable,
                fraccionDeAlto = fraccionDeAlto,
                onDismiss = salir,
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
                accionArriba = accionArriba,
                contenido = contenido,
            )
        }
    }
}

/** El ancho de la hoja: el de Material en el teléfono y uno de formulario cómodo en la tableta. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun nxAnchoDeHoja(): androidx.compose.ui.unit.Dp = if (nxVentanaDeEscritorio()) 760.dp else androidx.compose.material3.BottomSheetDefaults.SheetMaxWidth

/** Lo más largo que cabe junto al título sin apretarlo («Mandar a revisión»). */
private const val ACCION_ARRIBA_MAXIMO = 22

/**
 * Lo de adentro de [NxSheet] (título centrado, contenido que se desplaza y la acción fija abajo), aparte del
 * contenedor modal para que las capturas en la JVM pinten la hoja COMPLETA, con su asa, y no solo su contenido.
 */
@Composable
internal fun NxHojaContenido(
    modifier: Modifier = Modifier,
    desplazable: Boolean = true,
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
    /** La acción junto al título en vez de fija abajo (hoja de tableta). */
    accionArriba: Boolean = false,
    /** En el panel derecho es una ficha y no una hoja: título a la izquierda y una «X» a la derecha. */
    enPanel: Boolean = false,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    val motivo = motivoDeshabilitada?.takeIf { etiquetaAccion != null && it.isNotBlank() && !accionHabilitada && !accionCargando }
    CompositionLocalProvider(LocalNxVistaDeHoja provides LocalView.current) {
        Column(
            modifier = modifier
                .fillMaxWidth()
                .nxTopeDeAlto(fraccionDeAlto ?: TopeDeHoja)
                .navigationBarsPadding(),
        ) {
            if (titulo != null && enPanel) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = NxMedidas.MargenLateral, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        titulo,
                        style = MaterialTheme.typography.titleLarge,
                        color = NxColors.Slate,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    etiquetaCancelar?.let {
                        Box(
                            Modifier
                                .size(NxMedidas.Tactil)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable(role = Role.Button, enabled = !accionCargando, onClick = onDismiss)
                                .semantics { contentDescription = it },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Outlined.Close, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(22.dp))
                        }
                    }
                }
                HorizontalDivider(color = NxColors.Border)
            } else if (titulo != null) {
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
                        modifier = Modifier.padding(horizontal = if (accionArriba) 220.dp else 80.dp).semantics { heading() },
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
                    if (accionArriba && onAccion != null && etiquetaAccion != null) {
                        NxPrimaryButton(
                            text = etiquetaAccion,
                            onClick = onAccion,
                            modifier = Modifier.align(Alignment.CenterEnd),
                            enabled = accionHabilitada,
                            loading = accionCargando,
                            compacto = true,
                        )
                    }
                }
                if (accionArriba && motivo != null) {
                    Text(
                        motivo,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        textAlign = TextAlign.End,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(top = 4.dp),
                    )
                }
                Spacer(Modifier.height(4.dp))
                HorizontalDivider(color = NxColors.Border)
            }
            // El apoyo es la primera línea del contenido, a la izquierda, como en iPhone: la barra solo lleva la salida y el título.
            val apoyo: (@Composable () -> Unit)? = subtitulo?.takeIf { it.isNotBlank() }?.let {
                { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
            }
            if (desplazable) {
                val recorrido = rememberScrollState()
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        // Con más abajo, la orilla se desvanece: un campo rebanado a cuchillo parecía el final de la hoja.
                        .then(if (recorrido.canScrollForward) Modifier.nxDesvaneceAbajo(28.dp) else Modifier)
                        .verticalScroll(recorrido)
                        .padding(horizontal = NxMedidas.MargenLateral)
                        .padding(top = if (titulo != null) 16.dp else 4.dp, bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    apoyo?.invoke()
                    contenido()
                }
            } else {
                Column(Modifier.weight(1f).fillMaxWidth()) {
                    apoyo?.let { Box(Modifier.padding(horizontal = NxMedidas.MargenLateral).padding(top = 16.dp)) { it() } }
                    contenido()
                }
            }
            // En el panel de la tableta el pie es una tarjeta, como el de una actividad o un viático ([NxLosaInferior]): la banda recta
            // cortaba lo de arriba y se leía como otra pantalla.
            val formaDePie = RoundedCornerShape(20.dp)
            val marcoDePie = if (enPanel) {
                Modifier.fillMaxWidth().padding(horizontal = 12.dp).clip(formaDePie).background(NxTheme.colors.card)
                    .border(1.dp, NxTheme.colors.border, formaDePie).padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp)
            } else {
                Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(top = 12.dp)
            }
            if (pie != null) {
                if (!enPanel) HorizontalDivider(color = NxColors.Border)
                Column(
                    modifier = marcoDePie,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    content = pie,
                )
            } else if (accionArriba) {
                Unit
            } else if ((onAccion != null && etiquetaAccion != null) || (onDestructiva != null && etiquetaDestructiva != null)) {
                // Sin primaria, la de peligro va sola: antes no salía («Quitar» de un documento, «Anular», «Quitar del plan»).
                // El filo dice que arriba hay más por bajar: sin él, el último campo parecía cortado por el botón.
                if (desplazable && !enPanel) HorizontalDivider(color = NxColors.Border)
                Column(
                    modifier = marcoDePie,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    motivo?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                        )
                    }
                    if (onAccion != null && etiquetaAccion != null) {
                        NxPrimaryButton(
                            text = etiquetaAccion,
                            onClick = onAccion,
                            enabled = accionHabilitada,
                            loading = accionCargando,
                        )
                    }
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
            if (desplazable || pie != null) Spacer(Modifier.height(12.dp))
        }
    }
}

/** La vista de la hoja abierta. Un diálogo a pantalla completa que sale de ella (cámara, PDF) tiene otra: ahí ya no cuenta. */
private val LocalNxVistaDeHoja = staticCompositionLocalOf<android.view.View?> { null }

/** ¿Se pinta dentro de una hoja? Ahí el fondo lo pone la hoja y los grupos van en blanco con su filo ([NxGrupo]). */
@Composable
internal fun nxEnHoja(): Boolean = LocalNxVistaDeHoja.current.let { it != null && it === LocalView.current }

private const val TopeDeHoja = 0.94f

/** Las esquinas de la hoja, las mismas de iPhone (`NxRadius.l`). */
internal val NxFormaHoja = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)

/** El fondo de toda hoja: el de la pantalla en claro; en oscuro, entre el fondo y la tarjeta, para que campos y grupos resalten (iOS `NxColors.elevada`). */
@Composable
fun nxColorDeHoja(): androidx.compose.ui.graphics.Color = if (NxTheme.colors.isDark) NxDarkNeutros.Hoja else NxColors.Surface

/** El asa corta de iPhone, sin los 44 dp de aire de la de Material. */
@Composable
internal fun NxAsaDeHoja() {
    Box(Modifier.padding(top = 6.dp, bottom = 3.dp).size(width = 36.dp, height = 5.dp).clip(CircleShape).background(NxColors.BorderStrong.copy(alpha = 0.55f)))
}

/** Mide lo que ocupa el contenido, sin pasar de [fraccion] del alto disponible. */
private fun Modifier.nxTopeDeAlto(fraccion: Float): Modifier = layout { medible, limites ->
    val tope = if (limites.hasBoundedHeight) (limites.maxHeight * fraccion).toInt() else limites.maxHeight
    val puesto = medible.measure(limites.copy(minHeight = 0, maxHeight = tope))
    layout(puesto.width, puesto.height) { puesto.place(0, 0) }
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
        shape = NxFormaHoja,
        containerColor = nxColorDeHoja(),
        dragHandle = { NxAsaDeHoja() },
        modifier = modifier,
        sheetMaxWidth = nxAnchoDeHoja(),
        content = { CompositionLocalProvider(LocalNxVistaDeHoja provides LocalView.current) { content() } },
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
