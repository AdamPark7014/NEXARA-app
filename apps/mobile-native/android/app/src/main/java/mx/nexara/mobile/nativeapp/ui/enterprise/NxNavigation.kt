package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogWindowProvider
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.compose.dialog

private const val NxNavAnimMs = 220

/**
 * Teléfono acostado (ancho > alto y menos de 900 dp): la navegación pasa a un riel a la izquierda y las pantallas
 * raíz compactan su cabecera y reparten su contenido en dos columnas, porque de 390 dp de alto sobran ~150.
 */
@Composable
fun nxEsHorizontalCompacto(): Boolean {
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    return c.screenWidthDp > c.screenHeightDp && c.screenWidthDp < 900
}

/**
 * Pantallas anchas (Adam, 16-12-2026: «las pantallas que tenemos tienen Android… se ven bien raras porque no tienen
 * adaptabilidad»). Reglas puras en dp para probarlas sin Android (`NxAdaptableTest`):
 * - el riel lateral sustituye a la barra inferior en todo lo acostado y en todo lo que mida 600 dp o más (tableta,
 *   pantalla de la oficina), no solo en el teléfono acostado;
 * - desde 740 × 500 dp (toda tableta, parada o acostada; un teléfono acostado es más bajito) la app se ve como la web, sin barra
 *   lateral (Adam, 16-12-2026: «o sea así mira», con la captura de la web): barra de arriba, Inicio de cuadros y
 *   el chat en el orbe de la barra (`InicioEscritorio.kt`);
 * - Inicio reparte en dos columnas con el teléfono acostado y en cualquier pantalla de 840 dp o más;
 * - la cabecera se compacta solo cuando falta alto (acostado y menos de 500 dp), no en una pantalla grande;
 * - cuando sobran más de 80 dp sobre el tope (1000 dp en módulos, 560 en formularios), el contenido no se estira
 *   de orilla a orilla: va centrado con ese ancho legible.
 */
object NxAdaptable {
    const val ANCHO_RIEL = 600
    /** Toda tableta, también parada (la más chica mide 744): desde aquí la app se ve como la web y no cambia al girarla. */
    const val ANCHO_ESCRITORIO = 740
    const val ANCHO_DOS_COLUMNAS = 840
    const val ALTO_CORTO = 500
    /** Lo que tiene que sobrar sobre el tope para centrar; menos que eso se ve mejor a todo lo ancho. */
    const val HOLGURA_TOPE = 80
    /** El ancho máximo del contenido de los módulos en una pantalla ancha. */
    const val TOPE_CONTENIDO = 1000
    /** El de las pantallas de un solo formulario (entrar). */
    const val TOPE_FORMULARIO = 560
    /** La bienvenida: cada hoja con su ilustración. */
    const val TOPE_BIENVENIDA = 640

    fun usaRiel(anchoDp: Int, altoDp: Int): Boolean = anchoDp > altoDp || anchoDp >= ANCHO_RIEL
    /** Tableta grande o pantalla: como la web. Un teléfono grande acostado (915 × 412) sigue con riel. */
    fun modoEscritorio(anchoDp: Int, altoDp: Int): Boolean = anchoDp >= ANCHO_ESCRITORIO && altoDp >= ALTO_CORTO
    fun dosColumnas(anchoDp: Int, altoDp: Int): Boolean = anchoDp > altoDp || anchoDp >= ANCHO_DOS_COLUMNAS
    fun cabeceraCompacta(anchoDp: Int, altoDp: Int): Boolean = anchoDp > altoDp && altoDp < ALTO_CORTO
    /** null = ocupa todo el ancho (teléfono y tableta chica). */
    fun tope(anchoDp: Int, tope: Int = TOPE_CONTENIDO): Int? = if (anchoDp >= tope + HOLGURA_TOPE) tope else null
}

@Composable
fun nxUsaRiel(): Boolean {
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    return NxAdaptable.usaRiel(c.screenWidthDp, c.screenHeightDp)
}

