package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import android.app.Application
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.data.realtime.refreshOnModels
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesUx
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.FilaDeDecision
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.HojaDeRechazoDecision
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.dibujoDeDecision
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Te toca decidir» en el Inicio (21-12-2026: «cada cosa que se tenga que aprobar salga… en el inicio de que aprobar y así, que
 * no te tengas que ir hasta el módulo directo»): viáticos, gastos, multas, permisos, bajas, vehículos, herramienta… con sus dos
 * botones ahí mismo. Es la misma lista y las mismas rutas que «Lo que me toca decidir» de Aprobaciones (`GET me/decisiones`), que
 * vuelven a revisar permisos y montos. Espejo de `TeTocaDecidir.tsx` de la web.
 */
data class TeTocaDecidirUiState(
    val grupos: List<DecisionesRules.Grupo> = emptyList(),
    /** La `llave` de la decisión en camino: apaga los botones de todas (doble toque). */
    val decidiendo: String? = null,
    /** Lo que se acaba de decidir; se queda en su lugar hasta la siguiente decisión. */
    val aviso: String? = null,
    val error: String? = null,
    /** Ya contestó el servidor al menos una vez. */
    val leido: Boolean = false,
    /** La primera lectura falló y no hay nada que enseñar: el hueco parecía «nada que decidir». */
    val sinLeer: Boolean = false,
)

class TeTocaDecidirViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = AprobacionesRepository(app.applicationContext)
    private val _state = MutableStateFlow(TeTocaDecidirUiState())
    val state: StateFlow<TeTocaDecidirUiState> = _state

    init {
        // Se entera solo: cuando el project manager firma un viático, al dueño le aparece sin recargar.
        refreshOnModels(models = MODELOS, throttleMs = 1_500L, refresh = ::cargar)
    }

    /** Al volver a la app o tirar para refrescar: el aviso de lo ya decidido se quita y se relee. */
    fun refrescar() {
        if (_state.value.decidiendo == null) _state.update { it.copy(aviso = null, error = null) }
        cargar()
    }

    /** Un fallo de lectura no borra lo que ya se ve ni estorba en Inicio: Aprobaciones lo enseña con su Reintentar. */
    fun cargar() {
        viewModelScope.launch {
            try {
                val grupos = DecisionesRules.grupos(repo.decisiones())
                _state.update { it.copy(grupos = grupos, leido = true, sinLeer = false) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Se queda lo anterior; si nunca se leyó, se dice.
                _state.update { if (it.leido) it else it.copy(sinLeer = true) }
            }
        }
    }

    /**
     * Las mismas reglas que en Aprobaciones: una a la vez, solo con señal y la fila sale cuando el servidor confirma, no al tocar.
     * [onListo] solo si se pudo.
     */
    fun decidir(elemento: DecisionesRules.Elemento, aprobar: Boolean, motivo: String? = null, onListo: () -> Unit = {}) {
        if (_state.value.decidiendo != null || !elemento.aprobable) return
        if (!NetworkMonitor.isOnline.value) {
            _state.update { it.copy(error = DecisionesRules.SIN_CONEXION, aviso = null) }
            return
        }
        if (!aprobar && !DecisionesRules.motivoValido(motivo)) {
            _state.update { it.copy(error = DecisionesRules.MOTIVO_CORTO, aviso = null) }
            return
        }
        _state.update { it.copy(decidiendo = elemento.llave, error = null, aviso = null) }
        DecisionesRules.envios.launch {
            try {
                val yaEstaba = repo.decidirElemento(elemento, aprobar, motivo)
                _state.update {
                    it.copy(
                        decidiendo = null,
                        grupos = DecisionesRules.sinElemento(it.grupos, elemento.llave),
                        aviso = yaEstaba ?: DecisionesRules.mensajeDecidido(elemento, aprobar),
                    )
                }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(decidiendo = null, error = e.toUserMessage("No se pudo registrar tu decisión")) }
            }
            // Falle o no: si otro ya la decidió, tiene que desaparecer.
            cargar()
        }
    }

    fun limpiarError() = _state.update { it.copy(error = null) }

    private companion object {
        /** Los mismos de la web (`MODELOS_DE_DECISION`). */
        val MODELOS = setOf(
            "Viatico", "Expense", "VehicleControl", "ToolRequest", "ToolRenewal", "Cotizacion", "CotizacionParticipante", "Fine",
            "WorkflowApproval", "SolicitudAprobacionRh", "UserDeactivationRequest", "ActivityPeerRequest", "PurchaseRequisition",
            "MotivoAviso", "CargoPorPerdida", "ActivityEvidence",
        )
    }
}

