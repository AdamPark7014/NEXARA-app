package mx.nexara.mobile.nativeapp.ui.console.gastos

import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Add
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.console.util.NxCancelarSolicitudHoja
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaRegresarDecision
import mx.nexara.mobile.nativeapp.ui.console.viaticos.RegresarDecisionRules
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionCabecera
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRowDivider
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTonoDeColor
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Los importes se pintan con cifras de ancho fijo.
 *
 * Es la regla 2 del contrato de diseño (`tabular-nums`): con la letra
 * proporcional, `$1,111.00` ocupa bastante menos que `$8,888.00` y una columna
 * de montos deja de poder compararse de un vistazo, que es justo para lo que
 * existe esa columna.
 */
internal val CIFRAS_TABULARES = TextStyle(fontFeatureSettings = "tnum")

/** Ancho mínimo de la columna del monto: que la cifra no baile de fila en fila. */
private val ANCHO_MONTO = 96.dp

/**
 * Gastos administrativos (`/erp/finance/expenses`) en el teléfono.
 *
 * La web tiene una tabla de seis columnas, dos pestañas y un reporte por rango
 * de fechas. Aquí se hace lo que se hace con el teléfono en la mano:
 * **registrar el gasto con la foto del ticket** donde se pagó, y **autorizarlo
 * o marcarlo pagado** desde donde estés. Lo propio sin revisar también se
 * corrige o se cancela desde la ficha (tanda 2 de «funciones que faltan»);
 * el reporte por fechas sale de la barra y se lee en el visor de la app.
 *
 * Sigue el contrato de `.ai/DISENO-FINANZAS.md`: una tira de cifras en vez de
 * tarjetas con resplandor (1 y 7), filas densas con el monto a la derecha (2),
 * el estado como punto y palabra (3), un único botón primario (4), una sola
 * barra de filtros (8) y ninguna caja dentro de otra caja (9).
 *
 * Los filtros, la búsqueda, las cifras y los textos viven en [GastosRules], que
 * se prueba sin Android.
 */
