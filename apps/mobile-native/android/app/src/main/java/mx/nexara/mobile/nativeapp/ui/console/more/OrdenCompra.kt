package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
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
import mx.nexara.mobile.nativeapp.data.api.AdjudicarRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ComparacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ComparacionPreciosDto
import mx.nexara.mobile.nativeapp.data.api.OrdenCompraDto
import mx.nexara.mobile.nativeapp.data.api.OrdenesCompraApi
import mx.nexara.mobile.nativeapp.data.api.ProveedorDto
import mx.nexara.mobile.nativeapp.data.api.RequisicionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

data class OrdenCompraEstado(
    /** Trae `procurement.manage` y el servidor ya contestó: sin las dos, el bloque no sale. */
    val visible: Boolean = false,
    /** La carga falló y no hay nada de antes que enseñar: «Compras» lo dice y deja reintentar. */
    val falloAlCargar: Boolean = false,
    val ordenes: List<OrdenCompraDto> = emptyList(),
    val proveedores: List<ProveedorDto> = emptyList(),
    /** El servidor ya contestó: sin eso, la fila de comparar no sale. */
    val comparacionesListas: Boolean = false,
    val comparaciones: List<ComparacionPreciosDto> = emptyList(),
    val requisiciones: List<RequisicionDto> = emptyList(),
    val comparacion: ComparacionDetalleDto? = null,
    val errorComparacion: String? = null,
    val enviando: Boolean = false,
    val error: String? = null,
    val aviso: String? = null,
)

class OrdenCompraViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)
    private val puede = PorRol.creaOrdenesDeCompra(sesion.loadSession())

    /** Compra. Se sabe por el rol, sin esperar al servidor: el renglón «Compras» sale de una vez y no cambia de lugar. */
    val creaOrdenes: Boolean = puede

    /** Elegir al proveedor crea la orden: solo quien aprueba compras. */
    val aprueba: Boolean = PorRol.apruebaCompras(sesion.loadSession())

    /** Sin cola: una orden encolada saldría horas después o dos veces. */
    private val api: OrdenesCompraApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
        withOffline = false,
    ).create(OrdenesCompraApi::class.java)

    private val _estado = MutableStateFlow(OrdenCompraEstado())
    val estado: StateFlow<OrdenCompraEstado> = _estado

    /** Si falla, Almacén se ve como siempre: esto es un extra. */
    fun cargar() {
        if (!puede) return
        _estado.update { it.copy(falloAlCargar = false) }
        viewModelScope.launch {
            try {
                val (ordenes, proveedores) = withContext(Dispatchers.IO) { api.ordenes().data.orEmpty() to api.proveedores() }
                _estado.update { it.copy(visible = true, falloAlCargar = false, ordenes = ordenes, proveedores = proveedores) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Se queda lo que ya se veía; sin nada de antes, «Compras» dice que no cargó.
                _estado.update { it.copy(falloAlCargar = !it.visible) }
            }
            try {
                val (comparaciones, pedidos) = withContext(Dispatchers.IO) {
                    api.comparaciones() to api.requisiciones().data.orEmpty()
                }
                _estado.update { it.copy(comparacionesListas = true, comparaciones = comparaciones, requisiciones = pedidos) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Aparte de las órdenes: si esto falla, crear una orden sigue sirviendo.
            }
        }
    }

    fun abrirComparacion(id: Long) {
        _estado.update { it.copy(comparacion = it.comparacion?.takeIf { d -> d.rfq?.id == id }, errorComparacion = null) }
        viewModelScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { api.comparar(id) }
                _estado.update { it.copy(comparacion = d) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(errorComparacion = e.toUserMessage("No se pudieron cargar los precios")) }
            }
        }
    }

    fun crearComparacion(f: CompararPreciosRules.Formulario, onLista: (ComparacionPreciosDto) -> Unit) {
        CompararPreciosRules.falta(f)?.let { falta ->
            _estado.update { it.copy(error = falta) }
            return
        }
        var nueva: ComparacionPreciosDto? = null
        enviar("No se pudo empezar la comparación. Lo que elegiste sigue aquí.", { nueva?.let(onLista) }) {
            nueva = api.crearComparacion(CompararPreciosRules.cuerpo(f))
            null
        }
    }

    /** Uno por uno, como los pide el servidor. Si uno falla, los anteriores ya quedaron y lo escrito se conserva. */
    fun guardarPrecios(d: ComparacionDetalleDto, escrito: Map<Long, CompararPreciosRules.Captura>, onListo: () -> Unit) {
        val id = d.rfq?.id ?: return
        CompararPreciosRules.problema(d, escrito)?.let { problema ->
            _estado.update { it.copy(error = problema) }
            return
        }
        enviar("No se guardaron todos los precios. Lo que escribiste sigue aquí: vuelve a guardar.", onListo) {
            try {
                CompararPreciosRules.porGuardar(d, escrito).forEach { api.ponerPrecio(id, it.linea, it.cuerpo).close() }
            } finally {
                runCatching { api.comparar(id) }.getOrNull()?.let { nueva -> _estado.update { it.copy(comparacion = nueva) } }
            }
            null
        }
    }

    fun comprarA(id: Long, proveedor: Long, onListo: () -> Unit) =
        enviar("No se pudo crear la orden", onListo) {
            val o = api.adjudicar(id, AdjudicarRequest(proveedor))
            "${o.poNumber ?: "Orden"} creada con los precios de la comparación. Falta que la aprueben."
        }

    fun cancelarComparacion(id: Long, onListo: () -> Unit) =
        enviar("No se pudo cancelar la comparación", onListo) {
            api.cancelarComparacion(id).close()
            "Comparación cancelada."
        }

    fun limpiarError() = _estado.update { it.copy(error = null) }
    fun descartarAviso() = _estado.update { it.copy(aviso = null) }

    fun crear(f: OrdenCompraRules.Formulario, onListo: () -> Unit) {
        OrdenCompraRules.falta(f)?.let { falta ->
            _estado.update { it.copy(error = falta) }
            return
        }
        enviar("No se pudo crear la orden. Lo que escribiste sigue aquí.", onListo) {
            val o = api.crear(OrdenCompraRules.cuerpo(f, NxFormat.hoyMexico().toString()))
            "${o.poNumber ?: "Orden"} creada. Falta que la aprueben."
        }
    }

    fun guardarProveedor(nombre: String, rfc: String, nota: String, rfcAntes: String, onListo: () -> Unit) {
        OrdenCompraRules.faltaProveedor(nombre, rfc, rfcAntes)?.let { falta ->
            _estado.update { it.copy(error = falta) }
            return
        }
        enviar("No se pudo guardar el proveedor", onListo) {
            api.guardarProveedor(OrdenCompraRules.cuerpoProveedor(nombre, rfc, nota))
            "«${nombre.trim()}» guardado."
        }
    }

    /** [accion] devuelve el aviso, o `null` si no hace falta decir nada. */
    private fun enviar(fallo: String, onListo: () -> Unit, accion: suspend () -> String?) {
        if (_estado.value.enviando) return
        _estado.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                val aviso = withContext(Dispatchers.IO) { accion() }
                if (aviso != null) _estado.update { it.copy(aviso = aviso) }
                onListo()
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

/** El bloque de Almacén de quien compra: crear una orden, ver en qué van y los proveedores. */
@Composable
fun OrdenCompraFilas(estado: OrdenCompraEstado, vm: OrdenCompraViewModel) {
    var creando by remember { mutableStateOf(false) }
    var viendo by remember { mutableStateOf(false) }
    var proveedores by remember { mutableStateOf(false) }
    var comparando by remember { mutableStateOf(false) }

    NxFila(
        principal = "Nueva orden de compra",
        secundario = "Con proveedor y precios",
        onClick = {
            vm.limpiarError()
            creando = true
        },
    )
    if (estado.ordenes.isNotEmpty()) {
        NxFila(
            principal = "Órdenes de compra",
            secundario = OrdenCompraRules.resumen(estado.ordenes),
            onClick = { viendo = true },
        )
    }
    if (estado.comparacionesListas) {
        NxFila(
            principal = "Comparar proveedores",
            secundario = CompararPreciosRules.resumen(estado.comparaciones),
            onClick = {
                vm.limpiarError()
                comparando = true
            },
        )
    }
    NxFila(
        principal = "Proveedores",
        secundario = if (estado.proveedores.size == 1) "1 registrado" else "${estado.proveedores.size} registrados",
        onClick = {
            vm.limpiarError()
            proveedores = true
        },
        separador = false,
    )

    if (creando) HojaNuevaOrden(estado, vm) { creando = false }
    if (viendo) HojaOrdenes(estado.ordenes) { viendo = false }
    if (proveedores) HojaProveedores(estado, vm) { proveedores = false }
    if (comparando) HojaComparaciones(estado, vm) { comparando = false }
}

@Composable
internal fun PreguntaSalir(onSalir: () -> Unit, onSeguir: () -> Unit) {
    AlertDialog(
        onDismissRequest = onSeguir,
        title = { Text("¿Salir sin guardar?") },
        text = { Text("Se pierde lo que escribiste.") },
        confirmButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onSalir) {
                Text("Salir", color = NxColors.DangerText, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onSeguir) { Text("Seguir") }
        },
    )
}