/**
 * Maqueta v4 (24-12-2026, igual que iOS): renglones de una línea con su botón a la derecha. Tocar el renglón lo abre ahí mismo con todo
 * su detalle y los dos botones (aprobar y rechazar); volver a tocarlo lo cierra. «Ver las N» abre todas. No pinta nada si no hay qué decidir. [sin]: lo que este Inicio ya enseña en otra parte.
 */
@Composable
internal fun TeTocaDecidirSeccion(
    vm: TeTocaDecidirViewModel,
    sin: Set<DecisionesRules.Clave> = emptySet(),
    abre: Set<DecisionesRules.Destino> = emptySet(),
    onRevisar: (DecisionesRules.Elemento) -> Unit = {},
    /** Se decidió algo: quien pinta otras cifras de lo mismo las relee. */
    onDecidida: () -> Unit = {},
) {
    val state by vm.state.collectAsState()
    val enLinea by NetworkMonitor.isOnline.collectAsState()
    val c = NxTheme.colors
    var abierta by rememberSaveable { mutableStateOf(false) }
    var elegida by rememberSaveable { mutableStateOf<String?>(null) }
    var rechazando by remember { mutableStateOf<DecisionesRules.Elemento?>(null) }

    val lista = remember(state.grupos, sin) { DecisionesRules.paraInicio(state.grupos, sin) }
    val primera = lista.firstOrNull()
    val aviso = state.error?.takeIf { rechazando == null } ?: state.aviso
    if (primera == null && aviso == null && !state.sinLeer) return

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (state.sinLeer) NxRefreshErrorBanner(message = "No se pudo cargar lo que te toca decidir.", onRetry = vm::cargar)
        val cuantas = maxOf(DecisionesRules.cuantas(state.grupos, sin), lista.size)
        // Decidida la última, queda solo el aviso de lo que se hizo.
        if (primera != null) NxSectionTitle(
            title = "Te toca decidir",
            trailing = if (cuantas > DecisionesRules.EN_INICIO) {
                {
                    Text(
                        if (abierta) "Ver menos" else "Ver las $cuantas",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = c.brandText,
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .clip(NxShapes.Field)
                            .clickable(role = Role.Button) { abierta = !abierta }
                            .padding(horizontal = 8.dp)
                            .wrapContentHeight(Alignment.CenterVertically),
                    )
                }
            } else {
                null
            },
        )
        aviso?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodyMedium,
                color = if (state.error != null) c.dangerText else c.successText,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (primera != null) {
            val visibles = if (abierta) lista else lista.take(DecisionesRules.EN_INICIO)
            NxGrupo(vidrio = true) {
                visibles.forEachIndexed { i, elemento ->
                    key(elemento.llave) {
                        if (i > 0) HorizontalDivider(Modifier.padding(start = 62.dp), color = c.borderSubtle, thickness = 0.5.dp)
                        val botones = DecisionesRules.botones(elemento, abre)
                        val abiertaAqui = elegida == elemento.llave
                        val bloqueada = !DecisionesRules.puedeDecidir(enLinea, state.decidiendo != null)
                        val aprobar = {
                            vm.decidir(elemento, aprobar = true) {
                                elegida = null
                                onDecidida()
                            }
                        }
                        RenglonDeDecision(
                            elemento = elemento,
                            abierto = abiertaAqui,
                            botones = botones,
                            enCamino = state.decidiendo == elemento.llave,
                            bloqueada = bloqueada,
                            onAprobar = aprobar,
                            onRevisar = { onRevisar(elemento) },
                            onTocar = { if (state.decidiendo == null) elegida = if (abiertaAqui) null else elemento.llave },
                        )
                        if (abiertaAqui) {
                            FilaDeDecision(
                                elemento = elemento,
                                separador = false,
                                botones = botones,
                                enCamino = state.decidiendo == elemento.llave,
                                bloqueada = bloqueada,
                                soloAcciones = true,
                                onAprobar = aprobar,
                                onRechazar = {
                                    vm.limpiarError()
                                    rechazando = elemento
                                },
                                onRevisar = { onRevisar(elemento) },
                            )
                        }
                    }
                }
            }
        }
    }

    rechazando?.let { elemento ->
        HojaDeRechazoDecision(
            elemento = elemento,
            enviando = state.decidiendo == elemento.llave,
            enLinea = enLinea,
            error = state.error,
            onConfirmar = { motivo ->
                vm.decidir(elemento, aprobar = false, motivo = motivo) {
                    rechazando = null
                    elegida = null
                    onDecidida()
                }
            },
            onCerrar = { rechazando = null },
        )
    }
}

