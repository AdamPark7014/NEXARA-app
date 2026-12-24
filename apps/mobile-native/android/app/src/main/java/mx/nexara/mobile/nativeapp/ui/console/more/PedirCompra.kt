package mx.nexara.mobile.nativeapp.ui.console.more

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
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
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.PedidoCompraDto
import mx.nexara.mobile.nativeapp.data.api.PedidosCompraApi
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

data class PedirCompraEstado(
    val puedePedir: Boolean = false,
    val pedidos: List<PedidoCompraDto> = emptyList(),
    val enviando: Boolean = false,
    val error: String? = null,
    val aviso: String? = null,
    /** Cuántos salieron desde que se abrió la pantalla: al subir, «Bajo mínimo» vuelve a leer qué ya se pidió. */
    val mandados: Int = 0,
)

class PedirCompraViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)
    private val api: PedidosCompraApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
    ).create(PedidosCompraApi::class.java)

    private val _estado = MutableStateFlow(PedirCompraEstado())
    val estado: StateFlow<PedirCompraEstado> = _estado

    /** Si falla (sin señal, un servidor anterior sin esta ruta), Almacén se ve como siempre: esto es un extra. */
    fun cargar() {
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { api.mios() }
                _estado.update { it.copy(puedePedir = r.puedePedir == true, pedidos = r.pedidos.orEmpty()) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Se queda lo que ya se veía.
            }
        }
    }

    fun limpiarError() = _estado.update { it.copy(error = null) }
    fun descartarAviso() = _estado.update { it.copy(aviso = null) }

    fun pedir(f: PedirCompraRules.Formulario, onListo: () -> Unit) {
        PedirCompraRules.falta(f)?.let { falta ->
            _estado.update { it.copy(error = falta) }
            return
        }
        enviar("No se pudo mandar el pedido. Lo que escribiste sigue aquí.") {
            val p = api.pedir(PedirCompraRules.cuerpo(f))
            _estado.update { it.copy(mandados = it.mandados + 1) }
            withContext(Dispatchers.Main) { onListo() }
            "${p.folio ?: "Pedido"} enviado. Te avisamos cuando lo decidan."
        }
    }

    fun cancelar(p: PedidoCompraDto) {
        val id = p.id ?: return
        enviar("No se pudo cancelar el pedido") {
            api.cancelar(id)
            "Pedido cancelado."
        }
    }

    private fun enviar(fallo: String, accion: suspend () -> String) {
        if (_estado.value.enviando) return
        _estado.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                val aviso = withContext(Dispatchers.IO) { accion() }
                _estado.update { it.copy(aviso = aviso) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(error = e.toUserMessage(fallo)) }
            } finally {
                _estado.update { it.copy(enviando = false) }
                cargar()
            }
        }
    }
}

/** El bloque de Almacén: pedir una compra y ver en qué van las propias. Solo se pinta a quien puede pedir. */
@Composable
fun PedirCompraBloque(estado: PedirCompraEstado, vm: PedirCompraViewModel) {
    var pidiendo by remember { mutableStateOf(false) }
    var viendo by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        estado.aviso?.let { MoreAvisoDesactualizado(it, onCerrar = vm::descartarAviso) }
        NxGrupo {
            NxFila(
                principal = "Pedir compra",
                secundario = "Dirección la aprueba y te avisamos",
                onClick = {
                    vm.limpiarError()
                    pidiendo = true
                },
                separador = estado.pedidos.isNotEmpty(),
            )
            if (estado.pedidos.isNotEmpty()) {
                NxFila(
                    principal = "Mis pedidos",
                    secundario = PedirCompraRules.resumen(estado.pedidos),
                    onClick = {
                        vm.limpiarError()
                        viendo = true
                    },
                    separador = false,
                )
            }
        }
    }

    if (pidiendo) HojaPedirCompra(estado, vm, onCerrar = { pidiendo = false })
    if (viendo) HojaMisPedidos(estado, vm) { viendo = false }
}

