package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.CapturaGuiadaInfoDto
import mx.nexara.mobile.nativeapp.data.api.FichaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.data.api.TableroLeidoDto
import mx.nexara.mobile.nativeapp.data.api.TicketLeidoDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules

/**
 * Vehículos de Core en el teléfono: lo que traigo asignado, mis solicitudes y
 * la flota libre. Los mensajes de error del servidor (400 con la lista de lo
 * que falta, en español) se enseñan tal cual.
 */

/** Qué checklist está abierto: salida o devolución, de solicitud o de inventario. */
data class FlujoChecklist(
    /** Id de la asignación (solicitud) o del vehículo (inventario). */
    val id: Long,
    val vehiculo: String,
    val devolucion: Boolean,
    val inventario: Boolean,
    /** Devolución: el km con el que salió; el final no puede ser menor. */
    val kmInicio: Int? = null,
    /** Devolución: las líneas bajo «Regreso del vehículo» (`GasolinaRules.encabezadoRegreso`). */
    val encabezadoRegreso: List<String>? = null,
) {
    val titulo: String get() = if (devolucion) "Regreso" else "Salida"
}

/** La carga de gasolina abierta: `vehiculo` es «Nissan Frontier · TXA-12-34». */
data class FlujoGasolina(
    val vehicleId: Long,
    val vehiculo: String,
    /** El préstamo en uso (no un vehículo de inventario): la carga va a él y pide foto del ticket o de la bomba. */
    val prestamoId: Long? = null,
    val ficha: FichaVehiculoDto? = null,
    val cargando: Boolean = true,
    val errorFicha: String? = null,
)

/** El nombre con el que se rotula una asignación: «Nissan Frontier · TXA-12-34» o «Vehículo asignado». */
fun AsignacionActivaDto.rotulo(): String = listOfNotNull(
    vehiculo?.nombre?.takeIf { it.isNotBlank() },
    vehiculo?.placas?.takeIf { it.isNotBlank() },
).joinToString(" · ").ifBlank { "Vehículo asignado" }

/**
 * El checklist de REGRESO de lo que traigo asignado. Lo usan el botón «Regreso» de la ficha y el acceso directo «Registrar regreso»
 * (desde la tarjeta «Ahora» y desde la actividad): los dos abren el mismo flujo, con el km de salida y el encabezado con el trabajo.
 */
fun AsignacionActivaDto.flujoDeRegreso(): FlujoChecklist = FlujoChecklist(
    id = id ?: 0L,
    vehiculo = rotulo(),
    devolucion = true,
    inventario = esInventario,
    kmInicio = odometroInicio,
    encabezadoRegreso = GasolinaRules.encabezadoRegreso(
        nombre = vehiculo?.nombre,
        placas = vehiculo?.placas,
        actividad = actividad?.titulo,
        proyecto = actividad?.proyecto,
    ),
)

data class VehiculosUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val activa: AsignacionActivaDto? = null,
    val solicitudes: List<SolicitudResumenDto> = emptyList(),
    val disponibles: List<VehiculoFlotaDto> = emptyList(),
    /** Para «Solicitar»: la actividad a la que se carga el uso del vehículo. */
    val actividades: List<MyActivityItemDto> = emptyList(),
    val flujo: FlujoChecklist? = null,
    /**
     * Captura guiada de 5 pasos (interruptor `vehiculos.captura_guiada` de la API, apagado por omisión): lo que la API
     * contestó en `GET vehicles/captura-guiada`. Con `exigida` la salida y el regreso van por [guiado], no por [flujo].
     */
    val capturaGuiada: CapturaGuiadaInfoDto? = null,
    /** El flujo de 5 pasos abierto (salida o regreso) y lo que la API dice de ESA unidad (último km). */
    val guiado: FlujoChecklist? = null,
    val guiadoInfo: CapturaGuiadaInfoDto? = null,
    val gasolina: FlujoGasolina? = null,
    val enviando: Boolean = false,
    /** Error dentro del checklist o del alta de solicitud (texto del servidor). */
    val accionError: String? = null,
    val mensaje: String? = null,
) {
    val vacio: Boolean
        get() = activa == null && solicitudes.isEmpty() && disponibles.isEmpty()
}

class VehiculosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = VehiclesRepository(app.applicationContext)
    private val guiadaRepo = CapturaGuiadaRepository(app.applicationContext)
    private val actividadesRepo = CoreActivitiesRepository(app.applicationContext)
    private val _state = MutableStateFlow(VehiculosUiState())
    val state: StateFlow<VehiculosUiState> = _state

    init {
        load()
        cargarActividades()
        cargarInterruptor()
    }

    /**
     * ¿Está prendida la captura guiada? Se lee una vez en segundo plano y se recuerda: abrir el checklist nunca espera
     * a la red. Si la API no contesta (sin señal, versión vieja) queda el checklist de siempre.
     */
    private fun cargarInterruptor() {
        viewModelScope.launch {
            val info = withContext(Dispatchers.IO) { runCatching { guiadaRepo.info(null) }.getOrNull() }
            _state.update { it.copy(capturaGuiada = info) }
        }
    }

    fun load(refresh: Boolean = false) {
        _state.update {
            if (refresh) it.copy(refreshing = true, error = null) else it.copy(loading = true, error = null)
        }
        viewModelScope.launch {
            try {
                val data = withContext(Dispatchers.IO) { repo.misVehiculos() }
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = null,
                        activa = data.activa,
                        solicitudes = data.solicitudes.orEmpty(),
                        disponibles = data.disponibles.orEmpty(),
                    )
                }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(loading = false, refreshing = false, error = e.toUserMessage("No se pudo cargar Vehículos"))
                }
            }
        }
    }

    /** Se pide aparte: sin actividades se puede seguir viendo lo asignado. */
    private fun cargarActividades() {
        viewModelScope.launch {
            val abiertas = withContext(Dispatchers.IO) {
                runCatching { actividadesRepo.myActivities().open.orEmpty() }.getOrDefault(emptyList())
            }
            _state.update { it.copy(actividades = abiertas) }
        }
    }

    fun abrirChecklist(flujo: FlujoChecklist) {
        val info = _state.value.capturaGuiada
        if (info?.esExigida == true) {
            _state.update { it.copy(guiado = flujo, guiadoInfo = info, accionError = null) }
            // El último km de ESA unidad (salida de inventario): se pide aparte; sin él la API valida igual.
            if (flujo.inventario) {
                viewModelScope.launch {
                    val propia = withContext(Dispatchers.IO) { runCatching { guiadaRepo.info(flujo.id) }.getOrNull() }
                    if (propia != null) _state.update { s -> if (s.guiado == flujo) s.copy(guiadoInfo = propia) else s }
                }
            }
        } else {
            _state.update { it.copy(flujo = flujo, accionError = null) }
        }
    }

    fun cerrarChecklist() = _state.update { it.copy(flujo = null, guiado = null, guiadoInfo = null, accionError = null) }

    /** Manda la captura de 5 pasos a la ruta que toca según el flujo; sin señal se guarda y sale sola. */
    fun enviarCapturaGuiada(envio: CapturaGuiadaRepository.Envio) {
        val flujo = _state.value.guiado ?: return
        if (_state.value.enviando) return
        val kmAnterior = _state.value.guiadoInfo?.takeIf { it.esExigida }?.ultimoRegistro?.km
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val destino = when {
                    flujo.inventario && flujo.devolucion -> CapturaGuiadaRepository.Destino.DEVOLUCION_INVENTARIO
                    flujo.inventario -> CapturaGuiadaRepository.Destino.SALIDA_INVENTARIO
                    flujo.devolucion -> CapturaGuiadaRepository.Destino.DEVOLUCION
                    else -> CapturaGuiadaRepository.Destino.SALIDA
                }
                val resultado = withContext(Dispatchers.IO) { guiadaRepo.enviar(destino, flujo.id, envio, kmAnterior) }
                runCatching { envio.video.delete() }
                _state.update {
                    it.copy(
                        enviando = false,
                        guiado = null,
                        guiadoInfo = null,
                        mensaje = when {
                            resultado.encolada -> "Sin señal: la captura se guardó y sale sola al volver la red"
                            flujo.devolucion -> "Regreso registrado"
                            else -> "Salida registrada"
                        },
                    )
                }
                load(refresh = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                // IllegalArgumentException: lo que la API rechazaría, dicho antes de mandar; HttpException: el texto del servidor.
                val texto = (e as? IllegalArgumentException)?.message ?: e.toUserMessage("No se pudo enviar la captura")
                _state.update { it.copy(enviando = false, accionError = texto) }
            }
        }
    }

    fun abrirGasolina(vehicleId: Long, vehiculo: String, prestamoId: Long?) {
        _state.update { it.copy(gasolina = FlujoGasolina(vehicleId, vehiculo, prestamoId), accionError = null) }
        cargarFichaDeGasolina()
    }

    fun cerrarGasolina() = _state.update { it.copy(gasolina = null, accionError = null) }

    /** Sin ficha no se sabe si la persona ve costos ni contra qué medir: se reintenta, no se adivina. */
    fun cargarFichaDeGasolina() {
        val abierta = _state.value.gasolina ?: return
        _state.update { it.copy(gasolina = abierta.copy(cargando = true, errorFicha = null)) }
        viewModelScope.launch {
            try {
                val ficha = withContext(Dispatchers.IO) { repo.ficha(abierta.vehicleId) }
                _state.update { s -> s.copy(gasolina = s.gasolina?.copy(ficha = ficha, cargando = false)) }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { s ->
                    s.copy(
                        gasolina = s.gasolina?.copy(
                            cargando = false,
                            errorFicha = e.toUserMessage("No se pudo abrir la ficha del vehículo"),
                        ),
                    )
                }
            }
        }
    }

    /** Lo lee el servidor: la app nunca habla con la IA. `null` = se captura a mano. */
    suspend fun leerTablero(foto: GeoPhoto, odometroPrevio: Int?): TableroLeidoDto? = leerFoto {
        repo.leerTablero(foto, odometroPrevio)
    }

    suspend fun leerTicket(foto: GeoPhoto): TicketLeidoDto? = leerFoto { repo.leerTicket(foto) }

    private suspend fun <T> leerFoto(leer: suspend () -> T): T? = withContext(Dispatchers.IO) {
        try {
            leer()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            null
        }
    }

    fun guardarCarga(form: GasolinaRules.FormCarga, ticket: GeoPhoto?, tablero: GeoPhoto?, evidencia: String) {
        val abierta = _state.value.gasolina ?: return
        if (_state.value.enviando) return
        val odometro = GasolinaRules.aNumero(form.odometro)?.toInt() ?: return
        val litros = GasolinaRules.aNumero(form.litros) ?: return
        val total = GasolinaRules.aNumero(form.total) ?: return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    val prestamo = abierta.prestamoId
                    if (prestamo != null && ticket != null) {
                        repo.gasolinaDelPrestamo(prestamo, odometro, litros, total, form.lleno, ticket, evidencia)
                    } else {
                        repo.registrarCarga(abierta.vehicleId, odometro, litros, total, form.lleno, ticket, tablero)
                    }
                }
                _state.update { it.copy(enviando = false, gasolina = null, mensaje = "Carga guardada") }
                load(refresh = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                // 400 del servidor: «El odómetro no puede ser menor…». Se enseña igual.
                _state.update { it.copy(enviando = false, accionError = e.toUserMessage("No se pudo guardar la carga")) }
            }
        }
    }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun limpiarAccionError() = _state.update { it.copy(accionError = null) }

    /** Lo que otra pieza de la pantalla quiere decir en la misma cinta. */
    fun avisar(mensaje: String) = _state.update { it.copy(mensaje = mensaje) }

    /** Iván. Mientras falle, el diálogo se queda abierto con lo que escribió y lo que dijo el servidor. */
    fun altaUnidad(nombre: String, placas: String, notas: String, onListo: () -> Unit) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repo.altaUnidad(nombre, placas, notas) }
                _state.update { it.copy(enviando = false, mensaje = FlotillaRules.avisoUnidadCreada(nombre)) }
                onListo()
                load(refresh = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(enviando = false, accionError = e.toUserMessage("No se pudo dar de alta la unidad")) }
            }
        }
    }

    fun solicitar(
        destino: DestinoElegido,
        vehicleId: Long,
        motivoUso: String,
        fechaInicio: String,
        fechaFin: String,
        onListo: () -> Unit,
    ) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    repo.solicitar(destino, vehicleId, motivoUso, fechaInicio, fechaFin)
                }
                _state.update { it.copy(enviando = false, mensaje = "Solicitud enviada") }
                onListo()
                load(refresh = true)
            } catch (e: Throwable) {
                // 400 del servidor: lista en español de lo que falta. Se enseña igual.
                _state.update { it.copy(enviando = false, accionError = e.toUserMessage("No se pudo solicitar")) }
            }
        }
    }

    /**
     * Retira mi solicitud pendiente. Solo en línea. Mientras falle (ya avanzó, no es mía, sin señal) la hoja se queda abierta con el
     * motivo del servidor debajo; al salir bien se relee la lista y la solicitud aparece «Cancelada».
     */
    fun cancelarSolicitud(id: Long, motivo: String?, onListo: () -> Unit) {
        if (_state.value.enviando || id <= 0L) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repo.cancelarSolicitud(id, SolicitudPropiaRules.motivoLimpio(motivo)) }
                _state.update { it.copy(enviando = false, mensaje = SolicitudPropiaRules.avisoCancelado(SolicitudPropiaRules.Tipo.VEHICULO)) }
                onListo()
                load(refresh = true)
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        enviando = false,
                        accionError = SolicitudPropiaRules.mensajeDeError(e, SolicitudPropiaRules.Accion.CANCELAR, SolicitudPropiaRules.Tipo.VEHICULO),
                    )
                }
            }
        }
    }

    /** Manda el checklist al endpoint que toca según [FlujoChecklist]. */
    fun enviarChecklist(
        fotos: Map<String, GeoPhoto>,
        odometroKm: Int,
        combustible: String,
    ) {
        val flujo = _state.value.flujo ?: return
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val checklist = repo.checklist(fotos, odometroKm, combustible)
                withContext(Dispatchers.IO) {
                    when {
                        flujo.inventario && flujo.devolucion -> repo.devolucionInventario(flujo.id, checklist)
                        flujo.inventario -> repo.salidaInventario(flujo.id, checklist)
                        flujo.devolucion -> repo.devolucion(flujo.id, checklist)
                        else -> repo.salida(flujo.id, checklist)
                    }
                }
                _state.update {
                    it.copy(
                        enviando = false,
                        flujo = null,
                        mensaje = if (flujo.devolucion) "Regreso registrado" else "Salida registrada",
                    )
                }
                load(refresh = true)
            } catch (e: Throwable) {
                _state.update {
                    it.copy(enviando = false, accionError = e.toUserMessage("No se pudo enviar el checklist"))
                }
            }
        }
    }
}
