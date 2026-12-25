package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AlmacenDestinoDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.OrdenPorRecibirDto
import mx.nexara.mobile.nativeapp.data.api.PorRecibirApi
import mx.nexara.mobile.nativeapp.data.api.RecepcionRecienteDto
import mx.nexara.mobile.nativeapp.data.api.RecibirOrdenRequest
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

data class PorRecibirEstado(
    val puedeRecibir: Boolean = false,
    val ordenes: List<OrdenPorRecibirDto> = emptyList(),
    val almacenes: List<AlmacenDestinoDto> = emptyList(),
    val recibidas: List<RecepcionRecienteDto> = emptyList(),
    val enviando: Boolean = false,
    val error: String? = null,
    val aviso: String? = null,
) {
    val visible: Boolean get() = puedeRecibir && (ordenes.isNotEmpty() || recibidas.isNotEmpty() || aviso != null)
}

class PorRecibirViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)
    private val api: PorRecibirApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
    ).create(PorRecibirApi::class.java)

    private val _estado = MutableStateFlow(PorRecibirEstado())
    val estado: StateFlow<PorRecibirEstado> = _estado

    /** Si falla (sin señal, un servidor anterior sin esta ruta), Almacén se ve como siempre: esto es un extra. */
    fun cargar() {
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { api.listar() }
                _estado.update {
                    it.copy(
                        puedeRecibir = r.puedeRecibir == true,
                        ordenes = r.ordenes.orEmpty(),
                        almacenes = r.almacenes.orEmpty(),
                        recibidas = r.recibidas.orEmpty(),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Se queda lo que ya se veía.
            }
        }
    }

    fun limpiarError() = _estado.update { it.copy(error = null) }
    fun ponerError(texto: String) = _estado.update { it.copy(error = texto) }
    fun descartarAviso() = _estado.update { it.copy(aviso = null) }

    fun recibir(o: OrdenPorRecibirDto, cuerpo: RecibirOrdenRequest, onListo: () -> Unit) {
        if (_estado.value.enviando) return
        _estado.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { api.recibir(o.id, cuerpo) }
                val como = if (r.completa == true) "completa" else "en parte"
                _estado.update { it.copy(aviso = "${r.orden ?: o.folio ?: "Orden"} recibida $como. Recepción ${r.folio.orEmpty()}.") }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(error = e.toUserMessage("No se pudo registrar. Lo que escribiste sigue aquí.")) }
            } finally {
                _estado.update { it.copy(enviando = false) }
                cargar()
            }
        }
    }
}

/** El bloque de Almacén: lo que viene en camino y lo recibido hace poco. Solo se pinta a quien puede recibir. */
@Composable
fun PorRecibirBloque(estado: PorRecibirEstado, vm: PorRecibirViewModel, onRecibido: () -> Unit) {
    var viendo by remember { mutableStateOf(false) }
    var recibiendo by remember { mutableStateOf<OrdenPorRecibirDto?>(null) }
    var recibida by remember { mutableStateOf<RecepcionRecienteDto?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        estado.aviso?.let { MoreAvisoHecho(it, onCerrar = vm::descartarAviso) }
        if (estado.ordenes.isNotEmpty() || estado.recibidas.isNotEmpty()) {
            NxGrupo {
                NxFila(
                    principal = "Por recibir",
                    secundario = PorRecibirRules.cuenta(estado.ordenes),
                    onClick = {
                        vm.limpiarError()
                        viendo = true
                    },
                    separador = false,
                )
            }
        }
    }

    if (viendo) {
        NxSheet(onDismiss = { viendo = false }, titulo = "Por recibir", abrirCompleta = true) {
            if (estado.ordenes.isNotEmpty()) NxGrupo {
                estado.ordenes.forEachIndexed { i, o ->
                    NxFila(
                        principal = o.folio ?: "Orden",
                        secundario = PorRecibirRules.resumen(o),
                        fin = { Esperada(o) },
                        onClick = {
                            vm.limpiarError()
                            viendo = false
                            recibiendo = o
                        },
                        separador = i < estado.ordenes.lastIndex,
                    )
                }
            }
            if (estado.recibidas.isNotEmpty()) {
                NxGrupo(titulo = "Recibido hace poco") {
                    estado.recibidas.forEachIndexed { i, r ->
                        NxFila(
                            principal = r.folio ?: "Recepción",
                            secundario = PorRecibirRules.resumen(r),
                            fin = { Dia(r.dia) },
                            onClick = {
                                viendo = false
                                recibida = r
                            },
                            separador = i < estado.recibidas.lastIndex,
                        )
                    }
                }
            }
        }
    }
    recibida?.let { r ->
        HojaRecibida(
            r,
            onDeshecha = {
                recibida = null
                vm.cargar()
                onRecibido()
            },
            onCerrar = { recibida = null },
        )
    }
    recibiendo?.let { o ->
        HojaRecibir(
            o,
            estado,
            vm,
            onListo = {
                recibiendo = null
                onRecibido()
            },
            onCerrar = { recibiendo = null },
        )
    }
}

