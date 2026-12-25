package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CompaneroDto
import mx.nexara.mobile.nativeapp.data.api.PedirActividadRequest
import mx.nexara.mobile.nativeapp.data.api.RechazarSolicitudRequest
import mx.nexara.mobile.nativeapp.data.api.SolicitudCompaneroDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudesCompanerosApi
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoHecho
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.more.PedirCompraRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

data class SolicitudesCompanerosEstado(
    val recibidas: List<SolicitudCompaneroDto> = emptyList(),
    val enviadas: List<SolicitudCompaneroDto> = emptyList(),
    /** null = todavía no se leen. */
    val companeros: List<CompaneroDto>? = null,
    val ocupado: Boolean = false,
    val error: String? = null,
    val aviso: String? = null,
)

class SolicitudesCompanerosViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)
    private val api: SolicitudesCompanerosApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
    ).create(SolicitudesCompanerosApi::class.java)

    private val _estado = MutableStateFlow(SolicitudesCompanerosEstado())
    val estado: StateFlow<SolicitudesCompanerosEstado> = _estado

    /** Si falla, Actividades se ve como siempre y se queda lo que ya se veía: esto es un extra. */
    fun cargar() {
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { api.mias() }
                _estado.update { it.copy(recibidas = r.received.orEmpty(), enviadas = r.sent.orEmpty()) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
            }
        }
    }

    fun cargarCompaneros() {
        limpiarError()
        viewModelScope.launch {
            try {
                val lista = withContext(Dispatchers.IO) { api.companeros() }
                _estado.update { it.copy(companeros = lista) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(error = e.toUserMessage("No se pudo leer la lista de compañeros")) }
            }
        }
    }

    fun limpiarError() = _estado.update { it.copy(error = null) }
    fun descartarAviso() = _estado.update { it.copy(aviso = null) }

    fun pedir(para: CompaneroDto, titulo: String, detalle: String, onListo: () -> Unit) =
        enviar("No se pudo enviar. Lo que escribiste sigue aquí.", onListo) {
            api.pedir(PedirActividadRequest(para.id, titulo.trim(), detalle.trim().ifEmpty { null }))
            "Solicitud enviada a ${para.nombre.orEmpty()}."
        }

    fun cancelar(s: SolicitudCompaneroDto) = enviar("No se pudo cancelar") {
        api.cancelar(s.id)
        "Solicitud cancelada."
    }

    fun aceptar(s: SolicitudCompaneroDto, onListo: () -> Unit) = enviar("No se pudo aceptar", onListo) {
        api.aceptar(s.id)
        "Aceptada: ya está entre tus actividades."
    }

    fun rechazar(s: SolicitudCompaneroDto, motivo: String, onListo: () -> Unit) = enviar("No se pudo rechazar", onListo) {
        api.rechazar(s.id, RechazarSolicitudRequest(motivo.trim()))
        "Solicitud rechazada."
    }

    private fun enviar(fallo: String, onListo: () -> Unit = {}, accion: suspend () -> String) {
        if (_estado.value.ocupado) return
        _estado.update { it.copy(ocupado = true, error = null, aviso = null) }
        viewModelScope.launch {
            try {
                val aviso = withContext(Dispatchers.IO) { accion() }
                _estado.update { it.copy(aviso = aviso) }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(error = e.toUserMessage(fallo)) }
            } finally {
                _estado.update { it.copy(ocupado = false) }
                cargar()
            }
        }
    }
}

