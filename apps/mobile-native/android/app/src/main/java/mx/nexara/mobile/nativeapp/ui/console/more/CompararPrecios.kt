package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ComparacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ComparacionPreciosDto
import mx.nexara.mobile.nativeapp.data.api.PreciosDeProveedorDto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Las comparaciones abiertas y las cerradas, con la puerta para empezar una. */
@Composable
internal fun HojaComparaciones(estado: OrdenCompraEstado, vm: OrdenCompraViewModel, onCerrar: () -> Unit) {
    var creando by remember { mutableStateOf(false) }
    var abierta by remember { mutableStateOf<ComparacionPreciosDto?>(null) }
    if (creando) {
        HojaNuevaComparacion(estado, vm, onCerrar = { creando = false }) { nueva ->
            creando = false
            abierta = nueva
        }
    }
    abierta?.let { c -> HojaComparar(c, estado, vm) { abierta = null } }

    NxSheet(onDismiss = onCerrar, titulo = "Comparar proveedores", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxTextButton("Nueva comparación", onClick = {
                vm.limpiarError()
                creando = true
            })
            val todas = CompararPreciosRules.ordenadas(estado.comparaciones)
            if (todas.isEmpty()) {
                Text(
                    "Elige algo que ya se pidió y a quién preguntarle. Anotas lo que te cotiza cada quien y se compra al que convenga.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
            }
            todas.forEach { c ->
                MoreTarjeta(onClick = {
                    vm.limpiarError()
                    abierta = c
                }) {
                    Text(CompararPreciosRules.titulo(c), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    Text(
                        listOfNotNull(
                            c.rfqNumber,
                            PedirCompraRules.dia(c.dueDate?.take(10))?.let { "responden antes del ${NxFormat.fechaCorta(it)}" },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Muted,
                    )
                    NxStatusChip(CompararPreciosRules.estado(c.status), tonoDeCompra(CompararPreciosRules.tono(c.status)))
                }
            }
        }
    }
}

internal fun tonoDeCompra(tono: OrdenCompraRules.Tono): NxTone = when (tono) {
    OrdenCompraRules.Tono.ESPERA -> NxTone.Warning
    OrdenCompraRules.Tono.CURSO -> NxTone.Info
    OrdenCompraRules.Tono.BIEN -> NxTone.Success
    OrdenCompraRules.Tono.NEUTRO -> NxTone.Neutral
}

@Composable
private fun HojaNuevaComparacion(
    estado: OrdenCompraEstado,
    vm: OrdenCompraViewModel,
    onCerrar: () -> Unit,
    onCreada: (ComparacionPreciosDto) -> Unit,
) {
    var f by remember { mutableStateOf(CompararPreciosRules.Formulario()) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val poner = { nuevo: CompararPreciosRules.Formulario ->
        f = nuevo
        vm.limpiarError()
    }
    val pedidos = CompararPreciosRules.cotizables(estado.requisiciones)
    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (f.sucio) preguntaSalir = true else onCerrar() } },
        protegida = f.sucio,
        titulo = "Nueva comparación",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Empezar a comparar",
        accionCargando = estado.enviando,
        onAccion = { vm.crearComparacion(f, onCreada) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            PickerField(
                label = "¿Qué se va a comprar?",
                value = pedidos.firstOrNull { it.id == f.requisicion }?.let(CompararPreciosRules::nombreDe).orEmpty(),
                placeholder = if (pedidos.isEmpty()) "No hay compras pedidas" else "Elige lo que se pidió",
                options = pedidos,
                optionText = CompararPreciosRules::nombreDe,
                onPick = { r -> r?.let { poner(f.copy(requisicion = it.id)) } },
                allowClear = false,
            )
            if (pedidos.isEmpty()) {
                Text(
                    "Primero pídelo con «Pedir compra» y después compara precios aquí.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            pedidos.firstOrNull { it.id == f.requisicion }?.items?.let { partidas ->
                Text(
                    partidas.joinToString("\n") {
                        "${AlmacenRules.formato(it.quantity?.toDoubleOrNull() ?: 0.0)} × ${it.description.orEmpty()}"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            if (estado.proveedores.isEmpty()) {
                Text(
                    "Aún no hay proveedores. Da de alta el primero en «Proveedores».",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            } else {
                NxGrupo(titulo = "¿A quién le preguntas?") {
                    estado.proveedores.forEachIndexed { i, p ->
                        val id = p.id
                        NxFila(
                            principal = p.name.orEmpty(),
                            negrita = false,
                            flecha = false,
                            fin = if (id in f.proveedores) ({ Icon(Icons.Default.Check, contentDescription = "Elegido", tint = NxColors.SuccessText) }) else null,
                            onClick = { if (id != null) poner(f.alternar(id)) },
                            separador = i < estado.proveedores.lastIndex,
                        )
                    }
                }
            }
            DatePickerField(
                label = "Responden antes del (opcional)",
                value = f.limite,
                onValueChange = { poner(f.copy(limite = it)) },
            )
            NxFormTextField(
                value = f.nota,
                onValueChange = { poner(f.copy(nota = it.take(1000))) },
                label = "Notas (opcional)",
                singleLine = false,
                minLines = 2,
            )
            Text(
                "A los proveedores no les llega aviso: pregúntales tú y anota aquí sus precios.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

@Composable
private fun HojaComparar(c: ComparacionPreciosDto, estado: OrdenCompraEstado, vm: OrdenCompraViewModel, onCerrar: () -> Unit) {
    val id = c.id ?: return
    var escrito by remember { mutableStateOf(emptyMap<Long, CompararPreciosRules.Captura>()) }
    var preguntaSalir by remember { mutableStateOf(false) }
    var preguntaCancelar by remember { mutableStateOf(false) }
    var elegido by remember { mutableStateOf<PreciosDeProveedorDto?>(null) }
    LaunchedEffect(id) { vm.abrirComparacion(id) }

    val d = estado.comparacion?.takeIf { it.rfq?.id == id }
    val abierta = CompararPreciosRules.abierta(d?.rfq)
    val conCambios = d != null && CompararPreciosRules.hayCambios(d, escrito)

    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })
    if (preguntaCancelar) {
        Confirmar(
            titulo = "¿Cancelar la comparación?",
            texto = "Los precios que anotaste se quedan guardados, pero ya no se podrá comprar con ellos.",
            accion = "Cancelar comparación",
            peligro = true,
            onNo = { preguntaCancelar = false },
        ) {
            preguntaCancelar = false
            vm.cancelarComparacion(id, onCerrar)
        }
    }
    elegido?.let { p ->
        Confirmar(
            titulo = "¿Comprar a ${p.supplierName.orEmpty()}?",
            texto = "Se crea la orden de compra por ${NxFormat.money(p.totalPrice)} y las demás propuestas quedan descartadas. Falta que aprueben la orden.",
            accion = "Crear la orden",
            peligro = false,
            onNo = { elegido = null },
        ) {
            elegido = null
            p.supplierId?.let { vm.comprarA(id, it, onCerrar) }
        }
    }

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (conCambios) preguntaSalir = true else onCerrar() } },
        protegida = conCambios,
        titulo = CompararPreciosRules.titulo(c),
        abrirCompleta = true,
        etiquetaAccion = if (abierta) "Guardar precios" else null,
        accionHabilitada = conCambios,
        accionCargando = estado.enviando,
        onAccion = { d?.let { vm.guardarPrecios(it, escrito) { escrito = emptyMap() } } },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            when {
                d != null -> {
                    d.rfq?.awardedPurchaseOrder?.poNumber?.let {
                        Text("Se compró con la orden $it.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                    d.rfq?.notes?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                    }
                    if (abierta) {
                        Text(
                            "Anota lo que te cotizó cada quien. La orden sale con estos precios, sin sumarles IVA.",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                        )
                    }
                    d.suppliers.orEmpty().forEach { p ->
                        TarjetaDeProveedor(
                            d = d,
                            p = p,
                            escrito = escrito,
                            editable = abierta && !estado.enviando,
                            motivo = CompararPreciosRules.motivoParaNoComprar(p, conCambios, vm.aprueba).takeIf { abierta },
                            conCompra = abierta,
                            onCambio = { linea, captura ->
                                escrito = escrito + (linea to captura)
                                vm.limpiarError()
                            },
                            onComprar = { elegido = p },
                        )
                    }
                    if (abierta) {
                        NxTextButton(
                            "Cancelar la comparación",
                            onClick = { preguntaCancelar = true },
                            enabled = !estado.enviando,
                            contentColor = NxColors.DangerText,
                        )
                    }
                }
                estado.errorComparacion != null ->
                    NxErrorBlock(message = estado.errorComparacion, onRetry = { vm.abrirComparacion(id) })
                else -> Text("Cargando precios…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
        }
    }
}

@Composable
private fun TarjetaDeProveedor(
    d: ComparacionDetalleDto,
    p: PreciosDeProveedorDto,
    escrito: Map<Long, CompararPreciosRules.Captura>,
    editable: Boolean,
    motivo: String?,
    conCompra: Boolean,
    onCambio: (Long, CompararPreciosRules.Captura) -> Unit,
    onComprar: () -> Unit,
) {
    MoreTarjeta {
        Text(p.supplierName ?: "Proveedor", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        Text(
            "${NxFormat.money(p.totalPrice)} · ${CompararPreciosRules.avance(p)}",
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
        )
        CompararPreciosRules.ventajas(d, p).forEach { NxStatusChip(it, NxTone.Success) }
        p.lines.orEmpty().forEach { r ->
            val linea = r.id ?: return@forEach
            val captura = CompararPreciosRules.captura(r, escrito)
            Text(
                "${AlmacenRules.formato(r.quantity?.toDoubleOrNull() ?: 0.0)} × ${r.description.orEmpty()}",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Slate,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxFormTextField(
                    value = captura.precio,
                    onValueChange = { onCambio(linea, captura.copy(precio = it.take(14))) },
                    label = "Precio por pieza",
                    modifier = Modifier.weight(1f),
                    readOnly = !editable,
                    keyboardType = KeyboardType.Decimal,
                )
                NxFormTextField(
                    value = captura.dias,
                    onValueChange = { onCambio(linea, captura.copy(dias = it.take(3))) },
                    label = "Días",
                    modifier = Modifier.width(96.dp),
                    readOnly = !editable,
                    keyboardType = KeyboardType.Number,
                )
            }
        }
        if (conCompra) {
            NxSecondaryButton(text = "Comprarle a este proveedor", onClick = onComprar, enabled = motivo == null && editable)
            motivo?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        }
    }
}

@Composable
private fun Confirmar(titulo: String, texto: String, accion: String, peligro: Boolean, onNo: () -> Unit, onSi: () -> Unit) {
    AlertDialog(
        onDismissRequest = onNo,
        title = { Text(titulo) },
        text = { Text(texto) },
        confirmButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onSi) {
                Text(accion, color = if (peligro) NxColors.DangerText else NxColors.Slate, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onNo) { Text("Volver") }
        },
    )
}
