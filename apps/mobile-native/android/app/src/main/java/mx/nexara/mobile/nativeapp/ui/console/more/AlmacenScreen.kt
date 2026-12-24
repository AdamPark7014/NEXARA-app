package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.font.FontWeight
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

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
 * Cada renglón lleva el producto, dónde está, la cantidad grande y una barra que
 * compara lo que hay contra el punto de reorden. El costo no sale: en el bolsillo
 * no se decide un precio, y sí se enseña delante de un cliente.
 *
 * Las cuentas viven en [AlmacenRules], que se prueba sin Android.
 */
@Composable
fun AlmacenScreen(vm: AlmacenViewModel = viewModel(), comprasVm: PedirCompraViewModel = viewModel()) {
    val compras by comprasVm.estado.collectAsState()
    val state by vm.state.collectAsState()
    val vista by vm.vista.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val movimientos by vm.movimientos.collectAsState()
    val avisoBorrado by vm.aviso.collectAsState()
    var porBorrar by remember { mutableStateOf<StockLevelDto?>(null) }

    LaunchedEffect(Unit) {
        vm.arrancar()
        comprasVm.cargar()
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
    val movimientosVisibles = remember(movimientos.datos, consulta) {
        AlmacenRules.filtrarMovimientos(movimientos.datos.orEmpty(), consulta)
    }

    NxScreenScaffold(
        isRefreshing = state.refrescando,
        onRefresh = {
            vm.refrescar()
            comprasVm.cargar()
        },
        // Las vistas del módulo son pestañas (no chips): lo único fijo además de la barra.
        cabeceraFija = {
            NxTabs(
                options = vistas.map { it.etiqueta },
                selectedIndex = vistas.indexOf(vista).coerceAtLeast(0),
                onSelect = { vm.cambiarVista(vistas[it]) },
                conteos = vistas.map { opcion ->
                    when (opcion) {
                        AlmacenRules.Vista.BAJO_MINIMO -> datos?.bajoMinimo?.size
                        AlmacenRules.Vista.TODO -> datos?.niveles?.size
                        AlmacenRules.Vista.MOVIMIENTOS -> movimientos.datos?.size
                    }
                },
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
                item(key = "escaner") { EscanerDeAlmacen(onMovimiento = vm::refrescar) }
            }

            if (compras.puedePedir) {
                item(key = "pedir-compra") { PedirCompraBloque(compras, comprasVm) }
            }

            avisoBorrado?.let { aviso ->
                item(key = "aviso-borrado") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAvisoBorrado) }
            }

            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 6, itemHeight = 88.dp) }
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
                        NxSkeletonList(itemCount = 6, itemHeight = 88.dp)
                    }
                    movimientos.error != null && !movimientos.hayDatos -> item(key = "error-movimientos") {
                        NxErrorBlock(movimientos.error.orEmpty(), onRetry = vm::cargarMovimientos)
                    }
                    movimientos.datos.isNullOrEmpty() -> item(key = "vacio-movimientos") {
                        NxEmptyState(
                            title = "Todavía no hay movimientos",
                            subtitle = AlmacenRules.vacioMovimientos(perfil),
                            icon = IconosModulo.Almacen,
                        )
                    }
                    else -> {
                        if (movimientos.datos.orEmpty().size > 6) {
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
                                    titulo = "Movimientos",
                                    subtitulo = "Del más reciente al más viejo",
                                    trailing = "${movimientosVisibles.size}",
                                )
                            }
                            items(movimientosVisibles, key = { "mov-${it.id ?: it.hashCode().toLong()}" }) { m ->
                                FilaDeMovimiento(m)
                            }
                        }
                    }
                }
            } else if (datos != null) {
                AlmacenRules.resumenAlertas(datos.bajoMinimo)?.let { resumen ->
                    item(key = "resumen") {
                        MoreTarjeta {
                            Text(
                                "Hay que pedir",
                                style = MaterialTheme.typography.labelMedium,
                                color = NxColors.Muted,
                            )
                            Text(
                                // Un renglón por cuenta se vuelve «1 sin existencia · 2 bajo mínimo».
                                resumen.replace("\n", " · "),
                                style = MaterialTheme.typography.titleMedium,
                                color = NxColors.DangerText,
                            )
                            Text(
                                "De ${datos.niveles.size} existencias en total",
                                style = MaterialTheme.typography.labelSmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                }

                if (vista == AlmacenRules.Vista.TODO || datos.bajoMinimo.size > 6) {
                    item(key = "buscar") {
                        NxSearchField(
                            value = consulta,
                            onValueChange = vm::buscar,
                            placeholder = "Buscar por producto, SKU o almacén",
                        )
                    }
                }

                if (visibles.isEmpty()) {
                    item(key = "vacio") { VacioDeAlmacen(vista, consulta, datos.niveles.size, perfil, vm) }
                } else {
                    item(key = "cabecera") {
                        MoreCabecera(
                            titulo = vista.etiqueta,
                            subtitulo = when (vista) {
                                AlmacenRules.Vista.BAJO_MINIMO -> "Primero lo que ya se acabó"
                                else -> "En orden alfabético"
                            },
                            trailing = "${visibles.size}",
                        )
                    }
                    items(visibles, key = { it.id ?: it.hashCode().toLong() }) { nivel ->
                        // En «Bajo mínimo» todas lo están: el chip solo distingue lo agotado.
                        FilaDeExistencia(
                            nivel,
                            avisaBajoMinimo = vista != AlmacenRules.Vista.BAJO_MINIMO,
                            // Solo nivel alto y solo en «Inventario»: borrar no es la tarea de la lista de compras.
                            onBorrar = if (vm.puedeBorrar && vista == AlmacenRules.Vista.TODO && nivel.product?.id != null) {
                                { porBorrar = nivel }
                            } else {
                                null
                            },
                        )
                    }
                }
            }

        }
    }
}

