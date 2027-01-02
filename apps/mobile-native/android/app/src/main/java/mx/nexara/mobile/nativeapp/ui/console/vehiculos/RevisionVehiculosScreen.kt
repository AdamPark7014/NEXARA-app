package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.ImageNotSupported
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.HallazgoDanoDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaVehiculoDto
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Revisión de vehículos (gestora de vehículos y dirección): arriba lo que la IA vio al regreso de cada unidad y
 * abajo las incidencias abiertas. Confirmar un daño abre una incidencia; descartarlo le enseña a la IA. Cobrar al
 * responsable lo aprueba dirección (la API lo cuida; aquí solo se ofrece a quien puede). Detrás del interruptor
 * `vehiculos.captura_guiada` de la API: sin daños propuestos la bandeja se ve vacía y no estorba.
 */
@Composable
fun RevisionVehiculosScreen(vm: RevisionVehiculosViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val snackbar = rememberNxSnackbarHostState()
    val usuario = remember(context) { AuthRepository(context).loadSession() }
    val puedeRevisar = remember(usuario) { RevisionVehiculosRules.puedeRevisar(usuario?.isSuperAdmin == true, usuario?.permissions) }
    val puedeCobrar = remember(usuario) { RevisionVehiculosRules.puedeDecidirCobro(usuario?.isSuperAdmin == true) }
    val haptics = rememberNxHaptics()
    var decision by remember { mutableStateOf<DecisionDano?>(null) }

    androidx.compose.runtime.LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        snackbar.showSnackbar(msg)
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = { vm.cargar(refrescar = true) }) {
        if (!puedeRevisar) {
            NxEmptyState(
                title = "Solo quien revisa vehículos",
                subtitle = "Esta bandeja es de quien gestiona los vehículos y de dirección.",
                icon = Icons.Outlined.DirectionsCar,
            )
        } else {
            RevisionVehiculosContenido(
                state = state,
                puedeCobrar = puedeCobrar,
                onReintentar = { vm.cargar() },
                onAlternarCerradas = vm::alternarCerradas,
                onConfirmar = { decision = DecisionDano.Confirmar(it); vm.limpiarAccionError() },
                onDescartar = { decision = DecisionDano.Descartar(it); vm.limpiarAccionError() },
                onAvanzar = { haptics.tick(); vm.avanzar(it) },
                onDecidirCobro = { i, aprobar -> haptics.tick(); vm.decidirCobro(i, aprobar) },
            )
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp))
    }

    decision?.let { d ->
        var costo by rememberSaveable(d.hallazgo.id) { mutableStateOf("") }
        var quienPaga by rememberSaveable(d.hallazgo.id) { mutableStateOf("EMPRESA") }
        var motivo by rememberSaveable(d.hallazgo.id) { mutableStateOf("") }
        var nota by rememberSaveable(d.hallazgo.id) { mutableStateOf("") }
        val confirmar = d is DecisionDano.Confirmar
        NxSheet(
            onDismiss = { if (!state.enviando) decision = null },
            titulo = if (confirmar) "Confirmar daño" else "Descartar lo que vio la IA",
            subtitulo = "${d.hallazgo.etiquetaZona.orEmpty()}: ${d.hallazgo.descripcion.orEmpty()}".trim(' ', ':'),
            abrirCompleta = true,
            etiquetaAccion = if (confirmar) "Confirmar y abrir incidencia" else "Descartar",
            onAccion = {
                if (confirmar) {
                    haptics.exito()
                    vm.confirmar(d.hallazgo, costo, quienPaga, nota) { decision = null }
                } else {
                    vm.descartar(d.hallazgo, motivo, nota) { decision = null }
                }
            },
            accionHabilitada = !state.enviando && (confirmar || motivo.isNotBlank()),
            accionCargando = state.enviando,
        ) {
            DecisionFormulario(
                confirmar = confirmar,
                hallazgo = d.hallazgo,
                costo = costo,
                onCosto = { costo = it },
                quienPaga = quienPaga,
                onQuienPaga = { quienPaga = it },
                motivo = motivo,
                onMotivo = { motivo = it },
                nota = nota,
                onNota = { nota = it },
                error = state.accionError,
            )
        }
    }
}

/** Qué se está decidiendo sobre un daño. */
sealed interface DecisionDano {
    val hallazgo: HallazgoDanoDto

