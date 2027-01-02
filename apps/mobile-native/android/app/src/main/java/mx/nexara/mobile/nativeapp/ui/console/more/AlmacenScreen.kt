package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.FaltanteDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.punto

/**
 * Almacén (`/erp/almacen`) en el teléfono. Dirección consulta y ve quién movió qué; quien opera
 * (Iván) lleva arriba el escáner de códigos ([EscanerDeAlmacen]) para dar de alta y registrar entradas
 * y salidas; los demás solo consultan.
 *
 * La tabla de la web tiene nueve columnas: producto, SKU, almacén, ubicación,
 * cantidad, reservado, disponible, punto de reorden y costo. En un teléfono eso
 * es ilegible, y además no es la pregunta que se hace en campo. La pregunta es
 * «¿alcanza o hay que pedir?», así que la pantalla **abre en lo que está bajo
 * mínimo** —que es la lista de compras— y el inventario completo queda en la
 * segunda pestaña, con buscador.
 *
 * Cada renglón lleva el producto con su estado, cuánto queda y dónde está, y una barra que
 * compara lo que hay contra el punto de reorden. El costo no sale: en el bolsillo
 * no se decide un precio, y sí se enseña delante de un cliente.
 *
 * Las cuentas viven en [AlmacenRules], que se prueba sin Android.
 */
