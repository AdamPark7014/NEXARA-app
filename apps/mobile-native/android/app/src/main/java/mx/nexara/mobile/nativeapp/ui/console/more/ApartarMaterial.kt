package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ApartadoDto
import mx.nexara.mobile.nativeapp.data.api.ApartarBody
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.common.CodigoBarrasRules
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

internal fun vencimiento(a: ApartadoDto): String? =
    a.expiresAt?.take(10)?.let { dia -> runCatching { NxFormat.fechaCorta(LocalDate.parse(dia)) }.getOrNull() }

/** Aparta material para un trabajo sin sacarlo, y enseña lo que ya está apartado para poder liberarlo. */
@Composable
internal fun HojaApartar(nivel: StockLevelDto, onHecho: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember { EscaneoRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val productId = nivel.product?.id ?: 0L
    val clave = nivel.product?.sku?.trim().orEmpty()
    val nombre = AlmacenRules.titulo(nivel)

    var opciones by remember { mutableStateOf<List<ApartadoRules.Opcion>?>(null) }
    var apartados by remember { mutableStateOf<List<ApartadoDto>>(emptyList()) }
    var falloDeCarga by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var almacenId by rememberSaveable { mutableStateOf<Long?>(null) }
    var cantidadTexto by rememberSaveable { mutableStateOf("") }
    var motivo by rememberSaveable { mutableStateOf("") }
    var vence by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var ocupado by remember { mutableStateOf(false) }
    var porLiberar by remember { mutableStateOf<ApartadoDto?>(null) }

    LaunchedEffect(intento) {
        falloDeCarga = null
        try {
            apartados = repo.apartados(productId)
            opciones = ApartadoRules.opciones(repo.productoPorCodigo(clave).existencias)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            falloDeCarga = e.toUserMessage("No se pudo abrir el artículo")
        }
    }

    val almacen = opciones?.let { lista -> lista.firstOrNull { it.id == almacenId } ?: lista.singleOrNull() }

    fun mandar(aviso: String, fallo: String, accion: suspend () -> Unit) {
        if (ocupado) return
        ocupado = true
        error = null
        alcance.launch {
            try {
                accion()
                onHecho(aviso)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage(fallo)
            } finally {
                ocupado = false
            }
        }
    }

    fun apartar() {
        val cantidad = CodigoBarrasRules.parseCantidad(cantidadTexto)
        val invalido = ApartadoRules.error(cantidad, almacen, motivo)
        if (invalido != null || cantidad == null || almacen == null) {
            error = invalido
            return
        }
        mandar("Apartado: ${AlmacenRules.formato(cantidad)} de $nombre.", "No se pudo apartar el material") {
            repo.apartar(
                ApartarBody(
                    productId = productId,
                    warehouseId = almacen.id,
                    quantity = cantidad,
                    reason = motivo.trim(),
                    expiresAt = vence.takeIf { it.isNotBlank() },
                ),
            )
        }
    }

    porLiberar?.let { apartado ->
        AlertDialog(
            onDismissRequest = { porLiberar = null },
            title = { Text("¿Liberar lo apartado?") },
            text = { Text("Se regresan ${ApartadoRules.titulo(apartado)} de «$nombre» a lo disponible.") },
            confirmButton = {
                TextButton(onClick = {
                    porLiberar = null
                    apartado.id?.let { id ->
                        mandar("Liberado: ${ApartadoRules.titulo(apartado)}, de $nombre.", "No se pudo liberar lo apartado") {
                            repo.liberarApartado(id)
                        }
                    }
                }) { Text("Liberar") }
            },
            dismissButton = { TextButton(onClick = { porLiberar = null }) { Text("Cancelar") } },
        )
    }

    NxSheet(
        onDismiss = { if (!ocupado) onCerrar() },
        titulo = "Apartar material",
        abrirCompleta = true,
        etiquetaAccion = "Apartar",
        onAccion = { apartar() },
        accionHabilitada = !opciones.isNullOrEmpty() && !ocupado,
        accionCargando = ocupado,
    ) {
        Column(
            Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(nombre, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(
                "Se queda en el almacén, pero nadie más puede contar con él.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            val lista = opciones
            val fallo = falloDeCarga
            if (apartados.isNotEmpty()) {
                NxGrupo(titulo = "Ya apartado") {
                    apartados.forEachIndexed { i, apartado ->
                        NxFila(
                            principal = ApartadoRules.titulo(apartado),
                            secundario = ApartadoRules.detalle(apartado, vencimiento(apartado)).ifEmpty { null },
                            separador = i < apartados.lastIndex,
                            fin = {
                                TextButton(onClick = { porLiberar = apartado }, enabled = !ocupado) { Text("Liberar") }
                            },
                        )
                    }
                }
            }
            when {
                lista == null && fallo != null -> NxErrorBlock(message = fallo, onRetry = { intento++ })
                lista == null -> NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
                lista.isEmpty() -> Text(
                    "No queda nada sin apartar de este artículo.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
                else -> {
                    Text("¿De qué almacén?", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                    lista.forEach { opcion ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clickable(enabled = !ocupado) { almacenId = opcion.id },
                        ) {
                            RadioButton(selected = almacen?.id == opcion.id, onClick = { almacenId = opcion.id }, enabled = !ocupado)
                            Text(
                                "${opcion.nombre} · ${AlmacenRules.formato(opcion.disponible)} sin apartar",
                                style = MaterialTheme.typography.bodyMedium,
                                color = NxColors.Slate,
                            )
                        }
                    }
                    NxFormTextField(
                        value = cantidadTexto,
                        onValueChange = { cantidadTexto = it.take(12) },
                        label = "Cantidad",
                        readOnly = ocupado,
                        keyboardType = KeyboardType.Decimal,
                    )
                    NxFormTextField(
                        value = motivo,
                        onValueChange = { motivo = it.take(300) },
                        label = "¿Para qué? Cotización, proyecto o cliente",
                        readOnly = ocupado,
                    )
                    DatePickerField(label = "Vence (opcional)", value = vence, onValueChange = { vence = it })
                }
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
}
