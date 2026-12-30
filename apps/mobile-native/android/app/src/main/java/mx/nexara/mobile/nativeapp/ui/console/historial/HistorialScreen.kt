package mx.nexara.mobile.nativeapp.ui.console.historial

import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconBadge
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/** Clave del tipo de registro en la API para una actividad (`expediente/Activity/:id`). */
const val HISTORIAL_TIPO_ACTIVIDAD = "Activity"

/** Clave del tipo para un proyecto (`expediente/OperationalProject/:id`). */
const val HISTORIAL_TIPO_PROYECTO = "OperationalProject"

/** Clave del tipo para un vehículo de la flotilla (`expediente/VehicleAsset/:id`). */
const val HISTORIAL_TIPO_VEHICULO = "VehicleAsset"

/** Clave del API para los gastos administrativos. */
const val HISTORIAL_TIPO_GASTO = "Expense"

/**
 * Historial de un registro, en el teléfono: filtros Todo · Cambios · Notas, entradas por día
 * (quién, qué cambió y cómo estaba antes) y, abajo, el campo para dejar una nota.
 *
 * Es una sola pantalla para todo tipo de registro: se abre desde la actividad
 * ([HISTORIAL_TIPO_ACTIVIDAD]), el proyecto ([HISTORIAL_TIPO_PROYECTO]) y el vehículo
 * ([HISTORIAL_TIPO_VEHICULO]); cada uno solo cambia el `tipo`.
 *
 * Sin señal (o con la señal cortada a media petición), una nota nueva se guarda en la cola sin
 * conexión de la app: se ve «por enviar» arriba de la lista y se manda al volver la conexión (con la
 * app abierta) o con «Enviar ahora». Lleva siempre la misma clave, así que el servidor no la guarda
 * dos veces.
 *
 * @param referencia «AN-0407 · Instalar 14 cámaras»: ubica de qué registro es.
 * @param sujeto cómo se nombra el registro en el texto de «sin movimientos» («esta actividad»).
 */
@Composable
fun HistorialScreen(
    tipo: String,
    registroId: Long,
    modifier: Modifier = Modifier,
    referencia: String? = null,
    sujeto: String = "este registro",
) {
    val app = LocalContext.current.applicationContext as Application
    val vm: HistorialViewModel = viewModel(
        key = "historial-$tipo-$registroId",
        factory = HistorialViewModel.factory(app, tipo, registroId),
    )
    val ui by vm.state.collectAsState()
    val deshacer by vm.deshacer.collectAsState()
    val contexto = LocalContext.current
    LaunchedEffect(deshacer.deshechos) {
        if (deshacer.deshechos > 0) android.widget.Toast.makeText(contexto, DeshacerReglas.LISTO, android.widget.Toast.LENGTH_LONG).show()
    }
    deshacer.confirmando?.let { e ->
        HojaDeshacer(
            entrada = e,
            ocupado = deshacer.ocupadoId == e.id,
            onConfirmar = vm::confirmarDeshacer,
            onCancelar = vm::cancelarDeshacer,
        )
    }
    HistorialContenido(
        ui = ui,
        referencia = referencia,
        sujeto = sujeto,
        onFiltro = vm::elegirFiltro,
        onReintentar = { vm.cargar() },
        onTexto = vm::escribir,
        onEnviar = vm::enviar,
        onEnviarAhora = vm::enviarAhora,
        onRecuperar = vm::recuperarNota,
        onDescartar = vm::descartarNota,
        modifier = modifier,
        deshacer = deshacer,
        ofreceDeshacer = vm::ofreceDeshacer,
        onDeshacer = vm::pedirDeshacer,
    )
}

/**
 * La pantalla ya sin red ni ViewModel: dibuja lo que dice [ui]. Aparte para poder pintarla
 * en la JVM con datos de ejemplo (`CapturasHistorialTest`).
 */