    data class Confirmar(override val hallazgo: HallazgoDanoDto) : DecisionDano
    data class Descartar(override val hallazgo: HallazgoDanoDto) : DecisionDano
}

/** El contenido sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun RevisionVehiculosContenido(
    state: RevisionUiState,
    puedeCobrar: Boolean,
    onReintentar: () -> Unit,
    onAlternarCerradas: () -> Unit,
    onConfirmar: (HallazgoDanoDto) -> Unit,
    onDescartar: (HallazgoDanoDto) -> Unit,
    onAvanzar: (IncidenciaVehiculoDto) -> Unit,
    onDecidirCobro: (IncidenciaVehiculoDto, aprobar: Boolean) -> Unit,
    pestanaInicial: Int = 0,
) {
    var pestana by rememberSaveable { mutableIntStateOf(pestanaInicial) }
    val visibles = remember(state.incidencias, state.verCerradas) { RevisionVehiculosRules.visibles(state.incidencias, state.verCerradas) }
    val cobros = RevisionVehiculosRules.cobrosPendientes(state.incidencias)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 8.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        item(key = "resumen") {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    "Lo que la IA vio al regreso de cada unidad y lo que sigue abierto.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    NxStatusChip(
                        RevisionVehiculosRules.encabezadoDanos(state.danos.size),
                        if (state.danos.isEmpty()) mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Success else mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning,
                    )
                    if (cobros > 0) {
                        NxStatusChip(
                            if (cobros == 1) "1 cobro por aprobar" else "$cobros cobros por aprobar",
                            mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning,
                        )
                    }
                }
                NxSegmented(
                    options = listOf("Daños ${state.danos.size}", "Incidencias ${visibles.size}"),
                    selectedIndex = pestana,
                    onSelect = { pestana = it },
                )
            }
        }

        when {
            state.cargando && !state.hayDatos -> item(key = "esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 160.dp) }
            state.error != null -> item(key = "error") { NxErrorBlock(state.error, onRetry = onReintentar) }
            pestana == 0 -> danos(state, onConfirmar, onDescartar)
            else -> incidencias(state, visibles, puedeCobrar, onAlternarCerradas, onAvanzar, onDecidirCobro)
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.danos(
    state: RevisionUiState,
    onConfirmar: (HallazgoDanoDto) -> Unit,
    onDescartar: (HallazgoDanoDto) -> Unit,
) {
    if (state.danos.isEmpty()) {
        item(key = "danos-vacio") {
            NxEmptyState(
                title = "Nada por revisar",
                subtitle = "Cuando la IA vea algo nuevo al regreso de una unidad, aparece aquí.",
                icon = Icons.Outlined.CheckCircle,
            )
        }
        return
    }
    items(state.danos.size, key = { state.danos[it].id ?: it.toLong() }) { i ->
        TarjetaDano(state.danos[i], onConfirmar, onDescartar)
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.incidencias(
    state: RevisionUiState,
    visibles: List<IncidenciaVehiculoDto>,
    puedeCobrar: Boolean,
    onAlternarCerradas: () -> Unit,
    onAvanzar: (IncidenciaVehiculoDto) -> Unit,
    onDecidirCobro: (IncidenciaVehiculoDto, Boolean) -> Unit,
) {
    if (visibles.isEmpty()) {
        item(key = "incidencias-vacio") {
            NxEmptyState(
                title = "Sin incidencias abiertas",
                subtitle = "Aquí aparecen al confirmar un daño o registrar una multa, falla o retraso.",
                icon = Icons.Outlined.DirectionsCar,
            )
        }
    } else {
        item(key = "incidencias") {
            // La fila solo cuenta y se toca («Revisar ›»); lo que se decide (cobro, a reparación, cerrar) vive en la hoja:
            // una lista con 1 a 3 botones por renglón era un formulario de escritorio apilado.
            var abierta by remember { mutableStateOf<Long?>(null) }
            NxGrupo {
                visibles.forEachIndexed { i, inc ->
                    FilaIncidencia(inc = inc, separador = i < visibles.lastIndex, onAbrir = { abierta = inc.id })
                }
            }
            visibles.firstOrNull { it.id == abierta }?.let { inc ->
                HojaIncidencia(
                    inc = inc,
                    ocupada = state.incidenciaOcupada == inc.id,
                    puedeCobrar = puedeCobrar,
                    onCerrar = { abierta = null },
                    onAvanzar = { onAvanzar(inc); abierta = null },
                    onDecidirCobro = { aprobar -> onDecidirCobro(inc, aprobar); abierta = null },
                )
            }
        }
    }
    item(key = "cerradas") {
        TextButton(onClick = onAlternarCerradas, modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil)) {
            Text(
                if (state.verCerradas) "Ocultar cerradas" else "Ver cerradas",
                color = NxColors.BrandDark,
                style = MaterialTheme.typography.labelLarge,
            )
        }
    }
}

// ── Un daño que propuso la IA ───────────────────────────────────────────────

/** Antes y después lado a lado, qué vio la IA y dos decisiones: es el protagonista de la pantalla, por eso lleva tarjeta. */
@Composable
private fun TarjetaDano(h: HallazgoDanoDto, onConfirmar: (HallazgoDanoDto) -> Unit, onDescartar: (HallazgoDanoDto) -> Unit) {
    val c = NxTheme.colors
    val severidad = RevisionVehiculosRules.severidad(h.severidad)
    val unidad = RevisionVehiculosRules.unidadTexto(h)
    val confianza = RevisionVehiculosRules.confianzaTexto(h.confianza)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(c.card)
            .padding(16.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "$unidad, ${severidad.etiqueta}. ${h.etiquetaZona.orEmpty()}: ${h.descripcion.orEmpty()}"
            },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(unidad, style = MaterialTheme.typography.titleMedium, color = c.fg)
                RevisionVehiculosRules.contextoHallazgo(h).takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted)
                }
            }
            NxStatusChip(severidad.etiqueta.substringBefore(" ("), severidad.tono)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            FotoAntesDespues("Salida", h.fotoSalidaUrl, "${h.etiquetaZona.orEmpty()} al salir", Modifier.weight(1f))
            FotoAntesDespues("Regreso", h.fotoDevolucionUrl, "${h.etiquetaZona.orEmpty()} al regresar", Modifier.weight(1f))
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                "${h.etiquetaZona.orEmpty()}: ${h.descripcion.orEmpty()}".trim(' ', ':'),
                style = MaterialTheme.typography.bodyLarge,
                color = c.fg,
            )
            confianza?.let { Text("$it · la IA puede equivocarse", style = MaterialTheme.typography.bodySmall, color = c.muted) }
            h.control?.actividad?.let { a ->
                a.titulo?.takeIf { it.isNotBlank() }?.let { NxRenglonFicha("Actividad", it, onClick = LocalAbrirFicha.current.actividad.con(a.id)) }
            }
        }
        // Dos pesos distintos: «Confirmar daño» de contorno en la marca (abre la hoja con costo y quién paga, que sí lleva el primario) y
        // «Descartar» como texto. Antes los dos eran el mismo botón de contorno y descartar un daño pesaba igual que confirmarlo.
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(
                onClick = { onDescartar(h) },
                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
            ) {
                Text("Descartar", style = MaterialTheme.typography.labelLarge, color = c.fg2)
            }
            NxSecondaryButton(text = "Confirmar daño", onClick = { onConfirmar(h) }, contentColor = NxColors.BrandDark, modifier = Modifier.weight(1f).heightIn(min = 48.dp))
        }
    }
}

