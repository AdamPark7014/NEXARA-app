package mx.nexara.mobile.nativeapp.ui.console.pagos

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ReportProblem
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRelieve
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTonoDeColor
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Pagos a empleados (`/erp/finance/employee-payments`) en el teléfono.
 *
 * Adam (04-11-2026): «pagos empleados deberían poder realizar acciones en móvil». Solo dirección lo
 * abre: registra un pago en borrador, lo marca pagado con confirmación, y al tocar la fila lo corrige o lo anula. Cada pago es una fila densa
 * que contesta, en este orden, lo que se pregunta con el teléfono en la mano: **a quién**, **cuánto**,
 * **de qué periodo** y **si el dinero ya salió**. Nada es optimista: la fila cambia cuando el servidor
 * confirma, y si contesta error se enseña su mensaje.
 *
 * Los cuatro estados de la pantalla —cargando, error, vacío y contenido— los
 * decide [nxEstadoPantalla] y por construcción no pueden coincidir: la pantalla
 * que dibujaba el error, el esqueleto y el «no hay nada» uno debajo de otro
 * dejaba a la gente sin saber si esperar o reintentar.
 *
 * Quién puede ver los pagos de quién **lo decide el servidor** y no se toca
 * desde aquí: con `CONTABILIDAD_MANAGE` se ve toda la empresa, y sin él solo el
 * propio departamento (`canViewAll` en `employee-payments.service.ts`). Esta
 * pantalla no manda ningún filtro que ensanche eso.
 *
 * Los textos, los importes y los periodos viven en [PagosRules], que se prueba
 * sin Android.
 */
