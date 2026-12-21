package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMapOptions
import com.google.android.gms.maps.model.BitmapDescriptor
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.MapStyleOptions
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.MarkerState
import com.google.maps.android.compose.rememberCameraPositionState

/*
 * El mapa chico de Inicio (A1 «Obra», Adam 20-12-2026: «me gusta mucho por el tema de la geolocalización del mapa embebido»).
 * Mapa REAL de Google Maps en modo «lite» (una imagen estática del mapa, sin gestos ni zoom; barato en batería y en memoria),
 * con la clave que ya usa la app (`GOOGLE_MAPS_API_KEY` en el manifiesto). Se usa en dos sitios: la franja de la tarjeta «Ahora»
 * del técnico (el lugar de la actividad y su posición) y el mini mapa de dirección (el equipo en campo). Claro y oscuro con su
 * estilo propio, para que el mapa no deslumbre en un Inicio oscuro. Los gestos NO viven aquí: quien lo usa pone encima la capa que se toca.
 */

/** Un punto de la Tierra (grados). */
data class NxPuntoMapa(val lat: Double, val lng: Double)

enum class NxPinTipo {
    /** El lugar de la actividad (alfiler de marca). */
    LUGAR,

    /** Dónde está la persona (punto azul del cielo del logotipo). */
    PROPIA,

    /** Una persona del equipo (círculo de marca con sus iniciales). */
    PERSONA,

    /** Persona con una actividad atrasada (círculo rojo). */
    PERSONA_ATRASADA,

    /** Persona sin actividad (círculo ámbar). */
    PERSONA_SIN_ACTIVIDAD,
}

data class NxPinMapa(
    val punto: NxPuntoMapa,
    val tipo: NxPinTipo,
    /** Nombre (solo lo lee TalkBack del contenedor; el mapa lite no tiene globos). */
    val titulo: String? = null,
    /** Hasta dos letras dentro del círculo de una persona. */
    val iniciales: String? = null,
)

/**
 * Medidas del encuadre, a la vista de las pruebas. El zoom se calcula aquí (Mercator, en dp) y no con `newLatLngBounds`: esa llamada falla o
 * ignora el margen cuando el mapa es una franja baja con relleno, y aquí el margen y el área libre se conocen exactamente.
 */
object NxMapaMedidas {
    /** Zoom de calle con un solo punto: ~700 m de ancho en un teléfono. */
    const val ZOOM_UN_PUNTO = 16f

    /** Con varios puntos muy cercanos el encuadre nunca pasa de aquí (a zoom 21 solo se verían las losetas del piso). */
    const val ZOOM_MAXIMO = 17f

    /** Con puntos muy lejanos (otra ciudad) no se aleja más: seguiría sin decir nada. */
    const val ZOOM_MINIMO = 5f

    /** Lado del mundo a zoom 0, en dp (Google Maps usa mosaicos de 256 dp). */
    private const val MUNDO_DP_ZOOM_0 = 256.0

    private fun mercator(latGrados: Double): Double {
        val lat = Math.toRadians(latGrados.coerceIn(-85.0, 85.0))
        return Math.log(Math.tan(Math.PI / 4 + lat / 2))
    }

    /** El centro de la caja que contiene a los puntos. */
    fun centro(puntos: List<NxPuntoMapa>): NxPuntoMapa = NxPuntoMapa(
        lat = (puntos.maxOf { it.lat } + puntos.minOf { it.lat }) / 2,
        lng = (puntos.maxOf { it.lng } + puntos.minOf { it.lng }) / 2,
    )

    /**
     * El zoom con el que todos los [puntos] caben en un área de [anchoDp] × [altoDp] dejando [margenDp] por cada lado (lo que miden los
     * pines). Un solo punto, o puntos encimados, = [ZOOM_UN_PUNTO]. Nunca más de [ZOOM_MAXIMO] ni menos de [ZOOM_MINIMO]; si el área
     * es menor que el margen, se usa un mínimo de 8 dp en vez de dividir entre cero.
     */
    fun zoomPara(puntos: List<NxPuntoMapa>, anchoDp: Float, altoDp: Float, margenDp: Float): Float {
        if (puntos.size < 2) return ZOOM_UN_PUNTO
        val fraccionX = (puntos.maxOf { it.lng } - puntos.minOf { it.lng }) / 360.0
        val fraccionY = (mercator(puntos.maxOf { it.lat }) - mercator(puntos.minOf { it.lat })) / (2 * Math.PI)
        if (fraccionX <= 1e-9 && fraccionY <= 1e-9) return ZOOM_UN_PUNTO
        val libreX = (anchoDp - 2 * margenDp).coerceAtLeast(8f).toDouble()
        val libreY = (altoDp - 2 * margenDp).coerceAtLeast(8f).toDouble()
        fun zoom(libre: Double, fraccion: Double) =
            if (fraccion <= 1e-9) Double.MAX_VALUE else Math.log(libre / (MUNDO_DP_ZOOM_0 * fraccion)) / Math.log(2.0)
        val z = minOf(zoom(libreX, fraccionX), zoom(libreY, fraccionY))
        return z.toFloat().coerceIn(ZOOM_MINIMO, ZOOM_MAXIMO)
    }

