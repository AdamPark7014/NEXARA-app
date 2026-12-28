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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.AltasDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoOpcionDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TiposActividadRules
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.SucursalOpcionDto
import mx.nexara.mobile.nativeapp.ui.chat.EstadoPresencia
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente
import mx.nexara.mobile.nativeapp.ui.console.activities.Complejidad
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipCarousel
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.theme.InterTight
import mx.nexara.mobile.nativeapp.ui.enterprise.NxHojaCuando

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
    // Al pedir, el micrófono y «Pedir propuesta» quedan fijos abajo; arriba Nexi, el campo y los ejemplos.
    val pidiendo = !conPropuestas && state.fase != FaseAsistente.VERIFICANDO && state.fase != FaseAsistente.NO_DISPONIBLE
    val microfono = rememberMicrofonoDeEntrada(vm)
    NxSheet(
        onDismiss = onDismiss,
        titulo = if (state.paraMi) "Asignarme con IA" else "Asignar con IA",
        subtitulo = if (conPropuestas) "Revisa y corrige lo que haga falta" else null,
        abrirCompleta = true,
        // Siempre del mismo alto, como en iPhone: no brinca al escribir, al grabar ni al llegar la propuesta.
        fraccionDeAlto = 0.95f,
        etiquetaAccion = unica?.let { AsistenteIaRules.etiquetaCrear(it, state.altas) },
        onAccion = unica?.let { u -> { vm.crear(u.indice) } },
        accionHabilitada = unica?.let {
            state.fase == FaseAsistente.PROPUESTAS && AsistenteIaRules.bloqueos(it, vm.permitidosPara(it), state.paraMi, state.proyectos, state.altas).isEmpty()
        } ?: true,
        accionCargando = unica?.creacion is AsistenteIaRules.Creacion.Creando,
        etiquetaCancelar = if (state.propuestas.any { it.yaCreada }) "Cerrar" else "Cancelar",
        pie = if (pidiendo) ({ EntradaPie(state, vm, microfono) }) else null,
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
            else -> EntradaCampo(state, vm, microfono)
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

/** El permiso del micrófono: explica para qué se pide antes de que pregunte el sistema. Lo comparten el campo y el pie. */
internal class MicrofonoDeEntrada(
    val explicando: Boolean,
    val permitir: () -> Unit,
    val ahoraNo: () -> Unit,
    /** `false` si aún no se puede grabar; con `true` empieza en manos libres. */
    val grabar: (Boolean) -> Boolean,
)

@Composable
internal fun rememberMicrofonoDeEntrada(vm: AsistenteControl): MicrofonoDeEntrada {
    val context = LocalContext.current
    var permisoPedido by remember { mutableStateOf(false) }
    var explicando by remember { mutableStateOf(false) }
    var empezarAlConceder by remember { mutableStateOf(false) }
    val lanzador = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        permisoPedido = true
        explicando = false
        if (concedido) {
            vm.microfonoPermitido()
            if (empezarAlConceder) vm.empezarAGrabar(true)
        } else {
            vm.microfonoNegado()
        }
    }
    return MicrofonoDeEntrada(
        explicando = explicando,
        permitir = {
            empezarAlConceder = false
            lanzador.launch(Manifest.permission.RECORD_AUDIO)
        },
        ahoraNo = { explicando = false },
        grabar = { manosLibres ->
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                vm.empezarAGrabar(manosLibres)
                true
            } else {
                // El primer toque explica para qué se pide el micrófono; el sistema pregunta después.
                if (!permisoPedido) {
                    explicando = true
                } else {
                    empezarAlConceder = true
                    lanzador.launch(Manifest.permission.RECORD_AUDIO)
                }
                false
            }
        },
    )
}

/** La caja del pedido entera (campo y micrófono), para contestar lo que falta o corregir dentro de las propuestas. */
@Composable
internal fun Entrada(state: AsistenteUiState, vm: AsistenteControl) {
    val microfono = rememberMicrofonoDeEntrada(vm)
    Column(verticalArrangement = Arrangement.spacedBy(14.dp), horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        EntradaCampo(state, vm, microfono)
        EntradaPie(state, vm, microfono)
    }
}

