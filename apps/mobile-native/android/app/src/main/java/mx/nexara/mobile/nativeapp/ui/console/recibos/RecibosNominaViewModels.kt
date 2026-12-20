package mx.nexara.mobile.nativeapp.ui.console.recibos

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ReciboCorreoDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.RecibosNominaRepository
import retrofit2.HttpException

/** ¿El servidor negó el acceso (403)? Se dice «sin permiso», no «error». */
internal fun Throwable.esSinPermiso(): Boolean = (this as? HttpException)?.code() == 403

/** ¿Otro cambió el recibo mientras tanto (409)? El mensaje del servidor lo explica y se vuelve a leer. */
internal fun Throwable.esConflicto(): Boolean = (this as? HttpException)?.code() == 409

// ───────────────────────────── «Mis recibos de nómina» ─────────────────────────────

/**
 * La lista de la persona. Misma regla que el resto de las consultas: un fallo al refrescar no borra lo que ya se veía (en campo,
 * con media raya de señal, perder la lista por un refresco fallido es peor que leer un dato de hace un momento).
 */
data class RecibosListaUi(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val items: List<ReciboNominaDto> = emptyList(),
    val pendientes: Int = 0,
    /** Ya hubo una respuesta del servidor (con ella, una lista vacía es «no tienes recibos», no «cargando»). */
    val cargado: Boolean = false,
    /** Primera carga fallida: no hay nada que enseñar. */
    val error: String? = null,
    val sinPermiso: Boolean = false,
    /** Refresco fallido con datos viejos a la vista. */
    val avisoRefresco: String? = null,
)

class RecibosNominaListaViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = RecibosNominaRepository(app.applicationContext)

    private val _state = MutableStateFlow(RecibosListaUi())
    val state: StateFlow<RecibosListaUi> = _state

    private var arrancado = false

    /** La primera carga la dispara la pantalla, y solo una vez: girar el teléfono no vuelve a pedirlo. */
    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar()
    }

    fun cargar() {
        _state.update { it.copy(cargando = !it.cargado, refrescando = it.cargado, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val r = repo.mios()
                val ordenados = RecibosNominaRules.ordenar(r.items)
                _state.value = RecibosListaUi(
                    cargando = false,
                    items = ordenados,
                    // Lo que cuenta el servidor; si no lo manda, lo que se ve.
                    pendientes = r.pendientes ?: RecibosNominaRules.porFirmar(ordenados),
                    cargado = true,
                )
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudieron cargar tus recibos")
                _state.update {
                    if (it.cargado) {
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje, sinPermiso = e.esSinPermiso())
                    }
                }
            }
        }
    }
}

// ───────────────────────────── Un recibo ─────────────────────────────

/** El PDF del recibo: bajado a la caché, o por qué no se pudo. */
sealed interface ReciboPdfUi {
    data object Cargando : ReciboPdfUi
    data class Listo(val archivo: File) : ReciboPdfUi
    data class Fallo(val mensaje: String) : ReciboPdfUi
}

/** El correo abierto en el visor: el HTML bajado con sesión, o por qué no. */
data class CorreoAbiertoUi(
    val correo: ReciboCorreoDto,
    val html: String? = null,
    val error: String? = null,
)

data class ReciboDetalleUi(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val recibo: ReciboNominaDto? = null,
    /** Primera carga fallida. */
    val error: String? = null,
    val sinPermiso: Boolean = false,
    /** Refresco fallido con el recibo anterior a la vista. */
    val avisoRefresco: String? = null,
    val pdf: ReciboPdfUi = ReciboPdfUi.Cargando,
    val firmando: Boolean = false,
    val errorFirma: String? = null,
    /** Reenviar o anular en curso (dirección). */
    val enAccion: Boolean = false,
    val errorAccion: String? = null,
    /** Algo que decir una vez: «Firmaste…», «Correo reenviado», el mensaje de un 409. */
    val aviso: String? = null,
    val correo: CorreoAbiertoUi? = null,
)

class ReciboDetalleViewModel(app: Application, private val id: Long) : AndroidViewModel(app) {
    private val repo = RecibosNominaRepository(app.applicationContext)