    /** dp que mide un grado de longitud a ese [zoom] (el dibujo de las capturas usa lo mismo). */
    fun dpPorGradoLng(zoom: Float): Double = MUNDO_DP_ZOOM_0 * Math.pow(2.0, zoom.toDouble()) / 360.0
}

/**
 * Cómo se dibuja el mapa de Inicio: en la app, Google Maps en modo lite ([NxMapaGoogle]). Las capturas de la JVM (Robolectric no
 * puede dibujar mosaicos de Google ni cargar Play Services) lo sustituyen por un dibujo propio; nada más lo cambia.
 */
val LocalNxMapaInicio = staticCompositionLocalOf<@Composable (List<NxPinMapa>, Modifier, PaddingValues) -> Unit> {
    { pines, modifier, relleno -> NxMapaGoogle(pines, modifier, relleno) }
}

/**
 * El mapa con sus [pines]. [relleno] aparta del encuadre y del logo de Google lo que va encima (los chips de la franja): el logo
 * sube sobre ellos y los pines quedan en la parte libre. Sin gestos: quien lo usa pone encima la capa que se toca.
 */
@Composable
fun NxMapaInicio(pines: List<NxPinMapa>, modifier: Modifier = Modifier, relleno: PaddingValues = PaddingValues()) {
    LocalNxMapaInicio.current(pines, modifier, relleno)
}

/**
 * Dónde se centra el mapa cuando no hay ningún pin (Inicio de dirección, maqueta 21-12: el mapa sale aunque nadie esté en
 * campo). null = sin pines no se pinta nada, como siempre.
 */
val LocalNxMapaCentroVacio = staticCompositionLocalOf<NxPuntoMapa?> { null }

/** Puebla: el centro del mapa del equipo cuando nadie está en campo (igual que iOS). */
val NxCentroPuebla = NxPuntoMapa(19.0414, -98.2063)

@Composable
internal fun NxMapaGoogle(pines: List<NxPinMapa>, modifier: Modifier, relleno: PaddingValues) {
    val centroVacio = LocalNxMapaCentroVacio.current
    if (pines.isEmpty() && centroVacio == null) return
    val oscuro = NxTheme.colors.isDark
    val estilo = remember(oscuro) { MapStyleOptions(if (oscuro) NxMapaEstilos.OSCURO else NxMapaEstilos.CLARO) }
    val puntos = remember(pines, centroVacio) { pines.map { it.punto }.ifEmpty { listOfNotNull(centroVacio) } }
    val latLngs = remember(puntos) { puntos.map { LatLng(it.lat, it.lng) } }
    val propiedades = remember(estilo) { MapProperties(mapStyleOptions = estilo) }
    val interfaz = remember {
        MapUiSettings(
            compassEnabled = false,
            indoorLevelPickerEnabled = false,
            mapToolbarEnabled = false,
            myLocationButtonEnabled = false,
            rotationGesturesEnabled = false,
            scrollGesturesEnabled = false,
            scrollGesturesEnabledDuringRotateOrZoom = false,
            tiltGesturesEnabled = false,
            zoomControlsEnabled = false,
            zoomGesturesEnabled = false,
        )
    }
    BoxWithConstraints(modifier) {
        val direccion = LocalLayoutDirection.current
        val libreAncho = maxWidth.value - relleno.calculateLeftPadding(direccion).value - relleno.calculateRightPadding(direccion).value
        val libreAlto = maxHeight.value - relleno.calculateTopPadding().value - relleno.calculateBottomPadding().value
        // Lo que miden los pines (mitad del círculo de una persona o del punto propio; el alfiler del lugar crece hacia arriba).
        val margen = if (pines.any { it.tipo != NxPinTipo.LUGAR && it.tipo != NxPinTipo.PROPIA }) 16f else 8f
        val zoom = remember(puntos, libreAncho, libreAlto, margen, pines.isEmpty()) {
            if (pines.isEmpty()) 11.5f else NxMapaMedidas.zoomPara(puntos, libreAncho, libreAlto, margen)
        }
        val centro = remember(puntos) { NxMapaMedidas.centro(puntos).let { LatLng(it.lat, it.lng) } }
        val camara = rememberCameraPositionState { position = CameraPosition.fromLatLngZoom(centro, zoom) }
        var cargado by remember { mutableStateOf(false) }
        // Al llegar la posición propia (o al moverse alguien) se vuelve a encuadrar sin recrear el mapa.
        LaunchedEffect(centro, zoom, cargado) {
            if (cargado) runCatching { camara.move(CameraUpdateFactory.newLatLngZoom(centro, zoom)) }
        }
        GoogleMap(
            modifier = Modifier.matchParentSize(),
            cameraPositionState = camara,
            googleMapOptionsFactory = { GoogleMapOptions().liteMode(true) },
            properties = propiedades,
            uiSettings = interfaz,
            contentPadding = relleno,
            onMapLoaded = { cargado = true },
        ) {
            val densidad = LocalDensity.current.density
            pines.forEach { pin ->
                val icono = remember(pin.tipo, pin.iniciales, densidad) { iconoDe(pin, densidad) }
                Marker(
                    state = remember(pin.punto) { MarkerState(position = LatLng(pin.punto.lat, pin.punto.lng)) },
                    icon = icono,
                    anchor = if (pin.tipo == NxPinTipo.LUGAR) androidx.compose.ui.geometry.Offset(0.5f, 1f) else androidx.compose.ui.geometry.Offset(0.5f, 0.5f),
                    zIndex = if (pin.tipo == NxPinTipo.PROPIA) 2f else 1f,
                )
            }
        }
    }
}

