package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CompraCalculadaDto
import mx.nexara.mobile.nativeapp.data.api.ConvenioApi
import mx.nexara.mobile.nativeapp.data.api.ConvenioDto
import mx.nexara.mobile.nativeapp.data.api.ConvenioResumenDto
import mx.nexara.mobile.nativeapp.data.api.PrecioVolumenDto
import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.data.api.ProveedorDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody

data class ConvenioEstado(
    /** Los proveedores con convenio, por id. */
    val convenios: Map<Long, ConvenioResumenDto> = emptyMap(),
    val convenio: ConvenioDto? = null,
    val precios: List<PrecioVolumenDto> = emptyList(),
    val errorCarga: String? = null,
    val calculada: CompraCalculadaDto? = null,
    val enviando: Boolean = false,
    val error: String? = null,
)

class ConvenioViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)

    /** Sin cola: un precio encolado pisaría horas después al que alguien ya corrigió. */
    private val api: ConvenioApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
        withOffline = false,
    ).create(ConvenioApi::class.java)

    private val _estado = MutableStateFlow(ConvenioEstado())
    val estado: StateFlow<ConvenioEstado> = _estado
    private var carga: Job? = null

    /** Lo que se dice de cada uno en la lista: si falla, la lista se ve como siempre. */
    fun cargarLista() {
        viewModelScope.launch {
            try {
                val lista = withContext(Dispatchers.IO) { api.convenios() }
                _estado.update { e -> e.copy(convenios = lista.mapNotNull { c -> c.id?.let { it to c } }.toMap()) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
            }
        }
    }

    fun abrir(proveedor: Long) {
        _estado.update {
            if (it.convenio?.supplierId == proveedor) it.copy(errorCarga = null, error = null)
            else ConvenioEstado(convenios = it.convenios)
        }
        carga?.cancel()
        carga = viewModelScope.launch {
            try {
                val (convenio, precios) = withContext(Dispatchers.IO) { api.convenio(proveedor) to api.precios(proveedor) }
                _estado.update { it.copy(convenio = convenio, precios = precios) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(errorCarga = e.toUserMessage("No se pudieron cargar las condiciones")) }
            }
        }
    }

    fun limpiarError() = _estado.update { it.copy(error = null) }
    fun limpiarCalculo() = _estado.update { it.copy(calculada = null, error = null) }

    private fun enviar(problema: String?, fallo: String, onListo: () -> Unit, accion: suspend () -> Unit) {
        if (_estado.value.enviando) return
        if (problema != null) {
            _estado.update { it.copy(error = problema) }
            return
        }
        _estado.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { accion() }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(error = e.toUserMessage(fallo)) }
            } finally {
                _estado.update { it.copy(enviando = false) }
            }
        }
    }

    fun guardar(proveedor: Long, c: ConvenioRules.Condiciones, onListo: () -> Unit) =
        enviar(ConvenioRules.falta(c), "No se pudieron guardar las condiciones. Lo que escribiste sigue aquí.", onListo) {
            val cuerpo = ConvenioRules.cuerpo(c).toRequestBody("application/json".toMediaType())
            val nuevo = api.guardar(proveedor, cuerpo)
            _estado.update { it.copy(convenio = nuevo) }
            cargarLista()
        }

    /** Primero el nuevo y luego se retira el anterior: si algo falla a la mitad, nunca se queda sin precio. */
    fun guardarPrecio(proveedor: Long, antes: ConvenioRules.Precio, p: ConvenioRules.Precio, onListo: () -> Unit) =
        enviar(ConvenioRules.falta(p), "No se pudo guardar el precio. Lo que escribiste sigue aquí.", onListo) {
            try {
                api.ponerPrecio(proveedor, ConvenioRules.cuerpo(p)).close()
                ConvenioRules.porRetirar(antes, p)?.let { api.retirarPrecio(proveedor, it).close() }
            } finally {
                releerPrecios(proveedor)
            }
        }

    fun retirarPrecio(proveedor: Long, id: Long, onListo: () -> Unit) =
        enviar(null, "No se pudo retirar el precio", onListo) {
            try {
                api.retirarPrecio(proveedor, id).close()
            } finally {
                releerPrecios(proveedor)
            }
        }

    private suspend fun releerPrecios(proveedor: Long) {
        runCatching { api.precios(proveedor) }.getOrNull()?.let { lista -> _estado.update { it.copy(precios = lista) } }
    }

    fun calcular(proveedor: Long, partidas: List<ConvenioRules.Partida>) =
        enviar(ConvenioRules.faltaCalcular(partidas), "No se pudo calcular la compra", {}) {
            val calculada = api.calcular(proveedor, ConvenioRules.cuerpo(partidas))
            _estado.update { it.copy(calculada = calculada) }
        }
}