@Composable
private fun RenglonDeTotal(que: String, monto: Double, fuerte: Boolean = false) {
    val estilo = if (fuerte) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium
    val color = if (fuerte) NxColors.Slate else NxColors.Muted
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(que, style = estilo, color = color)
        Text(NxFormat.money(monto), style = estilo, color = color)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HojaNuevaOrden(estado: OrdenCompraEstado, vm: OrdenCompraViewModel, onCerrar: () -> Unit) {
    var f by remember { mutableStateOf(OrdenCompraRules.Formulario()) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val poner = { nuevo: OrdenCompraRules.Formulario ->
        f = nuevo
        vm.limpiarError()
    }
    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (f.sucio) preguntaSalir = true else onCerrar() } },
        protegida = f.sucio,
        titulo = "Nueva orden de compra",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Crear orden",
        accionHabilitada = OrdenCompraRules.falta(f) == null,
        motivoDeshabilitada = OrdenCompraRules.falta(f),
        accionCargando = estado.enviando,
        onAccion = { vm.crear(f, onCerrar) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxFormTextField(value = f.proveedor, onValueChange = { poner(f.copy(proveedor = it.take(255))) }, label = "Proveedor")
            val sugeridos = OrdenCompraRules.sugerencias(estado.proveedores, f.proveedor)
            if (sugeridos.isNotEmpty()) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    sugeridos.forEach { nombre -> NxTextButton(nombre, onClick = { poner(f.copy(proveedor = nombre)) }) }
                }
            }
            if (OrdenCompraRules.esNuevo(estado.proveedores, f.proveedor)) {
                Text(
                    "Es un proveedor nuevo: se da de alta con la orden.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            f.renglones.forEach { r ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxFormTextField(
                        value = r.articulo,
                        onValueChange = { poner(f.cambiar(r.copy(articulo = it.take(300)))) },
                        label = "Artículo",
                    )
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
                            value = r.precio,
                            onValueChange = { poner(f.cambiar(r.copy(precio = it.take(14)))) },
                            label = "Precio sin IVA, c/u",
                            modifier = Modifier.weight(1f),
                            keyboardType = KeyboardType.Decimal,
                        )
                        if (f.renglones.size > 1) {
                            IconButton(onClick = { poner(f.sinRenglon(r.clave)) }) {
                                Icon(Icons.Default.Close, contentDescription = "Quitar artículo", tint = NxColors.Muted)
                            }
                        }
                    }
                }
            }
            if (f.renglones.size < OrdenCompraRules.MAX_RENGLONES) {
                NxTextButton("Otro artículo", onClick = { poner(f.conOtroRenglon()) })
            }
            DatePickerField(
                label = "¿Cuándo llega? (opcional)",
                value = f.llega,
                onValueChange = { poner(f.copy(llega = it)) },
            )
            NxFormTextField(value = f.paraQue, onValueChange = { poner(f.copy(paraQue = it.take(200))) }, label = "¿Para qué obra o trabajo? (opcional)")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(true to "Con IVA 16 %", false to "Sin IVA").forEach { (conIva, texto) ->
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip(selected = f.conIva == conIva, onClick = { poner(f.copy(conIva = conIva)) }, label = { Text(texto) })
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (f.conIva) {
                    RenglonDeTotal("Subtotal", OrdenCompraRules.subtotal(f))
                    RenglonDeTotal("IVA 16 %", OrdenCompraRules.iva(f))
                }
                RenglonDeTotal("Total", OrdenCompraRules.total(f), fuerte = true)
            }
        }
    }
}

