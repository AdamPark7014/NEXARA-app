package mx.nexara.mobile.nativeapp.ui.servicioportal

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ProyectoEscribirBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalApi
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

/**
 * «Mensajes del proyecto» en el portal de proyectos (24-12-2026; web `MensajesProyecto.tsx`, iOS `PortalProyectoMensajesView`).
 * Pinta la misma pantalla que la sala de servicio; aquí solo cambia de dónde salen los mensajes.
 */
class MensajesProyectoViewModel(app: Application) : AndroidViewModel(app), PortalAcciones {
    private val auth = AuthRepository(app.applicationContext)
    private val api: ServicioPortalApi = ApiClient.authed(tokenProvider = { auth.token() }).create(ServicioPortalApi::class.java)
    private val _state = MutableStateFlow(ServicioPortalUiState())
    val state: StateFlow<ServicioPortalUiState> = _state
    private var proyectoId: Long? = null
    private var sondeo: Job? = null

    /** Al abrir otro proyecto se empieza en blanco: nunca se ven los mensajes de uno en otro. */
    fun abrir(id: Long) {
        if (proyectoId == id) return
        val corriendo = sondeo != null
        pararSondeo()
        proyectoId = id
        _state.value = ServicioPortalUiState()
        if (corriendo) empezarSondeo()
    }

    override fun empezarSondeo() {
        if (sondeo?.isActive == true) return
        sondeo = viewModelScope.launch {
            cargar()
            var vuelta = 0
            while (isActive) {
                delay(ServicioPortalRules.SONDEO_MS)
                vuelta++
                val id = proyectoId ?: continue
                try {
                    val hasta = _state.value.mensajes.lastOrNull()?.id
                    val desde = if (ServicioPortalRules.tocaCompleta(vuelta)) null else hasta
                    val r = api.salaProyecto(id, desde)
                    if (id == proyectoId) _state.update { it.copy(mensajes = ServicioPortalRules.alDia(it.mensajes, r.mensajes.orEmpty(), hasta, completa = desde == null)) }
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    // Sin señal un momento: la siguiente vuelta lo trae.
                }
            }
        }
    }

    override fun pararSondeo() {
        sondeo?.cancel()
        sondeo = null
    }

    private suspend fun cargar() {
        val id = proyectoId ?: return
        _state.update { it.copy(errorSala = null) }
        try {
            val v = api.salaProyecto(id)
            if (id != proyectoId) return
            _state.update {
                it.copy(
                    carriles = v.carriles.orEmpty(),
                    carrilId = v.carriles?.firstOrNull()?.id,
                    mensajes = ServicioPortalRules.juntar(it.mensajes, v.mensajes.orEmpty()),
                    cargandoSala = false,
                )
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (id == proyectoId) _state.update { it.copy(cargandoSala = false, errorSala = e.toUserMessage("No se pudieron cargar tus mensajes")) }
        }
    }

    override fun reintentarSala() {
        viewModelScope.launch { cargar() }
    }

    override fun escribir(texto: String, alEnviar: () -> Unit) {
        val id = proyectoId ?: return
        val t = texto.trim()
        if (t.isEmpty() || _state.value.enviando) return
        _state.update { it.copy(enviando = true, errorSala = null) }
        viewModelScope.launch {
            try {
                val m = api.escribirProyecto(id, ProyectoEscribirBody(t.take(ServicioPortalRules.TEXTO_MAX)))
                if (id != proyectoId) return@launch
                _state.update { it.copy(enviando = false, mensajes = ServicioPortalRules.juntar(it.mensajes, listOf(m))) }
                alEnviar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (id == proyectoId) _state.update { it.copy(enviando = false, errorSala = e.toUserMessage("No se pudo mandar tu mensaje")) }
            }
        }
    }
}

@Composable
fun MensajesProyectoDialog(proyectoId: Long, titulo: String, onCerrar: () -> Unit) {
    val vm: MensajesProyectoViewModel = viewModel(key = "mensajes-proyecto")
    val state by vm.state.collectAsState()
    LaunchedEffect(proyectoId) { vm.abrir(proyectoId) }
    // `decorFitsSystemWindows = false`: así el redactor sube con el teclado (`imePadding` de la pantalla).
    Dialog(onDismissRequest = onCerrar, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(color = NxColors.Surface, modifier = Modifier.fillMaxSize().testTag("mensajes-proyecto")) {
            Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
                IconButton(onClick = onCerrar, modifier = Modifier.align(Alignment.End)) {
                    Icon(Icons.Outlined.Close, contentDescription = "Cerrar mensajes", tint = NxColors.Slate)
                }
                PortalMensajesScreen(state = state, vm = vm, proyecto = titulo)
            }
        }
    }
}
