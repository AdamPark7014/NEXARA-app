package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMapOptions
import com.google.android.gms.maps.model.BitmapDescriptor
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.MapStyleOptions
import com.google.maps.android.compose.CameraMoveStartedReason
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.MarkerState
import com.google.maps.android.compose.Polyline
import com.google.maps.android.compose.rememberCameraPositionState
import kotlin.math.abs
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

/*
 * El mapa de los módulos Actividades y Asistencia (A1 «Obra», Adam 20-12-2026: «mejora cada módulo por separado»). Es la hermana mayor de
 * [NxMapaInicio]: el mismo Google Maps con el mismo estilo claro y oscuro y los mismos pines, pero además
 *  · puede ser INTERACTIVO (la «Ruta del día» a pantalla completa: se arrastra y se acerca; con las franjas chicas sigue siendo «lite»),
 *  · dibuja una LÍNEA entre puntos (la ruta de las paradas, el recorrido de la jornada),
 *  · dibuja el CÍRCULO DE PRECISIÓN alrededor de la posición propia (los ±12 m de «Registrar entrada»),
 *  · resalta un pin elegido (la parada del carrusel) y avisa cuál se tocó.
 * Las paradas numeradas son pines de persona ([NxPinTipo.PERSONA]) con el número como «iniciales»: el mismo círculo de marca.
 * Robolectric no puede cargar Google Play Services: las capturas sustituyen el mapa por un dibujo con [LocalNxMapaModulo].
 */

/**
 * A qué se acerca el mapa cuando quien lo usa lo decide (el mapa del equipo a pantalla completa). La cámara solo se mueve cuando cambia
 * [clave]: así, al refrescar las posiciones cada 30 s, no se le quita a la persona el lugar que estaba mirando.
 */
data class NxEncuadre(val clave: String, val puntos: List<NxPuntoMapa>, val zoomUnPunto: Float = NxMapaMedidas.ZOOM_UN_PUNTO)

/** Lo que dibuja el mapa. */
data class NxMapaModuloSpec(
    val pines: List<NxPinMapa>,
    /** Línea que une estos puntos, en orden (ruta del día, recorrido). Menos de dos = sin línea. */
    val ruta: List<NxPuntoMapa> = emptyList(),
    /** Radio en metros del círculo alrededor del pin [NxPinTipo.PROPIA]; null = sin círculo. */
    val precisionM: Float? = null,
    /** Índice (en [pines]) del pin resaltado. */
    val seleccion: Int? = null,
    /** `true` = se mueve y se acerca (pantalla completa); `false` = imagen fija «lite» (franjas de una tarjeta). */
    val interactivo: Boolean = false,
    /** Encuadre propio; null = todos los pines y la ruta, como siempre. Con él, el mapa sale aunque no haya pines. */
    val encuadre: NxEncuadre? = null,
)

/** Medidas del círculo de precisión, a la vista de las pruebas. */
object NxMapaPrecision {
    /** Un círculo de menos de esto no se ve a zoom de calle: se dibuja de al menos 6 m. */
    const val RADIO_MINIMO_M = 6f

    /** Una precisión mayor a esto ya no dice dónde está la persona: no se dibuja el círculo. */
    const val RADIO_MAXIMO_M = 2_000f

    /** El radio que se dibuja para una precisión leída del GPS (null o inservible = sin círculo). */
    fun radio(precisionM: Float?): Float? {
        val p = precisionM ?: return null
        if (p.isNaN() || p <= 0f || p > RADIO_MAXIMO_M) return null
        return maxOf(p, RADIO_MINIMO_M)
    }
}

/**
 * Cómo se dibuja el mapa de los módulos: en la app, Google Maps ([NxMapaModuloGoogle]); las capturas de la JVM lo sustituyen por un dibujo
 * propio. El cuarto parámetro avisa el índice del pin tocado.
 */
val LocalNxMapaModulo = staticCompositionLocalOf<@Composable (NxMapaModuloSpec, Modifier, PaddingValues, ((Int) -> Unit)?) -> Unit> {
    { spec, modifier, relleno, alTocar -> NxMapaModuloGoogle(spec, modifier, relleno, alTocar) }
}

/**
 * El mapa con sus pines. [relleno] aparta del encuadre y del logo de Google lo que va encima (chips, carrusel). Sin pines no pinta nada.
 */
@Composable
fun NxMapaModulo(
    spec: NxMapaModuloSpec,
    modifier: Modifier = Modifier,
    relleno: PaddingValues = PaddingValues(),
    alTocarPin: ((Int) -> Unit)? = null,
) {
    LocalNxMapaModulo.current(spec, modifier, relleno, alTocarPin)
}

private val MARCA_LINEA = Color(0xFF168570)
private val CIELO_PRECISION = Color(0xFF3AA9CC)

