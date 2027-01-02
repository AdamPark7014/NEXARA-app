package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import mx.nexara.mobile.nativeapp.data.console.AlmacenExtrasRepository
import mx.nexara.mobile.nativeapp.data.api.MovimientoEnPresentacionRequest
import mx.nexara.mobile.nativeapp.data.api.EmpaqueCodigoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AltaPorCodigoRequest
import mx.nexara.mobile.nativeapp.data.api.HerramientaActividadDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoPorCodigoRequest
import mx.nexara.mobile.nativeapp.data.api.ProductoPorCodigoDto
import mx.nexara.mobile.nativeapp.data.api.ReceptorMaterialDto
import mx.nexara.mobile.nativeapp.data.api.StockAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.common.CodigoBarrasRules
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.herramientas.FotosDeEvidencia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

private fun Throwable.mensajeAlmacen(accion: String, fallback: String): String =
    if (isForbidden()) EscaneoRules.textoSinPermiso(accion, toUserMessage(fallback)) else toUserMessage(fallback)

/**
 * Escáner de Almacén: lee EAN-13/EAN-8/UPC-A/UPC-E/Code 128 con la cámara (o se
 * teclea). Un artículo enseña sus existencias y deja registrar una entrada o una
 * salida; si no existe, ofrece darlo de alta con los datos del catálogo
 * internacional ya puestos. Una etiqueta de herramienta enseña la herramienta con
 * entregar/recibir: es el mismo escáner que el de Herramientas ([EscanerDeCodigos]).
 */
@Composable
internal fun EscanerDeAlmacen(
    /** Lo escrito filtra la lista de abajo y, si nada coincide, «Buscar» lo busca como código. */
    texto: String,
    onTexto: (String) -> Unit,
    yaEsta: (String) -> Boolean,
    onMovimiento: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // Quien ve esta pantalla puede abrir Almacén (ConsoleNavHost solo la monta así).
    EscanerDeCodigos(enAlmacen = true, puedeAlmacen = true, onMovimiento = onMovimiento, modifier = modifier, texto = texto, onTexto = onTexto, yaEsta = yaEsta)
}

/**
 * Textos del artículo escaneado. Un dato por renglón: la clave no comparte línea
 * con el código, ni el almacén con la cantidad. El vacío y el aviso del catálogo
 * son una frase, con el mismo hecho.
 */
internal object AlmacenEscaneoTexto {
    /** «Clave ABC» y, en el renglón de abajo, «EAN-13 750…». Vacío si no hay ninguno. */
    fun claveYCodigo(sku: String?, codigoBarras: String?, tipo: String): String =
        listOfNotNull(
            sku?.takeIf { it.isNotBlank() }?.let { "Clave $it" },
            codigoBarras?.let { "$tipo $it" },
        ).joinToString("\n")

    /** El nombre del almacén y la cifra («14 (4 apartado)») van en renglones distintos. */
    fun existencia(almacen: String?, cantidad: Double?, reservado: Double?): Existencia {
        val apartado = reservado?.takeIf { it > 0 }?.let { " (${AlmacenRules.formato(it)} apartado)" }.orEmpty()
        return Existencia(
            almacen = almacen ?: "Almacén",
            cantidad = "${AlmacenRules.formato(cantidad)}$apartado",
        )
    }

    /**
     * No hay producto con ese código y, si es nuevo, se puede dar de alta con él.
     * Una frase: el alta sigue en el botón.
     */
    fun vacio(codigo: String): String =
        "No hay producto con el código «$codigo»: si es un producto nuevo, puedes darlo de alta con este código."

    /** Los datos vienen del catálogo y hay que revisarlos antes de guardar. Una frase. */
    const val AVISO_CATALOGO =
        "Datos sugeridos del catálogo internacional: revísalos antes de guardar."

    data class Existencia(val almacen: String, val cantidad: String)
}