@Composable
fun nxModoEscritorio(): Boolean {
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    return NxAdaptable.modoEscritorio(c.screenWidthDp, c.screenHeightDp)
}

@Composable
fun nxDosColumnas(): Boolean {
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    return NxAdaptable.dosColumnas(c.screenWidthDp, c.screenHeightDp)
}

@Composable
fun nxCabeceraCompacta(): Boolean {
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    return NxAdaptable.cabeceraCompacta(c.screenWidthDp, c.screenHeightDp)
}

/**
 * El contenido centrado con un ancho legible en pantallas anchas; en el teléfono no cambia nada. El fondo de los
 * lados es el de la app, así que se ve como una columna, igual que la web en un monitor.
 */
@Composable
fun NxAnchoLegible(
    modifier: Modifier = Modifier,
    tope: Int = NxAdaptable.TOPE_CONTENIDO,
    content: @Composable () -> Unit,
) {
    val ancho = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    val t = NxAdaptable.tope(ancho, tope)
    if (t == null) {
        androidx.compose.foundation.layout.Box(modifier) { content() }
    } else {
        androidx.compose.foundation.layout.Box(modifier, contentAlignment = androidx.compose.ui.Alignment.TopCenter) {
            androidx.compose.foundation.layout.Box(
                androidx.compose.ui.Modifier
                    .fillMaxHeight()
                    .widthIn(max = t.dp)
                    .fillMaxWidth(),
            ) { content() }
        }
    }
}

/**
 * Lo mismo que [NxAnchoLegible] como modificador, para un `NavHost` que ya vive en una fila: ocupa su lugar y, en
 * una pantalla ancha, se queda centrado con el tope.
 */
@Composable
fun Modifier.nxTopeLegible(tope: Int = NxAdaptable.TOPE_CONTENIDO): Modifier {
    val ancho = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    val t = NxAdaptable.tope(ancho, tope) ?: return this
    return this
        .wrapContentWidth(androidx.compose.ui.Alignment.CenterHorizontally)
        .widthIn(max = t.dp)
        .fillMaxWidth()
}

/** Tope de la escala de letra de las etiquetas de la barra inferior (ver [NxBottomTabBar]): 5 pestañas de 78 dp no admiten más. */
const val NxBarraEscalaMaxima = 1.0f

/** No transition — use for bottom-tab route switches. */
object NxNavTransitions {
    val noneEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition? =
        { EnterTransition.None }
    val noneExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition? =
        { ExitTransition.None }

    /**
     * Abrir un módulo o un detalle: el contenido crece desde el centro con un fundido (transición de
     * contenedor, ≈ 0.32 s); al volver, se encoge y se va. Con «quitar animaciones» solo un fundido corto.
     */
    val pushEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition? = {
        if (NxMovimientoGlobal.reducir) {
            fadeIn(animationSpec = tween(120))
        } else {
            fadeIn(animationSpec = tween(NxNavAnimMs)) +
                scaleIn(initialScale = 0.94f, animationSpec = tween(320, easing = androidx.compose.animation.core.FastOutSlowInEasing))
        }
    }
    val pushExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition? = {
        fadeOut(animationSpec = tween(if (NxMovimientoGlobal.reducir) 100 else 160))
    }
    val pushPopEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition? = {
        fadeIn(animationSpec = tween(if (NxMovimientoGlobal.reducir) 120 else 200))
    }
    val pushPopExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition? = {
        if (NxMovimientoGlobal.reducir) {
            fadeOut(animationSpec = tween(100))
        } else {
            fadeOut(animationSpec = tween(180)) +
                scaleOut(targetScale = 0.94f, animationSpec = tween(260, easing = androidx.compose.animation.core.FastOutSlowInEasing))
        }
    }

    /** Subtle fade for modal-style screens (forms, builders). */
    val modalEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition? = {
        fadeIn(animationSpec = tween(NxNavAnimMs))
    }
    val modalExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition? = {
        fadeOut(animationSpec = tween(NxNavAnimMs))
    }
}

