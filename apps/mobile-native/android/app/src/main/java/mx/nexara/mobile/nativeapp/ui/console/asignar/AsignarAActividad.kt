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
import androidx.compose.runtime.mutableIntStateOf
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
import mx.nexara.mobile.nativeapp.data.api.RecursoAsignadoDto
import mx.nexara.mobile.nativeapp.data.asignaciones.AsignacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HojaAsignarHerramienta
import mx.nexara.mobile.nativeapp.ui.console.material.HojaAsignarMaterial
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.HojaAsignarVehiculo
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AsignarViaticoScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupoLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorDibujo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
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
    var vez by remember { mutableIntStateOf(0) }
    val lee = AsignarRules.leeLoAsignado(puede)
    val yaAsignado by produceState(emptyList<RecursoAsignadoDto>(), repo, actividad.id, lee, vez) {
        if (!lee) return@produceState
        try {
            value = repo.recursosDe(actividad.id)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Se queda lo último que se leyó; cada recurso sigue en su módulo.
        }
    }
    val recursos = AsignarRules.recursos(puede, estatus)

    if (recursos.isNotEmpty() || yaAsignado.isNotEmpty()) {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (recursos.isNotEmpty()) {
                NxSectionHeader(title = "Asignar a esta actividad", subtitle = "Queda apartado para la persona; al terminar, comprueba su uso.")
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    recursos.forEach { r -> CeldaRecurso(r, Modifier.weight(1f)) { abierto = r } }
                }
            }
            if (yaAsignado.isNotEmpty()) YaAsignado(yaAsignado)
        }
    }

    val cerrar = { abierto = null }
    val listo = { aviso: String? ->
        abierto = null
        vez++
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

/** Lo que ya tiene la actividad: sin esto se asignaba dos veces lo mismo. El viático abre su ficha. */
@Composable
private fun YaAsignado(lista: List<RecursoAsignadoDto>) {
    val abrirViatico = LocalAbrirFicha.current.viatico
    NxGrupoLista(items = lista, titulo = "Ya asignado") { r, esUltima ->
        val recurso = AsignarRules.recursoDe(r.tipo)
        NxFila(
            principal = r.titulo?.trim()?.ifEmpty { null } ?: recurso.texto,
            secundario = r.detalle?.trim()?.ifEmpty { null },
            inicio = { NxIconoColorDibujo(recurso.icono, 26.dp) },
            fin = { r.estado?.trim()?.ifEmpty { null }?.let { NxStatusChip(it, AsignarRules.tonoDe(r.tono)) } },
            onClick = if (recurso == Recurso.VIATICO) abrirViatico.con(r.id) else null,
            separador = !esUltima,
        )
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