@Composable
private fun FotoAntesDespues(titulo: String, url: String?, descripcion: String, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    var abierta by remember(url) { mutableStateOf(false) }
    if (abierta && !url.isNullOrBlank()) VisorDeComprobante(url = url, titulo = descripcion, onClose = { abierta = false })
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(4f / 3f)
                .clip(RoundedCornerShape(12.dp))
                .background(c.surface),
            contentAlignment = Alignment.Center,
        ) {
            if (url.isNullOrBlank()) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    androidx.compose.material3.Icon(Icons.Outlined.ImageNotSupported, contentDescription = null, tint = c.muted, modifier = Modifier.size(24.dp))
                    Text("Sin foto", style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
            } else {
                ProtectedImage(url = url, contentDescription = descripcion, contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver en grande") { abierta = true })
            }
        }
        Text(titulo, style = MaterialTheme.typography.labelMedium, color = c.fg2, modifier = Modifier.padding(start = 2.dp))
    }
}

// ── Una incidencia ──────────────────────────────────────────────────────────

@Composable
private fun FilaIncidencia(inc: IncidenciaVehiculoDto, separador: Boolean, onAbrir: () -> Unit) {
    val c = NxTheme.colors
    val costo = RevisionVehiculosRules.costoTexto(inc)
    val cobro = RevisionVehiculosRules.cobroTexto(inc)
    val responsable = inc.responsable?.nombre?.trim()?.takeIf { it.isNotEmpty() }
    NxFila(
        principal = RevisionVehiculosRules.unidadDeIncidencia(inc),
        secundario = listOf(RevisionVehiculosRules.etiquetaTipo(inc.tipo), RevisionVehiculosRules.detalleIncidencia(inc, conResponsable = false))
            .filter { it.isNotBlank() }.joinToString(" · "),
        // La cara de quien responde por la incidencia (o sus iniciales): se sabe de quién es sin leer la fila.
        inicio = responsable?.let { nombre ->
            { NxAvatar(nombre, modifier = Modifier.abrePersona(inc.responsable?.id, nombre), fotoUrl = inc.responsable?.avatarUrl, lado = 40.dp) }
        },
        maxLineasSecundario = 3,
        fin = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                costo?.let {
                    Text(it, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = c.fg, maxLines = 1)
                }
                NxStatusChip(RevisionVehiculosRules.etiquetaEstatus(inc.estatus), RevisionVehiculosRules.tonoEstatus(inc.estatus))
            }
        },
        flecha = true,
        separador = separador,
        onClick = onAbrir,
        // Debajo, el responsable en su propio renglón (junto a su cara) y, si hay, quién paga y el cobro.
        extra = if (responsable == null && cobro == null) null else {
            {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    responsable?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            color = c.fg2,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    cobro?.let {
                        val quienPaga = RevisionVehiculosRules.etiquetaQuienPaga(inc.quienPaga)
                        Text(
                            listOfNotNull("Paga: $quienPaga", it).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (inc.cobroEstatus == "PENDIENTE") c.warningText else c.muted,
                        )
                    }
                }
            }
        },
    )
}