enum class NxNavAnimStyle { Tab, Push, Modal }

/**
 * Un formulario que se abre como hoja ([NxSheet]) sobre la pantalla de donde sale, igual que en iPhone. Es un destino con su
 * propia ruta (conserva su estado y su `ViewModel`), pero debajo se sigue viendo la lista: la ventana que pone la
 * navegación queda vacía y sin velo, porque el velo es el de la hoja.
 */
fun NavGraphBuilder.nxHoja(route: String, content: @Composable (NavBackStackEntry) -> Unit) = dialog(route) { entry ->
    val ventana = (LocalView.current.parent as? DialogWindowProvider)?.window
    SideEffect { ventana?.setDimAmount(0f) }
    content(entry)
}

fun NavGraphBuilder.nxComposable(
    route: String,
    style: NxNavAnimStyle = NxNavAnimStyle.Tab,
    content: @Composable (NavBackStackEntry) -> Unit,
) {
    when (style) {
        NxNavAnimStyle.Tab -> composable(
            route = route,
            enterTransition = NxNavTransitions.noneEnter,
            exitTransition = NxNavTransitions.noneExit,
            popEnterTransition = NxNavTransitions.noneEnter,
            popExitTransition = NxNavTransitions.noneExit,
            content = { entry -> content(entry) },
        )
        NxNavAnimStyle.Push -> composable(
            route = route,
            enterTransition = NxNavTransitions.pushEnter,
            exitTransition = NxNavTransitions.pushExit,
            popEnterTransition = NxNavTransitions.pushPopEnter,
            popExitTransition = NxNavTransitions.pushPopExit,
            content = { entry -> content(entry) },
        )
        NxNavAnimStyle.Modal -> composable(
            route = route,
            enterTransition = { fadeIn(animationSpec = tween(NxNavAnimMs)) },
            exitTransition = { fadeOut(animationSpec = tween(NxNavAnimMs)) },
            popEnterTransition = { fadeIn(animationSpec = tween(NxNavAnimMs)) },
            popExitTransition = { fadeOut(animationSpec = tween(NxNavAnimMs)) },
            content = { entry -> content(entry) },
        )
    }
}

/**
 * PROPUESTA de la Ola 1 de UI/UX de teléfono (19-12-2026, punto 6): la pestaña activa de la barra inferior y del riel en el
 * verde de marca (ícono y letra en `brand-text`, indicador en `brand-soft`). Es REVERSIBLE con este único valor: en `false`
 * vuelve a la tinta de las maquetas del 16-12 (ícono y letra en `fg`, indicador un velo de tinta). Adam decide.
 */
const val BARRA_ACTIVA_EN_VERDE = true

/** Color del ícono y de la letra de la pestaña activa (ver [BARRA_ACTIVA_EN_VERDE]). */
@Composable
private fun nxPestanaActiva(): androidx.compose.ui.graphics.Color =
    if (BARRA_ACTIVA_EN_VERDE) NxTheme.colors.brandText else NxTheme.colors.fg

/** Indicador detrás del ícono de la pestaña activa: ninguno, como en iPhone (24-12); la activa se distingue por la letra verde y más gruesa. */
@Composable
private fun nxIndicadorActivo(): androidx.compose.ui.graphics.Color =
    if (BARRA_ACTIVA_EN_VERDE) androidx.compose.ui.graphics.Color.Transparent
    else if (NxTheme.colors.isDark) NxMaqueta.Oscuro.Elegido else NxMaqueta.Claro.Elegido

/** Las medidas de la barra flotante, las mismas de iPhone (`NxBarraFlotanteMedidas`). */
object NxBarraFlotanteMedidas {
    val Alto = 66.dp
    val Radio = 26.dp
    val Lado = 12.dp
    val Abajo = 10.dp
    /** Lo que se desvanece el contenido al llegar a la barra. */
    val Velo = 22.dp
}

/**
 * Barra inferior flotante (maqueta v4, 24-12-2026): una pieza de vidrio con esquinas redondas, el dibujo de color de cada destino y una
 * pastilla verde muy suave detrás del elegido. Espejo de `NxBarraFlotante.swift`.
 */
