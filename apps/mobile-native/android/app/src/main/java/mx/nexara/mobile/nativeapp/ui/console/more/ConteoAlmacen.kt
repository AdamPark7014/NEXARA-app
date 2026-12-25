package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import mx.nexara.mobile.nativeapp.data.api.AlmacenResumenApi
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CapturaConteoBody
import mx.nexara.mobile.nativeapp.data.api.ConteoFisicoDto
import mx.nexara.mobile.nativeapp.data.api.FaltanteDto
import mx.nexara.mobile.nativeapp.data.api.ProgramarConteoBody
import mx.nexara.mobile.nativeapp.data.api.RenglonConteoDto
import mx.nexara.mobile.nativeapp.data.api.ResumenAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.punto

data class ConteoAlmacenEstado(
    val resumen: ResumenAlmacenDto? = null,
    /** El conteo abierto en la hoja; sus renglones ya vienen ordenados y así se quedan mientras se cuenta. */
    val conteo: ConteoFisicoDto? = null,
    val captura: Map<Long, String> = emptyMap(),
    val cargando: Boolean = false,
    val ocupado: Boolean = false,
    /** Lo que falló al abrir la hoja, con «Reintentar». */
    val errorAlAbrir: String? = null,
    val error: String? = null,
    /** «Captura guardada», dentro de la hoja. */
    val guardado: Boolean = false,
    val aviso: String? = null,
) {
    val items: List<RenglonConteoDto> get() = conteo?.items.orEmpty()
    val sinGuardar: Boolean get() = captura.filterValues { it.isNotBlank() } != ResumenAlmacenRules.capturaInicial(items)
}

