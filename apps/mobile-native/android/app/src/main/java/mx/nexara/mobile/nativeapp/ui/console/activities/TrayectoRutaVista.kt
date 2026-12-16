package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.DirectionsWalk
import androidx.compose.material.icons.outlined.DirectionsBus
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.MarkerState
import com.google.maps.android.compose.Polyline
import com.google.maps.android.compose.rememberCameraPositionState
import mx.nexara.mobile.nativeapp.data.api.PasoRutaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

/**
 * La ruta de un traslado: el mapa con la línea (si vino de Google), cuánto tarda, cuánto se camina, el pasaje y los
 * pasos («Camina 4 min», «Toma L2 en Paseo Bravo y baja en CAPU»). La misma vista antes de salir y en camino.
 */
@Composable
internal fun TrayectoRutaVista(
    resumen: String?,
    pasaje: String?,
    aviso: String?,
    pasos: List<PasoRutaDto>,
    polilinea: String?,
    destino: Pair<Double, Double>?,
    nombreDestino: String?,
) {
    val linea = remember(polilinea) { TrayectoRutaRules.decodificar(polilinea).map { (la, ln) -> LatLng(la, ln) } }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (linea.size >= 2 || destino != null) {
            MapaDeRuta(linea, destino?.let { LatLng(it.first, it.second) }, nombreDestino)
        }
        resumen?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate) }
        pasaje?.let { Text(it, fontSize = 13.sp, color = NxColors.Slate) }
        aviso?.let { Text(it, fontSize = 13.sp, lineHeight = 18.sp, color = NxColors.Muted) }
        pasos.forEach { p ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                Icon(
                    when (TrayectoRutaRules.tipoPaso(p)) {
                        TrayectoRutaRules.TipoPaso.CAMINAR -> Icons.AutoMirrored.Outlined.DirectionsWalk
                        TrayectoRutaRules.TipoPaso.CAMION -> Icons.Outlined.DirectionsBus
                        TrayectoRutaRules.TipoPaso.AUTO -> Icons.Outlined.DirectionsCar
                    },
                    contentDescription = null,
                    tint = NxColors.BrandDark,
                    modifier = Modifier.size(18.dp),
                )
                Text(TrayectoRutaRules.textoPaso(p), fontSize = 13.sp, lineHeight = 18.sp, color = NxColors.Slate, modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun MapaDeRuta(linea: List<LatLng>, destino: LatLng?, nombreDestino: String?) {
    val centro = destino ?: linea.first()
    val camara = rememberCameraPositionState { position = CameraPosition.fromLatLngZoom(centro, 13f) }
    val colorLinea = NxColors.Brand
    GoogleMap(
        modifier = Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(12.dp)),
        cameraPositionState = camara,
        uiSettings = MapUiSettings(zoomControlsEnabled = false, mapToolbarEnabled = false, myLocationButtonEnabled = false),
        onMapLoaded = {
            // Que quepa toda la ruta; con un solo punto se queda centrado en el destino.
            val puntos = linea + listOfNotNull(destino)
            if (puntos.size >= 2) {
                val caja = LatLngBounds.builder().apply { puntos.forEach { include(it) } }.build()
                runCatching { camara.move(CameraUpdateFactory.newLatLngBounds(caja, 48)) }
            }
        },
    ) {
        if (linea.size >= 2) Polyline(points = linea, color = colorLinea, width = 10f)
        linea.firstOrNull()?.let { Marker(state = MarkerState(position = it), title = "Salida") }
        destino?.let { Marker(state = MarkerState(position = it), title = nombreDestino ?: "Destino") }
    }
}