@Composable
fun NxBottomTabBar(
    tabs: List<NxBottomTab>,
    isSelected: (String) -> Boolean,
    onTabSelected: (String) -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    val c = NxTheme.colors
    val forma = RoundedCornerShape(NxBarraFlotanteMedidas.Radio)
    Row(
        Modifier
            .fillMaxWidth()
            // El contenido se desvanece al pasar por debajo: ninguna letra asoma cortada.
            .drawBehind {
                val velo = NxBarraFlotanteMedidas.Velo.toPx()
                drawRect(
                    Brush.verticalGradient(listOf(c.surface.copy(alpha = 0f), c.surface.copy(alpha = 0.94f)), startY = -velo, endY = size.height * 0.35f),
                    topLeft = Offset(0f, -velo),
                    size = Size(size.width, size.height + velo),
                )
            }
            .navigationBarsPadding()
            .padding(start = NxBarraFlotanteMedidas.Lado, end = NxBarraFlotanteMedidas.Lado, bottom = NxBarraFlotanteMedidas.Abajo)
            .then(
                if (c.isDark) Modifier else Modifier.shadow(
                    elevation = 14.dp,
                    shape = forma,
                    clip = false,
                    ambientColor = Color(0xFF0F172A).copy(alpha = 0.18f),
                    spotColor = Color(0xFF0F172A).copy(alpha = 0.28f),
                ),
            )
            .clip(forma)
            .background(c.card)
            .border(1.dp, c.border, forma)
            .height(NxBarraFlotanteMedidas.Alto)
            .padding(horizontal = 6.dp)
            .selectableGroup(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEach { tab ->
            val selected = isSelected(tab.route)
            val fuente = remember(tab.route) { MutableInteractionSource() }
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .nxPresion(fuente)
                    .selectable(selected = selected, interactionSource = fuente, indication = null, role = Role.Tab) {
                        if (!selected) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onTabSelected(tab.route)
                        }
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
            ) {
                Box(
                    Modifier
                        .size(width = 52.dp, height = 33.dp)
                        .background(if (selected) c.brandSoft else Color.Transparent, RoundedCornerShape(13.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    val badge = tab.badge
                    if (badge != null && badge > 0) {
                        BadgedBox(badge = { NxInsigniaPestana(badge, tab.badgeNeutro) }) {
                            NxIconoDePestana(tab, selected, tab.leida(badge))
                        }
                    } else {
                        NxIconoDePestana(tab, selected, tab.label)
                    }
                }
                // Cinco destinos de ~70 dp: la letra no crece más que esto; el nombre completo lo lee TalkBack.
                val d = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale = d.fontScale.coerceAtMost(NxBarraEscalaMaxima))) {
                    Text(
                        tab.label,
                        fontSize = 11.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (selected) c.fg else c.muted,
                        maxLines = 1,
                        softWrap = false,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Clip,
                    )
                }
            }
        }
    }
}

/**
 * Ícono de una pestaña activa: el relleno de verdad. `GridView` de Material se dibuja con cuadros
 * huecos incluso en «filled», así que «Más» (cuadrícula) se pinta con `Dashboard` relleno; el resto
 * usa el que traiga la pestaña.
 */
internal fun nxIconoRelleno(tab: NxBottomTab): ImageVector =
    if (tab.icon == Icons.Outlined.GridView || tab.selectedIcon == Icons.Filled.GridView) Icons.Filled.Dashboard
    else tab.selectedIcon ?: tab.icon

/** Ícono de una pestaña en reposo: de contorno (la cuadrícula de «Más» como `Dashboard` de contorno). */
internal fun nxIconoContorno(tab: NxBottomTab): ImageVector =
    if (tab.icon == Icons.Outlined.GridView) Icons.Outlined.Dashboard else tab.icon

