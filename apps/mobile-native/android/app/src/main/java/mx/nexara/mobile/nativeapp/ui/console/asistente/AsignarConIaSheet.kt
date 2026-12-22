package mx.nexara.mobile.nativeapp.ui.console.asistente

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.MicOff
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoOpcionDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.SucursalOpcionDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.Complejidad
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipCarousel
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSangrado
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/**
 * «Asignar con IA y por voz» (dirección v2, punto 4): una hoja con el micrófono grande (mantener para
 * hablar, deslizar arriba para manos libres, a un lado para cancelar, ondas en vivo) y un campo de texto;
 * transcribe, interpreta y enseña cada propuesta como tarjeta editable. «Asignar» crea con `POST activities`
 * (permisos de siempre). Sin IA, la hoja lo dice con el mensaje de la API y manda al formulario normal.
 *
 * @param onFormularioNormal abre «Asignar actividad» (el formulario de siempre): salida cuando la IA no está.
 * @param textoInicial un mensaje de chat o una nota que se interpreta al abrir («Crear actividad desde este mensaje»).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AsignarConIaSheet(
    onDismiss: () -> Unit,
    onFormularioNormal: () -> Unit,
    textoInicial: String = "",
    vm: AsistenteIaViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.abrir(textoInicial) }
    DisposableEffect(Unit) { onDispose { vm.cerrar() } }

    // Con UNA sola propuesta, «Asignar» queda fijo abajo de la hoja (siempre a la vista, sin buscarlo al final de
    // un formulario largo); con varias, cada tarjeta lleva el suyo y al final va el de todas.
    val conPropuestas = state.propuestas.isNotEmpty() && state.fase != FaseAsistente.VERIFICANDO && state.fase != FaseAsistente.NO_DISPONIBLE
    val unica = state.propuestas.singleOrNull()?.takeIf { conPropuestas && !it.yaCreada }
    NxSheet(
        onDismiss = onDismiss,
        titulo = if (state.paraMi) "Asignarme con IA" else "Asignar con IA",
        subtitulo = if (conPropuestas) "Revisa y corrige lo que haga falta" else "Dilo o escríbelo",
        abrirCompleta = true,
        etiquetaAccion = unica?.let { if (it.creacion is AsistenteIaRules.Creacion.Fallo) "Reintentar" else "Asignar" },
        onAccion = unica?.let { u -> { vm.crear(u.indice) } },
        accionHabilitada = unica?.let {
            state.fase == FaseAsistente.PROPUESTAS && AsistenteIaRules.bloqueos(it, vm.permitidosPara(it), state.paraMi, state.proyectos).isEmpty()
        } ?: true,
        accionCargando = unica?.creacion is AsistenteIaRules.Creacion.Creando,
        etiquetaCancelar = null,
    ) {
        when {
            state.fase == FaseAsistente.VERIFICANDO -> Verificando()
            state.fase == FaseAsistente.NO_DISPONIBLE -> NoDisponible(
                mensaje = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_IA, state.mensajeNoDisponible),
                onFormularioNormal = { onDismiss(); onFormularioNormal() },
                onReintentar = { vm.abrir(state.texto) },
            )
            // También mientras se graba o se piensa una respuesta: las tarjetas no desaparecen.
            conPropuestas -> Propuestas(state, vm, onDismiss, onFormularioNormal)
            else -> Entrada(state, vm, onCancelar = onDismiss)
        }
    }
}

// ── Estados simples ─────────────────────────────────────────────────────────

@Composable
private fun Verificando() {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(vertical = 8.dp)) {
        NxSkeletonBlock(Modifier.fillMaxWidth(), height = 96.dp, cornerRadius = 12.dp)
        NxSkeletonBlock(Modifier.fillMaxWidth(0.6f), height = 14.dp)
    }
}

@Composable
internal fun NoDisponible(mensaje: String, onFormularioNormal: () -> Unit, onReintentar: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(56.dp).background(NxColors.WarningSoft, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = NxColors.WarningText, modifier = Modifier.size(26.dp))
        }
        // La API a veces ya dice «La IA no está disponible…»: no se repite la frase como título y como cuerpo.
        val repite = mensaje.trim().startsWith("La IA no está disponible", ignoreCase = true)
        Text(
            if (repite) "Sin IA por ahora" else "La IA no está disponible",
            style = MaterialTheme.typography.titleMedium,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
        )
        Text(mensaje, style = MaterialTheme.typography.bodyLarge, color = NxColors.Fg2, textAlign = TextAlign.Center)
        NxPrimaryButton(text = "Asignar con el formulario normal", onClick = onFormularioNormal)
        TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
            Text("Reintentar", color = NxColors.BrandDark, style = MaterialTheme.typography.labelLarge)
        }
    }
}

// ── Entrada: micrófono y texto ──────────────────────────────────────────────

/** La caja del pedido. Con [AsistenteUiState.respondiendo] es la misma caja, para contestar lo que falta o corregir. */
@Composable
internal fun Entrada(state: AsistenteUiState, vm: AsistenteControl, onCancelar: (() -> Unit)? = null) {
    val respondiendo = state.respondiendo
    val context = LocalContext.current
    val haptics = rememberNxHaptics()
    var permisoPedido by remember { mutableStateOf(false) }
    var pidiendoEnContexto by remember { mutableStateOf(false) }
    var empezarAlConceder by remember { mutableStateOf(false) }

    val tienePermiso = { ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED }
    val lanzador = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        permisoPedido = true
        pidiendoEnContexto = false
        if (concedido) {
            vm.microfonoPermitido()
            if (empezarAlConceder) vm.empezarAGrabar(true)
        } else {
            vm.microfonoNegado()
        }
    }

    val grabando = state.fase == FaseAsistente.GRABANDO
    val ocupado = state.fase == FaseAsistente.TRANSCRIBIENDO || state.fase == FaseAsistente.PENSANDO

    // El primer toque explica para qué se pide el micrófono; el sistema pregunta después.
    val intentarGrabar: (Boolean) -> Boolean = intentar@{ manosLibres ->
        if (tienePermiso()) {
            vm.empezarAGrabar(manosLibres)
            return@intentar true
        }
        if (!permisoPedido) {
            pidiendoEnContexto = true
        } else {
            empezarAlConceder = true
            lanzador.launch(Manifest.permission.RECORD_AUDIO)
        }
        false
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
        if (pidiendoEnContexto) {
            ExplicacionMicrofono(
                onPermitir = {
                    empezarAlConceder = false
                    lanzador.launch(Manifest.permission.RECORD_AUDIO)
                },
                onAhoraNo = { pidiendoEnContexto = false },
            )
        }

        if (state.paraMi && !respondiendo) {
            Text(
                "Solo para ti: di qué vas a hacer, dónde y cuándo. Lo de otra persona lo asigna su encargado.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Fg2,
            )
        }
        // Escribir: siempre disponible, también sin micrófono.
        OutlinedTextField(
            value = state.texto,
            onValueChange = { vm.escribir(it) },
            enabled = !grabando && !ocupado,
            modifier = Modifier.fillMaxWidth().heightIn(min = if (respondiendo) 64.dp else 112.dp),
            placeholder = {
                Text(
                    when {
                        respondiendo -> "Contesta o corrige aquí"
                        state.paraMi -> "Ej.: ${AsistenteIaRules.EJEMPLO_PARA_MI}"
                        else -> "Ej.: ${AsistenteIaRules.EJEMPLOS[0]}"
                    },
                    color = NxColors.Muted,
                )
            },
            textStyle = MaterialTheme.typography.bodyLarge,
            shape = NxShapes.Field,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NxColors.Brand,
                unfocusedBorderColor = NxColors.BorderStrong,
                focusedContainerColor = NxColors.Card,
                unfocusedContainerColor = NxColors.Card,
                cursorColor = NxColors.Brand,
                // Mientras se transcribe o la IA piensa el campo no se edita, pero lo dicho se sigue leyendo (no gris de «apagado»).
                disabledTextColor = NxColors.Slate,
                disabledBorderColor = NxColors.BorderStrong,
                disabledContainerColor = NxColors.Card,
                disabledPlaceholderColor = NxColors.Muted,
            ),
        )

        // El micrófono y su estado. El botón queda SIEMPRE en su sitio mientras se graba con el dedo puesto: si la
        // grabación lo cambiara por otra cosa, el gesto de mantener se cancelaría al instante y soltaría solo.
        // Solo se va cuando ya no hace falta (manos libres, transcribiendo, pensando).
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when {
                grabando -> Grabando(state, onTerminar = { haptics.exito(); vm.terminarDeGrabar() }, onCancelar = { vm.cancelarGrabacion() })
                state.fase == FaseAsistente.TRANSCRIBIENDO -> Trabajando("Transcribiendo…", "Pasando tu voz a texto")
                state.fase == FaseAsistente.PENSANDO && respondiendo -> Trabajando("Pensando…", "Corrigiendo las propuestas con lo que dijiste")
                state.fase == FaseAsistente.PENSANDO -> Pensando()
            }
            if (!ocupado && !(grabando && state.bloqueado)) {
                BotonMicrofono(
                    grabando = grabando,
                    bloqueado = state.bloqueado,
                    onInicio = { intentarGrabar(false) },
                    onSoltar = { vm.terminarDeGrabar() },
                    onBloquear = { haptics.umbral(); vm.bloquearGrabacion() },
                    onCancelar = { haptics.rechazo(); vm.cancelarGrabacion() },
                    onAlternar = { intentarGrabar(true) },
                )
                if (!grabando) {
                    Text(
                        "Mantén para hablar · desliza arriba para manos libres",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }

        state.mensajeFalla?.let { Falla(state, onAjustes = { abrirAjustes(context) }) }

        if (!grabando && !ocupado) {
            NxPrimaryButton(
                text = when {
                    state.falla == AsistenteIaRules.Falla.SIN_CONEXION -> "Reintentar"
                    respondiendo -> "Enviar"
                    else -> "Pedir propuesta"
                },
                onClick = { vm.interpretar() },
                enabled = AsistenteIaRules.textoParaMandar(state.texto, respondiendo) != null && !state.hayCreacionEnCurso,
                icon = Icons.Outlined.AutoAwesome,
            )
            if (!respondiendo) {
                Text(
                    "La IA solo propone: no se crea nada hasta que toques «Asignar».",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            // La hoja se cierra también con un texto «Cancelar» (como el resto de hojas), no solo arrastrándola.
            if (onCancelar != null) {
                TextButton(onClick = onCancelar, modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil)) {
                    Text("Cancelar", color = NxColors.Fg2, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun ExplicacionMicrofono(onPermitir: () -> Unit, onAhoraNo: () -> Unit) {
    NxCard(color = NxColors.InfoSoft, borderColor = NxColors.Info.copy(alpha = 0.3f)) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Para dictar necesito el micrófono", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(
                "Solo se usa mientras mantienes el botón. Tu voz se pasa a texto y no se guarda.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxPrimaryButton(text = "Permitir micrófono", onClick = onPermitir, modifier = Modifier.weight(1f))
                NxSecondaryButton(text = "Ahora no", onClick = onAhoraNo)
            }
        }
    }
}

@Composable
private fun Falla(state: AsistenteUiState, onAjustes: () -> Unit) {
    val sinMic = state.falla == AsistenteIaRules.Falla.SIN_MICROFONO
    val sinRed = state.falla == AsistenteIaRules.Falla.SIN_CONEXION
    NxCard(
        color = if (sinRed || sinMic) NxColors.WarningSoft else NxColors.DangerSoft,
        borderColor = (if (sinRed || sinMic) NxColors.Warning else NxColors.Danger).copy(alpha = 0.35f),
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
            Icon(
                when {
                    sinMic -> Icons.Outlined.MicOff
                    sinRed -> Icons.Outlined.WifiOff
                    else -> Icons.Outlined.ErrorOutline
                },
                contentDescription = null,
                tint = if (sinRed || sinMic) NxColors.WarningText else NxColors.DangerText,
                modifier = Modifier.size(22.dp),
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(state.mensajeFalla.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                if (sinMic && state.microfonoNegado) {
                    TextButton(onClick = onAjustes, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                        Text("Abrir ajustes", color = NxColors.WarningText, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }
}

private fun abrirAjustes(context: Context) {
    val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { (context as? Activity)?.startActivity(i) ?: context.startActivity(i) }
}

@Composable
private fun Trabajando(titulo: String, detalle: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 3.dp, color = NxColors.Brand)
        Column {
            Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}

@Composable
private fun Pensando() {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Trabajando("Pensando…", "Armando la propuesta")
        NxCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxSkeletonBlock(Modifier.fillMaxWidth(0.7f), height = 18.dp)
                NxSkeletonBlock(Modifier.fillMaxWidth(), height = 14.dp)
                NxSkeletonBlock(Modifier.fillMaxWidth(0.85f), height = 14.dp)
                NxSkeletonBlock(Modifier.fillMaxWidth(0.5f), height = 14.dp)
            }
        }
    }
}

// ── Micrófono ───────────────────────────────────────────────────────────────

@Composable
internal fun Grabando(state: AsistenteUiState, onTerminar: () -> Unit, onCancelar: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite; contentDescription = "Grabando, ${AsistenteIaRules.temporizador(state.msGrabados)}" },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(10.dp).background(NxColors.Danger, CircleShape))
            Text(
                AsistenteIaRules.temporizador(state.msGrabados),
                style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                color = NxColors.Slate,
            )
        }
        Ondas(state.ondas)
        if (state.bloqueado) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                NxSecondaryButton(text = "Cancelar", onClick = onCancelar, icon = Icons.Default.Close)
                NxPrimaryButton(text = "Terminar", onClick = onTerminar, icon = Icons.Default.Check, modifier = Modifier)
            }
            Text("Manos libres: toca «Terminar» cuando acabes.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        } else {
            // El dedo sigue en el botón (abajo): la hoja lo enseña como tope de gesto.
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Default.Lock, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(16.dp))
                Text("Desliza arriba para manos libres · a un lado para cancelar", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            Text("Suelta para transcribir", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        }
    }
}

@Composable
private fun Ondas(niveles: List<Float>) {
    val c = NxTheme.colors
    Canvas(Modifier.fillMaxWidth().height(56.dp)) {
        val n = niveles.size
        val hueco = 3.dp.toPx()
        val ancho = ((size.width - hueco * (n - 1)) / n).coerceAtLeast(2f)
        niveles.forEachIndexed { i, nivel ->
            val alto = (size.height * nivel).coerceAtLeast(4.dp.toPx())
            drawRoundRect(
                color = c.brand,
                topLeft = Offset(i * (ancho + hueco), (size.height - alto) / 2f),
                size = Size(ancho, alto),
                cornerRadius = CornerRadius(ancho / 2f),
            )
        }
    }
}

/**
 * El micrófono de 72: mantener graba; soltar transcribe; deslizar arriba bloquea (manos libres); a un
 * lado cancela. Para TalkBack (que no puede mantener) un doble toque empieza directamente en manos libres.
 */
@Composable
private fun BotonMicrofono(
    grabando: Boolean,
    bloqueado: Boolean,
    onInicio: () -> Boolean,
    onSoltar: () -> Unit,
    onBloquear: () -> Unit,
    onCancelar: () -> Unit,
    onAlternar: () -> Unit,
) {
    val densidad = LocalDensity.current
    val inicio by rememberUpdatedState(onInicio)
    val soltar by rememberUpdatedState(onSoltar)
    val bloquear by rememberUpdatedState(onBloquear)
    val cancelar by rememberUpdatedState(onCancelar)
    Box(
        Modifier
            .size(72.dp)
            .clip(CircleShape)
            // En reposo es un botón suave con aro de marca (el único primario de la hoja es «Pedir propuesta»);
            // grabando se pone rojo.
            .background(if (grabando) NxColors.Danger else NxColors.BrandSoft, CircleShape)
            .then(if (grabando) Modifier else Modifier.border(2.dp, NxColors.Brand, CircleShape))
            .semantics(mergeDescendants = true) {
                contentDescription = "Dictar el encargo"
                onClick(label = "Empezar a grabar en manos libres") { onAlternar(); true }
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    if (!inicio()) return@awaitEachGesture
                    var bloqueada = false
                    var cancelada = false
                    while (true) {
                        val evento = awaitPointerEventSafe() ?: break
                        val cambio = evento.changes.firstOrNull() ?: break
                        val dx = with(densidad) { (cambio.position.x - down.position.x).toDp().value }
                        val dy = with(densidad) { (cambio.position.y - down.position.y).toDp().value }
                        when (AsistenteIaRules.gestoDeMicrofono(dx, dy)) {
                            AsistenteIaRules.GestoMicrofono.CANCELAR -> if (!cancelada && !bloqueada) {
                                cancelada = true
                                cancelar()
                                cambio.consume()
                                break
                            }
                            AsistenteIaRules.GestoMicrofono.BLOQUEAR -> if (!bloqueada) {
                                bloqueada = true
                                bloquear()
                            }
                            AsistenteIaRules.GestoMicrofono.MANTENER -> Unit
                        }
                        if (!cambio.pressed) break
                        cambio.consume()
                    }
                    if (!bloqueada && !cancelada) soltar()
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(if (grabando && bloqueado) Icons.Default.Stop else Icons.Default.Mic, contentDescription = null, tint = if (grabando) Color.White else NxColors.BrandDark, modifier = Modifier.size(34.dp))
    }
}

private suspend fun androidx.compose.ui.input.pointer.AwaitPointerEventScope.awaitPointerEventSafe() =
    try { awaitPointerEvent() } catch (e: kotlinx.coroutines.CancellationException) { null }

// ── Propuestas ──────────────────────────────────────────────────────────────

/** Lo que la persona ha dicho en este pedido, para no perder de vista qué se está completando. */
@Composable
private fun LoQueDijiste(state: AsistenteUiState) {
    val dicho = state.conversacion.filter { it.de == "persona" }
    if (dicho.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Etiqueta("Lo que dijiste")
        dicho.forEach { Text(it.texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2, maxLines = 4, overflow = TextOverflow.Ellipsis) }
    }
}

/** Lo que falta, con palabras y respuestas que se tocan; también se puede escribir en la caja de abajo. */
@Composable
private fun PreguntasDelPedido(state: AsistenteUiState, vm: AsistenteControl, abiertas: List<AsistenteIaRules.Pregunta>) {
    val fondo = NxColors.InfoSoft
    val habilitado = state.fase == FaseAsistente.PROPUESTAS && !state.hayCreacionEnCurso
    NxCard(color = fondo, borderColor = NxColors.Info.copy(alpha = 0.3f), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Me falta saber", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            abiertas.forEach { q ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(q.texto, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                    if (!q.obligatoria) Text("Puedes asignarla sin contestar esto.", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                    if (q.opciones.isNotEmpty()) {
                        NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = fondo) {
                            q.opciones.forEach { opcion ->
                                NxFilterChip(
                                    selected = AsistenteIaRules.opcionPuesta(state.texto, q, opcion, abiertas),
                                    enabled = habilitado,
                                    onClick = { vm.tocarOpcion(q, opcion) },
                                    label = { Text(opcion, maxLines = 1) },
                                )
                            }
                        }
                    }
                }
            }
            if (abiertas.size > 1) {
                Text("Toca o escribe todas tus respuestas y mándalas juntas.", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            }
        }
    }
}