@Composable
private fun Dia(iso: String?) {
    val dia = PedirCompraRules.dia(iso)?.let { NxFormat.fechaCorta(it) } ?: return
    Text(dia, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
}

/** Lo que entró con esa recepción y, si se registró mal, «Corregir». */
@Composable
private fun HojaRecibida(r: RecepcionRecienteDto, onDeshecha: () -> Unit, onCerrar: () -> Unit) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = r.folio ?: "Recepción",
        subtitulo = listOfNotNull(r.orden, r.proveedor, r.quien?.let { "la recibió $it" }).joinToString(" · "),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            PorRecibirRules.articulos(r).forEach { Text(it, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) }
            CorregirBoton(modulo = ModuloCorreccion.RECEPCION, registro = r.id.toString(), alAbrir = true, onHecho = onDeshecha)
        }
    }
}

@Composable
private fun Esperada(o: OrdenPorRecibirDto) {
    val dia = PedirCompraRules.dia(o.esperada)?.let { NxFormat.fechaCorta(it) } ?: return
    if (o.atrasada == true) NxStatusChip("Atrasada, $dia", NxTone.Warning) else Dia(o.esperada)
}

@Composable
private fun HojaRecibir(
    o: OrdenPorRecibirDto,
    estado: PorRecibirEstado,
    vm: PorRecibirViewModel,
    onListo: () -> Unit,
    onCerrar: () -> Unit,
) {
    val inicial = remember(o.id) { PorRecibirRules.inicial(o) }
    var captura by remember(o.id) { mutableStateOf(inicial) }
    var almacenId by remember(o.id) { mutableStateOf(estado.almacenes.firstOrNull()?.id) }
    var nota by remember(o.id) { mutableStateOf("") }
    var confirmando by remember { mutableStateOf(false) }
    var preguntaSalir by remember { mutableStateOf(false) }

    if (confirmando) {
        AlertDialog(
            onDismissRequest = { confirmando = false },
            title = { Text("¿Registrar lo que llegó?") },
            text = { Text("${PorRecibirRules.loQueFaltara(o, captura)} Si te equivocas, la deshaces en «Recibido hace poco».") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    confirmando = false
                    vm.recibir(o, PorRecibirRules.cuerpo(o, captura, almacenId, nota), onListo)
                }) { Text("Registrar", fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { confirmando = false }) { Text("Volver") }
            },
        )
    }
    if (preguntaSalir) {
        AlertDialog(
            onDismissRequest = { preguntaSalir = false },
            title = { Text("¿Salir sin registrar?") },
            text = { Text("Se pierde lo que escribiste.") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onCerrar) {
                    Text("Salir", color = NxColors.DangerText, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { preguntaSalir = false }) { Text("Seguir") }
            },
        )
    }

    NxSheet(
        onDismiss = {
            if (!estado.enviando) {
                if (captura != inicial || nota.isNotBlank()) preguntaSalir = true else onCerrar()
            }
        },
        protegida = captura != inicial || nota.isNotBlank(),
        titulo = o.folio ?: "Recibir",
        subtitulo = o.proveedor,
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Registrar lo que llegó",
        accionCargando = estado.enviando,
        onAccion = {
            val problema = PorRecibirRules.problema(o, captura)
            if (problema != null) vm.ponerError(problema) else confirmando = true
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            o.partidas.orEmpty().forEach { p ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(PorRecibirRules.nombre(p), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                        Text(PorRecibirRules.avance(p), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        if (p.enCatalogo == false) {
                            Text(
                                "No está en el catálogo: no suma existencias",
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                    NxFormTextField(
                        value = captura[p.id].orEmpty(),
                        onValueChange = {
                            vm.limpiarError()
                            captura = captura + (p.id to it.take(12))
                        },
                        label = "Llegó",
                        modifier = Modifier.width(104.dp),
                        keyboardType = KeyboardType.Decimal,
                    )
                }
            }
            if (estado.almacenes.size > 1) {
                NxGrupo(titulo = "¿A qué almacén entra?") {
                    estado.almacenes.forEachIndexed { i, a ->
                        NxFila(
                            principal = a.nombre ?: "Almacén",
                            fin = { if (a.id == almacenId) NxStatusChip("Elegido", NxTone.Success) },
                            onClick = { almacenId = a.id },
                            separador = i < estado.almacenes.lastIndex,
                        )
                    }
                }
            }
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(1000) },
                label = "Nota (opcional): remisión, algo dañado…",
                singleLine = false,
                minLines = 2,
            )
        }
    }
}
