package mx.nexara.mobile.nativeapp.ui.console.ausencias

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import java.time.YearMonth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AsignarAusenciasRequest
import mx.nexara.mobile.nativeapp.data.api.AusenciaDto
import mx.nexara.mobile.nativeapp.data.api.CalendarioAusenciasDto
import mx.nexara.mobile.nativeapp.data.api.DiaOmitidoDto
import mx.nexara.mobile.nativeapp.data.api.DiasDePersonaRequest
import mx.nexara.mobile.nativeapp.data.api.MisAusenciasDto
import mx.nexara.mobile.nativeapp.data.api.SolicitarAusenciaRequest
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AusenciasRepository
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.recibos.esSinPermiso

/** Lo que se está guardando: un solo envío a la vez, y su error dentro de la hoja abierta. */
data class EnvioAusencias(val enviando: Boolean = false, val error: String? = null, val aviso: String? = null)

/** Lo propio y el mes del equipo. Un fallo al refrescar no borra lo que ya se veía. */
class AusenciasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = AusenciasRepository(app.applicationContext)

    private val _mio = MutableStateFlow(CargaUiState<MisAusenciasDto>())
    val mio: StateFlow<CargaUiState<MisAusenciasDto>> = _mio

    private val _equipo = MutableStateFlow(CargaUiState<CalendarioAusenciasDto>())
    val equipo: StateFlow<CargaUiState<CalendarioAusenciasDto>> = _equipo

    private val _mes = MutableStateFlow(YearMonth.from(HorariosRules.hoy()))
    val mes: StateFlow<YearMonth> = _mes

    /** El API contestó 403: quien mira no tiene equipo y solo ve lo suyo. */
    private val _sinEquipo = MutableStateFlow(false)
    val sinEquipo: StateFlow<Boolean> = _sinEquipo

    /** Los días elegidos de cada persona: se dan todos de una vez y pueden ser distintos. */
    private val _eleccion = MutableStateFlow<Map<Long, Set<LocalDate>>>(emptyMap())
    val eleccion: StateFlow<Map<Long, Set<LocalDate>>> = _eleccion

    private val _omitidos = MutableStateFlow<List<DiaOmitidoDto>>(emptyList())
    val omitidos: StateFlow<List<DiaOmitidoDto>> = _omitidos

    private val _envio = MutableStateFlow(EnvioAusencias())
    val envio: StateFlow<EnvioAusencias> = _envio

    fun cargarMio() {
        _mio.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.mias()
                _mio.value = CargaUiState(cargando = false, datos = datos)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _mio.update { it.conFallo(e.toUserMessage("No se pudieron cargar tus días")) }
            }
        }
    }

    fun cargarEquipo() {
        val mes = _mes.value
        _equipo.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.calendario(mes.atDay(1).toString(), mes.atEndOfMonth().toString())
                if (mes == _mes.value) _equipo.value = CargaUiState(cargando = false, datos = datos)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (mes != _mes.value) return@launch
                if (e.esSinPermiso()) _sinEquipo.value = true
                _equipo.update { it.conFallo(e.toUserMessage("No se pudo cargar el calendario")) }
            }
        }
    }

    fun mover(nuevo: YearMonth) {
        if (nuevo == _mes.value) return
        _mes.value = nuevo
        cargarEquipo()
    }

    fun alternar(userId: Long, dia: LocalDate) = _eleccion.update { todos ->
        val suyos = todos[userId].orEmpty()
        val nuevos = if (dia in suyos) suyos - dia else suyos + dia
        if (nuevos.isEmpty()) todos - userId else todos + (userId to nuevos)
    }

    fun quitarSeleccion() { _eleccion.value = emptyMap() }

    fun limpiarError() = _envio.update { it.copy(error = null) }

    fun descartarAviso() = _envio.update { it.copy(aviso = null) }

    fun descartarOmitidos() { _omitidos.value = emptyList() }

    /**
     * Cada rango seguido es una solicitud. Si una falla a la mitad, [onFaltan] recibe solo los días que no salieron: al
     * reintentar no se repite lo que ya se mandó.
     */
    fun pedir(
        tipo: String,
        fechas: Set<LocalDate>,
        horas: Pair<String, String>?,
        motivo: String,
        onFaltan: (Set<LocalDate>) -> Unit,
        onListo: () -> Unit,
    ) = enviar("No se pudo enviar. Lo que elegiste sigue aquí para reintentar.") {
        var faltan = fechas
        try {
            AusenciasRules.enRangos(fechas).forEach { (desde, hasta) ->
                repo.solicitar(
                    SolicitarAusenciaRequest(tipo, desde.toString(), hasta.toString(), motivo.trim(), horas?.first, horas?.second),
                )
                faltan = faltan.filterTo(mutableSetOf()) { it.isBefore(desde) || it.isAfter(hasta) }
            }
        } finally {
            if (faltan.size != fechas.size) {
                onFaltan(faltan)
                cargarMio()
            }
        }
        onListo()
        "Solicitud enviada. Te avisamos en cuanto la autoricen."
    }

    fun dar(tipo: String, horas: Pair<String, String>?, motivo: String, onListo: () -> Unit) =
        enviar("No se pudo guardar. Tu selección sigue aquí para reintentar.") {
            val r = repo.asignar(
                AsignarAusenciasRequest(
                    tipo = tipo,
                    asignaciones = _eleccion.value.map { (id, fechas) -> DiasDePersonaRequest(id, fechas.sorted().map { it.toString() }) },
                    motivo = motivo.trim().ifEmpty { null },
                    horaDesde = horas?.first,
                    horaHasta = horas?.second,
                ),
            )
            quitarSeleccion()
            onListo()
            cargarEquipo()
            _omitidos.value = r.omitidos.orEmpty()
            if (r.omitidos.isNullOrEmpty()) "Listo. Ya le avisamos a cada quien." else null
        }

    fun quitar(a: AusenciaDto, onListo: () -> Unit) {
        val userId = a.userId ?: return
        enviar("No se pudo quitar") {
            repo.quitar(userId, AusenciasRules.diasDe(a).map { it.toString() })
            onListo()
            cargarEquipo()
            "Se quitó. Ya le avisamos."
        }
    }

    fun decidir(a: AusenciaDto, aprobar: Boolean, motivo: String?, onListo: () -> Unit) {
        val id = a.id ?: return
        enviar("No se pudo guardar") {
            repo.decidir(id, aprobar, motivo)
            onListo()
            cargarEquipo()
            if (aprobar) "Autorizado. Ya le avisamos." else "Rechazado. Ya le avisamos."
        }
    }

    fun cancelar(a: AusenciaDto, onListo: () -> Unit) {
        val id = a.id ?: return
        enviar("No se pudo cancelar") {
            repo.cancelar(id)
            onListo()
            cargarMio()
            "Solicitud cancelada."
        }
    }

    private fun enviar(fallo: String, hacer: suspend () -> String?) {
        if (_envio.value.enviando) return
        _envio.value = EnvioAusencias(enviando = true)
        viewModelScope.launch {
            try {
                _envio.value = EnvioAusencias(aviso = hacer())
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _envio.value = EnvioAusencias(error = e.toUserMessage(fallo))
            }
        }
    }

    private fun <T> CargaUiState<T>.conFallo(texto: String): CargaUiState<T> = copy(
        cargando = false,
        refrescando = false,
        error = if (hayDatos) null else texto,
        avisoRefresco = if (hayDatos) texto else null,
    )
}