/**
 * Lo que se decide de una incidencia: con cobro por aprobar, «Aprobar cobro» es la acción de la hoja y «No cobrar» la
 * decisión en texto de peligro; sin cobro, la acción es el paso siguiente («A reparación» / «Cerrar»).
 */
@Composable
private fun HojaIncidencia(
    inc: IncidenciaVehiculoDto,
    ocupada: Boolean,
    puedeCobrar: Boolean,
    onCerrar: () -> Unit,
    onAvanzar: () -> Unit,
    onDecidirCobro: (aprobar: Boolean) -> Unit,
) {
    val c = NxTheme.colors
    val accion = RevisionVehiculosRules.accionSiguiente(inc.estatus)
    val decideCobro = puedeCobrar && inc.cobroEstatus == "PENDIENTE"
    val costo = RevisionVehiculosRules.costoTexto(inc)
    val cobro = RevisionVehiculosRules.cobroTexto(inc)
    NxSheet(
        onDismiss = onCerrar,
        titulo = RevisionVehiculosRules.unidadDeIncidencia(inc),
        subtitulo = listOf(RevisionVehiculosRules.etiquetaTipo(inc.tipo), RevisionVehiculosRules.detalleIncidencia(inc)).filter { it.isNotBlank() }.joinToString(" · "),
        etiquetaAccion = when {
            decideCobro -> "Aprobar cobro"
            accion != null -> accion
            else -> null
        },
        onAccion = when {
            decideCobro -> ({ onDecidirCobro(true) })
            accion != null -> onAvanzar
            else -> null
        },
        accionHabilitada = !ocupada,
        accionCargando = ocupada,
        etiquetaDestructiva = if (decideCobro) "No cobrar" else null,
        onDestructiva = if (decideCobro) ({ onDecidirCobro(false) }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        NxGrupo {
            NxFila(principal = "Estado", secundario = RevisionVehiculosRules.etiquetaEstatus(inc.estatus), flecha = false)
            if (costo != null) NxFila(principal = "Costo", secundario = costo, flecha = false)
            NxFila(
                principal = "Quién paga",
                secundario = RevisionVehiculosRules.etiquetaQuienPaga(inc.quienPaga) + (cobro?.let { " · $it" } ?: ""),
                flecha = false,
                separador = decideCobro && accion != null,
            )
            // Con cobro por aprobar, el paso siguiente sigue disponible aquí (no se pierde al mover la acción principal).
            if (decideCobro && accion != null) {
                Box(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp)) {
                    NxSecondaryButton(text = accion, onClick = onAvanzar, enabled = !ocupada, modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil))
                }
            }
        }
    }
}