@Composable
internal fun NxMapaModuloGoogle(spec: NxMapaModuloSpec, modifier: Modifier, relleno: PaddingValues, alTocarPin: ((Int) -> Unit)?) {
    val encuadre = spec.encuadre?.takeIf { it.puntos.isNotEmpty() }
    if (spec.pines.isEmpty() && encuadre == null) return
    val oscuro = NxTheme.colors.isDark
    val estilo = remember(oscuro) { MapStyleOptions(if (oscuro) NxMapaEstilos.OSCURO else NxMapaEstilos.CLARO) }
    val puntos = if (encuadre != null) {
        remember(encuadre.clave) { encuadre.puntos.distinct() }
    } else {
        remember(spec.pines, spec.ruta) { (spec.pines.map { it.punto } + spec.ruta).distinct() }
    }
    val propiedades = remember(estilo) { MapProperties(mapStyleOptions = estilo) }
    val interfaz = remember(spec.interactivo) {
        MapUiSettings(
            compassEnabled = false,
            indoorLevelPickerEnabled = false,
            mapToolbarEnabled = false,
            myLocationButtonEnabled = false,
            rotationGesturesEnabled = false,
            scrollGesturesEnabled = spec.interactivo,
            scrollGesturesEnabledDuringRotateOrZoom = spec.interactivo,
            tiltGesturesEnabled = false,
            zoomControlsEnabled = false,
            zoomGesturesEnabled = spec.interactivo,
        )
    }
    BoxWithConstraints(modifier) {
        val direccion = LocalLayoutDirection.current
        val libreAncho = maxWidth.value - relleno.calculateLeftPadding(direccion).value - relleno.calculateRightPadding(direccion).value
        val libreAlto = maxHeight.value - relleno.calculateTopPadding().value - relleno.calculateBottomPadding().value
        val margen = if (spec.pines.any { it.tipo != NxPinTipo.LUGAR && it.tipo != NxPinTipo.PROPIA }) 30f else 10f
        val zoom = remember(puntos, libreAncho, libreAlto, margen) {
            if (encuadre != null && puntos.size == 1) encuadre.zoomUnPunto else NxMapaMedidas.zoomPara(puntos, libreAncho, libreAlto, margen)
        }
        val centro = remember(puntos) { NxMapaMedidas.centro(puntos).let { LatLng(it.lat, it.lng) } }
        val camara = rememberCameraPositionState { position = CameraPosition.fromLatLngZoom(centro, zoom) }
        var cargado by remember { mutableStateOf(false) }
        val densidadMapa = LocalDensity.current.density
        // Con que el mapa exista basta: esperar a que bajen las calles dejaba, con mala señal, a la gente tapada por el panel de abajo.
        LaunchedEffect(centro, zoom, encuadre?.clave, libreAncho, libreAlto) {
            while (camara.projection == null) kotlinx.coroutines.delay(50)
            val destino = CameraUpdateFactory.newLatLngZoom(centro, zoom)
            if (encuadre == null) {
                runCatching { camara.move(destino) }
                return@LaunchedEffect
            }
            runCatching { camara.animate(destino, 500) }
            // Si este encuadre ya no es el vigente, aquí termina. Si Google cortó la animación a medias, se llega sin ella; si la
            // cortó la persona moviendo el mapa, se queda donde lo dejó.
            currentCoroutineContext().ensureActive()
            val llego = abs(camara.position.zoom - zoom) < 0.05f &&
                abs(camara.position.target.latitude - centro.latitude) < 1e-4 && abs(camara.position.target.longitude - centro.longitude) < 1e-4
            if (!llego && camara.cameraMoveStartedReason != CameraMoveStartedReason.GESTURE) runCatching { camara.move(destino) }
            if (camara.cameraMoveStartedReason != CameraMoveStartedReason.GESTURE) {
                runCatching {
                    centrarEnLoLibre(camara, centro, libreAncho, libreAlto, relleno.calculateLeftPadding(direccion).value, relleno.calculateTopPadding().value, densidadMapa)
                }
            }
        }
        // La parada elegida en el carrusel se acerca al centro sin cambiar el zoom que la persona dejó.
        LaunchedEffect(spec.seleccion, cargado) {
            val pin = spec.seleccion?.let { spec.pines.getOrNull(it) } ?: return@LaunchedEffect
            if (cargado && spec.interactivo && encuadre == null) runCatching { camara.animate(CameraUpdateFactory.newLatLng(LatLng(pin.punto.lat, pin.punto.lng))) }
        }
        val fotos = rememberFotosDePines(spec.pines)
        GoogleMap(
            modifier = Modifier.matchParentSize(),
            cameraPositionState = camara,
            googleMapOptionsFactory = { GoogleMapOptions().liteMode(!spec.interactivo) },
            properties = propiedades,
            uiSettings = interfaz,
            contentPadding = relleno,
            onMapLoaded = { cargado = true },
        ) {
            val densidad = LocalDensity.current.density
            if (spec.ruta.size >= 2) {
                Polyline(
                    points = spec.ruta.map { LatLng(it.lat, it.lng) },
                    color = MARCA_LINEA.copy(alpha = 0.85f),
                    width = 4f * densidad,
                    zIndex = 0.5f,
                )
            }
            val radio = NxMapaPrecision.radio(spec.precisionM)
            val propio = spec.pines.firstOrNull { it.tipo == NxPinTipo.PROPIA }
            if (radio != null && propio != null) {
                Circle(
                    center = LatLng(propio.punto.lat, propio.punto.lng),
                    radius = radio.toDouble(),
                    fillColor = CIELO_PRECISION.copy(alpha = 0.18f),
                    strokeColor = CIELO_PRECISION.copy(alpha = 0.70f),
                    strokeWidth = 2f,
                    zIndex = 0.6f,
                )
            }
            spec.pines.forEachIndexed { i, pin ->
                val elegido = spec.seleccion == i
                val foto = pin.fotoUrl?.let { fotos[it] }
                val icono = remember(pin.tipo, pin.iniciales, pin.tinta, foto, densidad, elegido) { iconoModulo(pin, densidad, elegido, foto) }
                Marker(
                    state = remember(pin.punto) { MarkerState(position = LatLng(pin.punto.lat, pin.punto.lng)) },
                    icon = icono,
                    alpha = pin.alpha,
                    anchor = if (pin.tipo == NxPinTipo.LUGAR) androidx.compose.ui.geometry.Offset(0.5f, 1f) else androidx.compose.ui.geometry.Offset(0.5f, 0.5f),
                    zIndex = when {
                        elegido -> 3f
                        pin.tipo == NxPinTipo.PROPIA -> 2f
                        else -> 1f
                    },
                    onClick = {
                        alTocarPin?.invoke(i)
                        alTocarPin != null
                    },
                )
            }
        }
        if (!spec.interactivo && alTocarPin == null) NxCapaSinGoogleMaps(Modifier.matchParentSize())
    }
}