/** Crédito, descuento y precios por volumen de un proveedor. */
@Composable
internal fun HojaConvenio(proveedor: ProveedorDto, estado: ConvenioEstado, vm: ConvenioViewModel, onCerrar: () -> Unit) {
    val id = proveedor.id ?: return
    val convenio = estado.convenio?.takeIf { it.supplierId == id }
    val guardadas = remember(convenio) { convenio?.let(ConvenioRules::de) ?: ConvenioRules.Condiciones() }
    var c by remember(guardadas) { mutableStateOf(guardadas) }
    var precio by remember { mutableStateOf<ConvenioRules.Precio?>(null) }
    var calculando by remember { mutableStateOf(false) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val sucio = c != guardadas
    val poner = { nuevas: ConvenioRules.Condiciones ->
        c = nuevas
        vm.limpiarError()
    }
    LaunchedEffect(id) { vm.abrir(id) }

    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })
    precio?.let { p -> HojaPrecioVolumen(id, p, estado, vm) { precio = null } }
    if (calculando) HojaCalcularCompra(id, convenio?.creditoDias, estado, vm) { calculando = false }

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = proveedor.name.orEmpty(),
        subtitulo = "Condiciones y precios por volumen",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar condiciones",
        accionHabilitada = sucio,
        accionCargando = estado.enviando && precio == null && !calculando,
        onAccion = { vm.guardar(id, c, onCerrar) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (convenio == null) {
                if (estado.errorCarga != null) NxErrorBlock(message = estado.errorCarga, onRetry = { vm.abrir(id) })
                else Text("Cargando…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                return@Column
            }
            if (precio == null && !calculando) {
                estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            }
            ConvenioRules.saldo(convenio.credito)?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .toggleable(value = c.convenio, role = Role.Switch, onValueChange = { poner(c.copy(convenio = it)) }),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Tenemos convenio de mayorista", Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Switch(checked = c.convenio, onCheckedChange = null)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CampoNumero(c.credito, "Días de crédito", Modifier.weight(1f), entero = true) { poner(c.copy(credito = it)) }
                CampoNumero(c.limite, "Límite de crédito", Modifier.weight(1f)) { poner(c.copy(limite = it)) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CampoNumero(c.descuento, "Descuento %", Modifier.weight(1f)) { poner(c.copy(descuento = it)) }
                CampoNumero(c.entrega, "Días de entrega", Modifier.weight(1f), entero = true) { poner(c.copy(entrega = it)) }
            }
            CampoNumero(c.minimo, "Pedido mínimo", Modifier.fillMaxWidth()) { poner(c.copy(minimo = it)) }
            Text(
                "Lo que no esté pactado, déjalo vacío. El límite de crédito avisa al comprar; no detiene la orden.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            val hoy = NxFormat.hoyMexico()
            val precios = ConvenioRules.ordenados(estado.precios, hoy)
            NxGrupo(titulo = "Precios por volumen") {
                precios.forEach { p ->
                    NxFila(
                        principal = ConvenioRules.nombre(p.product),
                        secundario = ConvenioRules.detalle(p, hoy),
                        maxLineasSecundario = 2,
                        onClick = {
                            vm.limpiarError()
                            precio = ConvenioRules.de(p)
                        },
                    )
                }
                NxFila(
                    principal = "Agregar un precio",
                    onClick = {
                        vm.limpiarError()
                        precio = ConvenioRules.Precio()
                    },
                    separador = false,
                )
            }
            NxGrupo {
                NxFila(
                    principal = "¿Cuánto costaría una compra?",
                    secundario = "Con estos precios, antes de pedirla",
                    onClick = {
                        vm.limpiarCalculo()
                        calculando = true
                    },
                    separador = false,
                )
            }
        }
    }
}