@Composable
private fun HojaOrdenes(ordenes: List<OrdenCompraDto>, onCerrar: () -> Unit) {
    NxSheet(onDismiss = onCerrar, titulo = "Órdenes de compra", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ordenes.forEach { o ->
                MoreTarjeta {
                    Text(o.supplier?.name ?: "Proveedor", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    Text(
                        listOfNotNull(o.poNumber, NxFormat.money(o.totalAmount, o.currency)).joinToString(" · "),
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Muted,
                    )
                    Text(OrdenCompraRules.partidas(o), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    PedirCompraRules.dia(o.expectedDate?.take(10))?.let {
                        Text("Llega el ${NxFormat.fechaCorta(it)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                    NxStatusChip(
                        OrdenCompraRules.estado(o.status),
                        tonoDeCompra(OrdenCompraRules.tono(o.status)),
                    )
                }
            }
        }
    }
}

@Composable
private fun HojaProveedores(estado: OrdenCompraEstado, vm: OrdenCompraViewModel, onCerrar: () -> Unit) {
    /** El que se corrige; con `id` nulo, uno nuevo. */
    var ficha by remember { mutableStateOf<ProveedorDto?>(null) }
    val convenioVm = convenioViewModel()
    val convenio by convenioVm.estado.collectAsState()
    LaunchedEffect(Unit) { convenioVm.cargarLista() }
    ficha?.let { p -> HojaProveedor(p, estado, vm, convenio, convenioVm) { ficha = null } }

    NxSheet(onDismiss = onCerrar, titulo = "Proveedores", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxTextButton("Nuevo proveedor", onClick = {
                vm.limpiarError()
                ficha = ProveedorDto()
            })
            if (estado.proveedores.isNotEmpty()) {
                NxGrupo {
                    estado.proveedores.forEachIndexed { i, p ->
                        NxFila(
                            principal = p.name.orEmpty(),
                            secundario = convenio.convenios[p.id]?.let(ConvenioRules::resumen) ?: p.rfc ?: "Sin RFC",
                            onClick = {
                                vm.limpiarError()
                                ficha = p
                            },
                            separador = i < estado.proveedores.lastIndex,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HojaProveedor(
    p: ProveedorDto,
    estado: OrdenCompraEstado,
    vm: OrdenCompraViewModel,
    convenio: ConvenioEstado,
    convenioVm: ConvenioViewModel,
    onCerrar: () -> Unit,
) {
    var nombre by remember { mutableStateOf(p.name.orEmpty()) }
    var rfc by remember { mutableStateOf(p.rfc.orEmpty()) }
    var nota by remember { mutableStateOf(p.description.orEmpty()) }
    var preguntaSalir by remember { mutableStateOf(false) }
    var condiciones by remember { mutableStateOf(false) }
    if (condiciones) HojaConvenio(p, convenio, convenioVm) { condiciones = false }
    val sucio = nombre != p.name.orEmpty() || rfc != p.rfc.orEmpty() || nota != p.description.orEmpty()
    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = p.name ?: "Nuevo proveedor",
        etiquetaAccion = "Guardar",
        accionHabilitada = sucio,
        accionCargando = estado.enviando,
        onAccion = { vm.guardarProveedor(nombre, rfc, nota, p.rfc.orEmpty(), onCerrar) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            // El servidor lo reconoce por el nombre: cambiarlo daría de alta a otro.
            if (p.id == null) {
                NxFormTextField(
                    value = nombre,
                    onValueChange = {
                        nombre = it.take(255)
                        vm.limpiarError()
                    },
                    label = "Nombre o razón social",
                )
            }
            NxFormTextField(
                value = rfc,
                onValueChange = {
                    rfc = it.take(13)
                    vm.limpiarError()
                },
                label = "RFC (opcional)",
            )
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(1000) },
                label = "Qué vende o cómo contactarlo (opcional)",
                singleLine = false,
                minLines = 2,
            )
            if (p.id != null) {
                NxGrupo {
                    NxFila(
                        principal = "Condiciones y precios por volumen",
                        secundario = convenio.convenios[p.id]?.let(ConvenioRules::resumen) ?: "Crédito, descuento y tiempo de entrega",
                        onClick = { condiciones = true },
                        separador = false,
                    )
                }
            }
        }
    }
}