@Composable
fun PagosEmpleadosScreen(vm: PagosViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val accion by vm.accion.collectAsState()
    val personas by vm.personas.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var registrando by remember { mutableStateOf(false) }
    var confirmando by remember { mutableStateOf<PagoEmpleadoDto?>(null) }
    var corrigiendo by remember { mutableStateOf<PagoEmpleadoDto?>(null) }

    LaunchedEffect(Unit) { vm.arrancar() }

    // El aviso se lanza en el ámbito de la pantalla: `limpiarAccion` cambia la clave de este efecto,
    // y en el ámbito del efecto la cinta se apagaría a media frase.
    val alcance = rememberCoroutineScope()
    LaunchedEffect(accion.aviso) {
        val aviso = accion.aviso ?: return@LaunchedEffect
        vm.limpiarAccion()
        alcance.launch { snackbar.showSnackbar(aviso) }
    }

    val abrirAlta = {
        vm.limpiarAccion()
        vm.cargarPersonas()
        registrando = true
    }

    val todos = state.datos.orEmpty()
    val visibles = remember(todos, filtro, consulta) { PagosRules.aplicar(todos, filtro, consulta) }
    val conteos = remember(todos) { PagosRules.conteos(todos) }
    val metricas = remember(todos) { PagosRules.metricas(todos).filter { it.clave == PagosRules.METRICA_PAGADO || it.clave == PagosRules.METRICA_BORRADOR } }
    val avisoImportes = remember(todos) { PagosRules.avisoImportesTexto(todos) }

    // `hayDatos` es «hay filas que enseñar», no «ya contestó el servidor». Con
    // `state.hayDatos` (que solo mira si la lista llegó) una empresa sin un solo
    // pago caería en CONTENIDO y vería una barra de filtros en ceros y un «sin
    // coincidencias», en vez del vacío que explica de dónde sale el primer pago.
    val estado = nxEstadoPantalla(
        cargando = state.cargando,
        error = state.error,
        hayDatos = todos.isNotEmpty(),
    )

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            // Abajo cabe el botón principal sin tapar la última fila.
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = RellenoConFab + 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // La cinta de «esto es de hace un momento» convive con el contenido:
            // no es uno de los cuatro estados, es un aviso sobre lo que ya se ve.
            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            when (estado) {
                NxEstadoPantalla.CARGANDO -> item(key = "esqueleto") {
                    NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                }

                NxEstadoPantalla.ERROR -> item(key = "error") {
                    NxErrorBlock(state.error.orEmpty(), onRetry = vm::reintentar)
                }

                NxEstadoPantalla.VACIO -> item(key = "vacio") {
                    NxEmptyState(
                        title = "Sin pagos registrados",
                        subtitle = "Todavía no hay ningún pago al personal en esta empresa. " +
                            "Registra el primero: a quién, cuánto y de qué periodo.",
                        actionLabel = "Registrar pago",
                        onAction = abrirAlta,
                        icon = IconosModulo.Nomina,
                    )
                }

                NxEstadoPantalla.CONTENIDO -> {
                    // Ola 1 de UI/UX (punto 4): cifras en una línea y sin ceros, UNA fila de filtros con la lupa al final
                    // (el buscador se abre al tocarla; con pocos pagos buscar estorba más de lo que ayuda: sin lupa).
                    item(key = "encabezado") {
                        NxEncabezadoDeModulo(
                            cifras = metricas,
                            seleccion = PagosRules.metricaDeFiltro(filtro),
                            onCifra = { clave -> PagosRules.filtroDeMetrica(clave)?.let(vm::alternarFiltro) },
                            pastillas = PagosRules.Filtro.entries.map { opcion ->
                                NxPastilla(
                                    etiqueta = opcion.etiqueta,
                                    conteo = conteos[opcion],
                                    color = PagosRules.colorDeFiltro(opcion),
                                    seleccionada = opcion == filtro,
                                    onClick = { vm.alternarFiltro(opcion) },
                                )
                            },
                            consulta = consulta.takeIf { todos.size > UMBRAL_BUSQUEDA },
                            onConsulta = vm::buscar,
                            placeholderBusqueda = "Buscar por empleado, concepto o folio",
                        )
                    }

                    // Lo único que puede hacer que una cifra de arriba esté mal.
                    avisoImportes?.let { texto ->
                        item(key = "aviso-importes") { AvisoDeImportes(texto) }
                    }

                    if (visibles.isEmpty()) {
                        item(key = "sin-coincidencias") {
                            SinCoincidencias(consulta = consulta, filtro = filtro, vm = vm)
                        }
                    } else {
                        item(key = "cabecera") {
                            NxSectionTitle(title = PagosRules.tituloLista(filtro))
                        }
                        // Regla 2 y regla 9: UNA superficie con filas separadas por
                        // una línea de 1px, no una tarjeta por pago dentro de otra caja.
                        item(key = "lista") {
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .nxRelieve(NxShapes.Card)
                                    .clip(NxShapes.Card)
                                    .background(NxColors.Card),
                            ) {
                                visibles.forEachIndexed { i, pago ->
                                    if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                                    FilaDePago(
                                        pago,
                                        onMarcarPagado = { confirmando = pago },
                                        onCorregir = {
                                            vm.limpiarAccion()
                                            corrigiendo = pago
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item(key = "fin") { Spacer(Modifier.height(8.dp)) }
        }

        // Un solo botón principal. En el vacío ya lo trae el propio mensaje.
        if (estado == NxEstadoPantalla.CONTENIDO) {
            MoreFab(text = "Registrar pago", onClick = abrirAlta)
        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp),
        )
    }

    confirmando?.let { pago ->
        DialogoMarcarPagado(
            pago = pago,
            enviando = accion.enviando,
            error = accion.error,
            onCerrar = {
                confirmando = null
                vm.limpiarAccion()
            },
            onConfirmar = { vm.marcarPagado(pago) { confirmando = null } },
        )
    }

    corrigiendo?.let { pago ->
        HojaCorregirPago(
            pago = pago,
            enviando = accion.enviando,
            error = accion.error,
            onGuardar = { cambios, comprobante -> vm.corregir(pago, cambios, comprobante) { corrigiendo = null } },
            onAnular = { vm.anular(pago) { corrigiendo = null } },
            onCerrar = {
                corrigiendo = null
                vm.limpiarAccion()
            },
        )
    }

    if (registrando) {
        HojaRegistrarPago(
            personas = personas,
            enviando = accion.enviando,
            error = accion.error,
            onRegistrar = { persona, importe, concepto, desde, hasta, nota, comprobante ->
                vm.registrar(persona, importe, concepto, desde, hasta, nota, comprobante) { registrando = false }
            },
            onCerrar = {
                registrando = false
                vm.limpiarAccion()
            },
        )
    }
}

/**
 * Un pago, en una fila.
 *
 * A la izquierda quién y de qué; a la derecha **el importe, alineado a la
 * derecha** (regla 2: así se comparan de un vistazo) y debajo el estado como
 * punto y palabra (regla 3). Toda la fila se lee de una vez con lector de
 * pantalla: leída pieza a pieza sonaría a lista de palabras sueltas.
 */
@Composable
private fun FilaDePago(pago: PagoEmpleadoDto, onMarcarPagado: () -> Unit, onCorregir: () -> Unit) {
    val empleado = PagosRules.empleadoTexto(pago)
    val concepto = PagosRules.conceptoTexto(pago)
    val contexto = PagosRules.contextoTexto(pago)
    val monto = PagosRules.montoTexto(pago)
    val estado = PagosRules.estadoDe(pago)
    val pagadoEl = PagosRules.pagadoElTexto(pago)

    val descripcion = buildString {
        append("$empleado. ")
        append("$concepto. ")
        // «—» se lee fatal en voz alta: se dice con palabras qué pasa.
        append(if (monto == PagosRules.SIN_DATO) "Importe no disponible. " else "$monto. ")
        append("${estado.etiqueta}. ")
        contexto?.let { append("$it. ") }
        pagadoEl?.let { append("$it. ") }
    }

    val seCorrige = CorregirPagoRules.puedeAbrir(pago)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = seCorrige, onClick = onCorregir)
            .heightIn(min = NxUi.TouchH)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .clearAndSetSemantics {
                contentDescription = descripcion
                if (seCorrige) {
                    role = Role.Button
                    onClick(label = "Corregir o anular") {
                        onCorregir()
                        true
                    }
                }
            },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                empleado,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                concepto,
                style = MaterialTheme.typography.bodySmall,
                color = NxUi.Fg2,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            contexto?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            pagadoEl?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            NxDineroText(
                monto,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                // Un importe ilegible no grita en rojo, pero tampoco se disfraza
                // de cifra: va en gris y dice «—».
                color = if (monto == PagosRules.SIN_DATO) NxColors.Muted else NxColors.Slate,
                textAlign = TextAlign.End,
            )
            NxStatusChip(estado.etiqueta, nxTonoDeColor(PagosRules.colorDe(estado)))
        }
        if (seCorrige) {
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = NxColors.Muted,
                modifier = Modifier.align(Alignment.CenterVertically).size(18.dp),
            )
        }
    }

    // Va aparte de la fila: su lector de pantalla se lee de una vez y dejaría al botón sin voz.
    if (PagosRules.puedeMarcarPagado(pago)) {
        MoreBotonContorno(
            onClick = onMarcarPagado,
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, end = 12.dp, bottom = 10.dp)
                .heightIn(min = NxUi.TouchH),
        ) {
            Text("Marcar pagado", color = NxColors.BrandDark, fontWeight = FontWeight.SemiBold)
        }
    }
}