@Composable
internal fun HistorialContenido(
    ui: HistorialUi,
    referencia: String?,
    sujeto: String,
    onFiltro: (FiltroHistorial) -> Unit,
    onReintentar: () -> Unit,
    onTexto: (String) -> Unit,
    onEnviar: () -> Unit,
    modifier: Modifier = Modifier,
    /** El «hoy» de México; se pasa para que las capturas de prueba no cambien con el calendario. */
    hoy: LocalDate = NxReloj.hoyEn(HistorialRules.ZONA_MEXICO),
    /** «Enviar ahora» de las notas guardadas en el teléfono. */
    onEnviarAhora: () -> Unit = {},
    /** «Volver a escribirla» de una nota que no llegó (su id en la cola). */
    onRecuperar: (String) -> Unit = {},
    onDescartar: (String) -> Unit = {},
    /** «Deshacer» de cada cambio: qué entradas lo ofrecen, cuál está ocupada y el mensaje de la API. */
    deshacer: DeshacerUi = DeshacerUi(),
    ofreceDeshacer: (EntradaHistorial) -> Boolean = { false },
    onDeshacer: (EntradaHistorial) -> Unit = {},
) {
    val c = NxTheme.colors
    val pantalla = HistorialEstado.pantalla(ui)
    val hayHistorial = pantalla == NxEstadoPantalla.CONTENIDO || pantalla == NxEstadoPantalla.VACIO
    val foco = LocalFocusManager.current
    val listState = rememberLazyListState()

    // Una nota nueva queda arriba: se sube la lista hasta ella y se baja el teclado para verla.
    LaunchedEffect(ui.notasAgregadas) {
        if (ui.notasAgregadas > 0) {
            listState.animateScrollToItem(0)
            foco.clearFocus()
        }
    }

    Column(modifier.fillMaxSize().background(mx.nexara.mobile.nativeapp.ui.enterprise.nxColorDeFondo()).imePadding()) {
        if (hayHistorial) {
            val visibles = remember(ui.entradas, ui.filtro) { HistorialRules.filtrar(ui.entradas, ui.filtro) }
            CabeceraHistorial(
                referencia = referencia,
                contador = HistorialRules.contador(ui.entradas.size, visibles.size),
                filtro = ui.filtro.takeIf { pantalla == NxEstadoPantalla.CONTENIDO },
                onFiltro = onFiltro,
            )
            HistorialEstado.avisoDeRecarga(ui)?.let { fallo ->
                NxRefreshErrorBanner(
                    message = HistorialFallos.avisoConDatos(fallo, historialVisto = ui.cargado),
                    onRetry = onReintentar,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            when (pantalla) {
                NxEstadoPantalla.CARGANDO -> EsqueletoHistorial()
                NxEstadoPantalla.ERROR -> {
                    val fallo = ui.fallo ?: FalloHistorial(TipoFallo.OTRO)
                    if (fallo.bloquea) {
                        NxEmptyState(
                            title = HistorialFallos.titulo(fallo),
                            subtitle = HistorialFallos.mensaje(fallo),
                            icon = Icons.Outlined.Lock,
                        )
                    } else {
                        NxErrorState(
                            message = HistorialFallos.mensaje(fallo),
                            title = HistorialFallos.titulo(fallo),
                            onRetry = onReintentar,
                        )
                    }
                }
                NxEstadoPantalla.VACIO -> NxEmptyState(
                    title = "Aquí verás cada cambio de $sujeto",
                    subtitle = "Quién hizo cada cambio, qué dato cambió y cómo estaba antes. " +
                        "Se llena con la primera edición" +
                        if (ui.puedeComentar) ", o con la primera nota que dejes." else ".",
                    icon = Icons.Outlined.History,
                )
                NxEstadoPantalla.CONTENIDO -> ListaHistorial(ui, listState, hoy, onEnviarAhora, onRecuperar, onDescartar, deshacer, ofreceDeshacer, onDeshacer)
            }
        }

        if (hayHistorial && ui.puedeComentar) {
            PieDeNota(ui = ui, onTexto = onTexto, onEnviar = onEnviar)
        }
    }
}

// ── Cabecera y filtros ──────────────────────────────────────────────────────

@Composable
private fun CabeceraHistorial(
    referencia: String?,
    contador: String,
    /** `null` = sin filtros (todavía no hay nada que filtrar). */
    filtro: FiltroHistorial?,
    onFiltro: (FiltroHistorial) -> Unit,
) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().background(c.card)) {
        if (!referencia.isNullOrBlank() || contador.isNotBlank()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    referencia.orEmpty(),
                    modifier = Modifier.weight(1f),
                    fontSize = 12.sp,
                    color = c.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (contador.isNotBlank()) {
                    Text(contador, fontSize = 12.sp, color = c.muted, maxLines = 1, softWrap = false)
                }
            }
        }
        if (filtro != null) {
            NxFilterBar(
                modifier = Modifier.selectableGroup(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            ) {
                FiltroHistorial.entries.forEach { f ->
                    NxFilterPill(
                        label = f.etiqueta,
                        count = null,
                        selected = f == filtro,
                        onClick = { onFiltro(f) },
                        // 44 dp de alto: la zona táctil del teléfono.
                        modifier = Modifier.heightIn(min = NxUi.TouchH),
                    )
                }
            }
        }
        HorizontalDivider(color = c.borderSubtle)
    }
}