/** El bloque de «Mis actividades»: pedirle algo a un compañero y ver en qué van las solicitudes de uno y otro lado. */
@Composable
internal fun SolicitudesCompanerosBloque(
    refreshKey: Any?,
    onOpenActivity: (Long) -> Unit,
    /** Se aceptó una: la cola de actividades cambió. */
    onCambio: () -> Unit,
    /** Renglones de la misma lista, antes y después: todo lo de vez en cuando va en una sola. */
    antes: @Composable () -> Unit = {},
    despues: @Composable () -> Unit = {},
) {
    val vm: SolicitudesCompanerosViewModel = viewModel()
    val estado by vm.estado.collectAsState()
    var pidiendo by rememberSaveable { mutableStateOf(false) }
    var viendo by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(refreshKey) { vm.cargar() }
    val hay = estado.recibidas.isNotEmpty() || estado.enviadas.isNotEmpty()

    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        estado.aviso?.takeIf { !viendo }?.let { MoreAvisoHecho(it, onCerrar = vm::descartarAviso) }
        NxGrupo(vidrio = true) {
            antes()
            NxFilaMaqueta(
                titulo = "Pedirle algo a un compañero",
                subtitulo = "Si acepta, la actividad queda a su nombre",
                izquierda = { NxIconoTintado("usuarios") },
                derecha = { FlechaDeFila() },
                modifier = Modifier.clickable(role = Role.Button) {
                    vm.descartarAviso()
                    vm.cargarCompaneros()
                    pidiendo = true
                },
            )
            if (hay) {
                DivisorDeLista()
                NxFilaMaqueta(
                    titulo = "Solicitudes entre compañeros",
                    subtitulo = SolicitudesCompanerosRules.resumen(estado.recibidas, estado.enviadas),
                    izquierda = { NxIconoTintado("chat") },
                    derecha = { FlechaDeFila() },
                    modifier = Modifier.clickable(role = Role.Button) {
                        vm.limpiarError()
                        vm.descartarAviso()
                        viendo = true
                    },
                )
            }
            despues()
        }
    }

    if (pidiendo) HojaPedirAlCompanero(estado, vm) { pidiendo = false }
    if (viendo) {
        HojaSolicitudes(
            estado, vm,
            onOpenActivity = { id ->
                viendo = false
                onOpenActivity(id)
            },
            onCambio = onCambio,
            onCerrar = { viendo = false },
        )
    }
}

@Composable
private fun HojaPedirAlCompanero(estado: SolicitudesCompanerosEstado, vm: SolicitudesCompanerosViewModel, onCerrar: () -> Unit) {
    var para by remember { mutableStateOf<CompaneroDto?>(null) }
    var eligiendo by remember { mutableStateOf(false) }
    var buscar by rememberSaveable { mutableStateOf("") }
    var titulo by rememberSaveable { mutableStateOf("") }
    var detalle by rememberSaveable { mutableStateOf("") }

    if (eligiendo) {
        NxSheet(onDismiss = { eligiendo = false }, titulo = "¿A quién?", fraccionDeAlto = 0.88f, etiquetaCancelar = "Volver") {
            val lista = estado.companeros
            when {
                lista != null -> {
                    NxSearchField(value = buscar, onValueChange = { buscar = it }, placeholder = "Nombre o puesto")
                    val hallados = SolicitudesCompanerosRules.buscar(lista, buscar)
                    if (hallados.isEmpty()) {
                        Text("Nadie con esa búsqueda.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    } else {
                        NxGrupo {
                            hallados.forEachIndexed { i, c ->
                                NxFila(
                                    principal = c.nombre.orEmpty(), secundario = c.puesto, separador = i < hallados.lastIndex,
                                    onClick = {
                                        para = c
                                        eligiendo = false
                                    },
                                )
                            }
                        }
                    }
                }
                estado.error != null -> NxErrorBlock(estado.error, onRetry = vm::cargarCompaneros)
                else -> NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
            }
        }
        return
    }
    val falta = SolicitudesCompanerosRules.faltaPedir(para, titulo)
    NxSheet(
        onDismiss = { if (!estado.ocupado) onCerrar() },
        titulo = "Pedirle algo a un compañero",
        subtitulo = "Si acepta, la actividad queda a su nombre y tú la sigues",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Enviar",
        accionHabilitada = falta == null,
        accionCargando = estado.ocupado,
        motivoDeshabilitada = falta,
        onAccion = { para?.let { vm.pedir(it, titulo, detalle, onCerrar) } },
    ) {
        TextoError(estado.error)
        NxGrupo {
            NxFila(
                principal = para?.nombre ?: "Elige a quién",
                secundario = para?.puesto,
                onClick = {
                    if (estado.companeros == null) vm.cargarCompaneros()
                    eligiendo = true
                },
                separador = false,
            )
        }
        NxFormTextField(value = titulo, onValueChange = { titulo = it.take(200) }, label = "¿Qué le pides?")
        NxFormTextField(
            value = detalle, onValueChange = { detalle = it.take(2000) }, label = "Cuándo, dónde y qué hace falta (opcional)",
            singleLine = false, minLines = 3, imeAction = ImeAction.Default,
        )
    }
}

@Composable
private fun HojaSolicitudes(
    estado: SolicitudesCompanerosEstado,
    vm: SolicitudesCompanerosViewModel,
    onOpenActivity: (Long) -> Unit,
    onCambio: () -> Unit,
    onCerrar: () -> Unit,
) {
    var rechazando by remember { mutableStateOf<Long?>(null) }
    NxSheet(onDismiss = onCerrar, titulo = "Solicitudes entre compañeros", fraccionDeAlto = 0.88f, etiquetaCancelar = "Cerrar") {
        TextoError(estado.error)
        estado.aviso?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText) }
        if (estado.recibidas.isNotEmpty()) Titulo("Te pidieron")
        estado.recibidas.forEach { s ->
            Ficha(s, recibida = true, onOpenActivity = onOpenActivity) {
                if (rechazando == s.id) {
                    Rechazo(ocupado = estado.ocupado, onVolver = { rechazando = null }) { motivo ->
                        vm.rechazar(s, motivo) { rechazando = null }
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSecondaryButton(text = "Rechazar", onClick = { rechazando = s.id }, modifier = Modifier.weight(1f), enabled = !estado.ocupado)
                        NxPrimaryButton(text = "Aceptar", onClick = { vm.aceptar(s, onCambio) }, modifier = Modifier.weight(1f), enabled = !estado.ocupado)
                    }
                }
            }
        }
        if (estado.enviadas.isNotEmpty()) Titulo("Pediste")
        estado.enviadas.forEach { s ->
            Ficha(s, recibida = false, onOpenActivity = onOpenActivity) {
                NxTextButton("Cancelar solicitud", onClick = { vm.cancelar(s) }, enabled = !estado.ocupado, contentColor = NxColors.DangerText)
            }
        }
    }
}

