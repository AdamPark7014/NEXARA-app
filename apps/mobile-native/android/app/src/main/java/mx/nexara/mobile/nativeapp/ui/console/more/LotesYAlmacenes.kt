package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AlmacenDto
import mx.nexara.mobile.nativeapp.data.api.LoteDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AlmacenExtrasRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.usuarios.Confirmar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import retrofit2.HttpException

/** El servidor contesta un choque sin decir de qué: aquí sí se sabe. */
internal fun Throwable.mensajeDeChoque(choque: String, fallo: String): String =
    if ((this as? HttpException)?.code() == 409) choque else toUserMessage(fallo)

/** Los lotes, con lo que caduca antes arriba. Quien opera el almacén registra uno nuevo o corrige el suyo tocándolo. */
@Composable
internal fun HojaLotes(registra: Boolean, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember { AlmacenExtrasRepository(contexto.applicationContext) }
    var lotes by remember { mutableStateOf<List<LoteDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var vuelta by remember { mutableIntStateOf(0) }
    var abierto by remember { mutableStateOf<LoteDto?>(null) }
    LaunchedEffect(vuelta) {
        error = null
        try {
            lotes = repo.lotes()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudieron cargar los lotes")
        }
    }
    abierto?.let { l ->
        HojaLote(repo, l, onCerrar = { abierto = null }) {
            abierto = null
            vuelta++
        }
    }
    NxSheet(onDismiss = onCerrar, titulo = "Lotes y caducidad", fraccionDeAlto = 0.92f) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (registra) NxSecondaryButton("Nuevo lote", onClick = { abierto = LoteDto() }, modifier = Modifier.fillMaxWidth())
            val lista = lotes
            error?.let { NxErrorBlock(message = it, onRetry = { vuelta++ }) }
            when {
                lista == null -> if (error == null) NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
                lista.isEmpty() -> Text(
                    "Todavía no hay lotes. Sirven para saber qué material caduca y cuándo.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
                else -> {
                    val hoy = NxFormat.hoyMexico()
                    val filas = LotesRules.ordenados(lista)
                    NxGrupo(titulo = LotesRules.resumen(filas, hoy)) {
                        filas.forEachIndexed { i, l ->
                            val caducidad = LotesRules.caducidad(l.expirationDate, hoy)
                            NxFila(
                                principal = l.product?.name?.trim()?.ifEmpty { null } ?: l.product?.sku ?: "Producto sin nombre",
                                secundario = LotesRules.detalle(l).ifEmpty { null },
                                maxLineasSecundario = 2,
                                onClick = if (registra) ({ abierto = l }) else null,
                                separador = i < filas.lastIndex,
                                extra = {
                                    Text(
                                        caducidad.texto,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = when {
                                            caducidad.vencido -> NxColors.DangerText
                                            caducidad.urgente -> NxColors.WarningText
                                            else -> NxColors.Muted
                                        },
                                    )
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HojaLote(repo: AlmacenExtrasRepository, antes: LoteDto, onCerrar: () -> Unit, onGuardado: () -> Unit) {
    val alcance = rememberCoroutineScope()
    val corrige = antes.id != null
    val productoDeAntes = antes.product?.id?.let { it to (antes.product.name?.trim()?.ifEmpty { null } ?: antes.product.sku ?: "Producto sin nombre") }
    var producto by remember { mutableStateOf(productoDeAntes) }
    var numero by remember { mutableStateOf(antes.lotNumber.orEmpty()) }
    var fabricado by remember { mutableStateOf(antes.manufacturingDate.orEmpty().take(10)) }
    var caduca by remember { mutableStateOf(antes.expirationDate.orEmpty().take(10)) }
    var notas by remember { mutableStateOf(antes.notes.orEmpty()) }
    var preguntaBorrar by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var guardando by remember { mutableStateOf(false) }
    var eligiendo by remember { mutableStateOf(false) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val sucio = producto != productoDeAntes || numero != antes.lotNumber.orEmpty() || notas != antes.notes.orEmpty() ||
        fabricado != antes.manufacturingDate.orEmpty().take(10) || caduca != antes.expirationDate.orEmpty().take(10)

    fun enviar(fallo: String, accion: suspend () -> Unit) {
        if (guardando) return
        guardando = true
        error = null
        alcance.launch {
            try {
                accion()
                onGuardado()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error = e.mensajeDeChoque("Ya hay un lote con ese número", fallo)
            } finally {
                guardando = false
            }
        }
    }

    fun guardar() {
        val falta = LotesRules.falta(numero, producto?.first, fabricado, caduca)
        val elegido = producto
        if (falta != null || elegido == null) {
            error = falta
            return
        }
        enviar("No se pudo guardar el lote") {
            repo.guardarLote(antes.id, LotesRules.cuerpo(numero, elegido.first, fabricado, caduca, notas, corrige))
        }
    }

    if (preguntaBorrar) {
        Confirmar(
            titulo = "¿Borrar este lote?",
            texto = "Se quita de la lista. Si ya tiene movimientos, el servidor no lo deja borrar.",
            accion = "Borrar",
            onSi = {
                preguntaBorrar = false
                antes.id?.let { id -> enviar("No se pudo borrar el lote") { repo.borrarLote(id) } }
            },
            onNo = { preguntaBorrar = false },
        )
    }

    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })
    if (eligiendo) {
        HojaElegirProducto(onCerrar = { eligiendo = false }) { id, nombre ->
            eligiendo = false
            producto = id to nombre
            error = null
        }
    }
    NxSheet(
        onDismiss = { if (!guardando) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = if (corrige) "Corregir lote" else "Nuevo lote",
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        onAccion = { guardar() },
        accionHabilitada = sucio && !guardando,
        accionCargando = guardando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxGrupo {
                NxFila(principal = producto?.second ?: "Elegir el producto", onClick = { eligiendo = true }, separador = false)
            }
            NxFormTextField(value = numero, onValueChange = { numero = it.take(60); error = null }, label = "Número de lote", readOnly = guardando)
            DatePickerField(label = "Fabricación (opcional)", value = fabricado, onValueChange = { fabricado = it; error = null })
            DatePickerField(label = "Caducidad (opcional)", value = caduca, onValueChange = { caduca = it; error = null })
            NxFormTextField(value = notas, onValueChange = { notas = it.take(300) }, label = "Notas (opcional)", readOnly = guardando)
            if (corrige) NxSecondaryButton("Borrar lote", onClick = { preguntaBorrar = true }, modifier = Modifier.fillMaxWidth(), enabled = !guardando)
        }
    }
}

/** Los almacenes de la empresa: se da de alta uno o se corrige tocándolo. */
@Composable
internal fun HojaAlmacenes(onCambio: () -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember { AlmacenExtrasRepository(contexto.applicationContext) }
    var almacenes by remember { mutableStateOf<List<AlmacenDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var vuelta by remember { mutableIntStateOf(0) }
    var abierto by remember { mutableStateOf<AlmacenDto?>(null) }
    LaunchedEffect(vuelta) {
        error = null
        try {
            almacenes = repo.almacenes()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudieron cargar los almacenes")
        }
    }
    abierto?.let { a ->
        HojaAlmacen(repo, a, onCerrar = { abierto = null }) {
            abierto = null
            vuelta++
            onCambio()
        }
    }
    NxSheet(onDismiss = onCerrar, titulo = "Almacenes", abrirCompleta = true) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSecondaryButton("Nuevo almacén", onClick = { abierto = AlmacenDto() }, modifier = Modifier.fillMaxWidth())
            val lista = almacenes
            error?.let { NxErrorBlock(message = it, onRetry = { vuelta++ }) }
            when {
                lista == null -> if (error == null) NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
                lista.isEmpty() -> Text(
                    "Todavía no hay almacenes. Da de alta el primero para registrar entradas.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
                else -> NxGrupo {
                    lista.forEachIndexed { i, a ->
                        NxFila(
                            principal = a.name?.trim()?.ifEmpty { null } ?: a.code ?: "Almacén sin nombre",
                            secundario = LotesRules.detalle(a).ifEmpty { null },
                            maxLineasSecundario = 2,
                            onClick = { abierto = a },
                            separador = i < lista.lastIndex,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HojaAlmacen(repo: AlmacenExtrasRepository, antes: AlmacenDto, onCerrar: () -> Unit, onGuardado: () -> Unit) {
    val alcance = rememberCoroutineScope()
    var a by remember { mutableStateOf(antes) }
    var error by remember { mutableStateOf<String?>(null) }
    var guardando by remember { mutableStateOf(false) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val poner = { nuevo: AlmacenDto ->
        a = nuevo
        error = null
    }

    fun guardar() {
        if (guardando) return
        guardando = true
        error = null
        alcance.launch {
            try {
                repo.guardarAlmacen(antes.id, LotesRules.cuerpo(a))
                onGuardado()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error = e.mensajeDeChoque("Ya hay un almacén con ese código: escribe otro", "No se pudo guardar el almacén")
            } finally {
                guardando = false
            }
        }
    }

    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })
    NxSheet(
        onDismiss = { if (!guardando) { if (a != antes) preguntaSalir = true else onCerrar() } },
        protegida = a != antes,
        titulo = if (antes.id == null) "Nuevo almacén" else "Corregir almacén",
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        onAccion = { guardar() },
        accionHabilitada = a != antes && !a.name.isNullOrBlank() && !guardando,
        accionCargando = guardando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxFormTextField(value = a.name.orEmpty(), onValueChange = { poner(a.copy(name = it.take(200))) }, label = "Nombre", readOnly = guardando)
            NxFormTextField(value = a.code.orEmpty(), onValueChange = { poner(a.copy(code = it.take(20).uppercase())) }, label = "Código (opcional)", readOnly = guardando)
            NxFormTextField(value = a.city.orEmpty(), onValueChange = { poner(a.copy(city = it.take(120))) }, label = "Ciudad (opcional)", readOnly = guardando)
            NxFormTextField(value = a.address.orEmpty(), onValueChange = { poner(a.copy(address = it.take(300))) }, label = "Dirección (opcional)", readOnly = guardando)
            Text("Si dejas vacío el código, se arma con el nombre.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}