/** Nexi y «¿Qué hay que hacer?», como la maqueta aprobada (21-12) y como iPhone. */
@Composable
private fun Presentacion(paraMi: Boolean, atento: Boolean) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PresenciaAsistente(estado = if (atento) EstadoPresencia.ATENTO else EstadoPresencia.REPOSO, talla = 56.dp)
        Text(
            if (paraMi) "¿Qué vas a hacer?" else "¿Qué hay que hacer?",
            fontFamily = InterTight,
            fontWeight = FontWeight.Bold,
            fontSize = 25.sp,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp),
        )
        Text(
            if (paraMi) "Dilo como lo dirías en voz alta. Nexi arma cada actividad y tú la revisas antes de crearla."
            else "Dilo como se lo dirías a tu equipo. Nexi arma cada actividad y tú la revisas antes de asignarla.",
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun Ejemplos(paraMi: Boolean, onElegir: (String) -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(15.dp))
            Text("Así se le habla", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
        }
        AsistenteIaRules.ejemplos(paraMi).forEach { ejemplo ->
            NxCard(onClick = { onElegir(ejemplo.texto) }, contentPadding = PaddingValues(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                    NxIconoTintado(ejemplo.icono)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(ejemplo.texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            ejemplo.etiquetas.forEach { etiqueta ->
                                Text(
                                    etiqueta,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = NxColors.Fg2,
                                    maxLines = 1,
                                    modifier = Modifier
                                        .background(NxTheme.colors.surface, CircleShape)
                                        .border(1.dp, NxTheme.colors.borderSubtle, CircleShape)
                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Filo de color de la maqueta (teal, azul, morado). */
private val FiloDeNexi = Brush.linearGradient(listOf(Color(0xFF2CB2A1), Color(0xB33B7DD8), Color(0xB37D61C9)))

/** Lo que se dice o se escribe, y cómo va. Con [AsistenteUiState.respondiendo] es la misma caja, sin la presentación. */
@Composable
internal fun EntradaCampo(state: AsistenteUiState, vm: AsistenteControl, microfono: MicrofonoDeEntrada) {
    val respondiendo = state.respondiendo
    val context = LocalContext.current
    val haptics = rememberNxHaptics()
    val grabando = state.fase == FaseAsistente.GRABANDO
    val ocupado = state.fase == FaseAsistente.TRANSCRIBIENDO || state.fase == FaseAsistente.PENSANDO
    var enfocado by remember { mutableStateOf(false) }
    // Lo escrito vive aquí y el ViewModel lo sigue: leído directo del estado, al teclear rápido se perdían letras.
    // Solo se vuelve a tomar de allá cuando lo cambió otro (dictado, ejemplo elegido, borrador, enviar).
    var escrito by remember { mutableStateOf(state.texto) }
    val avisados = remember { mutableListOf(state.texto) }
    LaunchedEffect(state.texto) {
        val eco = avisados.lastIndexOf(state.texto)
        if (eco >= 0) {
            // Es lo que se acaba de teclear, que va llegando: lo de la pantalla es igual o más nuevo.
            repeat(eco) { avisados.removeAt(0) }
        } else {
            escrito = state.texto
            avisados.clear()
            avisados.add(state.texto)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
        if (!respondiendo) Presentacion(state.paraMi, atento = grabando || ocupado)
        if (microfono.explicando) ExplicacionMicrofono(onPermitir = microfono.permitir, onAhoraNo = microfono.ahoraNo)
        // Escribir: siempre disponible, también sin micrófono.
        OutlinedTextField(
            value = escrito,
            onValueChange = {
                val nuevo = it.take(2000)
                escrito = nuevo
                if (avisados.last() != nuevo) avisados.add(nuevo)
                vm.escribir(nuevo)
            },
            enabled = !grabando && !ocupado,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = if (respondiendo) 64.dp else 96.dp)
                .onFocusChanged { enfocado = it.isFocused }
                .border(if (enfocado) 2.dp else 1.2.dp, FiloDeNexi, RoundedCornerShape(20.dp)),
            placeholder = {
                Text(
                    when {
                        respondiendo -> "Contesta o corrige aquí"
                        state.paraMi -> "Qué vas a hacer, dónde y cuándo…"
                        else -> "Quién, qué, dónde y cuándo…"
                    },
                    color = NxColors.Muted,
                )
            },
            textStyle = MaterialTheme.typography.bodyLarge,
            shape = RoundedCornerShape(20.dp),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Color.Transparent,
                unfocusedBorderColor = Color.Transparent,
                focusedContainerColor = NxColors.Card,
                unfocusedContainerColor = NxColors.Card,
                cursorColor = NxColors.Brand,
                // Mientras se transcribe o la IA piensa el campo no se edita, pero lo dicho se sigue leyendo (no gris de «apagado»).
                disabledTextColor = NxColors.Slate,
                disabledBorderColor = Color.Transparent,
                disabledContainerColor = NxColors.Card,
                disabledPlaceholderColor = NxColors.Muted,
            ),
        )
        if (!respondiendo && state.texto.isEmpty() && !grabando && !ocupado) Ejemplos(state.paraMi) { vm.escribir(it) }
        when {
            grabando -> Grabando(state, onTerminar = { haptics.exito(); vm.terminarDeGrabar() }, onCancelar = { vm.cancelarGrabacion() })
            state.fase == FaseAsistente.TRANSCRIBIENDO -> Trabajando("Transcribiendo…", "Pasando tu voz a texto")
            state.fase == FaseAsistente.PENSANDO && respondiendo -> Trabajando("Pensando…", "Corrigiendo las propuestas con lo que dijiste")
            state.fase == FaseAsistente.PENSANDO -> Pensando()
        }
        state.mensajeFalla?.let { Falla(state, onAjustes = { abrirAjustes(context) }, onReintentarAudio = { vm.reintentarAudio() }) }
    }
}

/**
 * El micrófono y «Pedir propuesta». El botón queda SIEMPRE en su sitio mientras se graba con el dedo puesto: si la
 * grabación lo cambiara por otra cosa, el gesto de mantener se cancelaría al instante y soltaría solo. Solo se va cuando
 * ya no hace falta (manos libres, transcribiendo, pensando).
 */
@Composable
internal fun EntradaPie(state: AsistenteUiState, vm: AsistenteControl, microfono: MicrofonoDeEntrada) {
    val respondiendo = state.respondiendo
    val haptics = rememberNxHaptics()
    val grabando = state.fase == FaseAsistente.GRABANDO
    val ocupado = state.fase == FaseAsistente.TRANSCRIBIENDO || state.fase == FaseAsistente.PENSANDO
    // Al contestar, el micrófono va chico junto a «Enviar»: grande tapaba media pantalla y la tarjeta quedaba lejos.
    if (respondiendo) {
        if (!ocupado) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (!(grabando && state.bloqueado)) {
                    BotonMicrofono(
                        grabando = grabando,
                        bloqueado = state.bloqueado,
                        onInicio = { microfono.grabar(false) },
                        onSoltar = { vm.terminarDeGrabar() },
                        onBloquear = { haptics.umbral(); vm.bloquearGrabacion() },
                        onCancelar = { haptics.rechazo(); vm.cancelarGrabacion() },
                        onAlternar = { microfono.grabar(true) },
                        medida = 48.dp,
                    )
                }
                if (!grabando) {
                    NxSecondaryButton(
                        text = if (state.falla == AsistenteIaRules.Falla.SIN_CONEXION) "Reintentar" else "Enviar",
                        onClick = { vm.interpretar() },
                        enabled = AsistenteIaRules.textoParaMandar(state.texto, true) != null && !state.hayCreacionEnCurso,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
        return
    }
    if (!ocupado && !(grabando && state.bloqueado)) {
        BotonMicrofono(
            grabando = grabando,
            bloqueado = state.bloqueado,
            onInicio = { microfono.grabar(false) },
            onSoltar = { vm.terminarDeGrabar() },
            onBloquear = { haptics.umbral(); vm.bloquearGrabacion() },
            onCancelar = { haptics.rechazo(); vm.cancelarGrabacion() },
            onAlternar = { microfono.grabar(true) },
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
    if (!grabando && !ocupado) {
        NxPrimaryButton(
            text = if (state.falla == AsistenteIaRules.Falla.SIN_CONEXION) "Reintentar" else "Pedir propuesta",
            onClick = { vm.interpretar() },
            enabled = AsistenteIaRules.textoParaMandar(state.texto, false) != null && !state.hayCreacionEnCurso,
            icon = Icons.Outlined.AutoAwesome,
        )
        Text(
            "La IA solo propone: no se crea nada hasta que toques «Asignar».",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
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
private fun Falla(state: AsistenteUiState, onAjustes: () -> Unit, onReintentarAudio: () -> Unit) {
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
                if (state.audioPendiente) {
                    TextButton(onClick = onReintentarAudio, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Mandar el audio otra vez") }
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
 * El micrófono (72, o 48 al contestar): mantener graba; soltar transcribe; deslizar arriba bloquea (manos libres); a un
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
    medida: Dp = 72.dp,
) {
    val densidad = LocalDensity.current
    val inicio by rememberUpdatedState(onInicio)
    val soltar by rememberUpdatedState(onSoltar)
    val bloquear by rememberUpdatedState(onBloquear)
    val cancelar by rememberUpdatedState(onCancelar)
    Box(
        Modifier
            .size(medida)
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
        Icon(if (grabando && bloqueado) Icons.Default.Stop else Icons.Default.Mic, contentDescription = null, tint = if (grabando) Color.White else NxColors.BrandDark, modifier = Modifier.size(if (medida < 60.dp) 24.dp else 34.dp))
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

/** «Asignar 1 de 2» y, debajo, qué le falta a cada una. */
@Composable
private fun CrearTodas(state: AsistenteUiState, vm: AsistenteControl) {
    val resumen = AsistenteIaRules.resumenCrear(state.propuestas, vm::permitidosPara, state.paraMi, state.proyectos, state.altas)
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
        .filter { it.obligatoria || ModulosIaRules.clave(it) !in state.omitidas }
    // Si la API preguntó algo, la caja va arriba, junto a las preguntas; si no, abajo, solo para corregir. No cambia de
    // lugar aunque las preguntas se vayan resolviendo en las tarjetas.
    val cajaArriba = state.preguntas.isNotEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        if (state.respondiendo) LoQueDijiste(state)
        state.aclaracion?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        }
        if (respondiendo && abiertas.isNotEmpty()) {
            // Cada respuesta de la API empieza una ronda nueva; arreglar algo en una tarjeta no borra lo ya contestado.
            key(state.conversacion.size) {
                ModulosDePreguntas(
                    preguntas = abiertas,
                    deQuien = { ModulosIaRules.deQuien(it, state.propuestas) },
                    habilitado = state.fase == FaseAsistente.PROPUESTAS && !state.hayCreacionEnCurso,
                    alMandar = vm::contestar,
                )
            }
        }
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
                    altas = state.altas,
                    catalogo = state.catalogo,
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
                        if (state.propuestas.any { it.creacion is AsistenteIaRules.Creacion.Solicitada }) "Listo. Te avisamos cuando autoricen lo que pediste." else if (state.propuestas.size == 1) "Listo: la actividad quedó asignada." else "Listo: ${state.propuestas.size} actividades asignadas.",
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
    altas: AltasDto? = null,
    catalogo: CatalogoTiposDto? = null,
) {
    val bloqueos = remember(p, tiposPermitidos, paraMi, proyectos, altas) { AsistenteIaRules.bloqueos(p, tiposPermitidos, paraMi, proyectos, altas) }
    val solicitud = AsistenteIaRules.solicitud(p, altas)
    // El área va fija: solo se cambia por otro tipo de la misma.
    val tiposDelArea = p.unico?.let { TiposActividadRules.delArea(catalogo, it.area, tiposPermitidos, it.clave) }.orEmpty()
    val bloqueada = p.yaCreada
    var selector by remember { mutableStateOf<Selector?>(null) }
    var fechaAbierta by remember { mutableStateOf(false) }
    var horaAbierta by remember { mutableStateOf(false) }
    var cambiandoTipo by remember { mutableStateOf(false) }
    val tipos = AsistenteIaRules.tiposParaElegir(tiposPermitidos, vm.tiposQueCrea(), p.tipo)
    // «Proyectos · Instalación»: el tipo ya viene dado por el cliente; los chips salen solo si lo quieren cambiar.
    val tipoNombre = AsistenteIaRules.tipoNombreVigente(p)
    val eligeTipo = p.unico == null && (tipoNombre == null || cambiandoTipo)

    // Una sola propuesta va directo sobre la hoja (una caja dentro de otra era ruido); con varias, cada una en su tarjeta.
    val envolver: @Composable (@Composable () -> Unit) -> Unit = { cuerpo ->
        if (total > 1) NxCard(contentPadding = PaddingValues(0.dp)) { Box(Modifier.padding(16.dp)) { cuerpo() } } else cuerpo()
    }
    var masOpciones by remember { mutableStateOf(false) }
    envolver {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (total > 1) Text("$posicion de $total" + (p.responsableNombre?.takeIf { !paraMi }?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            CampoTexto(p.titulo, "Título", !bloqueada, minLineas = 1) { v -> vm.editar(p.indice) { it.copy(titulo = v) } }

            if (eligeTipo) {
                Etiqueta("Tipo")
                NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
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
                NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
                    AsistenteIaRules.TIPOS_SERVICIO.forEach { (id, label) ->
                        NxFilterChip(selected = p.subtipo == id, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(subtipo = id) } }, label = { Text(label) })
                    }
                }
            }

            val delCliente = AsistenteIaRules.proyectosPara(p, proyectos)
            val traslado = AsistenteIaRules.textoTraslado(p)
            val conRenglonProyecto = AsistenteIaRules.muestraProyecto(p, proyectos)
            val conRenglonLugar = AsistenteIaRules.muestraLugar(p, sucursales)
            NxGrupo {
                if (!eligeTipo) {
                    NxFila(principal = "Tipo", secundario = tipoNombre, onClick = when {
                        bloqueada || (p.unico != null && tiposDelArea.size < 2) -> null
                        p.unico != null -> ({ selector = Selector.Tipo })
                        else -> ({ cambiandoTipo = true })
                    })
                }
                if (p.unico == null && p.tipo == CoreActivityKinds.TAREA && (eligeTipo || p.subtipo.isNullOrBlank())) {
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
                    secundario = AsistenteIaRules.clientePorConfirmar(p, when {
                        AsistenteIaRules.esInterna(p) -> "Interna de la oficina"
                        p.unico != null && p.clienteNuevo != null -> "${p.clienteNuevo} · ${if (altas?.cliente == false) "nuevo, lo autoriza tu superior" else "nuevo, se crea al confirmar"}"
                        else -> p.clienteNombre ?: p.clienteDelProyecto?.nombre ?: p.clienteNuevo?.let { "«$it» no está registrado" } ?: p.textoCliente ?: "Sin cliente"
                    }),
                    onClick = if (bloqueada || clientes.isEmpty() || AsistenteIaRules.esInterna(p)) null else ({ selector = Selector.Cliente }),
                    separador = conRenglonProyecto || conRenglonLugar || p.sistema != null || traslado != null,
                )
                if (conRenglonProyecto) {
                    NxFila(
                        principal = "Proyecto",
                        secundario = p.proyectoNombre ?: when {
                            p.proyectoNuevo != null -> "${p.proyectoNuevo} · ${if (solicitud != null || altas?.proyecto == false) "nuevo, lo autoriza tu superior" else "nuevo, se crea al confirmar"}"
                            p.proyectoId != null -> "Proyecto elegido"
                            p.unico != null -> AsistenteIaRules.porElegir(p, "proyecto")
                            delCliente.isEmpty() -> "Sin proyectos en la lista"
                            else -> AsistenteIaRules.porElegir(p, "proyecto")
                        },
                        onClick = if (bloqueada || (p.unico == null && delCliente.isEmpty() && p.proyectoId == null)) null else ({ selector = Selector.Proyecto }),
                        separador = conRenglonLugar || p.sistema != null || traslado != null,
                    )
                }
                if (conRenglonLugar) {
                    NxFila(
                        principal = "Sucursal o lugar",
                        secundario = p.lugar ?: AsistenteIaRules.porElegir(p, "lugar"),
                        onClick = if (bloqueada) null else ({ selector = Selector.Lugar }),
                        separador = p.sistema != null || traslado != null,
                    )
                }
                p.sistema?.let { NxFila(principal = "Sistema", secundario = it, flecha = false, separador = traslado != null) }
                traslado?.let { NxFila(principal = "Traslado", secundario = it, flecha = false, separador = false, maxLineasSecundario = 3) }
            }
            Etiqueta("Cuándo")
            NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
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
            NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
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
                NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
                    Complejidad.NIVELES.forEach { n ->
                        NxFilterChip(selected = p.complejidad == n.id, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(complejidad = n.id) } }, label = { Text(n.label) })
                    }
                }
                }
                Etiqueta("Prioridad")
                NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
                    CoreActivityKinds.PRIORIDADES.forEach { pr ->
                        NxFilterChip(selected = p.prioridad == pr.value, enabled = !bloqueada, onClick = { vm.editar(p.indice) { it.copy(prioridad = pr.value) } }, label = { Text(pr.label) })
                    }
                }
                CampoTexto(p.indicaciones, "Indicaciones (opcional)", !bloqueada, minLineas = 2) { v -> vm.editar(p.indice) { it.copy(indicaciones = v) } }
            }

            if (!paraMi && p.herramientas.isNotEmpty()) Text("Lleva: ${p.herramientas.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            if (!paraMi && p.ayudantes.isNotEmpty()) Text("Con: ${p.ayudantes.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            Text("Queda en: ${AsistenteIaRules.quedaEn(p, solicitud != null)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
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
                is AsistenteIaRules.Creacion.Solicitada -> {
                    NxStatusChip("Por autorizar", NxTone.Warning)
                    Text(c.mensaje, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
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
                            text = if (c is AsistenteIaRules.Creacion.Fallo || solicitud != null) AsistenteIaRules.etiquetaCrear(p, altas) else "Asignar solo esta",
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
            opciones = AsistenteIaRules.clientesPara(p, clientes).map { it.id to it.nombre },
            opcionVacia = "Sin cliente",
            onElegir = { id -> vm.elegirCliente(p.indice, clientes.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
            onEscribir = if (p.unico == null) null else ({ n -> vm.editar(p.indice) { AsistenteIaRules.conClienteNuevo(it, n) }; selector = null }),
            pista = "Busca o escribe un cliente nuevo",
            usar = { if (altas?.cliente == false) "Solicitar el cliente «$it»" else "Cliente nuevo: «$it»" },
        )
        Selector.Proyecto -> SelectorDialog(
            titulo = "Proyecto",
            // Sin cliente puesto salen los de todos: con su cliente se sabe de quién es cada uno.
            opciones = AsistenteIaRules.proyectosPara(p, proyectos).map { it.id to (if (p.clienteId == null && !it.clienteNombre.isNullOrBlank()) "${it.nombre} · ${it.clienteNombre}" else it.nombre) },
            opcionVacia = if (p.unico != null) null else "Sin proyecto",
            onElegir = { id -> vm.elegirProyecto(p.indice, proyectos.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
            onEscribir = if (p.unico == null) null else ({ n -> vm.editar(p.indice) { AsistenteIaRules.conProyectoNuevo(it, n) }; selector = null }),
            pista = "Busca o escribe un proyecto nuevo",
            usar = { if (altas?.proyecto == false) "Solicitar el proyecto «$it»" else "Proyecto nuevo: «$it»" },
        )
        Selector.Lugar -> SelectorDialog(
            titulo = "Sucursal o lugar",
            opciones = AsistenteIaRules.sucursalesPara(p, sucursales).map { it.id to it.nombre },
            opcionVacia = "Sin lugar",
            onElegir = { id -> vm.elegirLugar(p.indice, sucursales.firstOrNull { it.id == id }); selector = null },
            onCerrar = { selector = null },
            onEscribir = { vm.elegirLugar(p.indice, null, it); selector = null },
        )
        Selector.Tipo -> SelectorDialog(
            titulo = "Tipo de ${p.unico?.areaNombre.orEmpty()}",
            opciones = tiposDelArea.mapIndexed { i, (_, nombre) -> i.toLong() to nombre },
            onElegir = { i -> tiposDelArea.getOrNull(i.toInt())?.let { (t, _) -> vm.editar(p.indice) { AsistenteIaRules.conTipoDelArea(it, t) } }; selector = null },
            onCerrar = { selector = null },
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
        NxHojaCuando("¿Qué día?", dia = p.dia.orEmpty(), hora = null, onDismiss = { fechaAbierta = false }) { d, _ ->
            vm.editar(p.indice) { it.copy(dia = d) }
            fechaAbierta = false
        }
    }
    if (horaAbierta) {
        NxHojaCuando("¿A qué hora?", dia = null, hora = p.hora ?: CoreActivityKinds.horaDeOficina(), onDismiss = { horaAbierta = false }) { _, h ->
            vm.editar(p.indice) { it.copy(hora = h, horaDicha = true, dia = it.dia ?: hoy.toString()) }
            horaAbierta = false
        }
    }
}

private enum class Selector { Persona, Cliente, Proyecto, Lugar, Tarea, Tipo }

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
            unfocusedBorderColor = MaterialTheme.colorScheme.outline,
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
    pista: String = "Busca o escribe el lugar",
    usar: (String) -> String = { "Usar «$it»" },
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
                        placeholder = { Text(if (onEscribir != null) pista else "Buscar") },
                        singleLine = true,
                        shape = NxShapes.Field,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    if (onEscribir != null && consulta.isNotBlank()) {
                        item { NxFila(principal = usar(consulta.trim()), onClick = { onEscribir(consulta) }, flecha = false) }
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