// ── Lista ───────────────────────────────────────────────────────────────────

@Composable
private fun ListaHistorial(
    ui: HistorialUi,
    listState: LazyListState,
    hoy: LocalDate,
    onEnviarAhora: () -> Unit,
    onRecuperar: (String) -> Unit,
    onDescartar: (String) -> Unit,
    deshacer: DeshacerUi,
    ofreceDeshacer: (EntradaHistorial) -> Boolean,
    onDeshacer: (EntradaHistorial) -> Unit,
) {
    val c = NxTheme.colors
    val grupos = remember(ui.entradas, ui.filtro, hoy) {
        HistorialRules.agrupar(HistorialRules.filtrar(ui.entradas, ui.filtro), hoy)
    }
    // Lo escrito sin señal que todavía no llegó: arriba de todo, porque es lo más nuevo.
    val porEnviar = remember(ui.pendientes, ui.porConfirmar, ui.entradas, ui.filtro, ui.yoId) {
        HistorialEstado.notasPorEnviar(ui)
    }
    LazyColumn(state = listState, modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        // Una nota que no llegó se avisa siempre, con el filtro que sea.
        items(ui.perdidas, key = { "perdida-${it.id}" }) { nota ->
            NotaPerdida(nota, onRecuperar = onRecuperar, onDescartar = onDescartar)
        }
        if (porEnviar.isNotEmpty()) {
            item(key = "dia-por-enviar") { EncabezadoDia(HistorialCola.ENCABEZADO) }
            items(porEnviar, key = { "pendiente-${it.first.id}" }) { (nota, confirmando) ->
                val vista = remember(nota, confirmando, ui.yoNombre, ui.enLinea) {
                    HistorialCola.vista(nota, ui.yoNombre, confirmando, ui.enLinea)
                }
                EntradaFila(vista)
            }
            // Con señal pero sin enviarse (señal débil): se puede empujar a mano, sin esperar.
            if (ui.enLinea && ui.pendientes.isNotEmpty()) {
                item(key = "enviar-ahora") { EnviarAhora(enCurso = ui.reenviando, onClick = onEnviarAhora) }
            }
        }
        if (grupos.isEmpty() && porEnviar.isEmpty() && ui.perdidas.isEmpty()) {
            item(key = "sin-resultados") {
                Text(
                    HistorialRules.sinResultados(ui.filtro, ui.puedeComentar),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp),
                    fontSize = 15.sp,
                    color = c.muted,
                )
            }
        }
        grupos.forEach { dia ->
            item(key = "dia-${dia.fecha ?: "sin-fecha"}") { EncabezadoDia(dia.etiqueta) }
            items(dia.entradas, key = { "entrada-${it.id}" }) { entrada ->
                val vista = remember(entrada) { HistorialRules.vista(entrada) }
                EntradaFila(vista) {
                    PieDeshacer(
                        deshechaTexto = DeshacerReglas.textoDeshecha(entrada, ui.entradas),
                        ofrecer = ofreceDeshacer(entrada),
                        ocupado = deshacer.ocupadoId == entrada.id,
                        aviso = deshacer.avisos[entrada.id],
                        onDeshacer = { onDeshacer(entrada) },
                    )
                }
            }
        }
        // Si llegaron tantas como se pidieron, puede haber más viejas sin mostrar.
        if (ui.entradas.size >= ExpedienteRepository.LIMITE) {
            item(key = "tope") {
                Text(
                    "Se muestran los últimos ${ExpedienteRepository.LIMITE} movimientos.",
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
                    fontSize = 12.sp,
                    color = c.muted,
                )
            }
        }
    }
}

@Composable
private fun EncabezadoDia(texto: String) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().background(c.sunken)) {
        HorizontalDivider(color = c.borderSubtle)
        Text(
            texto,
            modifier = Modifier
                .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 6.dp)
                .semantics { heading() },
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = c.muted,
        )
        HorizontalDivider(color = c.borderSubtle)
    }
}

