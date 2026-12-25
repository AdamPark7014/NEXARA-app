package mx.nexara.mobile.nativeapp.ui.console.asignar

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.PuedeAsignarDto
import mx.nexara.mobile.nativeapp.data.asignaciones.AsignacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HojaAsignarHerramienta
import mx.nexara.mobile.nativeapp.ui.console.material.HojaAsignarMaterial
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.HojaAsignarVehiculo
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AsignarViaticoScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorDibujo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Asignar a esta actividad» (Adam, 25-12-2026): vehículo, viático, herramienta y material sin que los pidan, con la persona y el trabajo
 * ya puestos. Cada quien ve solo lo que la API le deja asignar; sin nada, no se pinta. Web: `AsignarAActividad.tsx`; espejo iOS:
 * `AsignarAActividad.swift`.
 */
@Composable
fun AsignarAActividad(
    actividad: ActividadFija,
    estatus: String?,
    /** El aviso para la barra de abajo; `null` si ya salió uno con «Deshacer». */
    onListo: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { AsignacionesRepository(contexto.applicationContext) }
    // Es un atajo: sin señal no estorba, y los cuatro siguen en su módulo.
    val puede by produceState<PuedeAsignarDto?>(null, repo) {
        value = try {
            repo.opciones().puede
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            null
        }
    }
    var abierto by rememberSaveable { mutableStateOf<Recurso?>(null) }
    val recursos = AsignarRules.recursos(puede, estatus)

    if (recursos.isNotEmpty()) {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxSectionHeader(title = "Asignar a esta actividad", subtitle = "Queda apartado para la persona; al terminar, comprueba su uso.")
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                recursos.forEach { r -> CeldaRecurso(r, Modifier.weight(1f)) { abierto = r } }
            }
        }
    }

    val cerrar = { abierto = null }
    val listo = { aviso: String? ->
        abierto = null
        onListo(aviso)
    }
    when (abierto) {
        Recurso.VEHICULO -> HojaAsignarVehiculo(actividad, onListo = listo, onCerrar = cerrar)
        Recurso.VIATICO -> AsignarViaticoScreen(onCancelar = cerrar, onCreado = { listo(null) }, actividad = actividad)
        Recurso.HERRAMIENTA -> HojaAsignarHerramienta(actividad, onListo = listo, onCerrar = cerrar)
        Recurso.MATERIAL -> HojaAsignarMaterial(actividad, onListo = listo, onCerrar = cerrar)
        null -> Unit
    }
}

@Composable
private fun CeldaRecurso(recurso: Recurso, modifier: Modifier, onClick: () -> Unit) {
    val c = NxTheme.colors
    Column(
        modifier
            .heightIn(min = 72.dp)
            .clip(NxShapes.Boton)
            .background(c.brandSoft)
            .clickable(role = Role.Button, onClick = onClick)
            .clearAndSetSemantics {
                contentDescription = "Asignar ${recurso.texto.lowercase()}"
                role = Role.Button
                onClick { onClick(); true }
            }
            .padding(horizontal = 4.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
    ) {
        NxIconoColorDibujo(recurso.icono, 26.dp)
        Text(recurso.texto, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.brandText, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
