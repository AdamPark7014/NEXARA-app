package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Los acuerdos que siguen sin cumplirse: los propios y los de las reuniones que se pueden ver. */
@Composable
internal fun HojaAcuerdosAbiertos(
    onDismiss: () -> Unit,
    onAbrirReunion: (Long) -> Unit,
    onAbrirActividad: (Long) -> Unit,
    onCambio: () -> Unit,
    vm: AcuerdosAbiertosViewModel = viewModel(),
) {
    val s by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.cargar() }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Acuerdos abiertos",
        subtitulo = "Lo que se quedó de hacer en una reunión y sigue sin cumplirse.",
        fraccionDeAlto = 0.92f,
    ) {
        AcuerdosAbiertos(
            s = s,
            onReintentar = vm::cargar,
            onMover = { a, o -> vm.mover(a, o, onCambio) },
            onActividad = { a -> vm.crearActividad(a, onCambio) },
            onAbrirReunion = onAbrirReunion,
            onAbrirActividad = onAbrirActividad,
        )
    }
}

/** Lo de adentro de [HojaAcuerdosAbiertos], aparte para pintarla en las capturas. */
@Composable
internal fun AcuerdosAbiertos(
    s: AcuerdosAbiertosUiState,
    onReintentar: () -> Unit,
    onMover: (AcuerdoDto, AcuerdosRules.Opcion) -> Unit,
    onActividad: (AcuerdoDto) -> Unit,
    onAbrirReunion: (Long) -> Unit,
    onAbrirActividad: (Long) -> Unit,
) {
    var filtro by remember { mutableStateOf(AcuerdosRules.Filtro.TODOS) }
    s.error?.let { NxErrorBlock(it, onRetry = onReintentar) }
    val lista = s.acuerdos
    if (lista == null) {
        if (s.error == null) NxSkeletonList(itemCount = 4, itemHeight = 88.dp)
        return
    }
    if (lista.isNotEmpty()) {
        NxEncabezadoDeModulo(
            pastillas = AcuerdosRules.Filtro.entries.map { f -> NxPastilla(etiqueta = f.etiqueta, conteo = lista.count(f.pasa), seleccionada = f == filtro, onClick = { filtro = f }) },
        )
    }
    s.dicho?.let {
        Text(
            it,
            style = MaterialTheme.typography.bodyMedium,
            color = if (s.fallo) NxColors.DangerText else NxColors.SuccessText,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    val visibles = lista.filter(filtro.pasa)
    if (visibles.isEmpty()) {
        NxEmptyState(title = filtro.vacio, subtitle = "")
        return
    }
    NxGrupo(color = NxColors.Sunken) {
        visibles.forEachIndexed { i, a ->
            val mueve = a.puede?.mover == true
            FilaAcuerdo(
                a = a,
                mueve = mueve,
                conduce = mueve && a.mio != true,
                puedeCrear = a.puede?.crearActividad == true,
                ocupado = s.moviendo == a.id,
                bloqueado = s.moviendo != null,
                onMover = { o -> onMover(a, o) },
                onActividad = { onActividad(a) },
                onAbrirActividad = onAbrirActividad,
                deReunion = AcuerdosRules.reunion(a).ifEmpty { null },
                onAbrirReunion = (a.meetingId ?: a.meeting?.id)?.takeIf { a.puede?.abrirReunion == true }?.let { id -> { onAbrirReunion(id) } },
                separador = i < visibles.lastIndex,
            )
        }
    }
}

/** Lo que se dijo en una reunión para no repetirlo: lecciones y riesgos guardados al aprobar las minutas. */
@Composable
internal fun HojaLecciones(onDismiss: () -> Unit, onAbrirReunion: (Long) -> Unit, vm: AcuerdosAbiertosViewModel = viewModel()) {
    val s by vm.state.collectAsState()
    var texto by remember { mutableStateOf("") }
    LaunchedEffect(texto) { vm.buscarLecciones(texto) }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Lecciones aprendidas",
        subtitulo = "Lo que se dijo en una reunión para no repetirlo.",
        fraccionDeAlto = 0.92f,
    ) {
        NxSearchField(value = texto, onValueChange = { texto = it }, placeholder = "Buscar lecciones")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Lecciones(s, buscando = texto.isNotBlank(), onReintentar = { vm.buscarLecciones(texto) }, onAbrirReunion = onAbrirReunion)
        }
    }
}

@Composable
internal fun Lecciones(s: AcuerdosAbiertosUiState, buscando: Boolean, onReintentar: () -> Unit, onAbrirReunion: (Long) -> Unit) {
    s.errorLecciones?.let { NxErrorBlock(it, onRetry = onReintentar) }
    val lista = s.lecciones
    when {
        lista == null -> if (s.errorLecciones == null) NxSkeletonList(itemCount = 4, itemHeight = 72.dp)
        lista.isEmpty() -> NxEmptyState(
            title = if (buscando) "Ninguna coincide" else "Aún no hay lecciones",
            subtitle = if (buscando) "Prueba con otra palabra." else "Al aprobar una minuta puedes guardar las que NEXARA encontró.",
        )
        else -> lista.forEach { a ->
            NxGrupo(color = NxColors.Sunken) {
                Column(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (a.tipo == "RIESGO") NxStatusChip("Riesgo", NxTone.Warning)
                    Text(a.descripcion?.trim().orEmpty(), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                    val id = a.meetingId ?: a.meeting?.id
                    AcuerdosRules.reunion(a).takeIf { it.isNotEmpty() && id != null }?.let { EnlaceAReunion(it) { onAbrirReunion(id!!) } }
                }
            }
        }
    }
}