/** «Asignar 1 de 2» y, debajo, qué le falta a cada una. */
@Composable
private fun CrearTodas(state: AsistenteUiState, vm: AsistenteControl) {
    val resumen = AsistenteIaRules.resumenCrear(state.propuestas, vm::permitidosPara, state.paraMi, state.proyectos)
    if (resumen.pendientes == 0 && !state.hayCreacionEnCurso) return
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        NxPrimaryButton(
            text = if (state.hayCreacionEnCurso) "Asignando…" else AsistenteIaRules.etiquetaCrearTodas(resumen),
            onClick = { vm.crearListas() },
            enabled = resumen.listas.isNotEmpty() && state.fase == FaseAsistente.PROPUESTAS,
            loading = state.hayCreacionEnCurso,
        )
        resumen.faltan.forEach { (quien, motivo) ->
            Text("$quien: $motivo", style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
    }
}

@Composable
internal fun Propuestas(state: AsistenteUiState, vm: AsistenteControl, onDismiss: () -> Unit, onFormularioNormal: () -> Unit) {
    val hoy = remember { NxFormat.hoyMexico() }
    val respondiendo = state.respondiendo && !state.todasCreadas
    val abiertas = AsistenteIaRules.preguntasAbiertas(state.preguntas, state.propuestas)
    // Si la API preguntó algo, la caja va arriba, junto a las preguntas; si no, abajo, solo para corregir. No cambia de
    // lugar aunque las preguntas se vayan resolviendo en las tarjetas.
    val cajaArriba = state.preguntas.isNotEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        if (state.respondiendo) LoQueDijiste(state)
        state.aclaracion?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        }
        if (respondiendo && abiertas.isNotEmpty()) PreguntasDelPedido(state, vm, abiertas)
        if (respondiendo && cajaArriba) Entrada(state, vm)
        state.propuestas.forEachIndexed { i, p ->
            key(p.indice) {
                TarjetaPropuesta(
                    p = p,
                    posicion = i + 1,
                    total = state.propuestas.size,
                    personas = state.personas,
                    clientes = state.clientes,
                    proyectos = state.proyectos,
                    sucursales = state.sucursales,
                    tiposPermitidos = vm.permitidosPara(p),
                    hoy = hoy,
                    vm = vm,
                    paraMi = state.paraMi,
                    ocupado = state.fase != FaseAsistente.PROPUESTAS,
                )
            }
        }
        if (state.propuestas.size > 1) CrearTodas(state, vm)
        if (respondiendo && !cajaArriba) Entrada(state, vm)
        if (state.todasCreadas) {
            NxCard(color = NxColors.SuccessSoft, borderColor = NxColors.Success.copy(alpha = 0.3f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Check, contentDescription = null, tint = NxColors.SuccessText)
                    Text(
                        if (state.propuestas.size == 1) "Listo: la actividad quedó asignada." else "Listo: ${state.propuestas.size} actividades asignadas.",
                        style = MaterialTheme.typography.titleSmall,
                        color = NxColors.Slate,
                    )
                }
            }
            NxPrimaryButton(text = "Cerrar", onClick = onDismiss)
            if (state.conChat) EmpezarOtroPedido(state, vm)
        } else {
            if (state.conChat) {
                EmpezarOtroPedido(state, vm)
            } else {
                TextButton(onClick = { vm.volverAEscribir() }, modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil)) {
                    Text("Cambiar lo que dije", color = NxColors.BrandDark, style = MaterialTheme.typography.labelLarge)
                }
            }
            TextButton(
                onClick = { onDismiss(); onFormularioNormal() },
                modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
            ) {
                Text("Mejor con el formulario normal", color = NxColors.Fg2, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@Composable
private fun EmpezarOtroPedido(state: AsistenteUiState, vm: AsistenteControl) {
    NxSecondaryButton(text = "Empezar otro pedido", onClick = { vm.nuevoPedido() }, enabled = !state.hayCreacionEnCurso, modifier = Modifier.fillMaxWidth())
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TarjetaPropuesta(
    p: AsistenteIaRules.Propuesta,
    /** Su lugar en la lista, desde 1. */
    posicion: Int,
    total: Int,
    personas: List<PersonaAsignableDto>,
    clientes: List<ReferenciaDto>,
    proyectos: List<ProyectoOpcionDto>,
    sucursales: List<SucursalOpcionDto>,
    tiposPermitidos: List<String>?,
    hoy: LocalDate,
    vm: AsistenteControl,
    /** Autoasignación (3.17): responsable fijo, tiempo del sistema, sin complejidad, equipo ni herramientas. */
    paraMi: Boolean = false,
    /** Se está grabando o pensando una respuesta: la tarjeta se puede corregir, pero no crear. */
    ocupado: Boolean = false,
) {
    val bloqueos = remember(p, tiposPermitidos, paraMi, proyectos) { AsistenteIaRules.bloqueos(p, tiposPermitidos, paraMi, proyectos) }
    val bloqueada = p.yaCreada
    var selector by remember { mutableStateOf<Selector?>(null) }
    var fechaAbierta by remember { mutableStateOf(false) }
    var horaAbierta by remember { mutableStateOf(false) }
    var cambiandoTipo by remember { mutableStateOf(false) }
    val tipos = AsistenteIaRules.tiposParaElegir(tiposPermitidos, vm.tiposQueCrea(), p.tipo)
    // «Proyectos · Instalación»: el tipo ya viene dado por el cliente; los chips salen solo si lo quieren cambiar.
    val tipoNombre = AsistenteIaRules.tipoNombreVigente(p)
    val eligeTipo = tipoNombre == null || cambiandoTipo

    // Una sola propuesta va directo sobre la hoja (una caja dentro de otra era ruido); con varias, cada una en su tarjeta.
    val envolver: @Composable (@Composable () -> Unit) -> Unit = { cuerpo ->
        if (total > 1) NxCard(contentPadding = PaddingValues(0.dp)) { Box(Modifier.padding(16.dp)) { cuerpo() } } else cuerpo()
    }
    var masOpciones by remember { mutableStateOf(false) }
    envolver {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (total > 1) Text("Actividad $posicion de $total", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            CampoTexto(p.titulo, "Título", !bloqueada, minLineas = 1) { v -> vm.editar(p.indice) { it.copy(titulo = v) } }

            if (eligeTipo) {
                Etiqueta("Tipo")
                NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                    tipos.forEach { t ->
                        NxFilterChip(
                            selected = t == p.tipo,
                            enabled = !bloqueada,
                            onClick = { vm.editar(p.indice) { AsistenteIaRules.conTipo(it, t) } },
                            label = { Text(CoreActivityKinds.meta(t)?.title ?: t, maxLines = 1) },
                        )
                    }
                }
            }
            if (p.razon.isNotBlank()) Text(p.razon, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            if (eligeTipo && p.tipo == CoreActivityKinds.SERVICIO) {
                NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                    AsistenteIaRules.TIPOS_SERVICIO.forEach { (id, label) ->
                        NxFilterChip(selected = p.subtipo == id, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(subtipo = id) } }, label = { Text(label) })
                    }
                }
            }

            val delCliente = AsistenteIaRules.proyectosPara(p, proyectos)
            val traslado = AsistenteIaRules.textoTraslado(p)
            val conRenglonProyecto = AsistenteIaRules.muestraProyecto(p, proyectos)
            val conRenglonLugar = AsistenteIaRules.muestraLugar(p, sucursales)
            NxGrupo(color = NxColors.Surface) {
                if (!eligeTipo) {
                    NxFila(principal = "Tipo", secundario = tipoNombre, onClick = if (bloqueada) null else ({ cambiandoTipo = true }))
                }
                if (p.tipo == CoreActivityKinds.TAREA && (eligeTipo || p.subtipo.isNullOrBlank())) {
                    NxFila(
                        principal = "Qué tarea",
                        secundario = p.subtipo ?: "Elegir…",
                        onClick = if (bloqueada) null else ({ selector = Selector.Tarea }),
                    )
                }
                // Con su cara cuando ya se sabe quién es: asignar es a una persona, y así se ve de un vistazo que la IA eligió bien.
                val responsable = personas.firstOrNull { it.id == p.responsableId }
                NxFila(
                    principal = "Para",
                    secundario = if (paraMi) {
                        "Para ti" + (p.responsableNombre?.let { " · $it" } ?: "")
                    } else {
                        p.responsableNombre ?: p.textoResponsable?.let { "Dijiste «$it»: elegir…" } ?: "Elegir…"
                    },
                    onClick = if (bloqueada || paraMi) null else ({ selector = Selector.Persona }),
                    flecha = !paraMi && !bloqueada,
                    inicio = p.responsableNombre?.let { nombre ->
                        { NxAvatar(nombre, fotoUrl = responsable?.avatarUrl, lado = 40.dp, semilla = p.responsableId?.toString()) }
                    },
                )
                NxFila(
                    principal = "Cliente",
                    secundario = p.clienteNombre ?: p.clienteNuevo?.let { "«$it» no está registrado" } ?: p.textoCliente ?: "Sin cliente",
                    onClick = if (bloqueada || clientes.isEmpty()) null else ({ selector = Selector.Cliente }),
                    separador = conRenglonProyecto || conRenglonLugar || p.sistema != null || traslado != null,
                )
                if (conRenglonProyecto) {
                    NxFila(
                        principal = "Proyecto",
                        secundario = p.proyectoNombre ?: when {
                            p.proyectoId != null -> "Proyecto elegido"
                            delCliente.isEmpty() -> "Sin proyectos en la lista"
                            else -> "Elegir…"
                        },
                        onClick = if (bloqueada || (delCliente.isEmpty() && p.proyectoId == null)) null else ({ selector = Selector.Proyecto }),
                        separador = conRenglonLugar || p.sistema != null || traslado != null,
                    )
                }
                if (conRenglonLugar) {
                    NxFila(
                        principal = "Sucursal o lugar",
                        secundario = p.lugar ?: "Elegir…",
                        onClick = if (bloqueada) null else ({ selector = Selector.Lugar }),
                        separador = p.sistema != null || traslado != null,
                    )
                }
                p.sistema?.let { NxFila(principal = "Sistema", secundario = it, flecha = false, separador = traslado != null) }
                traslado?.let { NxFila(principal = "Traslado", secundario = it, flecha = false, separador = false, maxLineasSecundario = 3) }
            }
            Etiqueta("Cuándo")
            NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                val esHoy = p.dia == hoy.toString()
                val esManana = p.dia == hoy.plusDays(1).toString()
                NxFilterChip(selected = esHoy, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(dia = hoy.toString()) } }, label = { Text("Hoy") })
                NxFilterChip(selected = esManana, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(dia = hoy.plusDays(1).toString()) } }, label = { Text("Mañana") })
                NxFilterChip(
                    selected = !esHoy && !esManana && p.dia != null,
                    enabled = !bloqueada,
                    onClick = { fechaAbierta = true },
                    label = { Text(if (!esHoy && !esManana && p.dia != null) AsistenteIaRules.textoCuando(p.dia, null, hoy) else "Otra fecha") },
                )
                NxFilterChip(selected = p.hora != null, enabled = !bloqueada, onClick = { horaAbierta = true }, label = { Text(p.hora?.let { "A las $it" } ?: "Elegir hora") })
            }

            if (paraMi) {
                // Como el formulario de autoasignación: el tiempo y la entrega salen del título al crearla.
                Text(
                    "Tiempo: " + (p.duracionMin?.let { AsistenteIaRules.textoDuracion(it) + " · " } ?: "") + "lo fija el sistema",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
            } else {
            Etiqueta("Cuánto tiempo")
            NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                AsistenteIaRules.DURACIONES_MIN.forEach { m ->
                    NxFilterChip(selected = p.duracionMin == m, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(duracionMin = m) } }, label = { Text(AsistenteIaRules.textoDuracion(m)) })
                }
            }
            p.duracionDetalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            }
            if (!paraMi && AsistenteIaRules.pideMotivoDeTiempo(p)) {
                CampoTexto(p.motivoCambioTiempo, "¿Por qué cambias el tiempo?", !bloqueada, minLineas = 1) { v -> vm.editar(p.indice) { it.copy(motivoCambioTiempo = v) } }
            }

            // Lo que casi nunca se toca va plegado, con su resumen a la vista: menos filas de chips en la hoja.
            val resumenMas = listOfNotNull(
                Complejidad.NIVELES.firstOrNull { it.id == p.complejidad }?.takeIf { !paraMi }?.label?.let { "Complejidad $it".lowercase().replaceFirstChar { c -> c.uppercase() } },
                CoreActivityKinds.PRIORIDADES.firstOrNull { it.value == p.prioridad }?.label?.let { "prioridad ${it.lowercase()}" },
            ).joinToString(" · ")
            TextButton(
                onClick = { masOpciones = !masOpciones },
                modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
            ) {
                Text(
                    if (masOpciones) "Menos opciones" else "Más opciones" + if (resumenMas.isNotBlank()) " · $resumenMas" else "",
                    color = NxColors.BrandDark,
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                )
            }
            if (masOpciones) {
                if (!paraMi) {
                Etiqueta("Complejidad")
                NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                    Complejidad.NIVELES.forEach { n ->
                        NxFilterChip(selected = p.complejidad == n.id, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(complejidad = n.id) } }, label = { Text(n.label) })
                    }
                }
                }
                Etiqueta("Prioridad")
                NxChipCarousel(contentPadding = PaddingValues(0.dp), fade = NxColors.Card) {
                    CoreActivityKinds.PRIORIDADES.forEach { pr ->
                        NxFilterChip(selected = p.prioridad == pr.value, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(prioridad = pr.value) } }, label = { Text(pr.label) })
                    }
                }
                CampoTexto(p.indicaciones, "Indicaciones (opcional)", !bloqueada, minLineas = 2) { v -> vm.editar(p.indice) { it.copy(indicaciones = v) } }
            }

            if (!paraMi && p.herramientas.isNotEmpty()) Text("Lleva: ${p.herramientas.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            if (!paraMi && p.ayudantes.isNotEmpty()) Text("Con: ${p.ayudantes.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            Text("Queda en: ${AsistenteIaRules.quedaEn(p)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            AsistenteIaRules.avisosVisibles(p).forEach { aviso ->
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Top) {
                    Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = NxColors.WarningText, modifier = Modifier.size(16.dp).padding(top = 2.dp))
                    Text(aviso, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                }
            }

            // El pie: lo que impide crearla, o el botón.
            when (val c = p.creacion) {
                is AsistenteIaRules.Creacion.Creada -> {
                    NxStatusChip("Asignada", NxTone.Success, Icons.Default.Check)
                    p.avisoPosterior?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
                }
                AsistenteIaRules.Creacion.EnCola -> NxStatusChip("Guardada: se envía al volver la señal", NxTone.Warning)
                else -> {
                    if (c is AsistenteIaRules.Creacion.Fallo) Text(c.mensaje, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    if (bloqueos.isNotEmpty()) {
                        bloqueos.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
                    }
                    // La IA no entendió de qué es: se responde aquí mismo y se reinterpreta solo esta propuesta.
                    if (AsistenteIaRules.dudaPendiente(p) != null) {
                        var respuesta by remember(p.indice, p.duda) { mutableStateOf("") }
                        CampoTexto(respuesta, "Tu respuesta", !p.aclarando, minLineas = 1) { respuesta = it.take(500) }
                        p.falloAclaracion?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
                        NxPrimaryButton(
                            text = if (p.aclarando) "Entendiendo…" else "Responder",
                            onClick = { vm.aclarar(p.indice, respuesta) },
                            enabled = respuesta.isNotBlank() && !p.aclarando,
                            loading = p.aclarando,
                        )
                    }
                    // Una sola propuesta: el botón vive fijo en la hoja (ver AsignarConIaSheet). Con varias, el principal es el de todas.
                    if (total > 1) {
                        NxSecondaryButton(
                            text = if (c is AsistenteIaRules.Creacion.Fallo) "Reintentar" else "Asignar solo esta",
                            onClick = { vm.crear(p.indice) },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = bloqueos.isEmpty() && !ocupado,
                            loading = c is AsistenteIaRules.Creacion.Creando,
                        )
                    }
                }
            }
        }
    }

    when (selector) {
        Selector.Persona -> SelectorDialog(
            titulo = "¿A quién se la asignas?",
            opciones = personas.map { it.id to it.nombre },
            onElegir = { id -> personas.firstOrNull { it.id == id }?.let { vm.elegirPersona(p.indice, it) }; selector = null },
            onCerrar = { selector = null },
        )
        Selector.Cliente -> SelectorDialog(
            titulo = "Cliente",
            opciones = clientes.map { it.id to it.nombre },
            opcionVacia = "Sin cliente",
            onElegir = { id -> vm.elegirCliente(p.indice, clientes.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
        )
        Selector.Proyecto -> SelectorDialog(
            titulo = "Proyecto",
            // Sin cliente puesto salen los de todos: con su cliente se sabe de quién es cada uno.
            opciones = AsistenteIaRules.proyectosPara(p, proyectos).map { it.id to (if (p.clienteId == null && !it.clienteNombre.isNullOrBlank()) "${it.nombre} · ${it.clienteNombre}" else it.nombre) },
            opcionVacia = "Sin proyecto",
            onElegir = { id -> vm.elegirProyecto(p.indice, proyectos.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
        )
        Selector.Lugar -> SelectorDialog(
            titulo = "Sucursal o lugar",
            opciones = AsistenteIaRules.sucursalesPara(p, sucursales).map { it.id to it.nombre },
            opcionVacia = "Sin lugar",
            onElegir = { id -> vm.elegirLugar(p.indice, sucursales.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
            onEscribir = { vm.elegirLugar(p.indice, null, it); selector = null },
        )
        Selector.Tarea -> SelectorDialog(
            titulo = "¿Qué tarea es?",
            opciones = CoreActivityKinds.TAREA_TIPOS.mapIndexed { i, t -> i.toLong() to t.label },
            onElegir = { i -> vm.editar(p.indice) { it.copy(subtipo = CoreActivityKinds.TAREA_TIPOS.getOrNull(i.toInt())?.label) }; selector = null },
            onCerrar = { selector = null },
        )
        null -> Unit
    }

    if (fechaAbierta) {
        val estado = rememberDatePickerState(
            initialSelectedDateMillis = (p.dia?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: hoy)
                .atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
        )
        DatePickerDialog(
            onDismissRequest = { fechaAbierta = false },
            confirmButton = {
                TextButton(onClick = {
                    estado.selectedDateMillis?.let { ms ->
                        val d = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate()
                        vm.editar(p.indice) { it.copy(dia = d.toString()) }
                    }
                    fechaAbierta = false
                }) { Text("Listo") }
            },
            dismissButton = { TextButton(onClick = { fechaAbierta = false }) { Text("Cancelar") } },
        ) { DatePicker(state = estado) }
    }
    if (horaAbierta) {
        val (h, m) = (p.hora ?: CoreActivityKinds.horaDeOficina()).split(":").let { (it.getOrNull(0)?.toIntOrNull() ?: 10) to (it.getOrNull(1)?.toIntOrNull() ?: 0) }
        val estado = rememberTimePickerState(initialHour = h, initialMinute = m, is24Hour = true)
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { horaAbierta = false },
            confirmButton = {
                TextButton(onClick = {
                    vm.editar(p.indice) { it.copy(hora = "%02d:%02d".format(estado.hour, estado.minute), horaDicha = true, dia = it.dia ?: hoy.toString()) }
                    horaAbierta = false
                }) { Text("Listo") }
            },
            dismissButton = { TextButton(onClick = { horaAbierta = false }) { Text("Cancelar") } },
            text = { TimePicker(state = estado) },
        )
    }
}

private enum class Selector { Persona, Cliente, Proyecto, Lugar, Tarea }

@Composable
private fun Etiqueta(texto: String) {
    Text(texto, style = MaterialTheme.typography.titleSmall, color = NxColors.Fg2)
}

@Composable
private fun CampoTexto(valor: String, etiqueta: String, habilitado: Boolean, minLineas: Int, onCambio: (String) -> Unit) {
    OutlinedTextField(
        value = valor,
        onValueChange = onCambio,
        enabled = habilitado,
        label = { Text(etiqueta) },
        modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
        minLines = minLineas,
        textStyle = MaterialTheme.typography.bodyLarge,
        shape = NxShapes.Field,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = NxColors.Brand,
            unfocusedBorderColor = NxColors.BorderStrong,
            focusedContainerColor = NxColors.Card,
            unfocusedContainerColor = NxColors.Card,
            cursorColor = NxColors.Brand,
        ),
    )
}

/** Elegir de una lista con búsqueda: personas, clientes, proyectos, tipos de tarea. Con [onEscribir] también vale lo escrito (un lugar sin registrar). */
@Composable
private fun SelectorDialog(
    titulo: String,
    opciones: List<Pair<Long, String>>,
    onElegir: (Long) -> Unit,
    onCerrar: () -> Unit,
    opcionVacia: String? = null,
    onEscribir: ((String) -> Unit)? = null,
) {
    var consulta by remember { mutableStateOf("") }
    val visibles = remember(opciones, consulta) {
        val q = mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.normalizar(consulta)
        opciones.filter { q.isEmpty() || mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.normalizar(it.second).contains(q) }
    }
    Dialog(onDismissRequest = onCerrar) {
        androidx.compose.material3.Surface(shape = NxShapes.Card, color = NxColors.Card) {
            Column(Modifier.padding(vertical = 16.dp)) {
                Text(titulo, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, modifier = Modifier.padding(horizontal = 16.dp))
                if (opciones.size > 8 || onEscribir != null) {
                    OutlinedTextField(
                        value = consulta,
                        onValueChange = { consulta = it },
                        placeholder = { Text(if (onEscribir != null) "Busca o escribe el lugar" else "Buscar") },
                        singleLine = true,
                        shape = NxShapes.Field,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    if (onEscribir != null && consulta.isNotBlank()) {
                        item { NxFila(principal = "Usar «${consulta.trim()}»", onClick = { onEscribir(consulta) }, flecha = false) }
                    }
                    if (opcionVacia != null) item { NxFila(principal = opcionVacia, onClick = { onElegir(0L) }, flecha = false, negrita = false) }
                    items(visibles, key = { it.first }) { (id, nombre) ->
                        NxFila(principal = nombre, onClick = { onElegir(id) }, flecha = false, negrita = false)
                    }
                }
                TextButton(onClick = onCerrar, modifier = Modifier.align(Alignment.End).padding(horizontal = 8.dp)) { Text("Cancelar") }
            }
        }
    }
}
