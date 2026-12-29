package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.pow
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens

/*
 * Fase 0 del Inicio premium (20-12-2026). Las piezas comunes de la propuesta «Inicio premium» (A «Jornada» y B «Cabina» las
 * comparten): un fondo con profundidad sutil, superficies de vidrio discretas, el botón principal con degradado de marca y la
 * cabecera con el logo. Son del sistema de diseño (junto a NxModulo y NxBotonesMaterial) y se aplican SOLO en Inicio; el resto
 * de la app sigue con sus tarjetas y su botón de tinta hasta que Adam apruebe extenderlas.
 *
 * Sobre el «vidrio»: Compose no desenfoca lo que hay DETRÁS de una superficie (`Modifier.blur` desenfoca el contenido de la
 * propia superficie, y `RenderEffect` pide API 31). Y detrás de las tarjetas de Inicio solo hay un degradado suave, que desenfocado
 * se ve igual. Por eso el vidrio es translúcido sin desenfoque en TODAS las versiones: un relleno de la tarjeta al 72 % (62 % en
 * oscuro), filo de 1 dp y una sombra baja. En iOS es `.ultraThinMaterial`, el material nativo.
 */

/** Los números de la profundidad en un solo lugar (y a la vista de las pruebas de contraste). */
object NxProfundidad {
    // ── Fondo: dos luces suaves arriba, la verde de marca a la derecha y el cielo del logotipo a la izquierda ──
    val MarcaClaro = Color(0xFF168570)
    val CieloClaro = Color(0xFF3AA9CC)
    const val AlfaMarcaClaro = 0.17f
    const val AlfaCieloClaro = 0.13f
    val MarcaOscuro = Color(0xFF22D0AA)
    val CieloOscuro = Color(0xFF3AA9CC)
    const val AlfaMarcaOscuro = 0.20f
    const val AlfaCieloOscuro = 0.16f

    // ── Vidrio ──
    const val AlfaVidrioClaro = 0.89f
    const val AlfaVidrioOscuro = 0.62f

    // ── Botón de marca: de arriba abajo, del verde de marca a uno más hondo. Con letra blanca TODA la franja da ≥ 4.5:1. ──
    val BotonArriba = Color(0xFF148469)
    val BotonMedio = Color(0xFF117A62)
    val BotonAbajo = Color(0xFF0F6E59)
    val BotonLetra = Color.White
    /** Alto del botón principal del día (el mismo de iPhone): se toca con el pulgar y con guantes. */
    val BotonAlto: Dp = 50.dp
    /** Variante de una fila o una tarjeta chica (como «Registrar entrada» dentro de la jornada). */
    val BotonAltoCompacto: Dp = 48.dp