@Composable
private fun CampoNumero(valor: String, etiqueta: String, modifier: Modifier, entero: Boolean = false, onCambio: (String) -> Unit) {
    NxFormTextField(
        value = valor,
        onValueChange = { onCambio(it.take(14)) },
        label = etiqueta,
        modifier = modifier,
        keyboardType = if (entero) KeyboardType.Number else KeyboardType.Decimal,
    )
}

@Composable
private fun HojaPrecioVolumen(
    proveedor: Long,
    antes: ConvenioRules.Precio,
    estado: ConvenioEstado,
    vm: ConvenioViewModel,
    onCerrar: () -> Unit,
) {
    var p by remember { mutableStateOf(antes) }
    var eligiendo by remember { mutableStateOf(false) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val poner = { nuevo: ConvenioRules.Precio ->
        p = nuevo
        vm.limpiarError()
    }
    val cerrar = {
        vm.limpiarError()
        onCerrar()
    }
    if (preguntaSalir) PreguntaSalir(onSalir = cerrar, onSeguir = { preguntaSalir = false })
    if (eligiendo) {
        HojaElegirProducto(onCerrar = { eligiendo = false }) { id, nombre ->
            eligiendo = false
            poner(p.copy(producto = id, nombre = nombre))
        }
    }

    NxSheet(
        onDismiss = { if (!estado.enviando) { if (p != antes) preguntaSalir = true else cerrar() } },
        protegida = p != antes,
        titulo = if (antes.id == null) "Nuevo precio" else antes.nombre,
        etiquetaAccion = if (antes.retirado) "Volver a usarlo" else "Guardar",
        accionHabilitada = antes.retirado || p != antes,
        accionCargando = estado.enviando,
        onAccion = { vm.guardarPrecio(proveedor, antes, p, cerrar) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            if (antes.id == null) {
                NxGrupo {
                    NxFila(
                        principal = p.nombre.ifEmpty { "Elegir el producto" },
                        onClick = { eligiendo = true },
                        separador = false,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CampoNumero(p.desde, "Desde cuántas", Modifier.weight(1f)) { poner(p.copy(desde = it)) }
                CampoNumero(p.precio, "Precio por pieza", Modifier.weight(1f)) { poner(p.copy(precio = it)) }
            }
            DatePickerField(label = "Válido hasta (opcional)", value = p.vence, onValueChange = { poner(p.copy(vence = it)) })
            Text(
                "Al comprar se usa el de la cantidad más alta que se alcance, en lugar del descuento.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            if (antes.id != null && !antes.retirado) {
                NxTextButton(
                    "Retirar este precio",
                    onClick = { vm.retirarPrecio(proveedor, antes.id, cerrar) },
                    enabled = !estado.enviando,
                    contentColor = NxColors.DangerText,
                )
            }
        }
    }
}

@Composable
private fun HojaCalcularCompra(
    proveedor: Long,
    creditoDias: Int?,
    estado: ConvenioEstado,
    vm: ConvenioViewModel,
    onCerrar: () -> Unit,
) {
    var partidas by remember { mutableStateOf(emptyList<ConvenioRules.Partida>()) }
    var eligiendo by remember { mutableStateOf(false) }
    val poner = { nuevas: List<ConvenioRules.Partida> ->
        partidas = nuevas
        vm.limpiarCalculo()
    }
    val cerrar = {
        vm.limpiarCalculo()
        onCerrar()
    }
    if (eligiendo) {
        HojaElegirProducto(onCerrar = { eligiendo = false }) { id, nombre ->
            eligiendo = false
            if (partidas.none { it.producto == id }) poner(partidas + ConvenioRules.Partida(id, nombre))
        }
    }

    NxSheet(
        onDismiss = { if (!estado.enviando) cerrar() },
        titulo = "¿Cuánto costaría?",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Calcular",
        accionHabilitada = partidas.isNotEmpty(),
        accionCargando = estado.enviando,
        onAccion = { vm.calcular(proveedor, partidas) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            partidas.forEach { r ->
                val cambiar = { nueva: ConvenioRules.Partida -> poner(partidas.map { if (it.producto == r.producto) nueva else it }) }
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(r.nombre, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                        IconButton(onClick = { poner(partidas.filter { it.producto != r.producto }) }) {
                            Icon(Icons.Default.Close, contentDescription = "Quitar ${r.nombre}", tint = NxColors.Muted)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CampoNumero(r.cantidad, "Cant.", Modifier.width(88.dp)) { cambiar(r.copy(cantidad = it)) }
                        CampoNumero(r.lista, "Precio de lista (opcional)", Modifier.weight(1f)) { cambiar(r.copy(lista = it)) }
                    }
                }
            }
            NxTextButton(if (partidas.isEmpty()) "Agregar un producto" else "Otro producto", onClick = { eligiendo = true })
            estado.calculada?.let { calculada ->
                NxGrupo(titulo = "Costaría ${NxFormat.money(calculada.importe)}") {
                    val lineas = calculada.lineas.orEmpty()
                    lineas.forEachIndexed { i, l ->
                        NxFila(
                            principal = l.nombre ?: l.sku ?: "Producto sin nombre",
                            secundario = ConvenioRules.detalle(l),
                            maxLineasSecundario = 2,
                            fin = { Text(NxFormat.money(l.importe), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) },
                            separador = i < lineas.lastIndex,
                        )
                    }
                }
                calculada.avisos.orEmpty().forEach {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText)
                }
                ConvenioRules.notas(calculada, creditoDias, NxFormat.hoyMexico()).forEach {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
            }
        }
    }
}

/** Busca un producto del catálogo por nombre o clave. */
@Composable
internal fun HojaElegirProducto(onCerrar: () -> Unit, onElegido: (Long, String) -> Unit) {
    val contexto = LocalContext.current
    val repo = remember { EscaneoRepository(contexto.applicationContext) }
    var consulta by remember { mutableStateOf("") }
    var encontrados by remember { mutableStateOf<List<ProductoCodigoDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(consulta) {
        val q = consulta.trim()
        encontrados = null
        error = null
        if (q.length < 2) return@LaunchedEffect
        delay(300)
        try {
            encontrados = repo.buscarProductos(q)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo buscar el producto")
        }
    }
    NxSheet(onDismiss = onCerrar, titulo = "Elegir producto", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por nombre o clave")
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            val lista = encontrados.orEmpty().filter { it.id != null }
            if (consulta.trim().length >= 2 && error == null && lista.isEmpty()) {
                Text(
                    if (encontrados == null) "Buscando…" else "Ningún producto coincide con «${consulta.trim()}».",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            if (lista.isNotEmpty()) {
                NxGrupo {
                    lista.forEachIndexed { i, p ->
                        NxFila(
                            principal = ConvenioRules.nombre(p),
                            secundario = p.sku?.trim()?.ifEmpty { null },
                            onClick = { p.id?.let { onElegido(it, ConvenioRules.nombre(p)) } },
                            separador = i < lista.lastIndex,
                        )
                    }
                }
            }
        }
    }
}

/** El modelo compartido entre la lista de proveedores y sus condiciones. */
@Composable
internal fun convenioViewModel(): ConvenioViewModel = viewModel()
