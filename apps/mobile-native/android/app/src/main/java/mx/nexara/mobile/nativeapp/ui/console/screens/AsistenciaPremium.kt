package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.util.DeviceCoords
import mx.nexara.mobile.nativeapp.util.DeviceLocation

/*
 * Asistencia A1 «Obra» (Adam, 20-12-2026): las piezas con las que «Mi jornada», «Equipo» y «Trayecto» se ven como el Inicio nuevo: el mapa con
 * tu ubicación y su precisión, el anillo de la jornada, la línea del día, la semana, el equipo en un vistazo y el recorrido. Todo es
 * presentación: las checadas, los permisos y las reglas de la API no cambian.
 */

/** Lo que se sabe de dónde está la persona: el punto y la precisión que dijo el GPS. */
internal data class UbicacionPropia(val punto: NxPuntoMapa, val precisionM: Float?)

/** Solo para las capturas de la JVM (Robolectric no carga Google Play Services): una ubicación fija en lugar de leer el teléfono. */
internal val LocalUbicacionPropiaFija = androidx.compose.runtime.staticCompositionLocalOf<UbicacionPropia?> { null }

/**
 * La última posición que el teléfono ya tiene, o una lectura nueva si se pide ([nueva]) o no hay ninguna; nunca pide permiso. Se vuelve a leer cuando cambia [clave] (al terminar de
 * registrar una checada). `null` = sin permiso, sin lectura, simulada o muy vieja: el mapa no se pinta y la tarjeta queda sin él.
 */
@Composable
internal fun rememberUbicacionPropia(clave: Any?, nueva: Boolean = false): UbicacionPropia? {
    val contexto = LocalContext.current.applicationContext
    val fija = LocalUbicacionPropiaFija.current
    var ubicacion by remember { mutableStateOf<UbicacionPropia?>(null) }
    if (fija != null) return fija
    LaunchedEffect(clave) {
        val c: DeviceCoords? = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            // Sin nada guardado se pide una lectura: «Buscando ubicación…» no se queda esperando algo que nadie hace.
            (if (nueva) null else DeviceLocation.ultimaConocida(contexto)) ?: DeviceLocation.current(contexto, highAccuracy = true)
        }
        ubicacion = InicioMapaRules.posicionPropia(c)?.let { UbicacionPropia(it, c?.accuracyM) }
    }
    return ubicacion
}

// ── Trayecto ────────────────────────────────────────────────────────────────

/** El mapa de «Trayecto»: el equipo en campo (pines con iniciales) o tu recorrido del día (la línea con la entrada y el último punto). */
@Composable
internal fun MapaDeTrayecto(
    pines: List<NxPinMapa>,
    ruta: List<NxPuntoMapa>,
    descripcion: String,
    modifier: Modifier = Modifier,
    alto: androidx.compose.ui.unit.Dp = 220.dp,
) {
    if (pines.isEmpty()) return
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        Box(Modifier.fillMaxWidth().height(alto).clip(RoundedCornerShape(20.dp)).semantics { contentDescription = descripcion }) {
            NxMapaModulo(
                spec = NxMapaModuloSpec(pines = pines, ruta = ruta, interactivo = false),
                modifier = Modifier.matchParentSize(),
                relleno = PaddingValues(12.dp),
            )
        }
    }
}
