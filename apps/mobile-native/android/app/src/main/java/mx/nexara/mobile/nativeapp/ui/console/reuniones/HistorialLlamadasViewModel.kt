package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.llamadas.LlamadasRepository

data class HistorialLlamadasUiState(
    val filas: List<LlamadaHistorialDto>? = null,
    val error: String? = null,
    val hayMas: Boolean = false,
    val cargandoMas: Boolean = false,
    /** ¿Las llamadas están encendidas en la empresa? `null` mientras no se sabe: no se afirma nada. */
    val encendidas: Boolean? = null,
)

/** Pestaña «Llamadas»: las propias (dirección, todas), con quién estuvo, cuánto duró y en qué va su minuta. */
class HistorialLlamadasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = LlamadasRepository(app.applicationContext)
    private val _state = MutableStateFlow(HistorialLlamadasUiState())
    val state: StateFlow<HistorialLlamadasUiState> = _state

    val miId: Long = repo.yoId()

    fun cargar() {
        viewModelScope.launch { _state.update { it.copy(encendidas = repo.encendidas()) } }
        viewModelScope.launch {
            runCatching { repo.historial() }
                .onSuccess { nuevas ->
                    _state.update {
                        val juntas = ReunionesTablero.juntarLlamadas(it.filas.orEmpty(), nuevas)
                        // Con más páginas ya pedidas, si hay más atrás lo sabe la última de ellas.
                        val hayMas = if (juntas.size <= ReunionesTablero.TANDA_LLAMADAS) nuevas.size == ReunionesTablero.TANDA_LLAMADAS else it.hayMas
                        it.copy(filas = juntas, hayMas = hayMas, error = null)
                    }
                }
                .onFailure { e -> _state.update { it.copy(error = e.toUserMessage("No se pudieron cargar las llamadas.")) } }
        }
    }

    fun masAntiguas() {
        val s = _state.value
        val ultima = s.filas?.lastOrNull()?.id ?: return
        if (s.cargandoMas) return
        _state.update { it.copy(cargandoMas = true, error = null) }
        viewModelScope.launch {
            runCatching { repo.historial(antesDe = ultima) }
                .onSuccess { mas -> _state.update { it.copy(cargandoMas = false, filas = it.filas.orEmpty() + mas, hayMas = mas.size == ReunionesTablero.TANDA_LLAMADAS) } }
                .onFailure { e -> _state.update { it.copy(cargandoMas = false, error = e.toUserMessage("No se pudieron cargar más llamadas.")) } }
        }
    }
}