@Composable
fun GastosScreen(vm: GastosViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val accion by vm.accion.collectAsState()
    val snackbar = rememberNxSnackbarHostState()

    LaunchedEffect(Unit) { vm.arrancar() }

    // Qué hoja está abierta. Se guarda el id y no la fila: al releer del
    // servidor, la hoja tiene que enseñar el gasto nuevo, no la copia vieja.
    var abiertoId by rememberSaveable { mutableStateOf<Long?>(null) }
    var altaAbierta by rememberSaveable { mutableStateOf(false) }
    var reporteAbierto by rememberSaveable { mutableStateOf(false) }
    var porAprobar by remember { mutableStateOf<GastoDto?>(null) }
    // Lo mío sin revisar: la hoja de «Editar» y la confirmación de «Cancelar solicitud» (sobre la ficha del gasto).
    var editando by rememberSaveable { mutableStateOf(false) }
    var cancelando by rememberSaveable { mutableStateOf(false) }
    var regresando by rememberSaveable { mutableStateOf(false) }
    val errorPropio by vm.errorPropio.collectAsState()

    val todos = state.datos.orEmpty()
    val visibles = remember(todos, filtro, consulta) { GastosRules.aplicar(todos, filtro, consulta) }
    // Los que faltan de comprobar ya los cuenta su chip: arriba solo va dinero.
    val cifras = remember(todos) { GastosRules.cifras(todos).filter { it.clave != GastosRules.Filtro.SIN_COMPROBANTE.clave } }
    val conteos = remember(todos) { GastosRules.conteos(todos) }
    val abierto = remember(todos, abiertoId) { todos.firstOrNull { it.id == abiertoId } }

    // Los cuatro estados son excluyentes: nunca se pinta el esqueleto encima de
    // un vacío, ni un «no hay gastos» cuando lo que pasó es que falló la red.
    //
    // «Hay datos» es que haya **filas**, no que la respuesta llegara: una
    // empresa que todavía no captura gastos devuelve un arreglo vacío, y darlo
    // por contenido la dejaba leyendo «nada en todos» con un botón para quitar
    // un filtro que no había puesto, en vez del texto que dice cómo empezar.
    val estadoPantalla = nxEstadoPantalla(
        cargando = state.cargando,
        error = state.error,
        hayDatos = todos.isNotEmpty(),
    )

    // El resultado de una acción se cuenta una sola vez. Si salió bien, además
    // cierra la hoja que lo pidió: dejarla abierta encima de una lista que ya
    // cambió invita a tocar el botón otra vez.
    //
    // El aviso se lanza en el ámbito de la pantalla y no en el del efecto a
    // propósito: `limpiarAccion` cambia justo las claves de este efecto, así
    // que Compose lo cancela al recomponer y la cinta se apagaría a media
    // frase. En el ámbito de la pantalla vive hasta que se lee o se sustituye.
    val alcance = rememberCoroutineScope()
    LaunchedEffect(accion.aviso, accion.error) {
        val mensaje = accion.aviso ?: accion.error ?: return@LaunchedEffect
        if (accion.aviso != null) {
            abiertoId = null
            altaAbierta = false
            editando = false
            cancelando = false
            regresando = false
        }
        vm.limpiarAccion()
        alcance.launch { snackbar.showSnackbar(mensaje) }
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        Column(Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                // Sin separación automática: las filas de la tabla van pegadas
                // unas a otras y la separación entre bloques se pone a mano.
                // Abajo cabe el botón «Registrar gasto» sin tapar la última fila.
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = RellenoConFab + 8.dp),
                verticalArrangement = Arrangement.spacedBy(0.dp),
            ) {
                state.avisoRefresco?.let { aviso ->
                    item(key = "aviso") {
                        MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso)
                        Espacio(12)
                    }
                }

                when (estadoPantalla) {
                    NxEstadoPantalla.CARGANDO -> item(key = "esqueleto") {
                        NxSkeletonList(itemCount = 5, itemHeight = 68.dp)
                    }

                    NxEstadoPantalla.ERROR -> item(key = "error") {
                        NxErrorBlock(state.error.orEmpty(), onRetry = vm::reintentar)
                    }

                    NxEstadoPantalla.VACIO -> item(key = "vacio") {
                        NxEmptyState(
                            title = "Todavía no hay gastos",
                            subtitle = GastosRules.vacio(vm.esDireccion),
                            actionLabel = "Registrar un gasto".takeIf { GastosRules.puedeRegistrar(vm.esDireccion) },
                            onAction = { altaAbierta = true }.takeIf { GastosRules.puedeRegistrar(vm.esDireccion) },
                            icon = IconosModulo.Gastos,
                        )
                    }

                    NxEstadoPantalla.CONTENIDO -> {
                        // Ola 1 de UI/UX (punto 4): cifras en una línea y sin ceros, UNA fila de filtros con la lupa al final
                        // (el buscador se abre al tocarla; con pocos gastos buscar es más trabajo que mirar, no hay lupa).
                        item(key = "encabezado") {
                            NxEncabezadoDeModulo(
                                cifras = cifras,
                                onCifra = { clave -> GastosRules.Filtro.porClave(clave)?.let(vm::alternarFiltro) },
                                pastillas = GastosRules.Filtro.entries.map { opcion ->
                                    NxPastilla(etiqueta = opcion.etiqueta, conteo = conteos[opcion], seleccionada = opcion == filtro, onClick = { vm.alternarFiltro(opcion) })
                                },
                                consulta = consulta.takeIf { todos.size > UMBRAL_BUSQUEDA },
                                onConsulta = vm::buscar,
                                placeholderBusqueda = "Buscar por concepto, persona o categoría",
                            )
                            Espacio(8)
                        }

                        if (visibles.isEmpty()) {
                            item(key = "sin-coincidencias") {
                                VacioDeFiltro(consulta = consulta, filtro = filtro, vm = vm)
                            }
                        } else {
                            // Con un filtro elegido el título repetía la pastilla de arriba.
                            if (filtro == GastosRules.Filtro.TODOS) item(key = "cabecera") {
                                NxSectionTitle(title = "Todos los gastos")
                                Espacio(4)
                            }
                            itemsIndexed(
                                visibles,
                                key = { _, gasto -> gasto.id ?: gasto.hashCode().toLong() },
                            ) { indice, gasto ->
                                if (indice == 0) mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(gasto.id) { abiertoId = it }
                                FilaDeGasto(
                                    gasto = gasto,
                                    primera = indice == 0,
                                    ultima = indice == visibles.lastIndex,
                                    accion = GastosRules.accionVisible(gasto, vm.puedeDecidir, vm.motivoNoAutorizar(gasto)),
                                    onAbrir = { abiertoId = gasto.id },
                                    // Capataz 13-12: «Aprobar» aprueba aquí mismo tras una confirmación con el importe.
                                    onAprobar = { porAprobar = gasto },
                                    conChip = filtro == GastosRules.Filtro.TODOS,
                                )
                            }
                        }
                    }
                }
            }
        }

        // «Registrar gasto»: el «+» de la barra, como en iPhone.
        val registra = GastosRules.puedeRegistrar(vm.esDireccion)
        if (LocalNxCabeceraAcciones.current != null) {
            NxCabeceraAcciones {
                NxAccionCabecera(Icons.Outlined.Description, "Reporte por fechas", onClick = { reporteAbierto = true }, tinte = NxTheme.colors.brandText)
                if (registra) NxAccionCabecera(Icons.Outlined.Add, "Registrar gasto", onClick = { altaAbierta = true }, tinte = NxTheme.colors.brandText)
            }
        } else if (registra) {
            MoreFab(text = "Registrar gasto", onClick = { altaAbierta = true })
        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp),
        )
    }

    abierto?.let { gasto ->
        HojaDeGasto(
            gasto = gasto,
            puedeDecidir = vm.puedeDecidir,
            veHistorial = vm.veHistorial,
            motivoNoAutorizar = vm.motivoNoAutorizar(gasto),
            enviando = accion.enviando,
            onAutorizar = { vm.autorizar(it) },
            onRechazar = { id, motivo -> vm.rechazar(id, motivo) },
            onMarcarPagado = { id, pago, comprobante -> vm.marcarPagado(id, pago, comprobante) },
            onCerrar = { abiertoId = null },
            puedeCancelarOEditar = vm.puedeCancelarOEditar(gasto),
            onEditar = {
                vm.limpiarErrorPropio()
                editando = true
            },
            onCancelarSolicitud = {
                vm.limpiarErrorPropio()
                cancelando = true
            },
            onRegresar = {
                vm.limpiarErrorPropio()
                regresando = true
            },
            onBorrar = { vm.borrar(it) },
            errorPropio = errorPropio.takeIf { !editando && !cancelando && !regresando },
        )

        if (editando) {
            HojaEditarGasto(
                gasto = gasto,
                enviando = accion.enviando,
                error = errorPropio,
                onCerrar = {
                    editando = false
                    vm.limpiarErrorPropio()
                },
                onGuardar = { cambios, foto -> gasto.id?.let { vm.editar(it, cambios, foto) } },
            )
        }

        if (regresando) {
            val reabrir = RegresarDecisionRules.esReabrirPago(gasto.puedeRegresar)
            HojaRegresarDecision(
                reabrirPago = reabrir,
                enviando = accion.enviando,
                error = errorPropio,
                sujeto = "El gasto",
                onCerrar = {
                    regresando = false
                    vm.limpiarErrorPropio()
                },
                onConfirmar = { motivo -> gasto.id?.let { vm.regresar(it, motivo, reabrir) } },
            )
        }

        if (cancelando) {
            NxCancelarSolicitudHoja(
                tipo = SolicitudPropiaRules.Tipo.GASTO,
                resumen = GastosRules.conceptoTexto(gasto) + " · " + GastosRules.montoTexto(gasto),
                enviando = accion.enviando,
                error = errorPropio,
                onConfirmar = { motivo -> gasto.id?.let { vm.cancelar(it, motivo) } },
                onCerrar = {
                    cancelando = false
                    vm.limpiarErrorPropio()
                },
            )
        }
    }

    val reporte by vm.reporte.collectAsState()
    val pdf = reporte.archivo
    if (pdf != null) {
        DocumentoDialog(archivo = pdf, titulo = "Reporte de gastos", mime = "application/pdf", onClose = { reporteAbierto = false; vm.limpiarReporte() })
    } else if (reporteAbierto) {
        HojaReporteGastos(reporte, onVer = vm::pedirReporte, onCerrar = { reporteAbierto = false; vm.limpiarReporte() })
    }

    porAprobar?.let { gasto ->
        AlertDialog(
            onDismissRequest = { porAprobar = null },
            title = { Text("¿Aprobar ${GastosRules.montoTexto(gasto)}?") },
            text = {
                Text(GastosRules.conceptoTexto(gasto) + if (GastosRules.sinComprobante(gasto)) " · sin comprobante" else "")
            },
            confirmButton = {
                TextButton(enabled = !accion.enviando, onClick = {
                    porAprobar = null
                    gasto.id?.let { vm.autorizar(it) }
                }) { Text("Aprobar", color = NxColors.BrandDark) }
            },
            // Tocar fuera cancela; aquí, lo que hace falta para decidir: verlo antes.
            dismissButton = {
                TextButton(onClick = { porAprobar = null; abiertoId = gasto.id }) { Text(if (GastosRules.sinComprobante(gasto)) "Ver el gasto" else "Ver el comprobante") }
            },
        )
    }

    if (altaAbierta) {
        HojaDeAltaDeGasto(
            enviando = accion.enviando,
            onRegistrar = { concepto, importe, categoria, recurrente, fecha, ticket ->
                vm.registrar(concepto, importe, categoria, recurrente, fecha, ticket)
            },
            onCerrar = { altaAbierta = false },
        )
    }
}