private fun iconoModulo(pin: NxPinMapa, densidad: Float, elegido: Boolean, foto: Bitmap?): BitmapDescriptor? {
    if (pin.tinta != null) return iconoDe(pin, densidad, foto, if (elegido) RETRATO_ELEGIDO_DP else RETRATO_GRANDE_DP, elegido)
    val esParada = pin.tipo == NxPinTipo.PERSONA && !pin.iniciales.isNullOrBlank()
    if (!esParada || !elegido) return iconoDe(pin, densidad)
    return runCatching { BitmapDescriptorFactory.fromBitmap(circuloElegido(densidad, pin.iniciales.orEmpty())) }.getOrNull()
}

/** La parada elegida: más grande, en el verde hondo del botón de marca y con un halo claro. */
private fun circuloElegido(densidad: Float, texto: String): Bitmap {
    val lado = (44 * densidad).toInt().coerceAtLeast(12)
    val bitmap = Bitmap.createBitmap(lado, lado, Bitmap.Config.ARGB_8888)
    val lienzo = Canvas(bitmap)
    val pintura = Paint(Paint.ANTI_ALIAS_FLAG)
    val centro = lado / 2f
    pintura.color = 0x55168570
    lienzo.drawCircle(centro, centro, centro, pintura)
    pintura.color = android.graphics.Color.WHITE
    lienzo.drawCircle(centro, centro, centro * 0.72f, pintura)
    pintura.color = 0xFF0E5A4A.toInt()
    lienzo.drawCircle(centro, centro, centro * 0.72f - 2.5f * densidad, pintura)
    pintura.color = android.graphics.Color.WHITE
    pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    pintura.textAlign = Paint.Align.CENTER
    pintura.textSize = lado * 0.34f
    val base = centro - (pintura.descent() + pintura.ascent()) / 2f
    lienzo.drawText(texto.take(2), centro, base, pintura)
    return bitmap
}

// ── Chips que van sobre el mapa ─────────────────────────────────────────────

/**
 * Una pastilla de vidrio casi opaco para poner sobre un mapa (estado, precisión, «GPS activo»): se lee sobre cualquier mosaico, claro u
 * oscuro. Lleva su ícono opcional y no se corta: una línea con «…».
 */
@Composable
fun NxChipMapa(
    texto: String,
    modifier: Modifier = Modifier,
    icono: ImageVector? = null,
    color: Color = Color.Unspecified,
    /** Punto de estado antes del texto («Ahora · En curso», «En tiempo»). */
    punto: Color? = null,
) {
    val c = NxTheme.colors
    val tinta = if (color == Color.Unspecified) c.fg else color
    Row(
        modifier
            .clip(NxShapes.Pill)
            .background(c.card.copy(alpha = 0.96f))
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (punto != null) Box(Modifier.size(8.dp).background(punto, CircleShape))
        if (icono != null) Icon(icono, contentDescription = null, tint = if (color == Color.Unspecified) c.brandText else color, modifier = Modifier.size(14.dp))
        Text(texto, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = tinta, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** El ícono por omisión de un chip de lugar. */
val NxIconoLugarMapa: ImageVector get() = Icons.Outlined.Place
