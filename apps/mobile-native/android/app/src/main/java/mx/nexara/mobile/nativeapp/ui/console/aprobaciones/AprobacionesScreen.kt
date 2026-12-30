package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.SupervisedUserCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import mx.nexara.mobile.nativeapp.ui.console.usuarios.HojaCargoPorDecidir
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.ui.console.activities.EnEsperaRevision
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoBusqueda
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEsqueletoInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLupa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxRelectura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTactil
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Aprobaciones (`/erp/approvals`) en el teléfono.
 *
 * Es el módulo que más gana al salir de la computadora: quien autoriza casi
 * nunca está sentado. Todo lo de aquí sale de esa escena —de pie, con una mano,
 * a media calle:
 *
 *  · **Qué es, de quién y cuánto, antes de los botones.** Cada tarjeta contesta
 *    las tres preguntas y enseña la cadena de firmas, para que aprobar no sea
 *    un acto de fe. La celda del importe dirá «—» mientras el API no lo mande
 *    (`my-pending` no lo trae); un «$0.00» ahí sería una mentira barata.
 *  · **Un solo botón primario** (regla 4): «Aprobar». «Rechazar» va en gris con
 *    borde y a la izquierda. Rechazar cancela la solicitud entera, y un botón
 *    rojo llamativo justo debajo del pulgar es una trampa, no una advertencia.
 *  · **Difícil por accidente, fácil a propósito**: aprobar es un toque;
 *    rechazar abre un diálogo y pide motivo. Los dos botones miden 52 dp: se
 *    aciertan sin mirar y sin hacer zoom.
 *  · **La fila sale cuando el servidor confirma**, nunca antes, y si el
 *    servidor dice que no, se enseña su mensaje y se recarga.
 *
 * Los cuatro estados —cargando, error, vacío y contenido— los decide
 * [nxEstadoPantalla] y por construcción no pueden coincidir.
 *
 * Las reglas de qué se enseña viven en [AprobacionesRules], que se prueba sin
 * Android.
 */