/** A partir de cuántos gastos vale la pena ofrecer el buscador. */
private const val UMBRAL_BUSQUEDA = 6

/** Separación entre bloques; la lista no la pone sola porque las filas van pegadas. */
@Composable
private fun Espacio(alto: Int) {
    Spacer(Modifier.height(alto.dp))
}

/**
 * El vacío de un filtro, que no es el mismo que el de una empresa sin gastos.
 *
 * Decir «no hay gastos» con treinta detrás de un filtro sería mentir, así que
 * aquí se nombra el filtro y se ofrece deshacerlo, que es lo único útil.
 */
@Composable
private fun VacioDeFiltro(
    consulta: String,
    filtro: GastosRules.Filtro,
    vm: GastosViewModel,
) {
    if (consulta.isNotBlank()) {
        NxEmptyState(
            title = "Sin coincidencias",
            subtitle = "Ningún gasto coincide con «$consulta».",
            actionLabel = "Limpiar búsqueda",
            onAction = { vm.buscar("") },
            icon = IconosModulo.Gastos,
        )
        return
    }
    NxEmptyState(
        title = "Nada en «${filtro.etiqueta.lowercase()}»",
        subtitle = when (filtro) {
            GastosRules.Filtro.POR_AUTORIZAR -> "No hay gastos esperando visto bueno. Al día."
            GastosRules.Filtro.POR_PAGAR -> "No queda ningún gasto aprobado sin pagar."
            GastosRules.Filtro.SIN_COMPROBANTE ->
                "Todos los gastos tienen su comprobante. Nada bloquea el cierre."
            GastosRules.Filtro.PAGADOS -> "Todavía no se ha liquidado ningún gasto."
            GastosRules.Filtro.RECHAZADOS -> "No se ha rechazado ninguno. Buena señal."
            GastosRules.Filtro.TODOS -> "No hay gastos en este filtro."
        },
        actionLabel = "Ver todos",
        onAction = { vm.cambiarFiltro(GastosRules.Filtro.TODOS) },
        icon = IconosModulo.Gastos,
    )
}