/** El «Deshacer» de un renglón que se aprobó de un toque: mientras [activa], nada ha salido al servidor. */
internal class EsperaParaAprobar {
    var activa by mutableStateOf(false)
        private set
    private var desde = 0L

    fun empezar() {
        desde = android.os.SystemClock.elapsedRealtime()
        activa = true
    }

    fun deshacer() {
        activa = false
    }

    /** El segundo golpe de un doble toque cae en «Deshacer»: ese no cuenta. */
    fun deshacerATiempo() {
        if (DecisionesRules.yaSePuedeDeshacer(android.os.SystemClock.elapsedRealtime() - desde)) deshacer()
    }
}

/**
 * Aprobar sigue siendo un toque, pero hay 5 s para arrepentirse (como al deslizar en el Inicio de dirección). Si la persona se va de la
 * pantalla o de la app, sale en ese momento. Con otra decisión en camino o sin señal espera un poco; si no se libera, el botón vuelve y
 * no se manda nada. El renglón va dentro de `key(elemento.llave)`: al salir otro de la lista, la espera se queda con el suyo.
 */
@Composable
private fun rememberEsperaParaAprobar(libre: Boolean, onEnviar: () -> Unit): EsperaParaAprobar {
    val espera = remember { EsperaParaAprobar() }
    val estaLibre by rememberUpdatedState(libre)
    val enviar by rememberUpdatedState(onEnviar)
    if (espera.activa) {
        LaunchedEffect(espera) {
            delay(InicioV2Rules.PLAZO_DESHACER_MS)
            val seLibero = withTimeoutOrNull(DecisionesRules.ESPERA_TURNO_MS) { snapshotFlow { estaLibre }.first { it } } == true
            espera.deshacer()
            if (seLibero) enviar()
        }
    }
    val ciclo = LocalLifecycleOwner.current
    DisposableEffect(espera, ciclo) {
        val yaSeVa = {
            if (espera.activa) {
                espera.deshacer()
                if (estaLibre) enviar()
            }
        }
        val observador = LifecycleEventObserver { _, evento -> if (evento == Lifecycle.Event.ON_STOP) yaSeVa() }
        ciclo.lifecycle.addObserver(observador)
        onDispose {
            ciclo.lifecycle.removeObserver(observador)
            yaSeVa()
        }
    }
    return espera
}

/** Un renglón de «Te toca decidir»: dibujo, título y una línea; a la derecha lo que se decide sin más, o la flecha de lo que hay que abrir. */
@Composable
internal fun RenglonDeDecision(
    elemento: DecisionesRules.Elemento,
    abierto: Boolean,
    botones: DecisionesRules.Botones,
    enCamino: Boolean,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRevisar: () -> Unit,
    onTocar: () -> Unit,
    /** La segunda línea; en Inicio dice además de qué grupo es. */
    linea: String = if (abierto) DecisionesRules.lineaEnInicio(elemento) else DecisionesRules.lineaCorta(elemento),
) {
    val c = NxTheme.colors
    val espera = rememberEsperaParaAprobar(libre = !bloqueada, onEnviar = onAprobar)
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(
                onClickLabel = if (abierto) "Cierra el detalle" else "Abre el detalle para aprobar o rechazar",
                role = Role.Button,
                // Abrirla para leerla mejor es pensarlo dos veces: lo que esperaba no se manda.
                onClick = { espera.deshacer(); onTocar() },
            )
            .heightIn(min = 60.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        NxIconoTintado(dibujoDeDecision(elemento.clave))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(elemento.titulo, style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 4, overflow = TextOverflow.Ellipsis)
            val resaltado = DecisionesRules.rangoDelMonto(linea, elemento.montoCentavos)
            Text(
                buildAnnotatedString {
                    append(linea)
                    resaltado?.let { addStyle(SpanStyle(color = c.fg, fontWeight = FontWeight.SemiBold), it.first, it.last + 1) }
                },
                style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 14, overflow = TextOverflow.Ellipsis,
            )
            // Lo que cambia la decisión se ve antes de tocar «Aprobar», también en Inicio.
            elemento.alerta?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = c.warningText) }
            // Con palabras y no con una flecha: ahí están el detalle completo y «Rechazar». La fila entera es el botón.
            if (espera.activa) {
                Text(
                    DecisionesRules.SE_MANDA_ENSEGUIDA,
                    style = MaterialTheme.typography.labelMedium,
                    color = c.successText,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            } else if (!abierto && botones == DecisionesRules.Botones.DECIDIR && elemento.confirmar == null) {
                Text(DecisionesRules.invitacion(elemento), style = MaterialTheme.typography.labelLarge, color = c.brandText)
            }
        }
        when {
            abierto -> Unit
            enCamino -> CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = c.brandText)
            espera.activa -> NxBotonDeFila(
                "Deshacer",
                onClick = espera::deshacerATiempo,
                modifier = Modifier.semantics { contentDescription = "Deshacer ${elemento.titulo}" },
            )
            botones == DecisionesRules.Botones.DECIDIR && elemento.confirmar == null -> NxBotonDeFila(
                DecisionesRules.textoAccion(elemento),
                onClick = espera::empezar,
                habilitado = !bloqueada,
                modifier = Modifier.semantics { contentDescription = "${DecisionesRules.textoAccion(elemento)} ${elemento.titulo}" },
            )
            botones == DecisionesRules.Botones.REVISAR -> NxBotonDeFila(
                DecisionesRules.textoAccion(elemento),
                onClick = onRevisar,
                modifier = Modifier.semantics { contentDescription = "Revisar ${elemento.titulo}" },
            )
            else -> Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
        }
    }
}