/** Una entrada: sello, «Nombre + frase», hora, y debajo sus campos, comentario y origen. */
@Composable
private fun EntradaFila(v: VistaEntrada, pie: @Composable () -> Unit = {}) {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .background(c.card)
            // Un solo bloque para el lector de pantalla: quién, qué, cuándo y los campos.
            .semantics(mergeDescendants = true) {}
            .padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Sello(v.iniciales, v.automatico)
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = c.fg, fontWeight = FontWeight.SemiBold)) { append(v.quien) }
                    append(" ")
                    append(v.frase)
                },
                modifier = Modifier.weight(1f).padding(top = 6.dp),
                fontSize = 15.sp,
                lineHeight = 20.sp,
                color = c.fg2,
            )
            if (v.hora.isNotBlank()) {
                Text(
                    v.hora,
                    modifier = Modifier.padding(top = 8.dp),
                    fontSize = 12.sp,
                    color = c.muted,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        val hayDetalle = v.campos.isNotEmpty() || v.comentario != null || v.textoSuelto != null || v.origen != null
        if (hayDetalle) {
            // Alineado con el texto, no con el sello (32 dp + 12 dp de hueco).
            Column(
                Modifier.fillMaxWidth().padding(start = 44.dp, top = 6.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                v.campos.forEach { CampoCambio(it) }
                v.comentario?.let { Comentario(it) }
                v.textoSuelto?.let { Text(it, fontSize = 13.sp, lineHeight = 19.sp, color = c.fg2) }
                // Una nota que aún no llegó lleva su línea en color de aviso (como en la muestra aprobada).
                v.origen?.let {
                    Text(it, fontSize = 12.sp, lineHeight = 17.sp, color = if (v.porEnviar) c.warningText else c.muted)
                }
            }
        }
    }
    // Fuera del bloque que lee el lector de pantalla: el botón se anuncia y se toca por separado.
    pie()
    HorizontalDivider(color = c.borderSubtle)
}

/**
 * Una nota que la cola sin conexión dejó de intentar y no llegó (el registro ya no existe, se
 * perdió el permiso…). Nada se borra solo: el texto sigue aquí y la persona decide.
 */
@Composable
private fun NotaPerdida(nota: NotaPendiente, onRecuperar: (String) -> Unit, onDescartar: (String) -> Unit) {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .background(c.warningSoft)
            .padding(horizontal = 16.dp, vertical = 14.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(HistorialCola.TITULO_PERDIDA, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.warningText)
        Text(HistorialCola.MENSAJE_PERDIDA, fontSize = 13.sp, lineHeight = 18.sp, color = c.warningText)
        Comentario(nota.texto)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxSecondaryButton(
                text = "Volver a escribirla",
                onClick = { onRecuperar(nota.id) },
                modifier = Modifier.weight(1f),
            )
            NxSecondaryButton(
                text = "Descartar",
                onClick = { onDescartar(nota.id) },
                modifier = Modifier.weight(1f),
                contentColor = c.muted,
            )
        }
    }
    HorizontalDivider(color = c.borderSubtle)
}

/** «Enviar ahora»: pide a la cola que reintente ya. Solo se ofrece con conexión. */
@Composable
private fun EnviarAhora(enCurso: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().background(c.card).padding(horizontal = 16.dp, vertical = 12.dp)) {
        NxSecondaryButton(
            text = "Enviar ahora",
            onClick = onClick,
            modifier = Modifier.fillMaxWidth(),
            loading = enCurso,
        )
    }
    HorizontalDivider(color = c.borderSubtle)
}

/** Iniciales en un círculo. El de Nexara va en el color de información. Es adorno: el nombre ya está en el texto. */
@Composable
private fun Sello(iniciales: String, automatico: Boolean) {
    val c = NxTheme.colors
    Box(
        Modifier
            .size(32.dp)
            .clip(CircleShape)
            .background(if (automatico) c.infoSoft else c.sunken)
            .then(if (automatico) Modifier else Modifier.border(1.dp, c.border, CircleShape))
            .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text(
            iniciales,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (automatico) c.info else c.fg2,
            maxLines = 1,
        )
    }
}

