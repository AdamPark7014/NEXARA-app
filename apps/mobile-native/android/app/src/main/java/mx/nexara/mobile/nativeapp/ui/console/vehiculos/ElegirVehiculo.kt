package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * El vehículo, como fila que abre su lista: igual que «A quién» y «Actividad» en el mismo formulario. Antes era un menú con contorno y
 * flecha hacia abajo, el único distinto de los tres. La lista separa lo libre de lo que anda afuera, apartado o en revisión, que también
 * se puede elegir (se aparta para después). Espejo iOS: `CampoVehiculoAPedir` en `FormularioVehiculo.swift`.
 */
@Composable
internal fun CampoVehiculoAPedir(
    /** `null` mientras carga. */
    flotilla: List<VehiculoPedibleDto>?,
    /** La lista no se pudo leer. */
    fallo: Boolean,
    elegido: VehiculoPedibleDto?,
    ahora: Instant,
    habilitado: Boolean,
    onElegir: (VehiculoPedibleDto) -> Unit,
) {
    var eligiendo by remember { mutableStateOf(false) }
    NxGrupo(titulo = "Vehículo") {
        NxFila(
            principal = elegido?.let { PrestamosRules.nombreDe(it) } ?: PrestamosRules.sinVehiculo(flotilla, fallo),
            secundario = elegido?.let { PrestamosRules.porQueNo(it, ahora) },
            negrita = elegido != null,
            colorPrincipal = if (elegido != null) NxColors.Slate else NxColors.Muted,
            onClick = { eligiendo = true }.takeIf { habilitado && !flotilla.isNullOrEmpty() },
            separador = false,
        )
    }
    if (eligiendo) {
        HojaElegirVehiculo(
            flotilla = flotilla.orEmpty(),
            elegidoId = elegido?.id,
            ahora = ahora,
            onElegir = {
                onElegir(it)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}

@Composable
private fun HojaElegirVehiculo(
    flotilla: List<VehiculoPedibleDto>,
    elegidoId: Long?,
    ahora: Instant,
    onElegir: (VehiculoPedibleDto) -> Unit,
    onCerrar: () -> Unit,
) {
    var consulta by remember { mutableStateOf("") }
    NxSheet(onDismiss = onCerrar, titulo = "¿Qué vehículo?", fraccionDeAlto = 0.92f) {
        if (flotilla.size > 8) NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por nombre o placas")
        val (libres, otros) = PrestamosRules.paraElegir(flotilla, consulta)
        if (libres.isEmpty() && otros.isEmpty()) {
            Text(
                "Ninguno coincide con «${consulta.trim()}».",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 16.dp),
            )
        }
        GrupoDeVehiculos(PrestamosRules.LIBRES, libres, elegidoId, ahora, onElegir)
        GrupoDeVehiculos(PrestamosRules.NO_LIBRES, otros, elegidoId, ahora, onElegir)
    }
}

@Composable
private fun GrupoDeVehiculos(
    titulo: String,
    filas: List<VehiculoPedibleDto>,
    elegidoId: Long?,
    ahora: Instant,
    onElegir: (VehiculoPedibleDto) -> Unit,
) {
    if (filas.isEmpty()) return
    NxGrupo(titulo = titulo) {
        filas.forEachIndexed { i, v ->
            NxFila(
                principal = PrestamosRules.nombreDe(v),
                secundario = PrestamosRules.porQueNo(v, ahora),
                fin = if (v.id == elegidoId) ({ Icon(Icons.Default.Check, contentDescription = "Elegido", tint = NxTheme.colors.brandText) }) else null,
                flecha = false,
                separador = i < filas.lastIndex,
                onClick = { onElegir(v) },
            )
        }
    }
}
