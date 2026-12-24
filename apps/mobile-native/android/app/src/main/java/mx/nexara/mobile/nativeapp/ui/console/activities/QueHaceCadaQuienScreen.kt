package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.FilaEnCursoDto
import mx.nexara.mobile.nativeapp.data.api.PanelEnCursoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupoLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTopBar

private const val REFRESCO_MS = 60_000L

/**
 * «Qué hace cada quien» (web `/erp/actividades/ahora`, iOS `QueHaceCadaQuienView`): una fila por persona con el reloj
 * corriendo, la frase que arma la API, cuánto lleva y si ya se pasó del estimado. Solo lectura; se relee cada minuto.
 */
@Composable
internal fun QueHaceCadaQuienPantalla(
    repo: CoreActivitiesRepository,
    onCerrar: () -> Unit,
    onAbrir: (Long) -> Unit,
) {
    var panel by remember { mutableStateOf<PanelEnCursoDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var recargar by remember { mutableIntStateOf(0) }
    LaunchedEffect(recargar) {
        cargando = true
        // Al reintentar sin datos se ve el esqueleto, no el error anterior.
        if (panel == null) error = null
        while (true) {
            try {
                panel = withContext(Dispatchers.IO) { repo.actividadesEnCurso() }
                error = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo leer qué hace el equipo.")
            }
            cargando = false
            delay(REFRESCO_MS)
        }
    }
    Dialog(onDismissRequest = onCerrar, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(Modifier.fillMaxSize(), color = NxTheme.colors.surface) {
            Column(Modifier.fillMaxSize().navigationBarsPadding()) {
                NxTopBar(title = "Qué hace cada quien", onBack = onCerrar)
                QueHaceCadaQuienVista(panel, cargando, error, onRefresh = { recargar++ }, onAbrir = onAbrir)
            }
        }
    }
}

/** La vista sin red, para pruebas y capturas. */
@Composable
internal fun QueHaceCadaQuienVista(
    panel: PanelEnCursoDto?,
    cargando: Boolean,
    error: String?,
    onRefresh: () -> Unit,
    onAbrir: (Long) -> Unit,
) {
    var vista by rememberSaveable { mutableStateOf(QueHaceCadaQuienRules.Vista.TODAS) }
    val todas = panel?.enCurso.orEmpty()
    val filas = QueHaceCadaQuienRules.filtrar(todas, vista)
    Column(Modifier.fillMaxSize()) {
        NxSegmented(
            options = QueHaceCadaQuienRules.Vista.entries.map { it.etiqueta },
            selectedIndex = vista.ordinal,
            onSelect = { vista = QueHaceCadaQuienRules.Vista.entries[it] },
            modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
        )
        NxPullToRefreshBox(isRefreshing = cargando && panel != null, onRefresh = onRefresh, modifier = Modifier.fillMaxSize()) {
            LazyColumn(
                contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
                modifier = Modifier.fillMaxSize(),
            ) {
                when {
                    panel == null && error != null -> item { NxErrorState(message = error, onRetry = onRefresh) }
                    panel == null -> item { NxSkeletonList(itemCount = 4, itemHeight = 64.dp) }
                    else -> {
                        if (error != null) {
                            // Con datos en pantalla, un fallo no los borra: se dice que son los últimos leídos.
                            item {
                                Text(
                                    "$error Esto es lo último que se leyó.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = NxColors.DangerText,
                                )
                            }
                        }
                        if (todas.isNotEmpty()) {
                            item { Cifras(panel, pasadas = todas.count { it.pasada == true }) }
                        }
                        item {
                            if (filas.isEmpty()) {
                                NxEmptyState(
                                    title = QueHaceCadaQuienRules.vacio(vista),
                                    subtitle = "Aquí aparece cada persona en cuanto inicia su actividad.",
                                    icon = Icons.Outlined.Groups,
                                )
                            } else {
                                NxGrupoLista(items = filas) { f, esUltima -> FilaDePersona(f, separador = !esUltima, onAbrir = onAbrir) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilaDePersona(f: FilaEnCursoDto, separador: Boolean, onAbrir: (Long) -> Unit) {
    val pasada = f.pasada == true
    NxFila(
        principal = f.frase ?: f.nombre ?: "—",
        secundario = QueHaceCadaQuienRules.meta(f),
        separador = separador,
        maxLineasPrincipal = 6,
        flecha = true,
        onClick = { onAbrir(f.actividadId) },
        fin = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    QueHaceCadaQuienRules.duracion(f.minutos),
                    style = MaterialTheme.typography.titleSmall,
                    color = if (pasada) NxColors.DangerText else NxColors.Slate,
                    maxLines = 1,
                )
                if (pasada) NxStatusChip("Pasada", NxTone.Danger)
            }
        },
    )
}

@Composable
private fun Cifras(panel: PanelEnCursoDto, pasadas: Int) {
    NxGrupo {
        FilaDeCifra("Personas trabajando", panel.cuenta?.personas ?: 0)
        FilaDeCifra("De campo", panel.cuenta?.campo ?: 0)
        FilaDeCifra("Administrativas", panel.cuenta?.administrativas ?: 0)
        FilaDeCifra("Pasadas de tiempo", pasadas, peligro = pasadas > 0, separador = false)
    }
}

@Composable
private fun FilaDeCifra(titulo: String, n: Int, peligro: Boolean = false, separador: Boolean = true) {
    NxFila(
        principal = titulo,
        negrita = false,
        separador = separador,
        fin = {
            Text(
                n.toString(),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = if (peligro) NxColors.DangerText else NxColors.Slate,
            )
        },
    )
}