/**
 * Una fila de la tabla densa.
 *
 * Las filas comparten una sola superficie blanca con las esquinas redondeadas
 * arriba y abajo del bloque, y se separan con una línea de 1 px: es una tabla,
 * no una pila de tarjetas con sombra (reglas 2 y 9). Cada fila se emite como su
 * propio elemento de la lista para que Compose solo componga las que se ven; un
 * año de gastos son cientos de renglones.
 *
 * El orden de lectura es el del contrato: concepto y su contexto a la
 * izquierda, **monto a la derecha y en cifras de ancho fijo**, y debajo la
 * fecha y el estado. La única alarma —que falte el comprobante— va bajo el
 * concepto y en rojo, porque es lo que impide cerrar el mes.
 */
@Composable
internal fun FilaDeGasto(
    gasto: GastoDto,
    primera: Boolean,
    ultima: Boolean,
    accion: String?,
    onAbrir: () -> Unit,
    onAprobar: () -> Unit = onAbrir,
    conChip: Boolean = true,
) {
    val estado = GastosRules.estadoDe(gasto)
    val concepto = GastosRules.conceptoTexto(gasto)
    val monto = GastosRules.montoTexto(gasto)
    val fecha = GastosRules.fechaTexto(gasto)
    val faltaTicket = GastosRules.sinComprobante(gasto)
    val forma = RoundedCornerShape(
        topStart = if (primera) NxUi.RadiusLg else 0.dp,
        topEnd = if (primera) NxUi.RadiusLg else 0.dp,
        bottomStart = if (ultima) NxUi.RadiusLg else 0.dp,
        bottomEnd = if (ultima) NxUi.RadiusLg else 0.dp,
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(forma)
            .background(NxColors.Card)
            .nxRenglonAbierto(gasto.id)
            // La fila entera se lee de una vez con lector de pantalla; los
            // trozos sueltos sonarían a lista de palabras inconexas.
            .semantics(mergeDescendants = true) {
                contentDescription = buildString {
                    append("$concepto, $monto, ${GastosRules.etiquetaEstado(gasto)}, $fecha")
                    if (faltaTicket) append(", sin comprobante")
                }
            }
            .clickable(onClick = onAbrir),
    ) {
        // La línea va arriba de cada fila menos la primera: así nunca se dibuja
        // dos veces entre dos filas ni queda una suelta al final del bloque.
        if (!primera) NxRowDivider(Modifier.padding(start = 12.dp))

        // La misma fila que iPhone (24-12): concepto, contexto y la alarma; el monto con su fecha; y al final la palomita o la flecha.
        Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil)
                .padding(start = NxMedidas.MargenLateral, end = if (accion == "Aprobar") 12.dp else NxMedidas.MargenLateral, top = 12.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    concepto,
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = if (faltaTicket) 1 else 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    GastosRules.contextoTexto(gasto),
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (faltaTicket) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = NxTheme.colors.dangerText, modifier = Modifier.size(14.dp))
                        Text("Sin comprobante", style = MaterialTheme.typography.labelMedium, color = NxTheme.colors.dangerText)
                    }
                } else if (accion == "Aprobar") {
                    // Lo mismo que Aprobaciones dice del mismo gasto: se puede ver la foto antes de firmar.
                    Text("Ver comprobante o rechazar", style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.brandText)
                } else if (GastosRules.puedeAutorizar(gasto)) {
                    Text("Lo aprueba Dirección", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }

            Column(
                modifier = Modifier.widthIn(min = ANCHO_MONTO),
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                // Los centavos más chicos (Ola 2, punto 7).
                NxDineroText(
                    monto,
                    style = CIFRAS_TABULARES.copy(fontSize = 15.sp),
                    fontWeight = FontWeight.Bold,
                    color = NxColors.Slate,
                    textAlign = TextAlign.End,
                )
                Text(fecha, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted, textAlign = TextAlign.End, maxLines = 1)
                // Con un solo estado a la vista el chip repite lo que ya dice el filtro elegido.
                if (conChip) {
                    Box(Modifier.clearAndSetSemantics { }) {
                        NxStatusChip(GastosRules.etiquetaEstado(gasto), nxTonoDeColor(GastosRules.colorEstado(estado)))
                    }
                }
            }

            if (accion == "Aprobar") {
                // La misma pastilla suave que Aprobaciones y Viáticos; antes era una palomita que solo se veía aquí.
                NxBotonDeFila("Aprobar", onClick = onAprobar, modifier = Modifier.semantics { contentDescription = "Aprobar $concepto" })
            } else {
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
            }
        }
    }
}