@Composable
internal fun HojaPedirCompra(
    estado: PedirCompraEstado,
    vm: PedirCompraViewModel,
    /** Ya lleno cuando se abre desde lo que está bajo el mínimo. */
    inicial: PedirCompraRules.Formulario = PedirCompraRules.Formulario(),
    onCerrar: () -> Unit,
) {
    var f by remember { mutableStateOf(inicial) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val poner = { nuevo: PedirCompraRules.Formulario ->
        f = nuevo
        vm.limpiarError()
    }

    if (preguntaSalir) {
        AlertDialog(
            onDismissRequest = { preguntaSalir = false },
            title = { Text("¿Salir sin mandar?") },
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
        onDismiss = { if (!estado.enviando) { if (f.sucio && f != inicial) preguntaSalir = true else onCerrar() } },
        titulo = "Pedir compra",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Mandar pedido",
        accionHabilitada = PedirCompraRules.falta(f) == null,
        motivoDeshabilitada = PedirCompraRules.falta(f),
        accionCargando = estado.enviando,
        onAccion = { vm.pedir(f, onCerrar) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxFormTextField(value = f.para, onValueChange = { poner(f.copy(para = it.take(200))) }, label = "¿Para qué es?")
            f.renglones.forEach { r ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NxFormTextField(
                        value = r.cantidad,
                        onValueChange = { poner(f.cambiar(r.copy(cantidad = it.take(9)))) },
                        label = "Cant.",
                        modifier = Modifier.width(88.dp),
                        keyboardType = KeyboardType.Decimal,
                    )
                    NxFormTextField(
                        value = r.material,
                        onValueChange = { poner(f.cambiar(r.copy(material = it.take(300)))) },
                        label = "Material",
                        modifier = Modifier.weight(1f),
                    )
                    if (f.renglones.size > 1) {
                        IconButton(onClick = { poner(f.sinRenglon(r.clave)) }) {
                            Icon(Icons.Default.Close, contentDescription = "Quitar material", tint = NxColors.Muted)
                        }
                    }
                }
            }
            if (f.renglones.size < PedirCompraRules.MAX_RENGLONES) {
                NxTextButton("Otro material", onClick = { poner(f.conOtroRenglon()) })
            }
            DatePickerField(
                label = "¿Para cuándo? (opcional)",
                value = f.paraCuando,
                onValueChange = { poner(f.copy(paraCuando = it)) },
            )
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Es urgente", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Switch(checked = f.urgente, onCheckedChange = { poner(f.copy(urgente = it)) })
            }
            NxFormTextField(
                value = f.detalle,
                onValueChange = { poner(f.copy(detalle = it.take(1000))) },
                label = "Algo más que deban saber (opcional)",
                singleLine = false,
                minLines = 2,
            )
        }
    }
}

@Composable
private fun HojaMisPedidos(estado: PedirCompraEstado, vm: PedirCompraViewModel, onCerrar: () -> Unit) {
    var porCancelar by remember { mutableStateOf<PedidoCompraDto?>(null) }

    porCancelar?.let { p ->
        AlertDialog(
            onDismissRequest = { porCancelar = null },
            title = { Text("¿Cancelar «${p.titulo.orEmpty()}»?") },
            text = { Text("Ya nadie lo va a aprobar ni a comprar.") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    porCancelar = null
                    vm.cancelar(p)
                }) { Text("Cancelar pedido", color = NxColors.DangerText, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { porCancelar = null }) { Text("Volver") }
            },
        )
    }

    NxSheet(onDismiss = onCerrar, titulo = "Mis pedidos", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            estado.pedidos.forEach { p -> FichaDePedido(p, estado.enviando) { porCancelar = p } }
        }
    }
}

@Composable
private fun FichaDePedido(p: PedidoCompraDto, ocupado: Boolean, onCancelar: () -> Unit) {
    MoreTarjeta {
        Text(p.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        Text(
            listOfNotNull(p.folio, PedirCompraRules.dia(p.pedidoAt)?.let { NxFormat.fechaCorta(it) }).joinToString(" · "),
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
        )
        Text(PedirCompraRules.materiales(p), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        val cuando = listOfNotNull(
            if (p.urgente == true) "Urgente" else null,
            PedirCompraRules.dia(p.paraCuando)?.let { "Para el ${NxFormat.fechaCorta(it)}" },
        ).joinToString(" · ")
        if (cuando.isNotEmpty()) Text(cuando, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        NxStatusChip(
            p.estadoTexto ?: "Por aprobar",
            when (PedirCompraRules.tono(p.estado)) {
                PedirCompraRules.Tono.ESPERA -> NxTone.Warning
                PedirCompraRules.Tono.BIEN -> NxTone.Success
                PedirCompraRules.Tono.MAL -> NxTone.Danger
                PedirCompraRules.Tono.NEUTRO -> NxTone.Neutral
            },
        )
        (p.motivoRechazo ?: p.decidio)?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        if (p.puedeCancelar == true) {
            NxTextButton("Cancelar pedido", onClick = onCancelar, enabled = !ocupado, contentColor = NxColors.DangerText)
        }
    }
}
