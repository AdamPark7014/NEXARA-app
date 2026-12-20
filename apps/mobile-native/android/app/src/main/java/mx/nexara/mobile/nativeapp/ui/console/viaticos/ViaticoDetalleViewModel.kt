package mx.nexara.mobile.nativeapp.ui.console.viaticos

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules

/**
 * Un viático por dentro: importes, reparto, comprobación y —si me toca— la
 * decisión de autorizarlo, rechazarlo o marcarlo pagado.
 *
 * Lo comparten el detalle y la pantalla de reparto; cada una vive en su propia
 * entrada de navegación, así que cada una carga su copia y ninguna se queda con
 * datos viejos de la otra.
 */
data class ViaticoDetalleUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    /** Aviso de un refresco fallido: lo que ya se veía sigue abajo. */
    val error: String? = null,
    val viatico: ViaticoDto? = null,
    val miUsuarioId: Long? = null,
    val administraViaticos: Boolean = false,
    /** `contabilidad.manage`: lo que la API pide para marcar un viático como pagado (genera la póliza). */
    val administraContabilidad: Boolean = false,
    /** Clave del rol de quien mira (null = super admin): decide en qué paso de la cadena puede firmar. */
    val rol: String? = null,
    /** Actividades abiertas, para repartir el gasto entre ellas. */
    val actividades: List<MyActivityItemDto> = emptyList(),
    val cargandoActividades: Boolean = false,
    val enviando: Boolean = false,
    val accionError: String? = null,
    val mensaje: String? = null,
) {
    val esMio: Boolean
        get() {
            val v = viatico ?: return false
            return v.usuarioId == null || miUsuarioId == null || v.usuarioId == miUsuarioId
        }

    /**
     * Repartir es de quien lo pidió: es quien sabe qué visitas cubrió el viaje.
     * Un viático pagado ya salió en una póliza y no se vuelve a repartir.
     */
    val puedeRepartir: Boolean
        get() {
            val v = viatico ?: return false
            return esMio && !v.estaPagado() && !v.estaRechazado()
        }

    /**
     * Solo se comprueba contra dinero ya entregado (`Aprobado` o `Pagado`), y solo quien gastó: los tickets los sube
     * él; quien paga sube la evidencia del pago (Adam, 18-12-2026).
     */
    val puedeComprobar: Boolean
        get() {
            val v = viatico ?: return false
            return (v.estaAprobado() || v.estaPagado()) && esMio
        }

    /**
     * Lo pedí yo y nadie lo ha revisado: se puede corregir o retirar (tanda 2 de «funciones que faltan»). Regla en
     * [ViaticoPropioRules], espejo de la del servidor; si aun así dice que no, se enseña su motivo.
     */
    val puedeCancelarOEditar: Boolean
        get() {
            val v = viatico ?: return false
            return ViaticoPropioRules.puedeCancelarOEditar(v, miUsuarioId)
        }

    /** Nadie autoriza lo suyo: la cadena de aprobación del servidor tampoco lo permite. */
    val puedeDecidir: Boolean
        get() {
            val v = viatico ?: return false
            // La API dice por viático si te toca autorizar (39e719eab); sin ese dato, la regla local.
            v.puedeDecidir?.let { return it.aprobar }
            return administraViaticos && !esMio && v.estaPendiente() &&
                ViaticoFirmaRules.lePuedeTocar(rol, v.approvalStep, v.montoSolicitado, v.origen, v.asignadoPorId, miUsuarioId)
        }

    /** Lo asignó quien mira (y no es dirección): en lugar del botón, «Lo autoriza dirección». */
    val loAutorizaDireccion: Boolean
        get() {
            val v = viatico ?: return false
            return administraViaticos && v.estaPendiente() &&
                ViaticoFirmaRules.loAsigneYo(rol, v.origen, v.asignadoPorId, miUsuarioId)
        }

    /** Regresar la decisión o reabrir el pago: lo decide la API (`puedeRegresar`), la app no recalcula la regla. */
    val puedeRegresar: Boolean
        get() = RegresarDecisionRules.puede(viatico)

    val regresarEsReabrirPago: Boolean
        get() = RegresarDecisionRules.esReabrirPago(viatico?.puedeRegresar)

    /** Pagar es de contabilidad, no de quien solo administra viáticos (VI-07): `contabilidad.manage` y ya aprobado. */
    val puedePagar: Boolean
        get() {
            val v = viatico ?: return false
            return administraContabilidad && v.estaAprobado()
        }
}

class ViaticoDetalleViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ViaticosRepository(app.applicationContext)
    private val actividadesRepo = CoreActivitiesRepository(app.applicationContext)
    private val _state = MutableStateFlow(
        ViaticoDetalleUiState(
            miUsuarioId = repo.miUsuarioId(),
            administraViaticos = repo.administraViaticos(),
            administraContabilidad = repo.administraContabilidad(),
            rol = repo.rolQueFirma(),
        ),
    )
    val state: StateFlow<ViaticoDetalleUiState> = _state

    private var viaticoId: Long = 0L

    fun cargar(id: Long, refresh: Boolean = false) {
        viaticoId = id
        _state.update { if (refresh) it.copy(refreshing = true) else it.copy(loading = true) }
        viewModelScope.launch {
            try {
                val viatico = withContext(Dispatchers.IO) { repo.detalle(id) }
                _state.update {
                    it.copy(loading = false, refreshing = false, error = null, viatico = viatico)
                }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = e.toUserMessage("No se pudo abrir el viático"),
                    )
                }
            }
        }
    }

    /** Las actividades solo hacen falta al repartir; se piden cuando se abre esa pantalla. */
    fun cargarActividades() {
        if (_state.value.cargandoActividades || _state.value.actividades.isNotEmpty()) return
        _state.update { it.copy(cargandoActividades = true) }
        viewModelScope.launch {
            val abiertas = withContext(Dispatchers.IO) {
                runCatching { actividadesRepo.myActivities().open.orEmpty() }.getOrDefault(emptyList())
            }
            _state.update { it.copy(cargandoActividades = false, actividades = abiertas) }
        }
    }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun limpiarAccionError() = _state.update { it.copy(accionError = null) }

    /**
     * Guarda el reparto. El cuadre ya se comprobó en pantalla ([RepartoViatico]),
     * pero si el servidor discrepa —porque el monto cambió mientras tanto— su
     * mensaje se enseña tal cual: dice al centavo cuánto falta o sobra.
     */
    fun guardarReparto(partes: List<ParteReparto>, onListo: () -> Unit) {
        ejecutar(
            accion = { repo.guardarReparto(viaticoId, partes) },
            exito = { encolado ->
                if (encolado) {
                    "Sin conexión: el reparto quedó en la cola y se manda al volver la señal."
                } else if (partes.isEmpty()) {
                    "Reparto deshecho"
                } else {
                    "Reparto guardado"
                }
            },
            fallback = "No se pudo guardar el reparto",
            onListo = onListo,
        )
    }

    fun comprobar(centavos: Long, nota: String?, ticket: GeoPhoto?, onListo: () -> Unit) {
        ejecutar(
            accion = { repo.comprobar(viaticoId, centavos, nota, ticket) },
            exito = { encolado ->
                if (encolado) {
                    "Sin conexión: la comprobación quedó en la cola y sale al volver la señal."
                } else {
                    "Comprobación registrada"
                }
            },
            fallback = "No se pudo comprobar el viático",
            onListo = onListo,
        )
    }

    /**
     * Retira mi solicitud. Solo en línea. Sale del detalle al terminar (ya no existe para el servidor: recargarlo daría 404), así que
     * no se vuelve a pedir; [onListo] cierra la hoja y la pantalla regresa a la lista.
     */
    fun cancelar(motivo: String?, onListo: () -> Unit) {
        ejecutar(
            accion = {
                repo.cancelar(viaticoId, SolicitudPropiaRules.motivoLimpio(motivo))
                false
            },
            exito = { SolicitudPropiaRules.avisoCancelado(SolicitudPropiaRules.Tipo.VIATICO) },
            fallback = "No se pudo cancelar el viático",
            onListo = onListo,
            recargar = false,
            errorDe = { SolicitudPropiaRules.mensajeDeError(it, SolicitudPropiaRules.Accion.CANCELAR, SolicitudPropiaRules.Tipo.VIATICO) },
        )
    }

    /** Corrige lo que cambió (categoría, motivo, monto). Solo en línea; con reparto y monto nuevo, el reparto se quita en el mismo guardado. */
    fun editar(cambios: ViaticoCambios, onListo: () -> Unit) {
        if (cambios.vacio) return
        ejecutar(
            accion = {
                repo.editar(viaticoId, cambios)
                false
            },
            exito = { SolicitudPropiaRules.avisoCorregido(SolicitudPropiaRules.Tipo.VIATICO) },
            fallback = "No se pudo corregir el viático",
            onListo = onListo,
            errorDe = { SolicitudPropiaRules.mensajeDeError(it, SolicitudPropiaRules.Accion.CORREGIR, SolicitudPropiaRules.Tipo.VIATICO) },
        )
    }

    fun aprobar(centavosAprobados: Long?, nota: String?, onListo: () -> Unit) {
        ejecutar(
            accion = {
                repo.aprobar(viaticoId, centavosAprobados, nota)
                false
            },
            exito = { "Viático aprobado" },
            fallback = "No se pudo aprobar",
            onListo = onListo,
        )
    }

    fun rechazar(nota: String?, onListo: () -> Unit) {
        ejecutar(
            accion = {
                repo.rechazar(viaticoId, nota)
                false
            },
            exito = { "Viático rechazado" },
            fallback = "No se pudo rechazar",
            onListo = onListo,
        )
    }

    fun regresarDecision(motivo: String, onListo: () -> Unit) {
        val reabrirPago = _state.value.regresarEsReabrirPago
        ejecutar(
            accion = {
                repo.revertir(viaticoId, motivo)
                false
            },
            exito = { RegresarDecisionRules.aviso(reabrirPago) },
            fallback = "No se pudo regresar la decisión",
            onListo = onListo,
        )
    }

    fun marcarPagado(comprobante: GeoPhoto, onListo: () -> Unit) {
        ejecutar(
            accion = {
                repo.pagarConComprobante(viaticoId, comprobante)
                false
            },
            exito = { "Marcado como pagado" },
            fallback = "No se pudo marcar como pagado",
            onListo = onListo,
        )
    }

    /**
     * Una mutación: bloquea el botón, manda, recarga el detalle y avisa.
     *
     * Si falla, [onListo] no corre: la hoja sigue abierta con lo que la persona
     * escribió y el error del servidor debajo, para que corrija sin volver a
     * teclear nada.
     */
    private fun ejecutar(
        accion: suspend () -> Boolean,
        exito: (encolado: Boolean) -> String,
        fallback: String,
        onListo: () -> Unit,
        /** `false` cuando la acción deja al viático fuera de la vista (cancelado): volver a leerlo daría 404. */
        recargar: Boolean = true,
        /** El texto del error si la acción tiene el suyo; sin él, el del servidor con [fallback]. */
        errorDe: ((Throwable) -> String)? = null,
    ) {
        if (_state.value.enviando || viaticoId <= 0L) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val encolado = withContext(Dispatchers.IO) { accion() }
                _state.update { it.copy(enviando = false, mensaje = exito(encolado)) }
                onListo()
                if (recargar) cargar(viaticoId, refresh = true)
            } catch (e: Throwable) {
                _state.update { it.copy(enviando = false, accionError = errorDe?.invoke(e) ?: e.toUserMessage(fallback)) }
            }
        }
    }
}
