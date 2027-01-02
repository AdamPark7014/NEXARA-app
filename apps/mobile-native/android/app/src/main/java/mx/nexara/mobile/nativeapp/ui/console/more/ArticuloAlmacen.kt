package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.data.api.ApartadoDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import retrofit2.HttpException

/**
 * La ficha de un producto: cuánto hay, qué se puede hacer con él y desde cuándo avisa. Antes tocar un producto abría «Mínimo de
 * stock», que casi nunca es a lo que se entra: el botón lleno es «Registrar movimiento» y cambia a «Guardar mínimo» al editarlo.
 * Si el servidor dice que no, se lee aquí y lo escrito se queda.
 */
@Composable
internal fun HojaMinimo(
    nivel: StockLevelDto,
    guardar: suspend (Double) -> Unit,
    /** `false`: quien mira no opera el almacén; lee la ficha completa, sin nada que editar. */
    opera: Boolean = true,
    /** Lo último que entró y salió de este producto. */
    movimientos: suspend (Long) -> List<MovimientoStockDto> = { emptyList() },
    /** Null: esa persona no corrige artículos. */
    onCorregir: (() -> Unit)? = null,
    /** Null: el artículo no tiene clave con qué registrar. */
    onMovimiento: (() -> Unit)? = null,
    onApartar: (() -> Unit)? = null,
    /** Quien no opera el almacén, lo pide desde aquí. */
    onPedir: (() -> Unit)? = null,
    /** `true` mientras guarda: quien pinta la lista no deja abrir otro renglón. */
    alOcupar: (Boolean) -> Unit = {},
    onCerrar: () -> Unit,
) {
    val alcance = rememberCoroutineScope()
    var texto by rememberSaveable(nivel.id) { mutableStateOf(MinimoRules.inicial(AlmacenRules.numero(nivel.reorderPoint))) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    DisposableEffect(guardando) {
        alOcupar(guardando)
        onDispose { alOcupar(false) }
    }
    val minimo = MinimoRules.leer(texto)
    val cambiado = texto.trim() != MinimoRules.inicial(AlmacenRules.numero(nivel.reorderPoint))
    val registra = onMovimiento != null && !cambiado
    val mandar: () -> Unit = {
        if (minimo != null && !guardando) {
            guardando = true
            error = null
            alcance.launch {
                try {
                    guardar(minimo)
                    onCerrar()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    error = e.toUserMessage("No se pudo actualizar el mínimo de stock")
                } finally {
                    guardando = false
                }
            }
        }
    }
    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        idEnPanel = nivel.id,
        titulo = AlmacenRules.titulo(nivel),
        abrirCompleta = true,
        etiquetaAccion = if (!opera) "Pedir este material".takeIf { onPedir != null } else if (registra) "Registrar movimiento" else "Guardar mínimo",
        onAccion = if (!opera) onPedir else if (registra) onMovimiento else mandar,
        accionHabilitada = (!opera && onPedir != null) || registra || (cambiado && minimo != null && !guardando),
        etiquetaCancelar = if (cambiado) "Cancelar" else "Cerrar",
        accionCargando = guardando,
    ) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column {
                Text(
                    AlmacenRules.existenciaTexto(nivel),
                    style = MaterialTheme.typography.headlineMedium,
                    color = if (AlmacenRules.agotado(nivel)) NxColors.DangerText else NxColors.Slate,
                )
                Text(
                    AlmacenRules.ubicacionTexto(nivel).replace("\n", " · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
            }
            val cuentas = AlmacenRules.cuentas(nivel)
            if (cuentas.isNotEmpty()) {
                NxGrupo {
                    cuentas.forEachIndexed { i, (nombre, valor) ->
                        NxFila(
                            principal = nombre,
                            fin = { Text(valor, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate) },
                            negrita = false,
                            separador = i < cuentas.lastIndex,
                        )
                    }
                }
            }
            ApartadosDeLaFicha(nivel)
            if (onApartar != null || onCorregir != null) {
                NxGrupo {
                    onApartar?.let { NxFila(principal = "Apartar material o liberarlo", onClick = if (guardando) null else it, separador = onCorregir != null) }
                    onCorregir?.let { NxFila(principal = "Corregir nombre, tipo o empaque", onClick = if (guardando) null else it, separador = false) }
                }
            }
            if (opera) NxFormTextField(
                value = texto,
                onValueChange = { texto = it.take(9) },
                label = listOf("Avisar cuando queden", AlmacenRules.unidad(nivel.product?.unitName, null).takeIf { it.isNotBlank() }?.let { "($it)" }).filterNotNull().joinToString(" "),
                readOnly = guardando,
                keyboardType = KeyboardType.Decimal,
                imeAction = ImeAction.Done,
            )
            if (opera) Text(
                "Con esa cantidad o menos, el producto sale como «Bajo mínimo». Con 0 no avisa.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            nivel.product?.id?.let { UltimosMovimientos(it, movimientos, onCerrar) }
        }
    }
}

/** Para qué está apartado y quién lo apartó: la cuenta «Apartado 80» sola no decía de quién era. Sin señal no sale. */
@Composable
private fun ApartadosDeLaFicha(nivel: StockLevelDto) {
    val productId = nivel.product?.id
    val contexto = LocalContext.current
    var lista by remember(nivel.id) { mutableStateOf<List<ApartadoDto>>(emptyList()) }
    LaunchedEffect(nivel.id, nivel.reservedQty) {
        lista = if (productId == null || (AlmacenRules.reservado(nivel) ?: 0.0) <= 0.0) {
            emptyList()
        } else {
            try {
                ApartadoRules.deEsteAlmacen(EscaneoRepository(contexto.applicationContext).apartados(productId), nivel.warehouse?.id)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                emptyList()
            }
        }
    }
    if (lista.isEmpty()) return
    NxGrupo(titulo = "Apartado para") {
        lista.forEachIndexed { i, apartado ->
            NxFila(
                principal = ApartadoRules.paraQue(apartado),
                secundario = ApartadoRules.quienYHasta(apartado, vencimiento(apartado)),
                fin = {
                    Text(
                        AlmacenRules.formato(AlmacenRules.numero(apartado.quantity)),
                        style = MaterialTheme.typography.titleSmall,
                        color = NxColors.Slate,
                    )
                },
                negrita = false,
                separador = i < lista.lastIndex,
            )
        }
    }
}

/** Qué entró y qué salió de este producto. Sin señal o sin movimientos lo dice en un renglón: la ficha se lee igual. */
@Composable
private fun UltimosMovimientos(productId: Long, leer: suspend (Long) -> List<MovimientoStockDto>, onCerrar: () -> Unit) {
    var lista by remember(productId) { mutableStateOf<List<MovimientoStockDto>?>(null) }
    var fallo by remember(productId) { mutableStateOf(false) }
    LaunchedEffect(productId) {
        try {
            lista = leer(productId)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            fallo = true
        }
    }
    val abrirActividad = LocalAbrirFicha.current.actividad
    NxGrupo(titulo = "Últimos movimientos") {
        val visibles = lista?.take(8)
        when {
            fallo -> NxFila(principal = "No se pudieron leer", negrita = false, separador = false)
            visibles == null -> NxSkeletonBlock(Modifier.fillMaxWidth().padding(16.dp), height = 40.dp)
            visibles.isEmpty() -> NxFila(principal = "Sin movimientos registrados", negrita = false, separador = false)
            else -> visibles.forEachIndexed { i, m ->
                val abrir = abrirActividad.con(m.activity?.id)
                NxFila(
                    principal = "${AlmacenRules.etiquetaMovimiento(m.type)} · ${AlmacenRules.formato(AlmacenRules.numero(m.quantity))}",
                    secundario = listOfNotNull(
                        AlmacenRules.quienLoHizo(m),
                        m.createdAt?.takeIf { it.isNotBlank() }?.let { NxFormat.dateTime(it) },
                        AlmacenRules.rutaMovimiento(m),
                    ).joinToString(" · "),
                    // La salida que se cargó a una actividad lleva a ella.
                    onClick = abrir?.let { ir -> { onCerrar(); ir() } },
                    flecha = abrir != null,
                    negrita = false,
                    separador = i < visibles.lastIndex,
                )
            }
        }
    }
}

/** El código es de un producto que ya existe: se busca y se le liga. Desde ahí el lector lo reconoce. */
@Composable
internal fun HojaLigarCodigo(codigo: String, repo: EscaneoRepository, onCerrar: () -> Unit, onLigado: (String) -> Unit) {
    val alcance = rememberCoroutineScope()
    var consulta by rememberSaveable { mutableStateOf("") }
    var encontrados by remember { mutableStateOf<List<ProductoCodigoDto>?>(null) }
    var buscando by remember { mutableStateOf(false) }
    var porReemplazar by remember { mutableStateOf<ProductoCodigoDto?>(null) }
    var ligando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(consulta) {
        val q = consulta.trim()
        encontrados = null
        porReemplazar = null
        if (q.length < 2) return@LaunchedEffect
        delay(300)
        buscando = true
        error = null
        try {
            encontrados = repo.buscarProductos(q)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo buscar el producto")
        } finally {
            buscando = false
        }
    }
    fun nombreDe(p: ProductoCodigoDto) = p.name?.trim()?.ifEmpty { null } ?: p.sku ?: "Producto sin nombre"
    fun ligar(p: ProductoCodigoDto, reemplazar: Boolean) {
        if (ligando) return
        ligando = true
        error = null
        porReemplazar = null
        alcance.launch {
            try {
                repo.ligarCodigo(p.id ?: 0L, codigo, reemplazar)
                onLigado(nombreDe(p))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudo ligar el código al producto")
                error = mensaje
                if (MinimoRules.pideReemplazo((e as? HttpException)?.code(), mensaje)) porReemplazar = p
            } finally {
                ligando = false
            }
        }
    }
    NxSheet(onDismiss = { if (!ligando) onCerrar() }, titulo = "Ligar el código a un producto", abrirCompleta = true) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                "Elige de qué producto es el código $codigo. Desde ahí el lector lo reconoce.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por nombre o clave")
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            porReemplazar?.let { p -> NxPrimaryButton(text = "Reemplazar el código", onClick = { ligar(p, true) }, modifier = Modifier.fillMaxWidth()) }
            val lista = encontrados.orEmpty().filter { it.id != null }
            when {
                ligando -> Text("Ligando…", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                buscando -> Text("Buscando…", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                encontrados != null && lista.isEmpty() ->
                    Text("Ningún producto coincide con «${consulta.trim()}».", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            if (lista.isNotEmpty()) {
                NxGrupo {
                    lista.forEachIndexed { i, p ->
                        NxFila(
                            principal = nombreDe(p),
                            secundario = p.sku?.trim()?.ifEmpty { null },
                            separador = i < lista.lastIndex,
                            onClick = if (ligando) null else ({ ligar(p, false) }),
                        )
                    }
                }
            }
        }
    }
}