@Composable
private fun VacioDeAlmacen(
    vista: AlmacenRules.Vista,
    consulta: String,
    totalNiveles: Int,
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
        // «Bajo mínimo» vacío no es «Sin existencias»: con o sin inventario, no hay nada que pedir.
        vista == AlmacenRules.Vista.BAJO_MINIMO -> NxEmptyState(
            title = "Nada bajo mínimo",
            subtitle = if (totalNiveles > 0) "Ningún producto está por acabarse." else AlmacenRules.vacioSinExistencias(perfil),
            actionLabel = if (totalNiveles > 0) "Ver el inventario" else null,
            onAction = if (totalNiveles > 0) ({ vm.cambiarVista(AlmacenRules.Vista.TODO) }) else null,
            icon = IconosModulo.Almacen,
        )
        else -> NxEmptyState(
            title = "Sin existencias",
            subtitle = AlmacenRules.vacioSinExistencias(perfil),
            icon = IconosModulo.Almacen,
        )
    }
}

/** Un movimiento: qué, cuánto, de dónde a dónde y, sobre todo, quién lo hizo. */
@Composable
private fun FilaDeMovimiento(m: MovimientoStockDto) {
    val entra = AlmacenRules.entra(m.type)
    MoreTarjeta {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    AlmacenRules.tituloMovimiento(m),
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                AlmacenRules.rutaMovimiento(m)?.let {
                    Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                }
                Text(
                    AlmacenRules.quienLoHizo(m),
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                )
                Text(NxFormat.dateTime(m.createdAt), style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
            Text(
                AlmacenRules.formato(AlmacenRules.numero(m.quantity)),
                style = MaterialTheme.typography.headlineSmall,
                color = NxColors.Slate,
                maxLines = 1,
            )
        }
        NxStatusChip(
            AlmacenRules.etiquetaMovimiento(m.type),
            when (entra) {
                true -> NxTone.Success
                false -> NxTone.Warning
                null -> NxTone.Neutral
            },
        )
        m.notes?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3)
        }
    }
}

/**
 * Una existencia. La cantidad va grande a la derecha porque es lo que se busca
 * con la vista; la barra dice de un golpe si está por encima o por debajo del
 * mínimo, y el texto lo repite con palabras para quien no ve el color.
 */
@Composable
private fun FilaDeExistencia(
    nivel: StockLevelDto,
    avisaBajoMinimo: Boolean = true,
    onBorrar: (() -> Unit)? = null,
) {
    val agotado = AlmacenRules.agotado(nivel)
    val bajo = AlmacenRules.bajoMinimo(nivel)
    val tono = when {
        agotado -> NxTone.Danger
        bajo -> NxTone.Warning
        else -> NxTone.Success
    }
    val estado = when {
        agotado -> "Agotado"
        bajo -> "Bajo mínimo"
        else -> "Con existencia"
    }

    MoreTarjeta {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    AlmacenRules.titulo(nivel),
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    // SKU · bodega · pasillo en un solo renglón (antes eran tres cortos).
                    AlmacenRules.ubicacionTexto(nivel).replace("\n", " · "),
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.Muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    AlmacenRules.formato(AlmacenRules.cantidad(nivel)),
                    style = MaterialTheme.typography.headlineSmall,
                    color = tono.fg(),
                    maxLines = 1,
                )
                Text("en existencia", style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
        }

        MoreBarra(
            progreso = AlmacenRules.progreso(nivel),
            etiqueta = AlmacenRules.detalleTexto(nivel).replace("\n", " · "),
            tono = tono,
        )

        // Un solo indicador por existencia: «Bajo mínimo» ya lo dice la vista cuando todas lo están.
        if (agotado || avisaBajoMinimo) NxStatusChip(estado, tono)

        if (onBorrar != null) {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onBorrar) {
                Text("Borrar para siempre", color = NxColors.DangerText, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