/**
 * El aviso de que alguna cifra de arriba se quedó corta.
 *
 * Va arriba, con color y con palabras: es lo único de esta pantalla que puede
 * hacer que un total esté mal, y esconderlo sería justo lo contrario de lo que
 * pide una pantalla de nómina.
 */
@Composable
private fun AvisoDeImportes(texto: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(NxShapes.Field)
            .background(NxColors.WarningSoft)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(
            Icons.Outlined.ReportProblem,
            contentDescription = null,
            tint = NxColors.WarningText,
            modifier = Modifier.size(18.dp),
        )
        Text(
            texto,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Slate,
            modifier = Modifier.weight(1f),
        )
    }
}

/**
 * El vacío de «hay pagos, pero ninguno aquí», que no es el mismo que el de «no
 * hay pagos» —ése lo resuelve [NxEstadoPantalla.VACIO] antes de llegar aquí—.
 * Decir «sin pagos registrados» con treinta detrás de un filtro sería mentir,
 * así que lo útil aquí es el botón que deshace el filtro o la búsqueda.
 */
@Composable
private fun SinCoincidencias(
    consulta: String,
    filtro: PagosRules.Filtro,
    vm: PagosViewModel,
) {
    if (consulta.isNotBlank()) {
        NxEmptyState(
            title = "Sin coincidencias",
            subtitle = "Ningún pago coincide con «$consulta».",
            actionLabel = "Limpiar búsqueda",
            onAction = { vm.buscar("") },
            icon = IconosModulo.Nomina,
        )
    } else {
        NxEmptyState(
            title = "Nada en «${filtro.etiqueta.lowercase()}»",
            subtitle = when (filtro) {
                PagosRules.Filtro.PAGADOS -> "Todavía no se ha liquidado ningún pago."
                PagosRules.Filtro.BORRADORES -> "No queda ningún pago esperando aprobación."
                PagosRules.Filtro.ANULADOS -> "No se ha anulado ningún pago. Buena señal."
                PagosRules.Filtro.TODOS -> "No hay pagos en este filtro."
            },
            actionLabel = "Ver todos",
            onAction = { vm.cambiarFiltro(PagosRules.Filtro.TODOS) },
            icon = IconosModulo.Nomina,
        )
    }
}

/** A partir de cuántos pagos aparece el buscador. Con menos, estorba. */
private const val UMBRAL_BUSQUEDA = 6