data class NxBottomTab(
    val route: String,
    val icon: ImageVector,
    val label: String,
    val labelFontSize: TextUnit = TextUnit.Unspecified,
    /** Icono relleno cuando la pestaña está activa (si no se da, se repite [icon]). */
    val selectedIcon: ImageVector? = null,
    /** Conteo pendiente; `null` o 0 = sin insignia. */
    val badge: Int? = null,
    /** El conteo es de pendientes, no de no leídos: insignia neutra en vez de roja. */
    val badgeNeutro: Boolean = false,
    /** Dibujo de color de [NxIconoColor] (p. ej. «tab-inicio»): si lo hay, va en vez del ícono de Material (21-12). */
    val dibujo: String? = null,
) {
    /** Cómo la lee TalkBack con su insignia: «Actividades, 1 pendiente», «Chat, 3 sin leer». */
    fun leida(cuantos: Int): String = "$label, $cuantos " + if (!badgeNeutro) "sin leer" else if (cuantos == 1) "pendiente" else "pendientes"
}

/** El ícono de la pestaña: el dibujo de color si lo trae (mismo estilo que los módulos), o el de Material. */
@Composable
private fun NxIconoDePestana(tab: NxBottomTab, selected: Boolean, descripcion: String) {
    val dibujo = tab.dibujo
    if (dibujo != null && NxIconoColor.tiene(dibujo)) {
        NxIconoColorDibujo(
            dibujo,
            26.dp,
            Modifier
                .graphicsLayer { alpha = if (selected) 1f else 0.9f }
                .semantics { contentDescription = descripcion },
        )
    } else {
        Icon(if (selected) nxIconoRelleno(tab) else nxIconoContorno(tab), contentDescription = descripcion)
    }
}

/**
 * Riel de navegación para el teléfono horizontal: las mismas pestañas, a la izquierda y en columna, para no gastar
 * 80 dp de alto (de 390) en una barra inferior. El nombre completo sigue debajo de cada ícono.
 */
@Composable
fun NxRailTabs(
    tabs: List<NxBottomTab>,
    isSelected: (String) -> Boolean,
    onTabSelected: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    androidx.compose.material3.NavigationRail(modifier = modifier, containerColor = c.card, contentColor = c.fg) {
        androidx.compose.foundation.layout.Spacer(Modifier.height(4.dp))
        tabs.forEach { tab ->
            val selected = isSelected(tab.route)
            androidx.compose.material3.NavigationRailItem(
                selected = selected,
                onClick = { if (!selected) onTabSelected(tab.route) },
                icon = {
                    val badge = tab.badge
                    if (badge != null && badge > 0) {
                        BadgedBox(badge = {
                            NxInsigniaPestana(badge, tab.badgeNeutro)
                        }) { NxIconoDePestana(tab, selected, tab.leida(badge)) }
                    } else {
                        NxIconoDePestana(tab, selected, tab.label)
                    }
                },
                label = { Text(tab.label, style = MaterialTheme.typography.labelSmall, maxLines = 1, softWrap = false) },
                colors = androidx.compose.material3.NavigationRailItemDefaults.colors(
                    selectedIconColor = nxPestanaActiva(), selectedTextColor = nxPestanaActiva(), indicatorColor = nxIndicadorActivo(),
                    unselectedIconColor = c.fg2, unselectedTextColor = c.fg2,
                ),
            )
        }
    }
}


/**
 * Insignia de una pestaña. Rojo solo para lo no leído (convención de plataforma); un conteo de pendientes va en
 * gris pizarra, no en negro. Las dos llevan un aro del color de la barra para que no se funda con el ícono
 * relleno de la pestaña activa (antes el «3» negro se perdía sobre el ícono verde).
 */
@Composable
private fun NxInsigniaPestana(cuenta: Int, neutra: Boolean) {
    val c = NxTheme.colors
    Badge(
        modifier = Modifier.border(1.5.dp, c.card, CircleShape),
        containerColor = if (neutra) c.fg2 else c.danger,
        contentColor = if (neutra) c.card else Color.White,
    ) { Text(if (cuenta > 99) "99+" else cuenta.toString()) }
}