@Composable
private fun Rechazo(ocupado: Boolean, onVolver: () -> Unit, onRechazar: (String) -> Unit) {
    var motivo by rememberSaveable { mutableStateOf("") }
    NxFormTextField(value = motivo, onValueChange = { motivo = it.take(500) }, label = "¿Por qué no puedes?", singleLine = false, minLines = 2, imeAction = ImeAction.Default)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSecondaryButton(text = "Volver", onClick = onVolver, modifier = Modifier.weight(1f))
        NxPrimaryButton(
            text = "Rechazar", onClick = { onRechazar(motivo) }, modifier = Modifier.weight(1f),
            enabled = !ocupado && SolicitudesCompanerosRules.faltaRechazar(motivo) == null,
        )
    }
}

/** Una solicitud; [acciones] solo sale mientras nadie la contesta. */
@Composable
private fun Ficha(s: SolicitudCompaneroDto, recibida: Boolean, onOpenActivity: (Long) -> Unit, acciones: @Composable () -> Unit) {
    val otro = if (recibida) s.fromUser else s.toUser
    MoreTarjeta {
        Text(s.title.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        Text(
            listOfNotNull(otro?.nombre, PedirCompraRules.dia(s.createdAt)?.let { NxFormat.fechaCorta(it) }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall, color = NxColors.Muted,
        )
        s.description?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
        NxStatusChip(SolicitudesCompanerosRules.estado(s), SolicitudesCompanerosRules.tono(s, recibida))
        s.rejectReason?.takeIf { it.isNotBlank() }?.let { Text("Motivo: $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        val actividad = s.activity
        when {
            SolicitudesCompanerosRules.pendiente(s) -> acciones()
            actividad != null -> NxTextButton("Ver ${actividad.anNumber ?: "la actividad"}", onClick = { onOpenActivity(actividad.id) })
        }
    }
}

@Composable
private fun Titulo(texto: String) =
    Text(texto, style = MaterialTheme.typography.titleSmall, color = NxColors.Muted, modifier = Modifier.fillMaxWidth())

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}