@Composable
internal fun ProductoEscaneado(r: ProductoPorCodigoDto) {
    val p = r.product
    Text(
        p?.name?.takeIf { it.isNotBlank() } ?: "Producto",
        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        color = NxColors.Slate,
    )
    val tipo = CodigoBarrasRules.etiquetaTipo(CodigoBarrasRules.clasificar(r.codigoBarras).tipo)
    val claveYCodigo = AlmacenEscaneoTexto.claveYCodigo(p?.sku, r.codigoBarras, tipo)
    if (claveYCodigo.isNotEmpty()) {
        Text(
            claveYCodigo,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
        )
    }
    if (r.match == "empaque") {
        Text(
            "Leíste una caja: las cantidades cuentan ${EscaneoRules.unidad(r)}.",
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
        )
    }
    val existencias = r.existencias.orEmpty()
    Text(
        "Existencia total: ${AlmacenRules.formato(EscaneoRules.totalExistencia(existencias))}",
        style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
        color = NxColors.Slate,
    )
    if (existencias.isEmpty()) {
        Text("Sin existencia en ningún almacén.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
    }
    existencias.forEach { e ->
        val lineas = AlmacenEscaneoTexto.existencia(e.almacen, e.cantidad, e.reservado)
        Text(lineas.almacen, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        Text(
            lineas.cantidad,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
        )
    }
}

@Composable
internal fun MovimientoPorCodigo(
    r: ProductoPorCodigoDto,
    almacenes: List<StockAlmacenDto>?,
    repo: EscaneoRepository,
    /** Con qué movimiento abre el formulario: quien llegó por el botón «Salida» ya lo eligió. */
    inicial: EscaneoRules.Movimiento = EscaneoRules.Movimiento.ENTRADA,
    /** Mientras se registra: la hoja que lo contiene no se cierra a la mitad. */
    onOcupado: (Boolean) -> Unit = {},
    onHecho: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val contexto = LocalContext.current
    val extras = remember { AlmacenExtrasRepository(contexto.applicationContext) }
    var movimiento by remember(r.codigoBarras) { mutableStateOf(inicial) }
    var almacenId by remember(r.codigoBarras) { mutableStateOf<Long?>(null) }
    var destinoId by remember(r.codigoBarras) { mutableStateOf<Long?>(null) }
    var cantidadTexto by remember(r.codigoBarras) { mutableStateOf("") }
    var notas by remember(r.codigoBarras) { mutableStateOf("") }
    var guardando by remember { mutableStateOf(false) }
    var error by remember(r.codigoBarras) { mutableStateOf<String?>(null) }

    // Evidencia de la salida (21-11-2026). Quién se lo lleva y la actividad no dependen del
    // código: una persona suele llevarse varias cosas y no hay que elegirla en cada una.
    var receptores by remember { mutableStateOf<List<ReceptorMaterialDto>>(emptyList()) }
    var errorReceptores by remember { mutableStateOf<String?>(null) }
    var recibe by remember { mutableStateOf<ReceptorMaterialDto?>(null) }
    var actividades by remember { mutableStateOf<List<HerramientaActividadDto>>(emptyList()) }
    var actividad by remember { mutableStateOf<HerramientaActividadDto?>(null) }
    var menuRecibe by remember { mutableStateOf(false) }
    var menuActividad by remember { mutableStateOf(false) }
    var fotos by remember(r.codigoBarras) { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var seriesTexto by remember(r.codigoBarras) { mutableStateOf("") }
    var camara by remember { mutableStateOf(false) }

    val esSalida = movimiento == EscaneoRules.Movimiento.SALIDA
    LaunchedEffect(esSalida) {
        if (!esSalida || receptores.isNotEmpty()) return@LaunchedEffect
        try {
            receptores = repo.receptores()
            errorReceptores = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            errorReceptores = e.mensajeAlmacen("registrar salidas de almacén", "No se pudo cargar al personal")
        }
    }
    LaunchedEffect(recibe?.id) {
        actividad = null
        val id = recibe?.id
        actividades = if (id == null) {
            emptyList()
        } else {
            try {
                repo.actividadesDeReceptor(id)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                emptyList()
            }
        }
    }

    // Contar por caja: solo si se leyó el producto (una etiqueta de caja ya trae su presentación).
    var presentacion by remember(r.codigoBarras) { mutableStateOf<EmpaqueCodigoDto?>(null) }
    val captura = presentacion?.let { r.copy(match = "empaque", packaging = it) } ?: r

    val opciones = EscaneoRules.almacenesPara(movimiento, r.existencias, almacenes)
    // Lo elegido deja de valer si cambia el tipo de movimiento; con una sola opción no hay que elegir.
    val elegido = almacenId?.takeIf { id -> opciones.any { it.id == id } } ?: opciones.singleOrNull()?.id
    val unidad = EscaneoRules.unidad(captura)
    val esTraspaso = movimiento == EscaneoRules.Movimiento.TRASPASO
    val destinos = if (esTraspaso) EscaneoRules.destinosDeTraspaso(elegido, r.existencias, almacenes) else emptyList()
    val destino = destinoId?.takeIf { id -> destinos.any { it.id == id } } ?: destinos.singleOrNull()?.id
    val esOtro = movimiento in EscaneoRules.OTROS_MOVIMIENTOS

    HorizontalDivider()
    Text("Registrar movimiento", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(
            Triple("Entrada", movimiento == EscaneoRules.Movimiento.ENTRADA, EscaneoRules.Movimiento.ENTRADA),
            Triple("Salida", esSalida, EscaneoRules.Movimiento.SALIDA),
            Triple("Otro", esOtro, EscaneoRules.Movimiento.TRASPASO),
        ).forEach { (texto, elegida, alTocar) ->
            if (elegida) {
                MoreBoton(
                    onClick = {},
                    enabled = !guardando,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                ) { Text(texto, fontWeight = FontWeight.SemiBold) }
            } else {
                MoreBotonContorno(
                    onClick = { movimiento = alTocar; error = null },
                    enabled = !guardando,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                ) { Text(texto) }
            }
        }
    }
    if (esOtro) {
        EscaneoRules.OTROS_MOVIMIENTOS.forEach { opcion ->
            val elegir = { movimiento = opcion; error = null }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clickable(enabled = !guardando) { elegir() },
            ) {
                RadioButton(selected = movimiento == opcion, onClick = elegir, enabled = !guardando)
                Column {
                    Text(opcion.etiqueta, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    Text(opcion.explicacion, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }
        }
    }
    Text(
        if (movimiento.sale) "¿De qué almacén sale?" else "¿A qué almacén entra?",
        style = MaterialTheme.typography.labelMedium,
        color = NxColors.Muted,
    )
    if (opciones.isEmpty()) {
        Text(
            if (movimiento.sale) {
                "No hay existencia de este producto en ningún almacén."
            } else {
                "No se pudieron leer los almacenes de la empresa."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
    }
    opciones.forEach { opcion ->
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().clickable { almacenId = opcion.id },
        ) {
            RadioButton(selected = elegido == opcion.id, onClick = { almacenId = opcion.id })
            Text(opcion.nombre, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        }
    }
    if (esTraspaso && opciones.isNotEmpty()) {
        Text("¿A qué almacén llega?", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        if (destinos.isEmpty()) {
            Text(
                "No hay otro almacén a dónde pasarlo.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
        }
        destinos.forEach { opcion ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clickable { destinoId = opcion.id },
            ) {
                RadioButton(selected = destino == opcion.id, onClick = { destinoId = opcion.id })
                Text(opcion.nombre, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
        }
    }
    r.product?.id?.takeIf { r.match != "empaque" }?.let { productId ->
        PresentacionesDelMovimiento(
            productId = productId,
            porPieza = EscaneoRules.unidad(r),
            elegida = presentacion,
            habilitado = !guardando,
            onElegir = {
                presentacion = it
                error = null
            },
        )
    }
    OutlinedTextField(
        value = cantidadTexto,
        onValueChange = { cantidadTexto = it.take(12) },
        label = { Text("Cantidad ($unidad)") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        modifier = Modifier.fillMaxWidth(),
    )
    presentacion?.let { p ->
        LotesRules.enPiezas(CodigoBarrasRules.parseCantidad(cantidadTexto), p.piezasPorUnidad)?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        }
    }
    if (esSalida) {
        Text("¿Quién se lo lleva?", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        errorReceptores?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        Box {
            MoreBotonContorno(
                onClick = { menuRecibe = true },
                enabled = !guardando && receptores.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text(
                    recibe?.nombre?.takeIf { it.isNotBlank() }
                        ?: if (receptores.isEmpty() && errorReceptores == null) "Cargando personal…" else "Elige a la persona",
                )
            }
            DropdownMenu(expanded = menuRecibe, onDismissRequest = { menuRecibe = false }) {
                receptores.forEach { opcion ->
                    DropdownMenuItem(
                        text = { Text(opcion.nombre?.takeIf { it.isNotBlank() } ?: "Sin nombre") },
                        onClick = {
                            recibe = opcion
                            menuRecibe = false
                            error = null
                        },
                    )
                }
            }
        }
        if (recibe != null) {
            if (actividades.isEmpty()) {
                Text(
                    "No tiene actividades abiertas: escribe abajo para qué es.",
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.Muted,
                )
            } else {
                Box {
                    MoreBotonContorno(
                        onClick = { menuActividad = true },
                        enabled = !guardando,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) { Text(actividad?.let(EvidenciaSalidaRules::textoActividad) ?: "¿Para qué actividad?") }
                    DropdownMenu(expanded = menuActividad, onDismissRequest = { menuActividad = false }) {
                        DropdownMenuItem(
                            text = { Text("Sin actividad") },
                            onClick = {
                                actividad = null
                                menuActividad = false
                            },
                        )
                        actividades.forEach { opcion ->
                            DropdownMenuItem(
                                text = { Text(EvidenciaSalidaRules.textoActividad(opcion)) },
                                onClick = {
                                    actividad = opcion
                                    menuActividad = false
                                    error = null
                                },
                            )
                        }
                    }
                }
            }
        }
        FotosDeEvidencia(
            titulo = "Foto de lo que sale",
            hint = "Lo que se lleva, antes de entregarlo.",
            fotos = fotos,
            maximo = EvidenciaSalidaRules.MAX_FOTOS,
            enabled = !guardando,
            onTomar = { camara = true },
            onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
        )
    }
    OutlinedTextField(
        value = seriesTexto,
        onValueChange = { seriesTexto = it.take(4000) },
        label = { Text("Números de serie (opcional, uno por renglón)") },
        supportingText = {
            val leidas = EvidenciaSalidaRules.series(seriesTexto).size
            if (leidas > 0) Text(if (leidas == 1) "1 serie" else "$leidas series")
        },
        minLines = 2,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = notas,
        onValueChange = { notas = it.take(300) },
        label = { Text(EscaneoRules.etiquetaNota(movimiento, conActividad = actividad != null)) },
        modifier = Modifier.fillMaxWidth(),
    )
    error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
    MoreBoton(
        onClick = {
            val cantidad = CodigoBarrasRules.parseCantidad(cantidadTexto)
            val disponible = r.existencias?.firstOrNull { it.warehouseId == elegido }?.let { EscaneoRules.disponible(it) }
            val invalido = EscaneoRules.errorMovimiento(
                cantidad = cantidad,
                almacenId = elegido,
                // En cajas no se compara: la existencia está en piezas.
                disponibleEnOrigen = disponible.takeIf { captura.match != "empaque" },
                movimiento = movimiento,
                destinoId = destino,
            )
            if (invalido != null || cantidad == null) {
                error = invalido
                return@MoreBoton
            }
            val series = EvidenciaSalidaRules.series(seriesTexto)
            val piezas = EvidenciaSalidaRules.piezas(cantidad, captura.packaging?.piezasPorUnidad.takeIf { captura.match == "empaque" })
            val faltaEvidencia = EvidenciaSalidaRules.errorSeries(series.size, piezas)
                ?: if (esSalida) EvidenciaSalidaRules.errorSalida(recibe?.id, fotos.size, actividad?.id, notas) else null
            if (faltaEvidencia != null) {
                error = faltaEvidencia
                return@MoreBoton
            }
            scope.launch {
                guardando = true
                onOcupado(true)
                error = null
                try {
                    val codigo = r.codigoBarras ?: r.product?.sku.orEmpty()
                    val pedido = MovimientoPorCodigoRequest(
                        codigo = codigo,
                        type = movimiento.api,
                        quantity = cantidad,
                        fromWarehouseId = elegido.takeIf { movimiento.sale },
                        toWarehouseId = if (esTraspaso) destino else elegido.takeIf { movimiento.entra },
                        notes = notas.trim().takeIf { it.isNotEmpty() },
                        activityId = actividad?.id.takeIf { esSalida },
                        series = series.takeIf { it.isNotEmpty() },
                        recibidoPorId = recibe?.id.takeIf { esSalida },
                    )
                    val enCaja = presentacion?.id
                    val productId = r.product?.id
                    val movimientoId = if (enCaja != null && productId != null) {
                        extras.mover(
                            MovimientoEnPresentacionRequest(
                                type = pedido.type,
                                productId = productId,
                                quantity = cantidad,
                                packagingId = enCaja,
                                cantidadCapturada = cantidad,
                                fromWarehouseId = pedido.fromWarehouseId,
                                toWarehouseId = pedido.toWarehouseId,
                                notes = pedido.notes,
                                activityId = pedido.activityId,
                                series = pedido.series,
                                recibidoPorId = pedido.recibidoPorId,
                            ),
                        ).id
                    } else {
                        repo.movimientoPorCodigo(pedido).movement?.id
                    }
                    val aviso = EscaneoRules.avisoMovimiento(movimiento, cantidad, unidad, r.product?.name)
                    // Las fotos van sobre el movimiento ya hecho: si no suben, la salida queda
                    // registrada y se dice que faltan (en la web salen marcadas «Sin foto»).
                    val fotosSubidas = if (!esSalida || fotos.isEmpty()) {
                        true
                    } else if (movimientoId == null) {
                        false
                    } else {
                        try {
                            repo.evidenciaDeMovimiento(movimientoId, fotos)
                            true
                        } catch (e: kotlinx.coroutines.CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            false
                        }
                    }
                    onHecho(if (fotosSubidas) aviso else EvidenciaSalidaRules.avisoFotosPendientes(aviso))
                } catch (e: Exception) {
                    error = e.mensajeAlmacen("registrar movimientos de almacén", "No se pudo registrar el movimiento")
                } finally {
                    onOcupado(false)
                    guardando = false
                }
            }
        },
        enabled = !guardando,
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
    ) {
        Text(
            if (guardando) "Registrando…" else "Registrar ${movimiento.etiqueta.lowercase()}",
            fontWeight = FontWeight.SemiBold,
        )
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Lo que sale",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Que se vea el material y, si se puede, su etiqueta o número de serie.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(EvidenciaSalidaRules.MAX_FOTOS)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

/** «¿Cómo lo cuentas?»: por pieza o por caja, y el alta de una caja nueva. Si no se pueden leer, se cuenta por pieza. */
@Composable
private fun PresentacionesDelMovimiento(
    productId: Long,
    porPieza: String,
    elegida: EmpaqueCodigoDto?,
    habilitado: Boolean,
    onElegir: (EmpaqueCodigoDto?) -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember { AlmacenExtrasRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    var lista by remember(productId) { mutableStateOf<List<EmpaqueCodigoDto>>(emptyList()) }
    var nueva by remember(productId) { mutableStateOf(false) }
    var nombre by remember(productId) { mutableStateOf("") }
    var trae by remember(productId) { mutableStateOf("") }
    var guardando by remember { mutableStateOf(false) }
    var error by remember(productId) { mutableStateOf<String?>(null) }
    LaunchedEffect(productId) {
        try {
            lista = repo.presentaciones(productId).filter { it.id != null }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
        }
    }
    if (lista.isNotEmpty()) {
        Text("¿Cómo lo cuentas?", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        (listOf<EmpaqueCodigoDto?>(null) + lista).forEach { opcion ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clickable(enabled = habilitado) { onElegir(opcion) },
            ) {
                RadioButton(selected = elegida?.id == opcion?.id, onClick = { onElegir(opcion) }, enabled = habilitado)
                Text(
                    opcion?.let { LotesRules.presentacion(it.nombre, it.piezasPorUnidad) } ?: porPieza.replaceFirstChar { it.uppercase() },
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                )
            }
        }
    }
    if (!nueva) {
        TextButton(onClick = { nueva = true }, enabled = habilitado) {
            Text(if (lista.isEmpty()) "Contar por caja o paquete" else "Agregar otra presentación")
        }
        return
    }
    OutlinedTextField(
        value = nombre,
        onValueChange = { nombre = it.take(60); error = null },
        label = { Text("Presentación (caja, paquete, rollo…)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = trae,
        onValueChange = { trae = it.take(9); error = null },
        label = { Text("¿Cuántas piezas trae?") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        modifier = Modifier.fillMaxWidth(),
    )
    error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MoreBotonContorno(
            onClick = {
                val piezas = CodigoBarrasRules.parseCantidad(trae)
                val falta = LotesRules.faltaPresentacion(nombre, piezas)
                if (falta != null || piezas == null) {
                    error = falta
                    return@MoreBotonContorno
                }
                guardando = true
                alcance.launch {
                    try {
                        val creada = repo.nuevaPresentacion(productId, nombre.trim(), piezas)
                        lista = lista + creada
                        onElegir(creada)
                        nueva = false
                        nombre = ""
                        trae = ""
                    } catch (e: kotlinx.coroutines.CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        error = e.mensajeAlmacen("registrar presentaciones", "No se pudo guardar la presentación")
                    } finally {
                        guardando = false
                    }
                }
            },
            enabled = habilitado && !guardando,
            modifier = Modifier.heightIn(min = 48.dp),
        ) { Text(if (guardando) "Guardando…" else "Guardar presentación") }
        TextButton(onClick = { nueva = false; error = null }, enabled = !guardando) { Text("Cancelar") }
    }
}

@Composable
internal fun AltaPorCodigo(
    codigo: String,
    repo: EscaneoRepository,
    onCreado: () -> Unit,
    onLigado: (String) -> Unit,
    onCancelar: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var ligar by remember(codigo) { mutableStateOf(false) }
    if (ligar) HojaLigarCodigo(codigo, repo, onCerrar = { ligar = false }, onLigado = { ligar = false; onLigado(it) })
    var abierto by remember(codigo) { mutableStateOf(false) }
    var consultando by remember(codigo) { mutableStateOf(false) }
    var fuente by remember(codigo) { mutableStateOf<String?>(null) }
    var nombre by remember(codigo) { mutableStateOf("") }
    var sku by remember(codigo) { mutableStateOf("") }
    var marca by remember(codigo) { mutableStateOf("") }
    var modelo by remember(codigo) { mutableStateOf("") }
    var unidad by remember(codigo) { mutableStateOf("") }
    var descripcion by remember(codigo) { mutableStateOf("") }
    var imagenUrl by remember(codigo) { mutableStateOf<String?>(null) }
    var categoria by remember(codigo) { mutableStateOf<String?>(null) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember(codigo) { mutableStateOf<String?>(null) }

    if (!abierto) {
        Text(
            AlmacenEscaneoTexto.vacio(codigo),
            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoreBoton(
                onClick = {
                    abierto = true
                    if (!CodigoBarrasRules.esConsultableInternacional(codigo)) return@MoreBoton
                    scope.launch {
                        consultando = true
                        try {
                            val r = repo.consultaUpc(codigo)
                            val p = r.producto
                            if (r.encontrado == true && p != null) {
                                if (nombre.isBlank()) nombre = p.nombre.orEmpty()
                                if (marca.isBlank()) marca = p.marca.orEmpty()
                                if (modelo.isBlank()) modelo = p.modelo.orEmpty()
                                if (descripcion.isBlank()) descripcion = p.descripcion.orEmpty()
                                imagenUrl = p.imagenUrl
                                categoria = p.categoria
                                fuente = AlmacenEscaneoTexto.AVISO_CATALOGO
                            } else {
                                fuente = r.mensaje?.takeIf { it.isNotBlank() }
                                    ?: "El catálogo internacional no conoce este código: escribe los datos."
                            }
                        } catch (e: Exception) {
                            // Sin catálogo se captura a mano; un 403 aquí anticipa el del alta.
                            fuente = if (e.isForbidden()) {
                                EscaneoRules.textoSinPermiso("dar de alta productos", e.toUserMessage(""))
                            } else {
                                "No se pudo consultar el catálogo internacional: escribe los datos."
                            }
                        } finally {
                            consultando = false
                        }
                    }
                },
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Dar de alta", fontWeight = FontWeight.SemiBold) }
            TextButton(onClick = onCancelar) { Text("Cancelar") }
        }
        TextButton(onClick = { ligar = true }) { Text("Ya existe: ligarle este código") }
        return
    }

    Text(
        "No hay producto con el código «$codigo».",
        style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
        color = NxColors.Slate,
    )
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (consultando) {
            Text("Buscando datos del código…", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        }
        fuente?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted) }
        OutlinedTextField(
            value = nombre,
            onValueChange = { nombre = it.take(255) },
            label = { Text("Nombre del producto *") },
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = sku,
            onValueChange = { sku = it.take(60) },
            label = { Text("Clave (opcional, se genera sola)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = marca,
                onValueChange = { marca = it.take(200) },
                label = { Text("Marca") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = modelo,
                onValueChange = { modelo = it.take(120) },
                label = { Text("Modelo") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
        }
        OutlinedTextField(
            value = unidad,
            onValueChange = { unidad = it.take(50) },
            label = { Text("Unidad (pieza, metro, caja…)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoreBoton(
                onClick = {
                    if (nombre.isBlank()) {
                        error = "Escribe el nombre del producto"
                        return@MoreBoton
                    }
                    scope.launch {
                        guardando = true
                        error = null
                        try {
                            repo.altaPorCodigo(
                                AltaPorCodigoRequest(
                                    codigo = codigo,
                                    name = nombre.trim(),
                                    sku = sku.trim().takeIf { it.isNotEmpty() },
                                    marca = marca.trim().takeIf { it.isNotEmpty() },
                                    modelo = modelo.trim().takeIf { it.isNotEmpty() },
                                    descripcion = descripcion.trim().takeIf { it.isNotEmpty() },
                                    imagenUrl = imagenUrl,
                                    categoria = categoria,
                                    unidad = unidad.trim().takeIf { it.isNotEmpty() },
                                ),
                            )
                            onCreado()
                        } catch (e: Exception) {
                            error = e.mensajeAlmacen("dar de alta productos", "No se pudo dar de alta el producto")
                        } finally {
                            guardando = false
                        }
                    }
                },
                enabled = !guardando,
                modifier = Modifier.weight(1f).heightIn(min = 52.dp),
            ) { Text(if (guardando) "Guardando…" else "Crear producto", fontWeight = FontWeight.SemiBold) }
            TextButton(onClick = onCancelar, enabled = !guardando) { Text("Cancelar") }
        }
    }
}