    private val _state = MutableStateFlow(ReciboDetalleUi())
    val state: StateFlow<ReciboDetalleUi> = _state

    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar()
    }

    /** Lee el recibo (el API aprovecha para preguntar a Brevo por los correos) y, si hace falta, baja su PDF. */
    fun cargar() {
        _state.update {
            it.copy(cargando = it.recibo == null, refrescando = it.recibo != null, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            try {
                val r = repo.ver(id)
                _state.update { it.copy(cargando = false, refrescando = false, recibo = r) }
                if (_state.value.pdf !is ReciboPdfUi.Listo || estadoDelPdf != r.estado) cargarPdf(r)
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudo abrir el recibo")
                _state.update {
                    if (it.recibo != null) {
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje, sinPermiso = e.esSinPermiso())
                    }
                }
            }
        }
    }

    /** El estado del recibo con el que se bajó el PDF: al firmar o anular el API genera otro. */
    private var estadoDelPdf: String? = null

    fun cargarPdf(r: ReciboNominaDto? = _state.value.recibo) {
        _state.update { it.copy(pdf = ReciboPdfUi.Cargando) }
        viewModelScope.launch {
            try {
                val archivo = repo.pdf(id, r?.estado)
                estadoDelPdf = r?.estado
                _state.update { it.copy(pdf = ReciboPdfUi.Listo(archivo)) }
            } catch (e: Throwable) {
                _state.update { it.copy(pdf = ReciboPdfUi.Fallo(e.toUserMessage("No se pudo bajar el PDF del recibo"))) }
            }
        }
    }

    /**
     * Manda la firma. Doble toque protegido: con una firma en vuelo el segundo toque no hace nada (y el API tampoco dejaría
     * pasar dos). Un 409 (ya firmado o anulado) enseña el mensaje del servidor y vuelve a leer el recibo.
     */
    fun firmar(png: ByteArray) {
        val actual = _state.value
        if (actual.firmando) return
        FirmaReglas.faltaDelPng(png)?.let { falta ->
            _state.update { it.copy(errorFirma = falta) }
            return
        }
        _state.update { it.copy(firmando = true, errorFirma = null) }
        viewModelScope.launch {
            try {
                val firmado = repo.firmar(id, png)
                _state.update { it.copy(firmando = false, recibo = firmado, aviso = AVISO_FIRMADO) }
                cargarPdf(firmado)
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudo firmar el recibo")
                if (e.esConflicto()) {
                    _state.update { it.copy(firmando = false, aviso = mensaje) }
                    cargar()
                } else {
                    _state.update { it.copy(firmando = false, errorFirma = mensaje) }
                }
            }
        }
    }

    // ── Dirección ──

    fun reenviar() {
        if (_state.value.enAccion) return
        _state.update { it.copy(enAccion = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val r = repo.reenviar(id)
                _state.update { it.copy(enAccion = false, recibo = r, aviso = AVISO_REENVIADO) }
            } catch (e: Throwable) {
                _state.update { it.copy(enAccion = false, errorAccion = e.toUserMessage("No se pudo reenviar el correo")) }
                if (e.esConflicto()) cargar()
            }
        }
    }

    /** Anula con motivo (el API pide al menos 5 letras). `onListo` cierra el cuadro cuando el servidor lo aceptó. */
    fun anular(motivo: String, onListo: () -> Unit) {
        if (_state.value.enAccion) return
        RecibosNominaRules.faltaMotivo(motivo)?.let { falta ->
            _state.update { it.copy(errorAccion = falta) }
            return
        }
        _state.update { it.copy(enAccion = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val r = repo.anular(id, motivo)
                _state.update { it.copy(enAccion = false, recibo = r, aviso = AVISO_ANULADO) }
                cargarPdf(r)
                onListo()
            } catch (e: Throwable) {
                _state.update { it.copy(enAccion = false, errorAccion = e.toUserMessage("No se pudo anular el recibo")) }
                if (e.esConflicto()) cargar()
            }
        }
    }

    // ── Correos embebidos ──

    /** Abre un correo en el visor: baja su HTML con la sesión (el WebView no la tiene). */
    fun abrirCorreo(c: ReciboCorreoDto) {
        val correoId = c.id ?: return
        _state.update { it.copy(correo = CorreoAbiertoUi(c)) }
        viewModelScope.launch {
            try {
                val html = repo.correoHtml(id, correoId)
                _state.update { s -> if (s.correo?.correo?.id == correoId) s.copy(correo = CorreoAbiertoUi(c, html = html)) else s }
            } catch (e: Throwable) {
                _state.update { s ->
                    if (s.correo?.correo?.id == correoId) {
                        s.copy(correo = CorreoAbiertoUi(c, error = e.toUserMessage("No se pudo abrir el correo")))
                    } else {
                        s
                    }
                }
            }
        }
    }

    fun cerrarCorreo() = _state.update { it.copy(correo = null) }

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    fun descartarErrorFirma() = _state.update { it.copy(errorFirma = null) }

    fun descartarErrorAccion() = _state.update { it.copy(errorAccion = null) }

    companion object {
        const val AVISO_FIRMADO = "Firmaste de conformidad. El recibo quedó con tu firma."
        const val AVISO_REENVIADO = "Correo reenviado"
        const val AVISO_ANULADO = "Recibo anulado"
    }
}