@Composable
fun AlmacenScreen(
    vm: AlmacenViewModel = viewModel(),
    comprasVm: PedirCompraViewModel = viewModel(),
    conteoVm: ConteoAlmacenViewModel = viewModel(),
    porRecibirVm: PorRecibirViewModel = viewModel(),
    ordenesVm: OrdenCompraViewModel = viewModel(),
    /** Lo que se pide o se asigna del almacén, junto a Herramientas; `null` si no ve ese módulo. */
    onMaterial: (() -> Unit)? = null,
) {
    val compras by comprasVm.estado.collectAsState()
    val conteo by conteoVm.estado.collectAsState()
    val porRecibir by porRecibirVm.estado.collectAsState()
    val ordenes by ordenesVm.estado.collectAsState()
    var porPedir by remember { mutableStateOf<PedirCompraRules.Formulario?>(null) }
    val state by vm.state.collectAsState()
    val vista by vm.vista.collectAsState()
    val vistaElegida by vm.vistaElegida.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val movimientos by vm.movimientos.collectAsState()
    val avisoBorrado by vm.aviso.collectAsState()
    var porBorrar by remember { mutableStateOf<StockLevelDto?>(null) }
    var porMinimo by remember { mutableStateOf<StockLevelDto?>(null) }
    var articulo by remember { mutableStateOf<ArticuloAbierto?>(null) }
    var claveDeMovimiento by remember { mutableStateOf<String?>(null) }
    // «Entrada» o «Salida» sin leer etiqueta: `true` es una salida; `null`, la lista cerrada.
    var eligiendo by remember { mutableStateOf<Boolean?>(null) }
    var porApartar by remember { mutableStateOf<StockLevelDto?>(null) }
    var materialPorPedir by remember { mutableStateOf<mx.nexara.mobile.nativeapp.ui.console.asignar.PiezaElegible?>(null) }
    var movimientoAbierto by remember { mutableStateOf<MovimientoStockDto?>(null) }
    // En tableta la lista sigue a la vista: con algo guardándose a la derecha no se cambia de renglón.
    var ocupada by remember { mutableStateOf(false) }
    var verLotes by remember { mutableStateOf(false) }
    var verAlmacenes by remember { mutableStateOf(false) }
    var masAbierto by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    if (verLotes) HojaLotes(registra = AlmacenRules.muestraEscaner(vm.perfil), onCerrar = { verLotes = false })
    if (verAlmacenes) HojaAlmacenes(onCambio = vm::refrescar, onCerrar = { verAlmacenes = false })
    porMinimo?.let { nivel -> key(nivel.id) {
        HojaMinimo(
            nivel,
            opera = AlmacenRules.muestraEscaner(vm.perfil),
            movimientos = vm::movimientosDe,
            alOcupar = { ocupada = it },
            guardar = { minimo ->
                vm.cambiarMinimo(nivel, minimo)
                conteoVm.cargar()
            },
            onCorregir = nivel.product?.id?.takeIf { vm.corrigeArticulos }?.let { id ->
                {
                    porMinimo = null
                    articulo = ArticuloAbierto(id)
                }
            },
            onMovimiento = nivel.product?.sku?.trim()?.takeIf { it.isNotEmpty() && AlmacenRules.muestraEscaner(vm.perfil) }?.let { clave ->
                {
                    porMinimo = null
                    claveDeMovimiento = clave
                }
            },
            onApartar = nivel.takeIf { AlmacenRules.muestraEscaner(vm.perfil) && !it.product?.sku.isNullOrBlank() && it.product?.id != null }?.let {
                {
                    porMinimo = null
                    porApartar = nivel
                }
            },
            onPedir = AlmacenRules.paraPedir(nivel)?.takeIf { AlmacenRules.pideDesdeLaFicha(vm.perfil) }?.let { pieza ->
                {
                    porMinimo = null
                    materialPorPedir = pieza
                }
            },
            onCerrar = { porMinimo = null },
        )
    } }
    materialPorPedir?.let { pieza ->
        mx.nexara.mobile.nativeapp.ui.console.material.HojaPedirMaterial(
            pieza = pieza,
            onListo = { aviso ->
                materialPorPedir = null
                vm.articuloGuardado(aviso)
            },
            onCerrar = { materialPorPedir = null },
        )
    }
    porApartar?.let { nivel ->
        HojaApartar(
            nivel = nivel,
            onHecho = { aviso ->
                porApartar = null
                vm.articuloGuardado(aviso)
            },
            onCerrar = { porApartar = null },
        )
    }
    movimientoAbierto?.let { abierto -> key(abierto.id) {
        HojaDeMovimientoHecho(
            alOcupar = { ocupada = it },
            m = abierto,
            opera = AlmacenRules.muestraEscaner(vm.perfil),
            onHecho = { aviso ->
                movimientoAbierto = null
                vm.articuloGuardado(aviso)
            },
            onCerrar = { movimientoAbierto = null },
        )
    } }
    claveDeMovimiento?.let { clave ->
        HojaMovimiento(
            clave = clave,
            onHecho = { aviso ->
                claveDeMovimiento = null
                vm.articuloGuardado(aviso)
                conteoVm.cargar()
            },
            onCerrar = { claveDeMovimiento = null },
        )
    }
    eligiendo?.let { sale ->
        HojaElegirArticulo(
            sale = sale,
            niveles = state.datos?.niveles.orEmpty(),
            daDeAlta = vm.corrigeArticulos,
            onHecho = { aviso ->
                eligiendo = null
                vm.articuloGuardado(aviso)
                conteoVm.cargar()
            },
            onAlta = { aviso -> vm.articuloGuardado(aviso) },
            onCerrar = { eligiendo = null },
        )
    }
    articulo?.let { abierto ->
        HojaArticulo(
            productId = abierto.id,
            onGuardado = { aviso ->
                articulo = null
                vm.articuloGuardado(aviso)
            },
            onCerrar = { articulo = null },
        )
    }

    // Un pedido de material esperaba respuesta y aquí no se notaba. Sin permiso o sin señal, el renglón no sale.
    val contexto = androidx.compose.ui.platform.LocalContext.current
    var materialEnEspera by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    LaunchedEffect(state.datos) {
        if (onMaterial == null || !AlmacenRules.muestraEscaner(vm.perfil)) return@LaunchedEffect
        materialEnEspera = try {
            val abiertas = mx.nexara.mobile.nativeapp.data.material.MaterialRepository(contexto.applicationContext).deTodos(soloAbiertas = true)
            val miId = mx.nexara.mobile.nativeapp.data.AuthRepository(contexto.applicationContext).loadSession()?.id
            listOfNotNull(
                mx.nexara.mobile.nativeapp.ui.console.material.MaterialRules.porEntregar(abiertas),
                mx.nexara.mobile.nativeapp.ui.console.material.MaterialRules.porAprobar(abiertas, miId = miId),
            )
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            materialEnEspera
        }
    }
    LaunchedEffect(Unit) {
        vm.arrancar()
        comprasVm.cargar()
        porRecibirVm.cargar()
        ordenesVm.cargar()
    }
    // Al abrir, y cada vez que sale un pedido: lo pedido pasa a «Ya pedido».
    LaunchedEffect(compras.mandados) { conteoVm.cargar() }

    porPedir?.let { inicial -> HojaPedirCompra(compras, comprasVm, inicial, onCerrar = { porPedir = null }) }
    val pedir = { faltantes: List<FaltanteDto> ->
        comprasVm.limpiarError()
        porPedir = ResumenAlmacenRules.formulario(faltantes)
    }

    porBorrar?.let { nivel ->
        AlertDialog(
            onDismissRequest = { porBorrar = null },
            title = { Text("¿Borrar para siempre?") },
            text = {
                Text(
                    "«${AlmacenRules.titulo(nivel)}» desaparece del almacén con sus existencias y todos sus " +
                        "movimientos. No se puede deshacer.",
                )
            },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    porBorrar = null
                    vm.borrarArticulo(nivel)
                }) { Text("Borrar", color = NxColors.DangerText, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { porBorrar = null }) { Text("Cancelar") }
            },
        )
    }

    val perfil = vm.perfil
    val opera = AlmacenRules.muestraEscaner(perfil)
    val vistas = remember(perfil) { AlmacenRules.vistas(perfil) }
    val datos = state.datos
    val visibles = remember(datos, vista, consulta) {
        val base = when (vista) {
            AlmacenRules.Vista.BAJO_MINIMO -> AlmacenRules.ordenarPorUrgencia(datos?.bajoMinimo.orEmpty())
            AlmacenRules.Vista.TODO -> AlmacenRules.ordenarPorNombre(datos?.niveles.orEmpty())
            AlmacenRules.Vista.MOVIMIENTOS -> emptyList()
        }
        AlmacenRules.filtrar(base, consulta)
    }
    mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(
        visibles.firstOrNull()?.id.takeIf { vista == AlmacenRules.Vista.TODO },
    ) { id -> porMinimo = visibles.firstOrNull { it.id == id } }
    val movimientosVisibles = remember(movimientos.datos, consulta) {
        AlmacenRules.filtrarMovimientos(movimientos.datos.orEmpty(), consulta)
    }

    // Sin renglones que abrir, la lista usa todo el ancho de la tableta.
    NxSoloLista(
        when (vista) {
            AlmacenRules.Vista.BAJO_MINIMO -> true
            AlmacenRules.Vista.TODO -> datos?.niveles?.isEmpty() == true
            AlmacenRules.Vista.MOVIMIENTOS -> movimientos.datos?.isEmpty() == true
        },
    )

    NxScreenScaffold(
        isRefreshing = state.refrescando,
        onRefresh = {
            vm.refrescar()
            comprasVm.cargar()
            conteoVm.cargar()
            porRecibirVm.cargar()
            ordenesVm.cargar()
        },
        // Las vistas del módulo son pestañas (no chips): lo único fijo además de la barra.
        cabeceraFija = {
            NxTabs(
                options = vistas.map { it.etiqueta },
                // Sin leer todavía no se sabe en cuál abre: ninguna va marcada, y así no brinca de una a otra.
                selectedIndex = if (vistaElegida) vistas.indexOf(vista).coerceAtLeast(0) else -1,
                onSelect = { vm.cambiarVista(vistas[it]) },
                // Lo que está por acabarse se ve sin entrar a la pestaña.
                conteos = vistas.map { v -> datos?.bajoMinimo?.size?.takeIf { v == AlmacenRules.Vista.BAJO_MINIMO && it > 0 } },
            )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            // 88 abajo: la nota del pie y la barra de pestañas no tapan la última fila.
            contentPadding = PaddingValues(
                start = NxMedidas.MargenLateral,
                end = NxMedidas.MargenLateral,
                top = NxMedidas.MargenLateral,
                bottom = 88.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            if (AlmacenRules.muestraEscaner(perfil)) {
                item(key = "escaner") {
                    EscanerDeAlmacen(
                        texto = consulta,
                        onTexto = vm::buscar,
                        yaEsta = { t ->
                            when {
                                visibles.isNotEmpty() -> true
                                vista == AlmacenRules.Vista.MOVIMIENTOS -> AlmacenRules.filtrarMovimientos(movimientos.datos.orEmpty(), t).isNotEmpty()
                                // Existe, pero no está bajo mínimo: se abre en Inventario con lo mismo escrito.
                                AlmacenRules.filtrar(datos?.niveles.orEmpty(), t).isNotEmpty() -> {
                                    vm.cambiarVista(AlmacenRules.Vista.TODO)
                                    vm.buscar(t)
                                    true
                                }
                                else -> false
                            }
                        },
                        onMovimiento = {
                            vm.refrescar()
                            conteoVm.cargar()
                        },
                    )
                }
                // Lo de todos los días, a un toque y sin etiqueta que leer.
                item(key = "entrada-salida") {
                    BotonesEntradaSalida(
                        habilitado = datos != null,
                        onEntrada = { eligiendo = false },
                        onSalida = { eligiendo = true },
                    )
                }
            }

            materialEnEspera.takeIf { it.isNotEmpty() && opera && onMaterial != null && vista != AlmacenRules.Vista.MOVIMIENTOS }?.let { espera ->
                item(key = "material-en-espera") {
                    NxGrupo {
                        espera.forEachIndexed { i, (titulo, quienes) ->
                            NxFila(principal = titulo, secundario = quienes, onClick = onMaterial, separador = i < espera.lastIndex)
                        }
                    }
                }
            }
            // Quien opera el almacén busca y revisa todo el día; pedir, comprar y administrar van juntos en un renglón que se abre aquí mismo.
            if (opera && vista != AlmacenRules.Vista.MOVIMIENTOS) {
                item(key = "acciones") {
                    NxGrupo {
                        NxFila(
                            principal = "Pedir, comprar y más",
                            secundario = if (masAbierto) null else "Material, compras y lotes",
                            onClick = { masAbierto = !masAbierto },
                            fin = {
                                Icon(
                                    if (masAbierto) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                    contentDescription = if (masAbierto) "Cerrar" else "Abrir",
                                    tint = NxTheme.colors.muted,
                                )
                            },
                            separador = masAbierto,
                        )
                        if (masAbierto) {
                            if (onMaterial != null) {
                                NxFila(principal = "Material para el personal", secundario = "Pedir, asignar, entregar y comprobar", onClick = onMaterial)
                            }
                            if (compras.puedePedir) PedirCompraFilas(compras, comprasVm, separador = true)
                            if (vm.corrigeArticulos) NxFila(principal = "Nuevo artículo", onClick = { articulo = ArticuloAbierto(null) })
                            NxFila(principal = "Lotes y caducidad", onClick = { verLotes = true }, separador = vm.administraAlmacenes || ordenes.visible)
                            if (vm.administraAlmacenes) {
                                NxFila(principal = "Almacenes", onClick = { verAlmacenes = true }, separador = ordenes.visible)
                            }
                            if (ordenes.visible) OrdenCompraFilas(ordenes, ordenesVm)
                        }
                    }
                }
            }

            if (porRecibir.visible) {
                item(key = "por-recibir") {
                    PorRecibirBloque(porRecibir, porRecibirVm, onRecibido = {
                        vm.refrescar()
                        conteoVm.cargar()
                    })
                }
            }

            compras.aviso?.let { aviso ->
                item(key = "aviso-compra") { MoreAvisoHecho(aviso, onCerrar = comprasVm::descartarAviso) }
            }
            ordenes.aviso?.let { aviso ->
                item(key = "aviso-orden") { MoreAvisoHecho(aviso, onCerrar = ordenesVm::descartarAviso) }
            }
            conteo.aviso?.let { aviso ->
                item(key = "aviso-conteo") { MoreAvisoHecho(aviso, onCerrar = conteoVm::descartarAviso) }
            }
            avisoBorrado?.let { aviso ->
                item(key = "aviso-borrado") { MoreAvisoHecho(aviso, onCerrar = vm::descartarAvisoBorrado, fallo = vm.falloAlBorrar) }
            }

            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 6, itemHeight = 72.dp) }
            }

            state.error?.takeIf { !state.hayDatos }?.let { error ->
                item(key = "error") { NxErrorBlock(error, onRetry = vm::reintentar) }
            }

            if (vista == AlmacenRules.Vista.MOVIMIENTOS) {
                movimientos.avisoRefresco?.let { aviso ->
                    item(key = "aviso-movimientos") {
                        MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAvisoMovimientos)
                    }
                }
                when {
                    movimientos.cargando -> item(key = "esqueleto-movimientos") {
                        NxSkeletonList(itemCount = 6, itemHeight = 72.dp)
                    }
                    movimientos.error != null && !movimientos.hayDatos -> item(key = "error-movimientos") {
                        NxErrorBlock(movimientos.error.orEmpty(), onRetry = vm::cargarMovimientos)
                    }
                    movimientos.datos.isNullOrEmpty() -> item(key = "vacio-movimientos") {
                        NxEmptyState(
                            title = "Sin movimientos",
                            subtitle = AlmacenRules.vacioMovimientos(perfil),
                            icon = IconosModulo.Almacen,
                        )
                    }
                    else -> {
                        if (!opera && movimientos.datos.orEmpty().size > 6) {
                            item(key = "buscar-movimientos") {
                                NxSearchField(
                                    value = consulta,
                                    onValueChange = vm::buscar,
                                    placeholder = "Buscar por producto, persona o almacén",
                                )
                            }
                        }
                        if (movimientosVisibles.isEmpty()) {
                            item(key = "sin-movimientos") {
                                NxEmptyState(
                                    title = "Sin coincidencias",
                                    subtitle = "Ningún movimiento coincide con «$consulta».",
                                    actionLabel = "Limpiar búsqueda",
                                    onAction = { vm.buscar("") },
                                    icon = IconosModulo.Almacen,
                                )
                            }
                        } else {
                            item(key = "cabecera-movimientos") {
                                MoreCabecera(
                                    titulo = AlmacenRules.tituloLista(vista, movimientosVisibles.size),
                                    subtitulo = AlmacenRules.subtituloLista(vista, agotados = 0),
                                )
                            }
                            item(key = "movimientos") { ListaDeAlmacen(movimientosVisibles) { m -> FilaDeMovimiento(m, onAbrir = { if (!ocupada) { porMinimo = null; movimientoAbierto = m } }) } }
                        }
                    }
                }
            } else if (datos != null) {
                val faltantes = conteo.resumen?.bajoMinimo?.takeIf { vista == AlmacenRules.Vista.BAJO_MINIMO }
                if (!opera && (vista == AlmacenRules.Vista.TODO || (faltantes ?: datos.bajoMinimo).size > 6)) {
                    item(key = "buscar") {
                        NxSearchField(
                            value = consulta,
                            onValueChange = vm::buscar,
                            placeholder = "Buscar por producto, clave o almacén",
                        )
                    }
                }
                // Pedir va arriba y no después de todo el inventario. Con compras son cinco renglones: se pliegan, o el inventario no se ve.
                if (!opera && vista == AlmacenRules.Vista.TODO && (compras.puedePedir || ordenes.visible)) {
                    item(key = "pedir") {
                        NxGrupo {
                            if (ordenes.visible) {
                                NxFila(
                                    principal = if (compras.puedePedir) "Pedir y comprar" else "Comprar",
                                    secundario = if (masAbierto) null else "Órdenes y proveedores",
                                    onClick = { masAbierto = !masAbierto },
                                    fin = {
                                        Icon(
                                            if (masAbierto) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                            contentDescription = if (masAbierto) "Cerrar" else "Abrir",
                                            tint = NxTheme.colors.muted,
                                        )
                                    },
                                    separador = masAbierto,
                                )
                            }
                            if (compras.puedePedir && (masAbierto || !ordenes.visible)) PedirCompraFilas(compras, comprasVm, separador = ordenes.visible)
                            if (ordenes.visible && masAbierto) OrdenCompraFilas(ordenes, ordenesVm)
                        }
                    }
                }

                val faltantesVisibles = faltantes?.let { ResumenAlmacenRules.filtrar(it, consulta) }
                if (!faltantesVisibles.isNullOrEmpty()) {
                    item(key = "faltantes") { FaltantesDeAlmacen(faltantesVisibles, compras.puedePedir, pedir) }
                } else if (faltantesVisibles != null || visibles.isEmpty()) {
                    item(key = "vacio") { VacioDeAlmacen(vista, consulta, datos.niveles, perfil, vm) }
                } else {
                    // Tocar un producto abre su ficha; quien opera el almacén, además, lo mueve, lo aparta y cambia su mínimo.
                    val conMinimo = AlmacenRules.muestraEscaner(perfil)
                    item(key = "cabecera") {
                        MoreCabecera(
                            titulo = AlmacenRules.tituloLista(vista, visibles.size),
                            subtitulo = if (conMinimo && vista == AlmacenRules.Vista.TODO) {
                                "Toca un producto para darle entrada o salida, apartarlo o cambiar su mínimo."
                            } else {
                                AlmacenRules.subtituloLista(vista, datos.bajoMinimo.count { AlmacenRules.agotado(it) })
                            },
                        )
                    }
                    // «Borrar para siempre»: solo nivel alto y solo en «Inventario», no en la lista de compras.
                    val conBorrar = vm.puedeBorrar && vista == AlmacenRules.Vista.TODO
                    item(key = "existencias") {
                        ListaDeAlmacen(visibles) { nivel ->
                            FilaDeExistencia(
                                nivel,
                                avisaSinMinimo = conMinimo,
                                onBorrar = if (conBorrar && nivel.product?.id != null) ({ porBorrar = nivel }) else null,
                                onAbrir = if (nivel.id != null) ({ if (!ocupada) { movimientoAbierto = null; porMinimo = nivel } }) else null,
                            )
                        }
                    }
                }
            }

            // Primero lo que falta y luego qué hacer: estas filas iban arriba y dejaban la lista del módulo fuera de la vista.
            // También en «Inventario»: quien no tiene nada bajo mínimo no encontraba cómo pedir ni comprar.
            if (vista == AlmacenRules.Vista.BAJO_MINIMO || vista == AlmacenRules.Vista.TODO) {
                // Lo que se pide, se asigna o se compra: una sola lista, no una tarjeta por renglón.
                val enInventario = vista == AlmacenRules.Vista.TODO
                val pedirAqui = compras.puedePedir && !enInventario
                val ordenesAqui = ordenes.visible && !enInventario
                if (!opera && (onMaterial != null || pedirAqui || ordenesAqui || enInventario)) {
                    item(key = "pedir-y-comprar") {
                        NxGrupo {
                            if (onMaterial != null) {
                                NxFila(
                                    principal = "Material para el personal",
                                    // Aquí no opera el almacén: asignar y entregar no le toca.
                                    secundario = "Pedir y comprobar",
                                    onClick = onMaterial,
                                    separador = pedirAqui || ordenesAqui || enInventario,
                                )
                            }
                            if (pedirAqui) PedirCompraFilas(compras, comprasVm, separador = ordenesAqui)
                            if (enInventario) NxFila(principal = "Lotes y caducidad", onClick = { verLotes = true }, separador = false)
                            if (ordenesAqui) OrdenCompraFilas(ordenes, ordenesVm)
                        }
                    }
                }

                conteo.resumen?.let { resumen ->
                    ResumenAlmacenRules.avisoDeConteo(resumen)?.let { aviso ->
                        item(key = "conteo") {
                            ConteoBloque(aviso, resumen, datos?.niveles.orEmpty(), conteo, conteoVm, onAjustado = vm::refrescar)
                        }
                    }
                    resumen.valor?.total?.takeIf { ResumenAlmacenRules.seSabeElValor(resumen) }?.let { total ->
                        item(key = "valor") {
                            NxGrupo {
                                NxFila(
                                    principal = "Valor del inventario",
                                    secundario = ResumenAlmacenRules.detalleDelValor(resumen),
                                    fin = {
                                        NxDineroText(
                                            Dinero.pesos(Dinero.deApi(total)),
                                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                            color = NxTheme.colors.fg,
                                        )
                                    },
                                    separador = false,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/** La hoja de artículo abierta: sin [id] es un alta. */
private data class ArticuloAbierto(val id: Long?)

@Composable
private fun VacioDeAlmacen(
    vista: AlmacenRules.Vista,
    consulta: String,
    niveles: List<StockLevelDto>,
    perfil: AlmacenRules.Perfil,
    vm: AlmacenViewModel,
) {
    when {
        consulta.isNotBlank() -> NxEmptyState(
            title = "Sin coincidencias",
            subtitle = "Ningún producto coincide con «$consulta».",
            actionLabel = "Limpiar búsqueda",
            onAction = { vm.buscar("") },
            icon = IconosModulo.Almacen,
        )
        // Es buena noticia, no una pantalla vacía: un renglón, y debajo lo que se pide y se compra. Sin mínimos puestos no es
        // buena noticia: se dice, para que no parezca que todo alcanza.
        vista == AlmacenRules.Vista.BAJO_MINIMO && niveles.isNotEmpty() -> {
            val (titulo, explicacion) = AlmacenRules.nadaBajoMinimo(perfil, AlmacenRules.hayMinimos(niveles))
            NxGrupo {
                NxFila(
                    principal = titulo,
                    secundario = explicacion,
                    onClick = { vm.cambiarVista(AlmacenRules.Vista.TODO) },
                    separador = false,
                )
            }
        }
        else -> NxEmptyState(
            title = "Sin existencias",
            subtitle = AlmacenRules.vacioSinExistencias(perfil),
            icon = IconosModulo.Almacen,
        )
    }
}

/** Las filas en una sola tarjeta, con separador fino entre ellas (iOS `NxAgrupadaLista`). */
@Composable
internal fun <T> ListaDeAlmacen(elementos: List<T>, fila: @Composable (T) -> Unit) {
    NxGrupo {
        elementos.forEachIndexed { i, elemento ->
            if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle, modifier = Modifier.padding(start = 14.dp))
            fila(elemento)
        }
    }
}

/** El nombre a la izquierda y su chip a la derecha: así abren las dos clases de fila. */
@Composable
internal fun TituloConChip(titulo: String, chip: String?, tono: NxTone, flecha: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            titulo,
            style = MaterialTheme.typography.titleSmall,
            color = NxColors.Slate,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (chip != null) NxStatusChip(chip, tono)
        if (flecha) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
    }
}

/** Un movimiento: qué producto, qué tipo, cuánto y de dónde a dónde, quién lo hizo y cuándo. */
@Composable
private fun FilaDeMovimiento(m: MovimientoStockDto, onAbrir: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().nxRenglonAbierto(m.id?.let { -it }).clickable(onClickLabel = "Ver el movimiento", onClick = onAbrir).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        TituloConChip(
            AlmacenRules.tituloMovimiento(m),
            AlmacenRules.etiquetaMovimiento(m.type),
            AlmacenRules.tonoMovimiento(m.type),
        )
        Text(
            listOfNotNull(
                AlmacenRules.formato(AlmacenRules.numero(m.quantity)),
                AlmacenRules.rutaMovimiento(m),
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Slate,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            listOfNotNull(
                AlmacenRules.quienLoHizo(m),
                m.createdAt?.takeIf { it.isNotBlank() }?.let { NxFormat.dateTime(it) },
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        EvidenciaSalidaRules.resumen(m)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        EvidenciaSalidaRules.pendientes(m).takeIf { it.isNotEmpty() }?.let {
            Text(it.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        m.notes?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3)
        }
    }
}

/**
 * Una existencia: el nombre con su chip de estado, «Quedan 2 · mínimo 5 · Bodega central» y, si hay
 * punto de reorden, la barra que compara lo que hay contra el mínimo.
 */
@Composable
private fun FilaDeExistencia(
    nivel: StockLevelDto,
    /** A quien puede ponerlo se le dice cuál no tiene mínimo: de ese, «Bajo mínimo» nunca avisa. */
    avisaSinMinimo: Boolean = false,
    onBorrar: (() -> Unit)? = null,
    onAbrir: (() -> Unit)? = null,
) {
    val (estado, tono) = when {
        AlmacenRules.agotado(nivel) -> "Agotado" to NxTone.Danger
        AlmacenRules.bajoMinimo(nivel) -> "Bajo mínimo" to NxTone.Warning
        // Lo normal no lleva chip: «En existencia» en cada renglón tapaba al que sí pide algo.
        else -> null to NxTone.Success
    }
    val toque = if (onAbrir != null) Modifier.clickable(onClickLabel = "Ver el producto", onClick = onAbrir) else Modifier
    Column(Modifier.fillMaxWidth().nxRenglonAbierto(nivel.id).then(toque).padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (onBorrar == null) {
            TituloConChip(AlmacenRules.titulo(nivel), estado, tono, flecha = onAbrir != null)
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { TituloConChip(AlmacenRules.titulo(nivel), estado, tono) }
                mx.nexara.mobile.nativeapp.ui.enterprise.NxMasDeFila(AlmacenRules.titulo(nivel), "Borrar para siempre", onBorrar)
            }
        }
        Text(
            AlmacenRules.detalleTexto(nivel, avisaSinMinimo),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        AlmacenRules.progreso(nivel)?.let { avance ->
            // El valor ya se dice con palabras en la línea de arriba.
            BarraConPorcentaje(avance, tono.punto(), Modifier.padding(top = 4.dp))
        }
    }
}