    /** Luminancia relativa WCAG de un color opaco. */
    fun luminancia(c: Color): Double {
        fun canal(v: Float): Double {
            val x = v.toDouble()
            return if (x <= 0.03928) x / 12.92 else ((x + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * canal(c.red) + 0.7152 * canal(c.green) + 0.0722 * canal(c.blue)
    }

    /** Contraste WCAG (1 a 21) entre dos colores opacos. */
    fun contraste(a: Color, b: Color): Double {
        val la = luminancia(a)
        val lb = luminancia(b)
        return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
    }

    /** `fondo` pintado a [alfa] sobre `base`: lo que se ve de una capa translúcida (para medir el contraste de lo que va encima). */
    fun mezclar(fondo: Color, alfa: Float, base: Color): Color = Color(
        red = fondo.red * alfa + base.red * (1f - alfa),
        green = fondo.green * alfa + base.green * (1f - alfa),
        blue = fondo.blue * alfa + base.blue * (1f - alfa),
    )
}

// ── Fondo ───────────────────────────────────────────────────────────────────

/**
 * El fondo de Inicio con profundidad: el fondo de página de siempre y, encima, dos luces radiales muy suaves en la parte de
 * arriba (la verde de marca desde la esquina derecha, el cielo del logotipo desde la izquierda). Se queda quieto detrás del
 * desplazamiento. Claro y oscuro con su propia intensidad; sin animación.
 */
@Composable
fun Modifier.nxFondoProfundo(): Modifier = if (nxSobreFondoDeLaApp() || nxEnHoja()) this else nxLuzDeFondo()

/** La vista de la ventana cuyo armazón ya pinta la luz de fondo ([NxConFondoDeLaApp]). Un diálogo o una hoja tienen otra vista: ahí no aplica. */
private val LocalNxVistaConFondo = androidx.compose.runtime.staticCompositionLocalOf<android.view.View?> { null }

@Composable
private fun nxSobreFondoDeLaApp(): Boolean {
    val vista = LocalNxVistaConFondo.current
    return vista != null && vista === androidx.compose.ui.platform.LocalView.current
}

/** Lo de adentro va sobre la luz de fondo del armazón: cabeceras y pantallas no pintan la suya y no se ve ninguna costura. */
@Composable
fun NxConFondoDeLaApp(contenido: @Composable () -> Unit) {
    androidx.compose.runtime.CompositionLocalProvider(
        LocalNxVistaConFondo provides androidx.compose.ui.platform.LocalView.current,
        content = contenido,
    )
}

/** El color de fondo de una pantalla: transparente sobre la luz del armazón, la superficie lisa en cualquier otro lado. */
@Composable
fun nxColorDeFondo(): Color = if (nxSobreFondoDeLaApp() || nxEnHoja()) Color.Transparent else NxTheme.colors.surface

@Composable
fun Modifier.nxFondoDePantalla(): Modifier = if (nxSobreFondoDeLaApp() || nxEnHoja()) this else this.background(NxTheme.colors.surface)

@Composable
internal fun Modifier.nxLuzDeFondo(altoDePantalla: androidx.compose.ui.unit.Dp? = null): Modifier {
    val c = NxTheme.colors
    val base = c.surface
    val marca = (if (c.isDark) NxProfundidad.MarcaOscuro else NxProfundidad.MarcaClaro)
        .copy(alpha = if (c.isDark) NxProfundidad.AlfaMarcaOscuro else NxProfundidad.AlfaMarcaClaro)
    val cielo = (if (c.isDark) NxProfundidad.CieloOscuro else NxProfundidad.CieloClaro)
        .copy(alpha = if (c.isDark) NxProfundidad.AlfaCieloOscuro else NxProfundidad.AlfaCieloClaro)
    return this.drawBehind {
        drawRect(base)
        val ancho = size.width
        val alto = altoDePantalla?.toPx() ?: size.height
        // El mismo tono con alfa 0 al final: pasar por «transparente negro» deja un halo gris en el borde de la luz.
        drawRect(
            Brush.radialGradient(
                colors = listOf(marca, marca.copy(alpha = 0f)),
                center = Offset(ancho, -alto * 0.03f),
                radius = ancho * 1.05f,
            ),
        )
        drawRect(
            Brush.radialGradient(
                colors = listOf(cielo, cielo.copy(alpha = 0f)),
                center = Offset(-ancho * 0.08f, alto * 0.02f),
                radius = ancho * 0.9f,
            ),
        )
    }
}

/** En las pantallas sin barra superior (Inicio): lo que se desplaza se esconde al llegar a la hora, en vez de encimarse. */
@Composable
fun NxTapaLaHora(modifier: Modifier = Modifier) {
    val alto = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.dp
    Box(modifier.fillMaxWidth().nxLuzDeFondo(alto).statusBarsPadding())
}

// ── Vidrio ──────────────────────────────────────────────────────────────────

/**
 * Superficie de vidrio discreta: la tarjeta translúcida con un filo de 1 dp (en claro, además, una sombra baja y larga).
 * Va sobre [nxFondoProfundo]; sobre un fondo liso se ve como una tarjeta normal un poco más ligera. El texto de adentro
 * usa los mismos tokens de siempre (`fg`, `fg2`, `muted`): sobre el vidrio siguen dando ≥ 4.5:1.
 */
@Composable
fun Modifier.nxVidrio(shape: Shape = NxShapes.Card): Modifier {
    val c = NxTheme.colors
    val relleno = c.card.copy(alpha = if (c.isDark) NxProfundidad.AlfaVidrioOscuro else NxProfundidad.AlfaVidrioClaro)
    return this
        .nxSombraTarjeta(shape)
        .clip(shape)
        .background(relleno)
        .border(1.dp, c.borderSubtle, shape)
}

/** La sombra baja y larga de una tarjeta sobre la página; en oscuro no se ve y manda el filo. */
@Composable
fun Modifier.nxSombraTarjeta(shape: Shape = NxShapes.Card): Modifier =
    if (NxTheme.colors.isDark) {
        this
    } else {
        this.shadow(
            elevation = 4.dp,
            shape = shape,
            clip = false,
            ambientColor = Color(0xFF0F172A).copy(alpha = 0.06f),
            spotColor = Color(0xFF0F172A).copy(alpha = 0.12f),
        )
    }

/** La tarjeta de la maqueta v4 en listas y grupos: fondo de tarjeta, filo fino y sombra baja. */
@Composable
fun Modifier.nxTarjeta(shape: Shape = NxShapes.Card): Modifier = this
    .nxSombraTarjeta(shape)
    .clip(shape)
    .background(NxTheme.colors.card)
    .border(1.dp, NxTheme.colors.borderSubtle, shape)

/** La tarjeta de vidrio: lo que [NxCard] es a la tarjeta lisa. Con [onClick] toda la tarjeta se toca. */
@Composable
fun NxTarjetaVidrio(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    shape: Shape = NxShapes.Card,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val base = modifier.fillMaxWidth().nxVidrio(shape)
    Column(
        (if (onClick != null) base.clickable(role = Role.Button, onClick = onClick) else base).padding(contentPadding),
        content = content,
    )
}

// ── Botón principal de marca ────────────────────────────────────────────────

/**
 * El botón principal del día con el degradado de marca (de [NxProfundidad.BotonArriba] a [NxProfundidad.BotonAbajo]), letra
 * blanca ≥ 4.5:1 en toda la franja, 50 dp de alto (48 con [compacto]), el radio único de botón, un filo de luz arriba y una
 * sombra verde baja. Mismo contrato que [NxPrimaryButton]: se hunde al presionar, `loading` lo cambia por el indicador, y
 * apagado queda en gris legible (no en un verde pálido). Uno solo por zona.
 */
@Composable
fun NxBotonMarca(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier.fillMaxWidth(),
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    compacto: Boolean = false,
) {
    val forma = NxShapes.Boton
    val fuente = remember { MutableInteractionSource() }
    val alto = if (compacto) NxProfundidad.BotonAltoCompacto else NxProfundidad.BotonAlto
    val pinta = enabled || loading
    val relieve = if (pinta) {
        Modifier
            .shadow(
                elevation = 8.dp,
                shape = forma,
                clip = false,
                ambientColor = NxProfundidad.BotonMedio.copy(alpha = 0.30f),
                spotColor = NxProfundidad.BotonMedio.copy(alpha = 0.55f),
            )
            .background(
                Brush.verticalGradient(listOf(NxProfundidad.BotonArriba, NxProfundidad.BotonMedio, NxProfundidad.BotonAbajo)),
                forma,
            )
            .border(
                1.dp,
                Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.32f), Color.White.copy(alpha = 0f))),
                forma,
            )
    } else {
        Modifier
    }
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        interactionSource = fuente,
        shape = forma,
        elevation = null,
        modifier = modifier.nxPresion(fuente).heightIn(min = alto).then(relieve),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent,
            contentColor = NxProfundidad.BotonLetra,
            // Cargando se queda verde (con el indicador); apagado de verdad, gris con contraste AA.
            disabledContainerColor = if (loading) Color.Transparent else NxColors.Border,
            disabledContentColor = if (loading) NxProfundidad.BotonLetra else NxColors.Fg2,
        ),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = if (compacto) 8.dp else 12.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = NxProfundidad.BotonLetra)
            Spacer(Modifier.width(10.dp))
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(
            text,
            style = MaterialTheme.typography.labelLarge,
            fontSize = if (compacto) 15.sp else 16.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

// ── Cabecera con el logo ────────────────────────────────────────────────────

/**
 * La cabecera de Inicio con la marca: el logo real de NEXARA a la izquierda, la fecha y el saludo grande, y a la derecha la
 * campana (la misma de todas las pantallas raíz, con su insignia, sobre un círculo de vidrio) y la cara de quien usa la app.
 * Acostado, una sola línea de 56 con el logo de 28. El saludo es el encabezado para TalkBack; el logo es decorativo.
 */
@Composable
fun NxCabeceraMarca(
    saludo: String,
    fecha: String,
    unreadCount: Int,
    onOpenNotifications: () -> Unit,
    modifier: Modifier = Modifier,
    nombre: String? = null,
    fotoUrl: String? = null,
    onAvatar: (() -> Unit)? = null,
    /** En tableta la barra de arriba ya trae el logo, la campana y la foto: aquí queda solo el saludo. */
    soloSaludo: Boolean = false,
) {
    val c = NxTheme.colors
    val compacta = nxCabeceraCompacta()
    val acciones: @Composable () -> Unit = {
        if (!soloSaludo) Row(Modifier.offset(x = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            // El círculo de vidrio es de 44; la campana, su hueco de 48 con la insignia fuera del recorte.
            Box(Modifier.size(NxMedidas.Tactil), contentAlignment = Alignment.Center) {
                Box(Modifier.size(44.dp).nxVidrio(CircleShape))
                NxBellButton(unreadCount = unreadCount, onClick = onOpenNotifications)
            }
            if (nombre != null) {
                Box(
                    Modifier
                        .size(NxMedidas.Tactil)
                        .clip(CircleShape)
                        .then(if (onAvatar != null) Modifier.clickable(role = Role.Button, onClick = onAvatar) else Modifier),
                    contentAlignment = Alignment.Center,
                ) { NxAvatar(nombre, fotoUrl = fotoUrl, lado = 40.dp) }
            }
        }
    }
    if (compacta) {
        Row(
            modifier = modifier.fillMaxWidth().statusBarsPadding().heightIn(min = 56.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!soloSaludo) LogoNexara(28.dp)
            Text(
                saludo,
                fontFamily = LetraNexara,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = c.fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            Text(fecha, fontSize = 13.sp, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            acciones()
        }
        return
    }
    Row(
        modifier = modifier.fillMaxWidth().statusBarsPadding().padding(top = 8.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (!soloSaludo) LogoNexara(40.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(fecha, fontSize = 13.sp, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                saludo,
                fontFamily = LetraNexara,
                fontSize = 30.sp,
                lineHeight = 36.sp,
                fontWeight = FontWeight.Bold,
                color = c.fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
        }
        acciones()
    }
}

/**
 * El logotipo real, de frente y sin deformar: el emblema de `logo_nexara` (el de la pantalla de acceso y del Inicio de escritorio)
 * recortado a 384 px en `drawable-nodpi/logo_nexara_emblema.png`. El arte completo mide 3544 px: en `drawable` se escala por
 * densidad al decodificarlo (a xxhdpi, 10 632 px y 452 MB) y el lienzo lo rechaza («trying to draw too large»); además trae
 * «NEXARA» en blanco debajo, que a 40 dp no se lee. Va en su baldosa marina (token oscuro), como en el acceso.
 */
@Composable
private fun LogoNexara(lado: Dp) {
    Box(
        modifier = Modifier.size(lado).clip(RoundedCornerShape(lado * 0.26f)).background(NxTokens.Dark.Bg),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(R.drawable.logo_nexara_emblema),
            contentDescription = null,
            modifier = Modifier.size(lado * 0.9f),
            contentScale = ContentScale.Fit,
        )
    }
}

// ── Anillo con brillo (A1 «Obra») ───────────────────────────────────────────

/**
 * Las partes del anillo del día, en un sitio y sin dibujar nada (a la vista de las pruebas).
 */
object NxAnilloMedidas {
    /** El cielo del logotipo: el anillo interior (la evidencia), con su luz propia. */
    val Cielo = Color(0xFF3AA9CC)
    val CieloClaro = Color(0xFF7CCBE3)
    /** El teal claro del logotipo: arranque del degradado del anillo exterior (el mismo de `NxAnilloEnVivo`). */
    val Teal = Color(0xFF1FB89A)

    /** El grosor del anillo exterior, proporcional al tamaño: ~8,5 % del diámetro. */
    fun grosorExterior(tamano: Dp): Dp = (tamano.value * 0.085f).dp
    /** El interior, más fino. */
    fun grosorInterior(tamano: Dp): Dp = (tamano.value * 0.052f).dp

    /**
     * «36 min» → («36», «min»); «2 h» → («2», «h»); «1 h 05 min» → («1:05», «h»). Lo que no encaja (la hora de una actividad
     * programada, «—») se queda entero y sin unidad. La cifra va grande en el centro del anillo y la unidad pequeña debajo.
     */
    fun partirTiempo(texto: String): Pair<String, String> {
        Regex("""^(\d+) h (\d{2}) min$""").matchEntire(texto)?.let { return "${it.groupValues[1]}:${it.groupValues[2]}" to "h" }
        Regex("""^(\d+) (min|h)$""").matchEntire(texto)?.let { return it.groupValues[1] to it.groupValues[2] }
        return texto to ""
    }
}

/**
 * El anillo grande de la tarjeta «Ahora» (A1 «Obra», que Adam eligió el 20-12): dos trazos concéntricos con brillo. El exterior es
 * el tiempo corrido contra el plan (teal → verde de marca, ámbar si ya se pasó); el interior, más fino y del cielo del logotipo,
 * es la evidencia (pasos hechos de los que lleva la actividad). Al aparecer los trazos crecen desde cero en 0,8 s. El brillo
 * son tres pasadas del mismo trazo, más anchas y más tenues (sin `blur` ni `RenderEffect`: no dependen de la versión de
 * Android). Sin plan o sin evidencia el trazo correspondiente no se dibuja: queda la pista. En el centro va [contenido]
 * (la cifra del tiempo). Sin porcentaje: la cifra y el plan ya lo dicen (Ola 2, 19-12).
 */
@Composable
fun NxAnilloBrillo(
    avanceTiempo: Float?,
    avanceEvidencia: Float?,
    modifier: Modifier = Modifier,
    excedida: Boolean = false,
    tamano: Dp = 140.dp,
    contenido: @Composable BoxScope.() -> Unit,
) {
    val c = NxTheme.colors
    val tiempoFinal = (avanceTiempo ?: 0f).coerceIn(0f, 1f)
    val evidenciaFinal = (avanceEvidencia ?: 0f).coerceIn(0f, 1f)
    val tiempo = remember { Animatable(0f) }
    val evidencia = remember { Animatable(0f) }
    LaunchedEffect(tiempoFinal) { tiempo.animateTo(tiempoFinal, tween(durationMillis = 800, easing = FastOutSlowInEasing)) }
    LaunchedEffect(evidenciaFinal) { evidencia.animateTo(evidenciaFinal, tween(durationMillis = 800, easing = FastOutSlowInEasing)) }
    val pista = c.borderStrong.copy(alpha = if (c.isDark) 0.30f else 0.26f)
    val brand = c.brand
    val ambar = c.warning
    Box(modifier.size(tamano).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(tamano)) {
            val gE = NxAnilloMedidas.grosorExterior(tamano).toPx()
            val gI = NxAnilloMedidas.grosorInterior(tamano).toPx()
            // Lugar para que el brillo (hasta 2,4 veces el grosor) no se corte en el borde del lienzo.
            val margen = gE * 1.2f
            // Los óvalos se miden por la línea central del trazo: el exterior, a medio grosor del margen; el interior, más
            // adentro por medio grosor de cada uno y el espacio entre los dos.
            val centroE = Offset(margen + gE / 2, margen + gE / 2)
            val ladoE = size.width - 2 * margen - gE
            val ajuste = gE / 2 + gap(gE) + gI / 2
            val centroI = Offset(centroE.x + ajuste, centroE.y + ajuste)
            val ladoI = ladoE - 2 * ajuste
            // Pistas.
            drawArc(pista, 0f, 360f, false, topLeft = centroE, size = Size(ladoE, ladoE), style = Stroke(width = gE))
            drawArc(pista, 0f, 360f, false, topLeft = centroI, size = Size(ladoI, ladoI), style = Stroke(width = gI))
            // Trazos con brillo: el sweep arranca en 0° (derecha); se gira el lienzo −90° para empezar arriba.
            rotate(-90f) {
                trazoConBrillo(
                    barrido = 360f * tiempo.value,
                    arriba = if (excedida) ambar else NxAnilloMedidas.Teal,
                    abajo = if (excedida) ambar else brand,
                    grosor = gE,
                    topLeft = centroE,
                    lado = ladoE,
                )
                trazoConBrillo(
                    barrido = 360f * evidencia.value,
                    arriba = NxAnilloMedidas.CieloClaro,
                    abajo = NxAnilloMedidas.Cielo,
                    grosor = gI,
                    topLeft = centroI,
                    lado = ladoI,
                )
            }
        }
        contenido()
    }
}

private fun gap(grosorExterior: Float): Float = grosorExterior * 0.55f

/** Un arco con su cabo redondo y tres pasadas de brillo detrás (más anchas y más tenues). */
private fun androidx.compose.ui.graphics.drawscope.DrawScope.trazoConBrillo(
    barrido: Float,
    arriba: Color,
    abajo: Color,
    grosor: Float,
    topLeft: Offset,
    lado: Float,
) {
    if (barrido <= 0f) return
    val fin = (barrido / 360f).coerceAtLeast(0.05f)
    fun pincel(alfa: Float) = Brush.sweepGradient(
        0f to arriba.copy(alpha = alfa),
        fin to abajo.copy(alpha = alfa),
        1f to abajo.copy(alpha = alfa),
    )
    // Brillo: de la pasada más ancha y tenue a la más cercana.
    listOf(2.4f to 0.08f, 1.8f to 0.12f, 1.35f to 0.20f).forEach { (ancho, alfa) ->
        drawArc(pincel(alfa), 0f, barrido, false, topLeft = topLeft, size = Size(lado, lado), style = Stroke(width = grosor * ancho, cap = StrokeCap.Round))
    }
    drawArc(pincel(1f), 0f, barrido, false, topLeft = topLeft, size = Size(lado, lado), style = Stroke(width = grosor, cap = StrokeCap.Round))
}