// ── Pines ───────────────────────────────────────────────────────────────────

/** El verde de marca en la escala de matiz de Google (0–360): el mismo teal del logotipo. */
private const val MATIZ_MARCA = 165f

internal fun iconoDe(pin: NxPinMapa, densidad: Float): BitmapDescriptor? = runCatching {
    when (pin.tipo) {
        NxPinTipo.LUGAR -> BitmapDescriptorFactory.defaultMarker(MATIZ_MARCA)
        NxPinTipo.PROPIA -> BitmapDescriptorFactory.fromBitmap(circulo(densidad, 22, 0xFF3AA9CC.toInt(), null, halo = true))
        NxPinTipo.PERSONA -> BitmapDescriptorFactory.fromBitmap(circulo(densidad, 30, 0xFF168570.toInt(), pin.iniciales))
        NxPinTipo.PERSONA_ATRASADA -> BitmapDescriptorFactory.fromBitmap(circulo(densidad, 30, 0xFFC93C3C.toInt(), pin.iniciales))
        NxPinTipo.PERSONA_SIN_ACTIVIDAD -> BitmapDescriptorFactory.fromBitmap(circulo(densidad, 30, 0xFFB7791F.toInt(), pin.iniciales))
    }
}.getOrNull()

/** Un círculo con filo blanco (y, si lleva, sus iniciales): el punto azul de la persona o la cara del equipo. */
private fun circulo(densidad: Float, ladoDp: Int, relleno: Int, iniciales: String?, halo: Boolean = false): Bitmap {
    val lado = (ladoDp * densidad).toInt().coerceAtLeast(8)
    val bitmap = Bitmap.createBitmap(lado, lado, Bitmap.Config.ARGB_8888)
    val lienzo = Canvas(bitmap)
    val pintura = Paint(Paint.ANTI_ALIAS_FLAG)
    val centro = lado / 2f
    if (halo) {
        pintura.color = (relleno and 0x00FFFFFF) or (0x44 shl 24)
        lienzo.drawCircle(centro, centro, centro, pintura)
    }
    val radio = if (halo) centro * 0.55f else centro * 0.92f
    pintura.color = android.graphics.Color.WHITE
    lienzo.drawCircle(centro, centro, radio, pintura)
    pintura.color = relleno
    lienzo.drawCircle(centro, centro, radio - 2f * densidad, pintura)
    if (!iniciales.isNullOrBlank()) {
        pintura.color = android.graphics.Color.WHITE
        pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        pintura.textAlign = Paint.Align.CENTER
        pintura.textSize = lado * 0.36f
        val base = centro - (pintura.descent() + pintura.ascent()) / 2f
        lienzo.drawText(iniciales.take(2).uppercase(), centro, base, pintura)
    }
    return bitmap
}

/** Estilos del mapa (JSON de Google): sin comercios ni tránsito para que se lea la calle, y en oscuro, sobrio y azulado. */
object NxMapaEstilos {
    const val CLARO = """[
{"featureType":"poi","stylers":[{"visibility":"off"}]},
{"featureType":"transit","stylers":[{"visibility":"off"}]},
{"featureType":"road","elementType":"labels.icon","stylers":[{"visibility":"off"}]},
{"featureType":"water","elementType":"geometry","stylers":[{"color":"#cfe7ee"}]},
{"featureType":"landscape.natural","elementType":"geometry","stylers":[{"color":"#e9f1ec"}]}
]"""

    const val OSCURO = """[
{"elementType":"geometry","stylers":[{"color":"#1b2831"}]},
{"elementType":"labels.text.fill","stylers":[{"color":"#8fa3ad"}]},
{"elementType":"labels.text.stroke","stylers":[{"color":"#10181e"}]},
{"featureType":"poi","stylers":[{"visibility":"off"}]},
{"featureType":"transit","stylers":[{"visibility":"off"}]},
{"featureType":"road","elementType":"geometry","stylers":[{"color":"#2a3a45"}]},
{"featureType":"road","elementType":"labels.icon","stylers":[{"visibility":"off"}]},
{"featureType":"road.arterial","elementType":"geometry","stylers":[{"color":"#33464f"}]},
{"featureType":"road.highway","elementType":"geometry","stylers":[{"color":"#3d5560"}]},
{"featureType":"water","elementType":"geometry","stylers":[{"color":"#0d1b25"}]},
{"featureType":"landscape.natural","elementType":"geometry","stylers":[{"color":"#192a2a"}]}
]"""
}
