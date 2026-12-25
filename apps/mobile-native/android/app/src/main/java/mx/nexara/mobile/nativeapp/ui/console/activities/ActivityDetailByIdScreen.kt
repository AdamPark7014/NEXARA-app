package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.activityDetailTabIndex
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

@Composable
fun ConsoleActivityDetailByIdScreen(
    activityId: Long,
    onBack: () -> Unit,
    initialTabKey: String? = null,
    onOpenGps: (() -> Unit)? = null,
    /** Abre el Historial de la actividad; recibe «AN-0407 · Título» para ubicarse. */
    onOpenHistorial: ((String?) -> Unit)? = null,
    /** «Registrar regreso» de la unidad de esta actividad: lleva directo al checklist de regreso; null = el rol no abre Vehículos. */
    onRegistrarRegreso: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { ConsoleRepository(context) }
    var activity by remember { mutableStateOf<ActivityDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var reintento by remember { mutableIntStateOf(0) }
    val initialTab = activityDetailTabIndex(initialTabKey)

    LaunchedEffect(activityId, reintento) {
        loading = true
        error = null
        runCatching { withContext(Dispatchers.IO) { repo.activityById(activityId) } }
            .onSuccess { activity = it; loading = false }
            .onFailure {
                error = it.toUserMessage("No se pudo cargar la actividad")
                loading = false
            }
    }

    when {
        loading -> NxSkeletonList(itemCount = 3, itemHeight = 96.dp, modifier = Modifier.padding(16.dp))
        activity != null -> ActivityDetailScreen(
            activity = activity!!,
            onBack = onBack,
            initialTab = initialTab,
            onOpenGps = onOpenGps,
            onOpenHistorial = onOpenHistorial,
            onRegistrarRegreso = onRegistrarRegreso,
        )
        // Un solo camino claro: reintentar (volver ya está en la barra superior).
        else -> NxErrorState(
            message = error ?: "Actividad no encontrada",
            modifier = Modifier.fillMaxSize(),
            onRetry = { reintento++ },
        )
    }
}