/** La etiqueta arriba y, debajo, «antes» tachado → «después» en negrita. Sin dato, lo dice con palabras. */
@Composable
private fun CampoCambio(campo: CampoHistorial) {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clearAndSetSemantics { contentDescription = HistorialRules.descripcionDeCampo(campo) },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(campo.etiqueta, fontSize = 12.sp, color = c.muted)
        Text(
            buildAnnotatedString {
                if (campo.antes != null) {
                    withStyle(SpanStyle(color = c.muted, textDecoration = TextDecoration.LineThrough)) {
                        append(campo.antes)
                    }
                } else {
                    withStyle(SpanStyle(color = c.muted)) { append(SIN_DATO) }
                }
                withStyle(SpanStyle(color = c.muted)) { append("  →  ") }
                withStyle(SpanStyle(color = c.fg, fontWeight = FontWeight.SemiBold)) {
                    append(campo.despues ?: SIN_DATO)
                }
            },
            fontSize = 13.sp,
            lineHeight = 19.sp,
        )
    }
}

private const val SIN_DATO = "Sin dato"

/** El texto de un comentario, en una caja hundida. */
@Composable
private fun Comentario(texto: String) {
    val c = NxTheme.colors
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(NxUi.Radius))
            .background(c.sunken)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Text(texto, fontSize = 15.sp, lineHeight = 20.sp, color = c.fg)
    }
}

// ── Cargando ────────────────────────────────────────────────────────────────

@Composable
private fun EsqueletoHistorial() {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .background(c.card)
            .clearAndSetSemantics {
                contentDescription = "Cargando el historial"
                liveRegion = LiveRegionMode.Polite
            },
    ) {
        listOf(0.62f, 0.44f, 0.55f, 0.38f).forEach { ancho ->
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NxSkeletonBlock(Modifier.width(32.dp), height = 32.dp, cornerRadius = 16.dp)
                Column(Modifier.weight(1f)) {
                    NxSkeletonBlock(Modifier.fillMaxWidth(ancho), height = 12.dp, cornerRadius = 6.dp)
                }
                NxSkeletonBlock(Modifier.width(48.dp), height = 12.dp, cornerRadius = 6.dp)
            }
            HorizontalDivider(color = c.borderSubtle)
        }
    }
}

// ── Pie: la nota ────────────────────────────────────────────────────────────

@Composable
private fun PieDeNota(ui: HistorialUi, onTexto: (String) -> Unit, onEnviar: () -> Unit) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().background(c.card)) {
        HorizontalDivider(color = c.borderSubtle)
        Column(
            Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ui.falloNota?.let { fallo ->
                Text(
                    HistorialFallos.mensajeDeNota(fallo),
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    fontSize = 13.sp,
                    lineHeight = 18.sp,
                    color = c.dangerText,
                )
            }
            // Sin señal no hay error: la nota se guarda en el teléfono. Se dice antes de escribir.
            if (!ui.enLinea && ui.falloNota == null) {
                Text(
                    HistorialCola.SIN_SENAL,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    color = c.warningText,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                NxFormTextField(
                    value = ui.nota,
                    onValueChange = onTexto,
                    label = "Escribe una nota",
                    // Hasta unas cuatro líneas y luego se desplaza dentro: una nota larga no se come la lista.
                    modifier = Modifier.weight(1f).heightIn(max = 136.dp),
                    error = HistorialRules.mensajeDeNota(ui.nota),
                    singleLine = false,
                    // Mientras viaja, el texto no se toca: lo que se escribiera se perdería al vaciarlo.
                    readOnly = ui.enviando,
                    imeAction = ImeAction.Default,
                )
                NxPrimaryButton(
                    text = "Agregar",
                    onClick = onEnviar,
                    modifier = Modifier.padding(top = 2.dp),
                    enabled = HistorialEstado.puedeEnviar(ui),
                    loading = ui.enviando,
                )
            }
        }
    }
}

// ── Entrada desde el detalle ────────────────────────────────────────────────

/**
 * La fila «Historial» del detalle de una actividad: abre [HistorialScreen]. Una sola pieza
 * para el detalle y para su pestaña «Historial».
 */
@Composable
fun HistorialEntrada(onAbrir: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    NxPanelShell(modifier = modifier, onClick = onAbrir) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 44.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            NxIconBadge(icon = Icons.Outlined.History, background = c.brandSoft, tint = c.brandText, size = 40.dp)
            Column(Modifier.weight(1f)) {
                Text("Historial", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
                Text(
                    "Quién cambió qué, con su antes y su después. Deja una nota.",
                    fontSize = 13.sp,
                    color = c.muted,
                )
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted)
        }
    }
}