// ── La hoja de decisión ─────────────────────────────────────────────────────

/** Confirmar (costo, quién paga, nota) o descartar (por qué, nota). Sin estado propio: lo lleva la hoja. */
@Composable
internal fun DecisionFormulario(
    confirmar: Boolean,
    hallazgo: HallazgoDanoDto,
    costo: String,
    onCosto: (String) -> Unit,
    quienPaga: String,
    onQuienPaga: (String) -> Unit,
    motivo: String,
    onMotivo: (String) -> Unit,
    nota: String,
    onNota: (String) -> Unit,
    error: String?,
) {
    val c = NxTheme.colors
    // Sin su propio desplazamiento ni margen: va DENTRO de NxSheet, que ya se desplaza y lleva el margen de 16.
    // (Un verticalScroll dentro del de la hoja se mide con alto infinito y cierra la app al abrir «Confirmar daño».)
    Column(
        Modifier.padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (confirmar) {
            Text(
                "Se le abre la incidencia a ${RevisionVehiculosRules.responsableTexto(hallazgo)}.",
                style = MaterialTheme.typography.bodyMedium,
                color = c.fg2,
            )
            NxFormTextField(
                value = costo,
                onValueChange = onCosto,
                label = "Costo estimado en pesos (opcional)",
                keyboardType = KeyboardType.Decimal,
                error = if (RevisionVehiculosRules.costoValido(costo)) null else "Escribe un importe, por ejemplo 1,250.50",
            )
            OpcionesUnaSola("¿Quién paga?", RevisionVehiculosRules.QUIEN_PAGA, quienPaga, onQuienPaga)
        } else {
            OpcionesUnaSola("¿Por qué no es un daño nuevo?", RevisionVehiculosRules.MOTIVOS_DESCARTE, motivo, onMotivo)
        }
        NxFormTextField(
            value = nota,
            onValueChange = { onNota(it.take(500)) },
            label = "Nota (opcional)",
            singleLine = false,
            minLines = 2,
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = c.dangerText) }
    }
}

@Composable
private fun OpcionesUnaSola(titulo: String, opciones: List<Pair<String, String>>, elegida: String, onElegir: (String) -> Unit) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(titulo, style = MaterialTheme.typography.titleSmall, color = c.fg)
        opciones.forEach { (valor, etiqueta) ->
            val marcada = valor == elegida
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NxMedidas.Tactil)
                    .clip(RoundedCornerShape(12.dp))
                    .then(if (marcada) Modifier.background(c.brandSoft) else Modifier)
                    .clickable(role = Role.RadioButton) { onElegir(valor) }
                    .padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                RadioButton(selected = marcada, onClick = null, modifier = Modifier.padding(12.dp))
                Text(etiqueta, style = MaterialTheme.typography.bodyLarge, color = if (marcada) c.brandText else c.fg, modifier = Modifier.weight(1f))
            }
        }
    }
}

/** La fila de entrada desde Vehículos: lleva el recuento de daños por revisar para que no haya que abrirla a ciegas. */
@Composable
fun RevisionVehiculosAcceso(porRevisar: Int?, onClick: () -> Unit, modifier: Modifier = Modifier) {
    NxGrupo(modifier = modifier) { RevisionVehiculosFila(porRevisar = porRevisar, onClick = onClick, separador = false) }
}

/** El mismo renglón sin su tarjeta, para el grupo «Administrar la flotilla». */
@Composable
fun RevisionVehiculosFila(porRevisar: Int?, onClick: () -> Unit, separador: Boolean) {
    NxFila(
        principal = "Revisión",
        secundario = when {
            porRevisar == null -> "Daños que vio la IA e incidencias abiertas"
            porRevisar == 0 -> "Sin daños por revisar"
            porRevisar == 1 -> "1 daño por revisar"
            else -> "$porRevisar daños por revisar"
        },
        inicio = {
            mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro("VEHICULOS", lado = 40.dp)
        },
        onClick = onClick,
        separador = separador,
        modifier = Modifier.semantics { contentDescription = "Revisión de vehículos" },
    )
}