/** Qué puede abrir «Revisar» según las pantallas que tiene esta persona. */
internal fun abreAlDecidir(cotizacion: Boolean, firmas: Boolean): Set<DecisionesRules.Destino> = setOfNotNull(
    DecisionesRules.Destino.EVIDENCIA,
    DecisionesRules.Destino.COTIZACION.takeIf { cotizacion },
    DecisionesRules.Destino.FIRMAS.takeIf { firmas },
    DecisionesRules.Destino.INCIDENCIA.takeIf { firmas },
)

internal fun revisarDecision(
    e: DecisionesRules.Elemento,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenCotizacion: ((Long) -> Unit)?,
    onOpenAprobaciones: (() -> Unit)?,
    onOpenIncidencia: ((Long) -> Unit)? = null,
) {
    // La incidencia se decide en su hoja: pasar antes por Aprobaciones era un rodeo.
    if (e.clave == DecisionesRules.Clave.INCIDENCIAS && onOpenIncidencia != null) return onOpenIncidencia(e.id)
    when (DecisionesRules.destino(e.clave)) {
        DecisionesRules.Destino.COTIZACION -> onOpenCotizacion?.invoke(e.id)
        DecisionesRules.Destino.EVIDENCIA -> onOpenActivity(e.id, ActividadesUx.TAB_EVIDENCIAS)
        DecisionesRules.Destino.FIRMAS, DecisionesRules.Destino.INCIDENCIA -> onOpenAprobaciones?.invoke()
        null -> Unit
    }
}

/** La sección para una pantalla que no la carga por su cuenta (el Inicio de tableta): se lee al abrir y al volver a la app. */
@Composable
internal fun TeTocaDecidirSuelta(
    onOpenActivity: (Long, String?) -> Unit,
    onOpenCotizacion: ((Long) -> Unit)?,
    onOpenAprobaciones: (() -> Unit)?,
    /** Solo lo de un módulo (los préstamos, en Vehículos); `null` = todo. */
    solo: DecisionesRules.Clave? = null,
    onOpenIncidencia: ((Long) -> Unit)? = null,
    onDecidida: () -> Unit = {},
) {
    val vm: TeTocaDecidirViewModel = viewModel()
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, vm) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) vm.refrescar() }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    TeTocaDecidirSeccion(
        vm = vm,
        sin = remember(solo) { if (solo == null) emptySet() else DecisionesRules.Clave.entries.filterTo(mutableSetOf()) { it != solo } },
        abre = abreAlDecidir(cotizacion = onOpenCotizacion != null, firmas = onOpenAprobaciones != null),
        onRevisar = { revisarDecision(it, onOpenActivity, onOpenCotizacion, onOpenAprobaciones, onOpenIncidencia) },
        onDecidida = onDecidida,
    )
}
