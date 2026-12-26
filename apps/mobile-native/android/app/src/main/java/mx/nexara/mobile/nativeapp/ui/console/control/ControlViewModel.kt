package mx.nexara.mobile.nativeapp.ui.console.control

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.FlujoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ParametroEmpresaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.VistaConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ControlRepository
import retrofit2.HttpException

/**
 * Estado del Centro de control. `cargando`, `error` y `sinPermiso` son estados de pantalla; `avisoRefresco` es un
 * aviso SOBRE lo que ya se ve (un refresco que falló con el resumen anterior todavía en pantalla).
 */
data class ControlUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val resumen: ResumenControlDto? = null,
    val error: String? = null,
    val sinPermiso: Boolean = false,
    val avisoRefresco: String? = null,
    /** Lo que se acaba de cambiar («Hora de entrada: 09:00»): sale abajo, sin importar hasta dónde se había bajado. */
    val hecho: String? = null,
    /** Guardando desde una hoja: apaga su botón y evita el doble toque. */
    val guardando: Boolean = false,
    val errorAlGuardar: String? = null,
)

/** La pestaña «Empresa»: parámetros, quién firma y llamadas. Cada parte puede faltar sin tumbar a las demás. */
data class EmpresaUiState(
    val cargando: Boolean = false,
    val parametros: List<ParametroEmpresaDto>? = null,
    val firmas: List<FlujoFirmaDto>? = null,
    val llamadas: VistaConfigLlamadasDto? = null,
    val error: String? = null,
    /** Alguna parte no se pudo leer. */
    val incompleta: Boolean = false,
)

class ControlViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = ControlRepository(app.applicationContext)
    private val _state = MutableStateFlow(ControlUiState())
    val state: StateFlow<ControlUiState> = _state
    private val _empresa = MutableStateFlow(EmpresaUiState())
    val empresa: StateFlow<EmpresaUiState> = _empresa
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar()
    }

    fun refrescar() = cargar()

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    fun descartarHecho() = _state.update { it.copy(hecho = null) }

    /** Al abrir o cerrar una hoja: el error de la anterior no se hereda. */
    fun limpiarError() = _state.update { it.copy(errorAlGuardar = null) }

    // ───────────── Mover y guardar ─────────────

    fun mover(regla: ReglasControlRules.Regla, a: ReglasControlRules.Posicion, onListo: () -> Unit) =
        guardar("No se pudo mover la regla.", onListo) {
            repo.mover(regla.clave, a.clave)
            ReglasControlRules.hecho(regla.titulo, a) + releer()
        }

    fun pausar(si: Boolean, onListo: () -> Unit) = guardar("No se pudo cambiar. Vuelve a intentarlo.", onListo) {
        val a = if (si) ReglasControlRules.Posicion.ACTIVO else ReglasControlRules.Posicion.APAGADO
        repo.mover(ReglasControlRules.BOTON_ROJO, a.clave)
        (if (si) "Las reglas nuevas quedaron en pausa" else "Las reglas nuevas volvieron a su posición") + releer()
    }

    fun guardarParametro(p: ReglasControlRules.Parametro, valor: String, onListo: () -> Unit) =
        guardar("No se pudo guardar.", onListo) {
            if (ReglasControlRules.esDeLlamadas(p.clave)) {
                val vista = repo.cambiarLlamadas { ReglasControlRules.conCambio(it, p.clave, valor) }
                _empresa.update { it.copy(llamadas = vista) }
            } else {
                // De fábrica se manda vacío: el servidor quita el ajuste en vez de guardar el mismo número.
                val r = repo.guardarParametro(p.clave, if (valor == p.fabrica) "" else valor)
                _empresa.update { e ->
                    e.copy(parametros = e.parametros?.map { if (it.clave == p.clave) it.copy(valor = r.valor ?: valor, esPorOmision = r.esPorOmision) else it })
                }
            }
            "${p.etiqueta}: ${ReglasControlRules.visible(p, valor)}"
        }

    /** A quién le suena un área, por tandas. Las demás áreas quedan como estén en el servidor. */
    fun guardarArea(area: ReglasControlRules.Area, tandas: List<List<Long>>, onListo: () -> Unit) =
        guardar("No se pudo guardar a quién le suena.", onListo) {
            val vista = repo.cambiarLlamadas { ReglasControlRules.conTandas(it, area.clave, tandas) }
            _empresa.update { it.copy(llamadas = vista) }
            "${area.titulo}: ${ReglasControlRules.resumenTandas(vista, tandas)}"
        }

    /** Sin [pasos], la cadena de fábrica. */
    fun guardarFirma(flujo: FlujoFirmaDto, pasos: List<ReglasControlRules.Paso>?, onListo: () -> Unit) =
        guardar("No se pudo guardar quién firma.", onListo) {
            val r = repo.guardarFirma(flujo.flujo.orEmpty(), pasos?.let(ReglasControlRules::cuerpo).orEmpty())
            _empresa.update { e -> e.copy(firmas = e.firmas?.map { if (it.flujo == flujo.flujo) r else it }) }
            if (pasos == null) "${flujo.etiqueta}: firman los de fábrica" else "${flujo.etiqueta}: aplica a lo que se pida desde ahora"
        }

    private fun guardar(fallo: String, onListo: () -> Unit, trabajo: suspend () -> String) {
        if (_state.value.guardando) return
        _state.update { it.copy(guardando = true, errorAlGuardar = null) }
        viewModelScope.launch {
            runCatching { trabajo() }
                .onSuccess { texto ->
                    _state.update { it.copy(guardando = false, hecho = texto) }
                    onListo()
                }
                .onFailure { e -> _state.update { it.copy(guardando = false, errorAlGuardar = e.toUserMessage(fallo)) } }
        }
    }

    /** El cambio ya quedó: si releer falla, se agrega al aviso y no se dice como si no se hubiera guardado. */
    private suspend fun releer(): String {
        val r = runCatching { repo.resumen() }.getOrNull() ?: return ". Jala hacia abajo para actualizar la lista"
        _state.update { it.copy(resumen = r, avisoRefresco = null) }
        return ""
    }

    // ───────────── Empresa ─────────────

    fun abrirEmpresa() {
        val e = _empresa.value
        if (e.parametros == null && !e.cargando) cargarEmpresa()
    }

    fun cargarEmpresa() {
        _empresa.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val parametros = async { runCatching { repo.parametros() } }
            val firmas = async { runCatching { repo.firmas() } }
            val llamadas = async { runCatching { repo.llamadas() } }
            val p = parametros.await()
            val f = firmas.await()
            val l = llamadas.await()
            _empresa.update {
                it.copy(
                    cargando = false,
                    parametros = p.getOrNull() ?: it.parametros,
                    firmas = f.getOrNull() ?: it.firmas,
                    llamadas = l.getOrNull() ?: it.llamadas,
                    error = p.exceptionOrNull()?.toUserMessage("No pudimos leer las reglas de la empresa."),
                    incompleta = p.isSuccess && (f.isFailure || l.isFailure),
                )
            }
        }
    }

    private fun cargar() {
        val habia = _state.value.resumen != null
        _state.update { it.copy(cargando = !habia, refrescando = habia, error = null) }
        viewModelScope.launch {
            runCatching { repo.resumen() }
                .onSuccess { r -> _state.update { it.copy(cargando = false, refrescando = false, resumen = r, avisoRefresco = null, sinPermiso = false) } }
                .onFailure { e ->
                    val codigo = (e as? HttpException)?.code()
                    _state.update {
                        when {
                            codigo == 403 || codigo == 404 -> it.copy(cargando = false, refrescando = false, sinPermiso = true)
                            habia -> it.copy(refrescando = false, avisoRefresco = "No se pudo actualizar. Ves lo último que se leyó.")
                            else -> it.copy(cargando = false, error = e.toUserMessage("No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde."))
                        }
                    }
                }
        }
    }
}