/** Lo que falta por pedir y los conteos. Vive aparte de la carga de Almacén: si falla, la pantalla se ve como siempre. */
class ConteoAlmacenViewModel(app: Application) : AndroidViewModel(app) {
    private val sesion = AuthRepository(app.applicationContext)
    private val api: AlmacenResumenApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
    ).create(AlmacenResumenApi::class.java)

    private val _estado = MutableStateFlow(ConteoAlmacenEstado())
    val estado: StateFlow<ConteoAlmacenEstado> = _estado

    fun cargar() {
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { api.resumen() }
                _estado.update { it.copy(resumen = r) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Se queda lo que ya se veía.
            }
        }
    }

    fun descartarAviso() = _estado.update { it.copy(aviso = null) }
    fun limpiarError() = _estado.update { it.copy(error = null) }

    fun abrir(id: Long) {
        // Reabrir el mismo conteo con algo escrito sin guardar lo conserva.
        if (_estado.value.conteo?.id == id && _estado.value.sinGuardar) return
        _estado.update { it.copy(conteo = null, captura = emptyMap(), cargando = true, errorAlAbrir = null, error = null, guardado = false) }
        viewModelScope.launch {
            try {
                val c = withContext(Dispatchers.IO) { api.conteo(id) }
                _estado.update { it.conConteo(c) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _estado.update { it.copy(errorAlAbrir = e.toUserMessage("No se pudo abrir el conteo")) }
            } finally {
                _estado.update { it.copy(cargando = false) }
            }
        }
    }

    fun soltar() = _estado.update { it.copy(conteo = null, captura = emptyMap(), errorAlAbrir = null, error = null, guardado = false) }

    fun escribir(productId: Long, texto: String) =
        _estado.update { it.copy(captura = it.captura + (productId to texto), error = null, guardado = false) }

    fun guardar() = accion("No se pudo guardar. Lo que contaste sigue aquí.") {
        guardarLoEscrito()
        _estado.update { it.copy(guardado = true) }
    }

    /** Guarda lo escrito y ajusta las existencias. */
    fun cerrar(onListo: () -> Unit) = accion("No se pudo cerrar el conteo. Lo que contaste sigue aquí.") { id ->
        guardarLoEscrito()
        withContext(Dispatchers.IO) { api.cerrar(id).close() }
        _estado.update { it.copy(aviso = "Conteo cerrado: las diferencias ya se ajustaron en el stock") }
        onListo()
    }

    fun cancelar(onListo: () -> Unit) = accion("No se pudo cancelar el conteo", revisa = false) { id ->
        withContext(Dispatchers.IO) { api.cancelar(id).close() }
        _estado.update { it.copy(aviso = "Conteo cancelado") }
        onListo()
    }

    fun programar(almacenId: Long, dia: String, notas: String, onListo: () -> Unit) {
        lanzar("No se pudo programar el conteo") {
            withContext(Dispatchers.IO) { api.programar(ProgramarConteoBody(almacenId, dia, notas.trim().ifEmpty { null })) }
            _estado.update { it.copy(aviso = "Conteo programado") }
            onListo()
        }
    }

    private suspend fun guardarLoEscrito() {
        val s = _estado.value
        val id = s.conteo?.id ?: return
        if (!s.sinGuardar) return
        val nuevo = withContext(Dispatchers.IO) { api.capturar(id, CapturaConteoBody(ResumenAlmacenRules.cuerpo(s.items, s.captura))) }
        // El orden no cambia al guardar: quien cuenta va siguiendo el anaquel.
        val orden = s.items.mapIndexed { i, item -> item.id to i }.toMap()
        _estado.update { it.copy(conteo = nuevo.copy(items = nuevo.items.orEmpty().sortedBy { r -> orden[r.id] ?: Int.MAX_VALUE })) }
    }

    private fun accion(fallo: String, revisa: Boolean = true, trabajo: suspend (Long) -> Unit) {
        val s = _estado.value
        val id = s.conteo?.id ?: return
        ResumenAlmacenRules.capturaMala(s.items, s.captura)?.takeIf { revisa }?.let { malo ->
            _estado.update { it.copy(error = malo) }
            return
        }
        lanzar(fallo) { trabajo(id) }
    }

    private fun lanzar(fallo: String, trabajo: suspend () -> Unit) {
        if (_estado.value.ocupado) return
        _estado.update { it.copy(ocupado = true, error = null, guardado = false) }
        viewModelScope.launch {
            try {
                trabajo()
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

    private fun ConteoAlmacenEstado.conConteo(c: ConteoFisicoDto): ConteoAlmacenEstado {
        val items = ResumenAlmacenRules.ordenar(c.items.orEmpty())
        return copy(conteo = c.copy(items = items), captura = ResumenAlmacenRules.capturaInicial(items))
    }
}

/** Lo que está bajo el mínimo: cuánto queda, si ya se pidió y, a quien puede pedir compras, «Pedir». */
@Composable
internal fun FaltantesDeAlmacen(filas: List<FaltanteDto>, puedePedir: Boolean, onPedir: (List<FaltanteDto>) -> Unit) {
    val sinPedir = ResumenAlmacenRules.sinPedir(filas)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // «Pedir los N» va en el encabezado, como la acción de cualquier sección.
        NxSeccionMaqueta(
            titulo = AlmacenRules.tituloLista(AlmacenRules.Vista.BAJO_MINIMO, filas.size),
            accion = "Pedir los ${sinPedir.size}".takeIf { puedePedir && sinPedir.size > 1 },
            onAccion = { onPedir(sinPedir) },
        ) {
            ListaDeAlmacen(filas) { f ->
                val (texto, tonoRegla) = ResumenAlmacenRules.chip(f)
                val tono = if (ResumenAlmacenRules.agotado(f)) NxTone.Danger else NxTone.Warning
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            f.producto?.trim()?.ifEmpty { null } ?: f.sku ?: "Producto sin nombre",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = NxColors.Slate,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(ResumenAlmacenRules.detalle(f), fontSize = 13.sp, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        BarraConPorcentaje(ResumenAlmacenRules.avance(f), tono.punto(), Modifier.padding(top = 2.dp))
                    }
                    if (puedePedir && f.pedido == null) {
                        NxBotonDeFila("Pedir", onClick = { onPedir(listOf(f)) })
                    } else {
                        NxStatusChip(texto, if (tonoRegla == ResumenAlmacenRules.Tono.INFO) NxTone.Info else tono)
                    }
                }
            }
        }
    }
}

/** El conteo que toca, o que hace falta uno. El botón solo a quien puede mover el inventario. */
@Composable
internal fun ConteoBloque(
    aviso: ResumenAlmacenRules.AvisoDeConteo,
    resumen: ResumenAlmacenDto,
    niveles: List<StockLevelDto>,
    estado: ConteoAlmacenEstado,
    vm: ConteoAlmacenViewModel,
    onAjustado: () -> Unit,
) {
    var contando by rememberSaveable { mutableStateOf<Long?>(null) }
    var programando by rememberSaveable { mutableStateOf(false) }
    val toca = resumen.conteo?.toca?.id

    NxGrupo {
        NxFilaMaqueta(
            titulo = aviso.titulo,
            subtitulo = aviso.detalle,
            derecha = if (resumen.puede?.mover != true) {
                null
            } else {
                {
                    NxBotonDeFila(if (toca != null) "Contar" else "Programar", onClick = {
                        vm.limpiarError()
                        if (toca != null) {
                            vm.abrir(toca)
                            contando = toca
                        } else {
                            programando = true
                        }
                    })
                }
            },
        )
    }

    contando?.let { id ->
        HojaConteo(id, estado, vm, onAjustado) {
            contando = null
            vm.soltar()
        }
    }
    if (programando) HojaProgramarConteo(resumen.hoy.orEmpty(), niveles, estado, vm) { programando = false }
}

/** Cuántos renglones se pintan de entrada: un almacén entero en una hoja se siente lento. */
private const val RENGLONES_POR_TANDA = 50

@Composable
private fun HojaConteo(id: Long, estado: ConteoAlmacenEstado, vm: ConteoAlmacenViewModel, onAjustado: () -> Unit, onSalir: () -> Unit) {
    var consulta by remember { mutableStateOf("") }
    var tope by remember { mutableIntStateOf(RENGLONES_POR_TANDA) }
    var preguntaSalir by remember { mutableStateOf(false) }
    var preguntaCerrar by remember { mutableStateOf(false) }
    var preguntaCancelar by remember { mutableStateOf(false) }

    if (preguntaSalir) {
        ConfirmarConteo("¿Salir sin guardar?", "Se pierde lo que contaste desde la última vez que guardaste.", "Salir", { preguntaSalir = false }, onSalir)
    }
    if (preguntaCerrar) {
        ConfirmarConteo("¿Cerrar el conteo?", ResumenAlmacenRules.avisoDeCierre(estado.items, estado.captura), "Cerrar y ajustar", { preguntaCerrar = false }) {
            vm.cerrar {
                onSalir()
                onAjustado()
            }
        }
    }
    if (preguntaCancelar) {
        ConfirmarConteo("¿Cancelar el conteo?", "Lo capturado se descarta y el stock no cambia.", "Cancelar conteo", { preguntaCancelar = false }) {
            vm.cancelar(onSalir)
        }
    }

    val abierto = estado.conteo != null
    NxSheet(
        onDismiss = { if (!estado.ocupado) { if (abierto && estado.sinGuardar) preguntaSalir = true else onSalir() } },
        protegida = abierto && estado.sinGuardar,
        titulo = estado.conteo?.warehouse?.name?.let { "Conteo · $it" } ?: "Conteo",
        subtitulo = if (abierto) ResumenAlmacenRules.progreso(estado.items, estado.captura) else null,
        fraccionDeAlto = 0.92f,
        etiquetaCancelar = "Salir",
        etiquetaAccion = if (abierto) "Guardar captura" else null,
        accionHabilitada = estado.sinGuardar,
        accionCargando = estado.ocupado,
        onAccion = if (abierto) vm::guardar else null,
    ) {
        estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        if (estado.guardado) Text("Captura guardada", style = MaterialTheme.typography.bodyMedium, color = NxColors.BrandDark)
        when {
            estado.cargando -> NxSkeletonList(itemCount = 6, itemHeight = 72.dp)
            estado.errorAlAbrir != null -> NxErrorBlock(estado.errorAlAbrir, onRetry = { vm.abrir(id) })
            abierto -> {
                if (estado.items.size > 6) {
                    NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por producto o SKU")
                }
                val q = consulta.trim().lowercase()
                val filas = estado.items.filter { r ->
                    q.isEmpty() || listOfNotNull(r.product?.name, r.product?.sku).any { q in it.lowercase() }
                }
                if (filas.isEmpty()) Text("Ningún artículo coincide con «$consulta».", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                filas.take(tope).forEach { r -> FilaDeConteo(r, estado, vm) }
                if (filas.size > tope) NxTextButton("Mostrar más", onClick = { tope += RENGLONES_POR_TANDA })
                if (ResumenAlmacenRules.cuerpo(estado.items, estado.captura).isNotEmpty()) {
                    MoreBotonContorno(onClick = { preguntaCerrar = true }, modifier = Modifier.fillMaxWidth(), enabled = !estado.ocupado) {
                        Text("Cerrar y ajustar")
                    }
                }
                NxTextButton("Cancelar conteo", onClick = { preguntaCancelar = true }, enabled = !estado.ocupado, contentColor = NxColors.DangerText)
            }
        }
    }
}

@Composable
private fun FilaDeConteo(r: RenglonConteoDto, estado: ConteoAlmacenEstado, vm: ConteoAlmacenViewModel) {
    val producto = r.productId ?: return
    val texto = estado.captura[producto].orEmpty()
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(ResumenAlmacenRules.nombre(r), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            r.product?.sku?.trim()?.takeIf { it.isNotEmpty() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            Text(ResumenAlmacenRules.comparacion(r, texto), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        NxFormTextField(
            value = texto,
            onValueChange = { vm.escribir(producto, it.take(12)) },
            label = "Hay",
            modifier = Modifier.width(112.dp),
            keyboardType = KeyboardType.Decimal,
        )
    }
}

@Composable
private fun HojaProgramarConteo(
    hoy: String,
    niveles: List<StockLevelDto>,
    estado: ConteoAlmacenEstado,
    vm: ConteoAlmacenViewModel,
    onCerrar: () -> Unit,
) {
    // Solo los almacenes con existencias: en uno vacío no hay nada que contar.
    val almacenes = remember(niveles) { niveles.mapNotNull { it.warehouse }.filter { it.id != null }.distinctBy { it.id } }
    var almacen by remember { mutableStateOf(almacenes.singleOrNull()?.id) }
    var dia by remember { mutableStateOf(hoy) }
    var notas by remember { mutableStateOf("") }

    NxSheet(
        onDismiss = { if (!estado.ocupado) onCerrar() },
        titulo = "Programar conteo",
        etiquetaAccion = "Programar",
        accionHabilitada = almacen != null && dia.isNotBlank(),
        motivoDeshabilitada = if (almacen == null) "Elige el almacén" else "Elige el día",
        accionCargando = estado.ocupado,
        onAccion = { almacen?.let { vm.programar(it, dia, notas, onCerrar) } },
    ) {
        estado.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        Text("Almacén", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        almacenes.forEach { a ->
            NxFilterChip(selected = almacen == a.id, onClick = { almacen = a.id }, label = { Text(a.name ?: a.code.orEmpty()) })
        }
        DatePickerField(label = "¿Qué día se cuenta?", value = dia, onValueChange = { dia = it })
        NxFormTextField(
            value = notas,
            onValueChange = { notas = it.take(500) },
            label = "Notas (opcional)",
            singleLine = false,
            minLines = 2,
        )
    }
}

@Composable
private fun ConfirmarConteo(titulo: String, texto: String, boton: String, onVolver: () -> Unit, onConfirmar: () -> Unit) {
    AlertDialog(
        onDismissRequest = onVolver,
        title = { Text(titulo) },
        text = { Text(texto) },
        confirmButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                onVolver()
                onConfirmar()
            }) { Text(boton, color = NxColors.DangerText, fontWeight = FontWeight.Bold) }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onVolver) { Text("Volver") }
        },
    )
}