@Composable
fun AprobacionesScreen(
    onOpenActivity: (Long, String?) -> Unit = { _, _ -> },
    onOpenViaticos: () -> Unit = {},
    onOpenGastos: () -> Unit = {},
    /** Abre una cotización por revisar. `null` si el rol no tiene Cotizaciones: entonces «Revisar» no sale. */
    onOpenCotizacion: ((Long) -> Unit)? = null,
    /** Abre una incidencia por decidir con lo que pasó y la versión de la persona. */
    onOpenIncidencia: ((Long) -> Unit)? = null,
    vm: AprobacionesViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    var pidiendoLote by remember { mutableStateOf(false) }

    // Qué se está rechazando. El motivo se pide en un diálogo y no en la
    // tarjeta: un campo de texto entre los dos botones es justo lo que hace que
    // se toque el que no era.
    var rechazando by remember { mutableStateOf<AprobacionesRules.Pendiente?>(null) }
    // Cuál se está revisando: el detalle (con Aprobar y Rechazar) se abre en una hoja.
    var revisando by remember { mutableStateOf<AprobacionesRules.Pendiente?>(null) }
    // Capataz 13-12: aprobar desde la fila con una sola confirmación que dice cuánto y qué.
    var porAprobar by remember { mutableStateOf<AprobacionesRules.Pendiente?>(null) }
    // «Lo que me toca decidir»: a cuál se le pide el motivo del rechazo (la hoja sigue abierta hasta que el servidor confirma).
    var rechazandoDecision by remember { mutableStateOf<DecisionesRules.Elemento?>(null) }
    // El cargo por pérdida que se está leyendo: se decide en su hoja, con la evidencia y la conformidad firmada a la vista.
    var cargoAbierto by rememberSaveable { mutableStateOf<Long?>(null) }
    // «No cumplidas por reprogramar»: la hoja del motivo está abierta.
    var reprogramandoNoCumplidas by remember { mutableStateOf(false) }
    val enLinea by NetworkMonitor.isOnline.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    val alcance = rememberCoroutineScope()

    LaunchedEffect(Unit) { vm.arrancar() }
    val relectura = LocalNxRelectura.current
    LaunchedEffect(relectura) { if (relectura > 0) vm.releerCallado() }

    // El servidor confirmó una decisión: se cierra la hoja del motivo y se dice en un snackbar. El snackbar se lanza en un alcance
    // aparte: al limpiar el aviso esta clave cambia, y un `showSnackbar` colgado de este efecto se cancelaría al instante.
    LaunchedEffect(state.avisoElemento) {
        val mensaje = state.avisoElemento ?: return@LaunchedEffect
        rechazandoDecision = null
        vm.limpiarAvisoElemento()
        alcance.launch { snackbar.showSnackbar(mensaje) }
    }

    // Lo que hizo el lote de no cumplidas: se dice en un snackbar (mismo patrón que arriba).
    LaunchedEffect(state.avisoLote) {
        val mensaje = state.avisoLote ?: return@LaunchedEffect
        vm.descartarAvisoLote()
        alcance.launch { snackbar.showSnackbar(mensaje) }
    }

    // Buscar por folio, solicitante, tipo, proveedor o importe; se suma a la pastilla elegida. Al cerrar la lupa se vacía.
    var consulta by rememberSaveable { mutableStateOf("") }
    var buscando by rememberSaveable { mutableStateOf(false) }
    val buscandoAbierto = buscando || consulta.isNotEmpty()
    val contexto = LocalContext.current
    val yoId = remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession()?.id }

    val todas = state.filas
    val visibles = remember(todas, filtro, consulta) { AprobacionesRules.buscar(AprobacionesRules.aplicar(todas, filtro), consulta) }
    val conteos = remember(todas) { AprobacionesRules.conteos(todas) }

    // `hayDatos` es «hay filas», no «el servidor ya contestó»: una bandeja
    // limpia tiene que caer en VACIO y enseñar la buena noticia, no una barra
    // de filtros en ceros.
    val estado = nxEstadoPantalla(
        cargando = state.cargando,
        error = state.error,
        hayDatos = BandejaRules.hayAlgo(todas.size, state.evidencias, state.viaticos, state.gastos, DecisionesRules.total(state.decisiones)) ||
            state.noCumplidas.isNotEmpty() || state.errorDecisiones != null,
    )

    // Sin nada por aprobar no hay qué elegir: en tableta la pantalla usa todo el ancho.
    NxSoloLista(estado == NxEstadoPantalla.VACIO)

    // Tableta acostada: lo que se decide se abre a la derecha, con su comprobante. Al decidirlo pasa a la siguiente.
    val enPaneles = mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle.current != null
    val porDecidir = if (enPaneles && (todas.isEmpty() || filtro == AprobacionesRules.Filtro.TODAS)) state.decisiones.flatMap { it.elementos } else emptyList()
    var decisionElegida by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(porDecidir) {
        if (decisionElegida != null && porDecidir.none { it.llave == decisionElegida }) decisionElegida = porDecidir.firstOrNull()?.llave
    }
    if (estado == NxEstadoPantalla.CONTENIDO) {
        val firma = visibles.firstOrNull()
        val decision = porDecidir.firstOrNull()
        // Sin firmas ni decisiones, la primera evidencia: con una sola el panel decía «Elige qué revisar».
        val evidencia = BandejaRules.ordenPrevio(state.evidencias.teTocan).firstOrNull()
        mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(firma?.aprobacionId ?: decision?.idEnPanel ?: evidencia?.activityId) {
            if (firma != null) revisando = firma else if (decision != null) decisionElegida = decision.llave else evidencia?.let { onOpenActivity(it.activityId, "evidencias") }
        }
    }
    val abreDesdeAqui = setOfNotNull(
        DecisionesRules.Destino.COTIZACION.takeIf { onOpenCotizacion != null },
        DecisionesRules.Destino.INCIDENCIA.takeIf { onOpenIncidencia != null },
    )
    val revisarDecision: (DecisionesRules.Elemento) -> Unit = {
        when (it.clave) {
            DecisionesRules.Clave.INCIDENCIAS -> onOpenIncidencia?.invoke(it.id)
            DecisionesRules.Clave.CARGOS -> cargoAbierto = it.id
            else -> onOpenCotizacion?.invoke(it.id)
        }
    }

    // Cualquier «Reintentar» lo vuelve a leer todo: si falló una parte, casi siempre fallaron las demás.
    val releer = { vm.reintentar(); vm.cargarNoCumplidas() }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = releer) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            // 88 abajo: nada tapa la última fila (barra de pestañas, gestos).
            contentPadding = PaddingValues(
                start = NxMedidas.MargenLateral,
                end = NxMedidas.MargenLateral,
                top = NxMedidas.MargenLateral,
                bottom = 88.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            // Estas dos cintas conviven con el contenido: no son estados de
            // pantalla, son avisos sobre lo que ya se ve.
            state.avisoRefresco?.let { aviso ->
                item(key = "aviso-refresco") {
                    MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAvisoRefresco)
                }
            }
            state.avisoDecision?.let { texto ->
                item(key = "aviso-decision") {
                    CintaDeDecision(
                        texto = texto,
                        fallo = false,
                        onCerrar = vm::descartarAvisoDecision,
                    )
                }
            }

            when (estado) {
                NxEstadoPantalla.CARGANDO -> item(key = "esqueleto") {
                    NxEsqueletoInicio(filas = 4, bloqueAlto = null)
                }

                NxEstadoPantalla.ERROR -> item(key = "error") {
                    NxErrorBlock(state.error.orEmpty(), onRetry = releer)
                }

                // El vacío aquí es una buena noticia y se dice como tal: nadie
                // está detenido esperándote. Sin botón: recargar se hace tirando de la lista.
                NxEstadoPantalla.VACIO -> item(key = "vacio") {
                    NxEmptyState(
                        title = "Nada por aprobar",
                        subtitle = "Cuando alguien necesite tu aprobación, aparece aquí y te llega un aviso.",
                        icon = IconosModulo.Aprobaciones,
                    )
                }

                NxEstadoPantalla.CONTENIDO -> {
                    if (todas.isNotEmpty()) {
                        // Los chips que filtran, con su recuento, dentro de la lista y llegando al borde.
                        item(key = "filtros") {
                            NxFilterBar(sangrado = NxMedidas.MargenLateral) {
                                AprobacionesRules.Filtro.entries.forEach { opcion ->
                                    NxFilterPill(
                                        label = opcion.etiqueta,
                                        count = conteos[opcion],
                                        selected = opcion == filtro,
                                        onClick = { vm.alternarFiltro(opcion) },
                                    )
                                }
                            }
                        }

                        item(key = "cabecera") {
                            NxSectionTitle(
                                title = if (filtro == AprobacionesRules.Filtro.TODAS) "Esperan tu aprobación" else filtro.etiqueta,
                                subtitle = AprobacionesRules.resumenImporte(visibles),
                                trailing = {
                                    NxLupa(
                                        abierta = buscandoAbierto,
                                        conTexto = consulta.isNotEmpty(),
                                        onClick = { if (buscandoAbierto) { consulta = ""; buscando = false } else buscando = true },
                                    )
                                },
                            )
                        }
                        if (buscandoAbierto) {
                            item(key = "buscar") {
                                NxCampoBusqueda(
                                    consulta = consulta,
                                    onConsulta = { consulta = it },
                                    placeholder = "Buscar por solicitud, persona o folio",
                                )
                            }
                        }

                        if (visibles.isEmpty()) {
                            item(key = "sin-coincidencias") {
                                if (consulta.isNotBlank()) {
                                    NxEmptyState(
                                        title = BuscarRules.sinResultados(consulta),
                                        subtitle = "Prueba con otra palabra, o quita la búsqueda para ver todas.",
                                        actionLabel = "Quitar búsqueda",
                                        onAction = { consulta = ""; buscando = false },
                                        icon = IconosModulo.Aprobaciones,
                                    )
                                } else {
                                    NxEmptyState(
                                        title = when (filtro) {
                                            AprobacionesRules.Filtro.ATRASADAS -> "Ninguna atrasada"
                                            AprobacionesRules.Filtro.CIERRAN -> "Tu aprobación no es la última"
                                            AprobacionesRules.Filtro.TODAS -> "Nada en este filtro"
                                        },
                                        subtitle = when (filtro) {
                                            AprobacionesRules.Filtro.ATRASADAS ->
                                                "Ninguna lleva más de dos días sin resolver. Vas al día."
                                            AprobacionesRules.Filtro.CIERRAN ->
                                                "En todas, después de ti aprueba otra persona."
                                            AprobacionesRules.Filtro.TODAS ->
                                                "Prueba con otro filtro."
                                        },
                                        actionLabel = "Ver todas",
                                        onAction = { vm.alternarFiltro(AprobacionesRules.Filtro.TODAS) },
                                        icon = IconosModulo.Aprobaciones,
                                    )
                                }
                            }
                        } else {
                            // Una sola lista agrupada, la misma forma que «Esperan tu aprobación» del Inicio. La fila solo resume;
                            // Aprobar y Rechazar viven en el detalle.
                            item(key = "lista") {
                                NxGrupo {
                                    visibles.forEachIndexed { i, fila ->
                                        FilaDeAprobacion(
                                            fila = fila,
                                            separador = i < visibles.lastIndex,
                                            onRevisar = { decisionElegida = null; revisando = fila },
                                            bloqueada = state.decidiendo != null,
                                            onAprobar = { porAprobar = fila },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Con un filtro puesto solo se habla de aprobaciones; lo demás vuelve con «Todas».
                    if (todas.isEmpty() || filtro == AprobacionesRules.Filtro.TODAS) {
                        seccionDecisiones(
                            grupos = state.decisiones,
                            errorDeLectura = state.errorDecisiones,
                            decidiendo = state.decidiendoElemento,
                            hayDecisionEnCamino = state.decidiendoElemento != null || state.decidiendo != null || state.aprobandoLote,
                            enLinea = enLinea,
                            abre = abreDesdeAqui,
                            onReintentar = releer,
                            onAprobar = { vm.decidirElemento(it, aprobar = true) },
                            onRechazar = {
                                vm.descartarAvisoDecision()
                                rechazandoDecision = it
                            },
                            onRevisar = revisarDecision,
                            onAbrir = if (enPaneles) ({
                                revisando = null
                                decisionElegida = it.llave
                            }) else null,
                        )
                        seccionNoCumplidas(
                            items = state.noCumplidas,
                            error = state.errorNoCumplidas,
                            elegidas = state.elegidasNoCumplidas,
                            enviando = state.reprogramandoLote,
                            enLinea = enLinea,
                            onReintentar = releer,
                            onAlternar = vm::alternarNoCumplida,
                            onTodas = vm::alternarTodasNoCumplidas,
                            onReprogramar = {
                                vm.descartarErrorLote()
                                reprogramandoNoCumplidas = true
                            },
                        )
                        // Si algo no se pudo leer, no se promete que no hay nada.
                        val todoLeido = state.avisoRefresco == null && state.errorDecisiones == null && state.errorNoCumplidas == null
                        if (todoLeido && BandejaRules.nadaTuyo(todas.size, state.evidencias, state.viaticos, state.gastos, DecisionesRules.total(state.decisiones), state.noCumplidas.size)) {
                            item(key = "nada-tuyo") { NxGrupo { NxFila(principal = "Nada espera tu aprobación", negrita = false, separador = false) } }
                        }
                        BandejaRules.grupos(state.evidencias).forEach { grupo ->
                            item(key = if (grupo.teTocan.isEmpty()) "evidencias-de-otros" else "evidencias") {
                                SeccionEvidencias(
                                    evidencias = grupo,
                                    bloqueada = state.aprobandoLote || state.decidiendo != null,
                                    enviando = state.aprobandoLote,
                                    onLote = { pidiendoLote = true },
                                    onRevisar = { id -> onOpenActivity(id, "evidencias") },
                                )
                            }
                        }
                        if (state.viaticos > 0 || state.gastos > 0) {
                            item(key = "otras-pantallas") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    NxSectionTitle(title = "Viáticos y gastos", subtitle = "Se aprueban en su propia pantalla.")
                                    NxGrupo {
                                        if (state.viaticos > 0) {
                                            NxFila(
                                                principal = "Viáticos del equipo",
                                                secundario = BandejaRules.textoCuenta(state.viaticos, "espera tu aprobación", "esperan tu aprobación"),
                                                separador = state.gastos > 0,
                                                onClick = onOpenViaticos,
                                            )
                                        }
                                        if (state.gastos > 0) {
                                            NxFila(
                                                principal = "Gastos",
                                                secundario = BandejaRules.textoCuenta(state.gastos, "espera tu aprobación", "esperan tu aprobación"),
                                                separador = false,
                                                onClick = onOpenGastos,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp),
        )
    }

    if (reprogramandoNoCumplidas) {
        HojaReprogramarNoCumplidas(
            elegidas = state.elegidasNoCumplidas.size,
            enviando = state.reprogramandoLote,
            enLinea = enLinea,
            error = state.errorLote,
            onConfirmar = { motivo -> vm.reprogramarNoCumplidas(motivo) { reprogramandoNoCumplidas = false } },
            onCerrar = { reprogramandoNoCumplidas = false },
        )
    }

    // Lo que el servidor contestó a una decisión que no pasó. En una alerta y no arriba de la lista: la persona está leyendo más abajo.
    state.errorDecision?.takeIf { rechazandoDecision == null }?.let { texto ->
        AlertDialog(
            onDismissRequest = vm::descartarAvisoDecision,
            title = { Text("La decisión no se registró") },
            text = { Text(texto) },
            confirmButton = { TextButton(onClick = vm::descartarAvisoDecision) { Text("Entendido") } },
        )
    }

    // «Rechazar» de lo que me toca decidir: el motivo se pide en una hoja que sigue abierta hasta que el servidor confirma.
    rechazandoDecision?.let { elemento ->
        HojaDeRechazoDecision(
            elemento = elemento,
            enviando = state.decidiendoElemento == elemento.llave,
            enLinea = enLinea,
            error = state.errorDecision,
            onConfirmar = { motivo -> vm.decidirElemento(elemento, aprobar = false, motivo = motivo) },
            onCerrar = { rechazandoDecision = null },
        )
    }

    cargoAbierto?.let { id ->
        HojaCargoPorDecidir(
            id = id,
            onCerrar = { cargoAbierto = null },
            onHecho = { mensaje ->
                cargoAbierto = null
                vm.refrescar()
                alcance.launch { snackbar.showSnackbar(mensaje) }
            },
        )
    }

    porAprobar?.let { fila ->
        val importe = fila.importe.takeIf { it.isNotBlank() && it != "—" }
        AlertDialog(
            onDismissRequest = { porAprobar = null },
            title = { Text(if (importe != null) "¿Aprobar $importe?" else "¿Aprobar?") },
            text = { Text(fila.titulo) },
            confirmButton = {
                TextButton(onClick = {
                    porAprobar = null
                    vm.aprobar(fila.aprobacionId)
                }) { Text("Aprobar", color = NxTheme.colors.brandText) }
            },
            dismissButton = { TextButton(onClick = { porAprobar = null }) { Text("Cancelar") } },
        )
    }

    porDecidir.firstOrNull { it.llave == decisionElegida }?.takeIf { revisando == null }?.let { elemento ->
        DetalleDeDecision(
            elemento = elemento,
            botones = DecisionesRules.botones(elemento, abreDesdeAqui),
            enCamino = state.decidiendoElemento == elemento.llave,
            bloqueada = !DecisionesRules.puedeDecidir(enLinea, state.decidiendoElemento != null || state.decidiendo != null || state.aprobandoLote),
            onAprobar = { vm.decidirElemento(elemento, aprobar = true) },
            onRechazar = {
                vm.descartarAvisoDecision()
                rechazandoDecision = elemento
            },
            onRevisar = { revisarDecision(elemento) },
            onCerrar = { decisionElegida = null },
        )
    }

    revisando?.let { fila ->
        HojaDeAprobacion(
            fila = fila,
            yoId = yoId,
            bloqueada = state.decidiendo != null,
            onAprobar = {
                revisando = null
                vm.aprobar(fila.aprobacionId)
            },
            onRechazar = {
                revisando = null
                rechazando = fila
            },
            onCerrar = { revisando = null },
        )
    }

    if (pidiendoLote) {
        DialogoDeLote(
            cuantas = BandejaRules.loteDe(state.evidencias).size,
            soloBien = BandejaRules.conPrevia(state.evidencias),
            onCancelar = { pidiendoLote = false },
            onConfirmar = { estrellas, nota ->
                pidiendoLote = false
                vm.aprobarLote(estrellas, nota)
            },
        )
    }

    rechazando?.let { fila ->
        DialogoDeRechazo(
            fila = fila,
            onCancelar = { rechazando = null },
            onConfirmar = { motivo ->
                rechazando = null
                vm.rechazar(fila.aprobacionId, motivo)
            },
        )
    }
}

// ── Evidencias y lo que vive en otra pantalla ─

/** Las evidencias por revisar en su grupo: cuántas te tocan, las más viejas a la vista (cada una abre su actividad) y el lote al final. */
@Composable
private fun SeccionEvidencias(
    evidencias: BandejaRules.Evidencias,
    bloqueada: Boolean,
    enviando: Boolean,
    onLote: () -> Unit,
    onRevisar: (Long) -> Unit,
) {
    val ahora = remember { NxReloj.ahora() }
    val conPrevia = BandejaRules.conPrevia(evidencias)
    val aLaVista = (BandejaRules.ordenPrevio(evidencias.teTocan) + evidencias.deOtros).take(BandejaRules.FILAS_A_LA_VISTA)
    val faltan = evidencias.total - aLaVista.size
    val cuantas = BandejaRules.loteDe(evidencias).size
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(
            title = BandejaRules.titulo(evidencias),
            subtitle = if (evidencias.teTocan.isEmpty()) "Las aprueba su jefe. Si no está, puedes hacerlo tú." else listOfNotNull(
                listOfNotNull(BandejaRules.resumen(evidencias), BandejaRules.resumenPrevio(evidencias)).filter { it.isNotBlank() }.joinToString(" · "),
                // Solo cuando hay algo que decidir aquí: si las revisa otro jefe, «la decisión es tuya» no es cierto.
                BandejaRules.NOTA_IA_SUGIERE.takeIf { BandejaRules.resumenPrevio(evidencias) != null },
            ).filter { it.isNotBlank() }.joinToString("\n"),
        )
        NxGrupo {
            aLaVista.forEachIndexed { i, r ->
                NxFila(
                    // Sin el folio «AN-…»: para decidir importa qué es; el folio está en la actividad.
                    principal = r.titulo?.takeIf { it.isNotBlank() } ?: EnEsperaRevision.titulo(r),
                    secundario = listOfNotNull(BandejaRules.lineaPrevia(r), EnEsperaRevision.detalle(r, ahora))
                        .filter { it.isNotBlank() }
                        .joinToString("\n"),
                    separador = i < aLaVista.lastIndex || faltan > 0 || cuantas > 1,
                    maxLineasSecundario = 3,
                    onClick = { onRevisar(r.activityId) },
                )
            }
            if (faltan > 0) {
                Text(
                    "Y $faltan más. Las más viejas salen primero.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
                )
            }
            // Una sola se aprueba abriéndola, con su foto a la vista: el lote es de dos en adelante.
            if (cuantas > 1) {
                NxSecondaryButton(
                    text = BandejaRules.textoBotonLote(cuantas, soloBien = conPrevia),
                    onClick = onLote,
                    enabled = !bloqueada,
                    loading = enviando,
                    modifier = Modifier.fillMaxWidth().padding(12.dp).heightIn(min = ALTO_BOTON),
                )
            }
        }
    }
}

/** Las estrellas se eligen, como al revisar una sola; la nota se puede editar. Igual que en la web. */
@Composable
private fun DialogoDeLote(
    cuantas: Int,
    soloBien: Boolean = false,
    onCancelar: () -> Unit,
    onConfirmar: (Int, String) -> Unit,
) {
    var estrellas by remember { mutableStateOf(5) } // 5★ ya puestas (Adam, 19-12)
    var nota by remember { mutableStateOf(BandejaRules.NOTA_LOTE) }
    val valido = BandejaRules.calificacionValida(estrellas) && BandejaRules.notaValida(nota)

    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text(BandejaRules.textoBotonLote(cuantas, soloBien)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Cada persona recibe su aviso, con la misma calificación y la misma nota.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(0.dp)) {
                    (1..5).forEach { n ->
                        val activa = n <= estrellas
                        NxTactil(
                            onClick = { estrellas = n },
                            descripcion = "$n de 5 estrellas",
                        ) {
                            Icon(
                                if (activa) Icons.Filled.Star else Icons.Outlined.StarBorder,
                                contentDescription = null,
                                tint = if (activa) NxColors.BrandDark else NxColors.Muted,
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = nota,
                    onValueChange = { nota = it },
                    label = { Text("Nota") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onConfirmar(estrellas, nota.trim()) }, enabled = valido) {
                Text(
                    "Aprobar",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (valido) NxColors.BrandDark else NxColors.Muted,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onCancelar) { Text("Cancelar", color = NxColors.Fg2) }
        },
        containerColor = NxColors.Card,
    )
}

// ── Una pendiente ────────────────────────────────────────────────────────────

/**
 * Una solicitud esperando tu aprobación, igual que en iOS: a la izquierda QUÉ es, de qué se trata y de QUIÉN con el folio (y a quién
 * cubres, si es el caso); a la derecha CUÁNTO con su único chip de estado y la palomita, que aprueba con una confirmación. Toda la fila
 * abre el detalle, donde vive Rechazar porque pide motivo.
 */
@Composable
private fun FilaDeAprobacion(
    fila: AprobacionesRules.Pendiente,
    separador: Boolean,
    onRevisar: () -> Unit,
    bloqueada: Boolean = false,
    onAprobar: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .nxRenglonAbierto(fila.aprobacionId)
            .clickable(role = Role.Button, onClickLabel = "Revisar", onClick = onRevisar)
            .heightIn(min = 64.dp)
            .padding(start = NxMedidas.MargenLateral, end = if (onAprobar != null) 8.dp else NxMedidas.MargenLateral, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(fila.tipo, style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                fila.concepto?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                listOfNotNull(fila.solicitaYFolio.takeIf { it.isNotBlank() }, fila.cubresA).forEach {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (fila.traeImporte) {
                    NxDineroText(
                        fila.importe,
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 20.sp),
                        color = c.fg,
                        fontWeight = FontWeight.Bold,
                    )
                } else {
                    Text("Sin importe", style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
                val (texto, tono) = AprobacionesRules.chipEspera(fila.minutosEsperando, fila.atrasada)
                NxStatusChip(texto, tono)
            }
        }
        if (onAprobar != null) {
            IconButton(onClick = onAprobar, enabled = !bloqueada, modifier = Modifier.size(NxMedidas.Tactil)) {
                Box(
                    Modifier.size(36.dp).clip(CircleShape).background(if (bloqueada) c.border else c.brand),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.Check, contentDescription = "Aprobar ${fila.titulo}", tint = Color.White, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
    if (separador) {
        HorizontalDivider(Modifier.padding(start = NxMedidas.MargenLateral), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    }
}

/**
 * El detalle de una solicitud, en la hoja única: ficha completa, cadena de firmas y las dos decisiones.
 * «Aprobar» es la única primaria llena; «Rechazar» va debajo como texto de peligro y además pide motivo
 * en su propio diálogo.
 */
@Composable
private fun HojaDeAprobacion(
    fila: AprobacionesRules.Pendiente,
    yoId: Long?,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onCerrar: () -> Unit,
) {
    NxSheet(
        onDismiss = onCerrar,
        idEnPanel = fila.aprobacionId,
        titulo = fila.titulo,
        subtitulo = fila.flujo,
        etiquetaAccion = "Aprobar",
        onAccion = onAprobar,
        accionHabilitada = !bloqueada,
        etiquetaDestructiva = "Rechazar",
        onDestructiva = onRechazar,
        etiquetaCancelar = "Cerrar",
    ) {
        NxStatusChip(fila.esperaTexto, if (fila.atrasada) NxTone.Danger else NxTone.Neutral)
        fila.cubresA?.let { MarcaCubres(it) }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Dato(
                etiqueta = "Solicita",
                valor = fila.solicita,
                pie = fila.solicitaRol,
                modifier = Modifier.weight(1.3f),
            )
            if (fila.importe.isNotBlank() && fila.importe != "—") {
                Dato(
                    etiqueta = "Importe",
                    valor = fila.importe,
                    destacado = true,
                    modifier = Modifier.weight(1f),
                )
            }
            Dato(
                etiqueta = "Recibida",
                valor = fila.recibida,
                modifier = Modifier.weight(1f),
            )
        }
        VerLoQueSeFirma(fila.titulo, fila.entidad, fila.entidadId, alAbrir = onCerrar)
        Text(fila.paso, style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
        // ¿Falta algo para decidir? Se le escribe a quien la pidió sin salir a buscarlo: abre su chat con el folio ya escrito.
        NxPersonaAcciones(
            personaId = fila.solicitaId,
            yoId = yoId,
            nombre = fila.solicita,
            borrador = AprobacionesRules.borradorMasInformacion(fila),
            etiqueta = "Pedir más información",
            alAbrir = onCerrar,
        )
        if (fila.cadena.isNotEmpty()) {
            CadenaDeFirmas(fila.cadena)
        }
        if (fila.cierraElFlujo) {
            NxStatusChip("Tu aprobación es la última", NxTone.Warning)
        }
    }
}

/**
 * «Cubres a Luis · hasta el 14 dic»: la aprobación te llegó porque alguien delegó en ti sus aprobaciones («Cuando no esté», API v2). Un renglón de texto con
 * su ícono en el azul informativo (AA), nunca otro chip: el estado de la solicitud ya ocupa el chip de la tarjeta.
 */
@Composable
internal fun MarcaCubres(texto: String, modifier: Modifier = Modifier) {
    val c = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors
    Row(
        modifier = modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = texto },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        androidx.compose.material3.Icon(
            Icons.Outlined.SupervisedUserCircle,
            contentDescription = null,
            tint = c.infoText,
            modifier = Modifier.size(18.dp),
        )
        Text(texto, style = MaterialTheme.typography.labelLarge, color = c.infoText, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/** Celda etiqueta/valor de la ficha. Sin caja: la caja ya es la tarjeta. */
@Composable
private fun Dato(
    etiqueta: String,
    valor: String,
    modifier: Modifier = Modifier,
    pie: String? = null,
    destacado: Boolean = false,
) {
    Column(
        modifier = modifier.clearAndSetSemantics {
            // Se lee como una frase; leer «SOLICITA», «Ana López», «Compras»
            // por separado obliga a reconstruirlo de memoria.
            contentDescription = listOfNotNull("$etiqueta: $valor", pie).joinToString(", ")
        },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelSmall,
            color = NxColors.Muted,
            maxLines = 1,
        )
        Text(
            valor,
            style = MaterialTheme.typography.bodyMedium.copy(
                fontWeight = if (destacado) FontWeight.SemiBold else FontWeight.Normal,
            ),
            color = NxColors.Slate,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        pie?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Quién ya firmó, dónde estás tú y quién falta.
 *
 * «Paso 2 de 3» por sí solo no dice si el de arriba revisó de verdad. El punto
 * hueco marca los pasos que ni siquiera han empezado: el servidor crea las
 * aprobaciones de una en una, así que ahí todavía no hay nada que mirar.
 */
@Composable
private fun CadenaDeFirmas(pasos: List<AprobacionesRules.PasoCadena>) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        pasos.forEach { paso ->
            val color = when {
                paso.esElTuyo -> null // el tuyo se distingue por el texto, no por el color
                paso.estado == AprobacionesRules.EstadoPaso.APROBADO -> AprobacionesRules.VERDE
                paso.estado == AprobacionesRules.EstadoPaso.RECHAZADO -> AprobacionesRules.ROJO
                paso.estado == AprobacionesRules.EstadoPaso.PENDIENTE -> AprobacionesRules.AMBAR
                else -> AprobacionesRules.GRIS
            }
            val situacion = when {
                paso.esElTuyo -> "te toca a ti"
                paso.estado == AprobacionesRules.EstadoPaso.APROBADO ->
                    AprobacionesRules.quienDecidio(true, paso.decidioNombre, paso.enNombreDe)
                paso.estado == AprobacionesRules.EstadoPaso.RECHAZADO ->
                    AprobacionesRules.quienDecidio(false, paso.decidioNombre, paso.enNombreDe)
                paso.estado == AprobacionesRules.EstadoPaso.PENDIENTE -> "pendiente"
                else -> "aún no le toca"
            }
            if (paso.estado == AprobacionesRules.EstadoPaso.EN_ESPERA) {
                PasoEnEspera("${paso.numero}. ${paso.aprobador} · $situacion")
            } else {
                NxStatusDot(
                    text = "${paso.numero}. ${paso.aprobador} · $situacion",
                    color = color,
                    fontWeight = if (paso.esElTuyo) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 2,
                )
            }
        }
    }
}

/**
 * Un paso que todavía no empieza: mismo renglón, punto hueco.
 *
 * No se usa [NxStatusDot] porque su punto siempre va relleno, y rellenar el de
 * un paso que no ha ocurrido lo hace parecer un estado más del flujo.
 */
@Composable
private fun PasoEnEspera(texto: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier
                .size(8.dp)
                .clip(CircleShape)
                .border(1.dp, NxColors.BorderStrong, CircleShape),
        )
        Text(
            texto,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

// ── Cinta del resultado de la decisión ───────────────────────────────────────

/**
 * Qué pasó con lo último que se firmó.
 *
 * Cuando el servidor dice que no —«Esta aprobación ya fue decidida», «No eres
 * el aprobador de este paso»— su texto se enseña tal cual: es la única pista de
 * por qué no pasó nada al pulsar, y traducirlo a un «no se pudo» genérico
 * dejaría a alguien pulsando otra vez.
 */
@Composable
private fun CintaDeDecision(texto: String, fallo: Boolean, onCerrar: () -> Unit) {
    val fondo = if (fallo) NxColors.DangerSoft else NxColors.SuccessSoft
    val tinta = if (fallo) NxColors.DangerText else NxColors.SuccessText
    NxCard(
        color = fondo,
        borderColor = tinta.copy(alpha = 0.35f),
        contentPadding = PaddingValues(start = 16.dp, top = 4.dp, bottom = 4.dp, end = 4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.weight(1f).padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    if (fallo) "La aprobación no se registró" else "Listo",
                    style = MaterialTheme.typography.labelMedium,
                    color = tinta,
                )
                Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
            }
            TextButton(onClick = onCerrar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Cerrar", style = MaterialTheme.typography.labelMedium, color = NxColors.Fg2)
            }
        }
    }
}

// ── Diálogo de rechazo ───────────────────────────────────────────────────────

/**
 * Rechazar cancela la instancia entera y le manda una notificación al
 * solicitante con el motivo. Por eso van las dos cosas: confirmación aparte del
 * botón, y motivo obligatorio. Quien recibe un «no» tiene derecho a saber por
 * qué, y sin el motivo la notificación llega vacía y esa persona acaba
 * preguntando a alguien.
 *
 * El diálogo repite qué y de quién es: quien lo abre acaba de dejar de mirar la
 * tarjeta, y confirmar sobre un texto que solo dice «¿seguro?» no confirma nada.
 */
@Composable
private fun DialogoDeRechazo(
    fila: AprobacionesRules.Pendiente,
    onCancelar: () -> Unit,
    onConfirmar: (String) -> Unit,
) {
    var motivo by remember(fila.aprobacionId) { mutableStateOf("") }
    val valido = AprobacionesRules.motivoValido(motivo)

    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text("¿Rechazar ${fila.titulo}?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "La solicitud de ${fila.solicita} queda cancelada —no pasa al " +
                        "siguiente paso— y se le avisa con el motivo que escribas.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
                if (fila.importeCentavos != null) {
                    Text(
                        "Importe: ${fila.importe}",
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Slate,
                    )
                }
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = { Text("Motivo") },
                    placeholder = { Text("Ej. falta la factura del proveedor") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onConfirmar(motivo.trim()) }, enabled = valido) {
                Text(
                    "Rechazar",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (valido) NxColors.DangerText else NxColors.Muted,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onCancelar) { Text("Cancelar", color = NxColors.Fg2) }
        },
        containerColor = NxColors.Card,
    )
}

/**
 * Alto de los dos botones de decisión.
 *
 * 52 dp, no los 50 del botón estándar: aquí se pulsa caminando y equivocarse
 * cuesta cancelar la solicitud de otra persona.
 */
private val ALTO_BOTON = 52.dp
