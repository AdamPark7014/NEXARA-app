package mx.nexara.mobile.nativeapp.ui.console.usuarios

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ParteDelPerfilDto
import mx.nexara.mobile.nativeapp.data.api.PerfilActualBody
import mx.nexara.mobile.nativeapp.data.api.PerfilPropuestoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.ui.chat.EstadoPresencia
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.GrabadorVoz
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.common.abrirAjustesDeLaApp
import java.io.File

internal enum class PasoPerfil { REPOSO, GRABANDO, TRANSCRIBIENDO, PENSANDO }

/**
 * «Necesito un arquitecto, pero sin diseño de cámaras» (Adam, 25-12-2026): se dice o se escribe y el formulario de alta
 * queda lleno. No crea la cuenta. iPhone `PerfilConIa.swift`.
 */
internal class PerfilIaEstado(context: Context, private val alcance: CoroutineScope) {
    private val repo = AsistenteIaRepository(context.applicationContext)
    private val grabador = GrabadorVoz(context.applicationContext)
    private var reloj: Job? = null

    var texto by mutableStateOf("")
    var paso by mutableStateOf(PasoPerfil.REPOSO)
        private set
    var ms by mutableStateOf(0L)
        private set
    var error by mutableStateOf<String?>(null)
    var hecho by mutableStateOf<PerfilPropuestoDto?>(null)
        private set

    /** No hubo permiso: se ofrece ir a Ajustes. */
    var sinMicrofono by mutableStateOf(false)
        private set
    /** El audio que no se pudo pasar a texto por la señal: se manda otra vez sin volver a hablar. */
    var pendiente by mutableStateOf<File?>(null)
        private set

    val ocupada: Boolean get() = paso != PasoPerfil.REPOSO
    val armado: Boolean get() = hecho?.roleKey != null

    fun microfonoNegado() {
        sinMicrofono = true
        error = "Sin permiso del micrófono. Escríbelo o actívalo en Ajustes."
    }

    fun escribir(nuevo: String) {
        texto = nuevo.take(PersonalRules.MAX_PEDIDO)
        error = null
        sinMicrofono = false
    }

    private fun tirarPendiente() {
        pendiente?.delete()
        pendiente = null
    }

    fun grabar(alTerminar: () -> Unit) {
        if (ocupada) return
        tirarPendiente()
        sinMicrofono = false
        if (!grabador.iniciar(alLlegarAlTope = alTerminar)) {
            error = "No se pudo usar el micrófono. Ciérralo en otra app o escríbelo."
            return
        }
        error = null
        ms = 0L
        paso = PasoPerfil.GRABANDO
        reloj?.cancel()
        reloj = alcance.launch {
            while (true) {
                delay(250)
                ms = grabador.transcurridoMs()
            }
        }
    }

    fun cancelarGrabacion() {
        reloj?.cancel()
        grabador.cancelar()
        if (paso == PasoPerfil.GRABANDO) paso = PasoPerfil.REPOSO
    }

    fun cerrar() {
        cancelarGrabacion()
        tirarPendiente()
    }

    /** Se transcribe y, si se entendió algo, el formulario se llena solo. */
    fun terminar(actual: PerfilActualBody?, onPerfil: (PerfilPropuestoDto) -> Unit) {
        if (paso != PasoPerfil.GRABANDO) return
        val duracion = grabador.transcurridoMs()
        reloj?.cancel()
        val archivo = grabador.detener()
        if (archivo == null || !AsistenteIaRules.grabacionUtil(duracion)) {
            archivo?.delete()
            paso = PasoPerfil.REPOSO
            error = "Fue muy corto. Mantén el micrófono abierto mientras hablas."
            return
        }
        transcribir(archivo, actual, onPerfil)
    }

    /** El mismo audio, otra vez. */
    fun reintentarAudio(actual: PerfilActualBody?, onPerfil: (PerfilPropuestoDto) -> Unit) {
        val archivo = pendiente ?: return
        if (ocupada) return
        transcribir(archivo, actual, onPerfil)
    }

    private fun transcribir(archivo: File, actual: PerfilActualBody?, onPerfil: (PerfilPropuestoDto) -> Unit) {
        paso = PasoPerfil.TRANSCRIBIENDO
        error = null
        pendiente = null
        alcance.launch {
            val dictado = try {
                repo.transcribir(archivo)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                paso = PasoPerfil.REPOSO
                error = e.toUserMessage("No se pudo pasar el audio a texto")
                pendiente = archivo.takeIf { it.exists() }
                return@launch
            }
            paso = PasoPerfil.REPOSO
            if (dictado.isBlank()) {
                error = "No se entendió el audio. Habla más cerca o escríbelo."
                return@launch
            }
            texto = AsistenteIaRules.unirDictado(texto, dictado).take(PersonalRules.MAX_PEDIDO)
            armar(actual, onPerfil)
        }
    }

    fun armar(actual: PerfilActualBody?, onPerfil: (PerfilPropuestoDto) -> Unit) {
        val pedido = PersonalRules.pedidoDePerfil(texto) ?: return
        if (ocupada) return
        paso = PasoPerfil.PENSANDO
        error = null
        alcance.launch {
            try {
                val perfil = repo.proponerPerfil(pedido, actual)
                hecho = perfil
                if (perfil.roleKey != null) {
                    texto = ""
                    onPerfil(perfil)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo armar el perfil")
            } finally {
                paso = PasoPerfil.REPOSO
            }
        }
    }
}

@Composable
internal fun recordarPerfilConIa(): PerfilIaEstado {
    val context = LocalContext.current
    val alcance = rememberCoroutineScope()
    val estado = remember { PerfilIaEstado(context, alcance) }
    DisposableEffect(Unit) { onDispose { estado.cerrar() } }
    return estado
}

/** Nexi, el campo con micrófono y lo que entendió. */
@Composable
internal fun PerfilConIa(ia: PerfilIaEstado, actual: PerfilActualBody?, onPerfil: (PerfilPropuestoDto) -> Unit) {
    val context = LocalContext.current
    val ahora by rememberUpdatedState(actual)
    val alLlenar by rememberUpdatedState(onPerfil)
    val terminar = { ia.terminar(ahora) { alLlenar(it) } }
    val permiso = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        if (concedido) ia.grabar(terminar) else ia.microfonoNegado()
    }
    NxGrupo {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PresenciaAsistente(estado = if (ia.ocupada) EstadoPresencia.PENSANDO else EstadoPresencia.REPOSO, talla = 40.dp)
                Column(Modifier.weight(1f)) {
                    Text(if (ia.armado) "¿Le cambiamos algo?" else "Dime qué perfil necesitas", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                    Text(
                        if (ia.armado) "Dilo y lo corrijo en el formulario." else "Yo lleno el formulario; tú pones el nombre y el correo.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
            if (ia.paso == PasoPerfil.GRABANDO) {
                val seg = ia.ms / 1000
                val tiempo = "%d:%02d".format(seg / 60, seg % 60)
                Row(
                    Modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = "Escuchando, $tiempo" },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(Modifier.size(12.dp).clip(CircleShape).background(NxColors.Danger))
                    Text("Escuchando… di el puesto y lo que no debe ver", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Text(tiempo, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = NxColors.Slate)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { ia.cancelarGrabacion() }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Cancelar", color = NxColors.Fg2) }
                    Spacer(Modifier.weight(1f))
                    NxSecondaryButton(text = "Terminar", icon = Icons.Filled.Stop, onClick = terminar)
                }
            } else {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = ia.texto,
                        onValueChange = ia::escribir,
                        enabled = !ia.ocupada,
                        minLines = 2,
                        modifier = Modifier.weight(1f).semantics { contentDescription = "Qué perfil necesitas" },
                        placeholder = {
                            Text(if (ia.armado) "Ej.: que tampoco vea costos" else "Ej.: un arquitecto, pero que no vea el diseño de cámaras", color = NxColors.Muted)
                        },
                        textStyle = MaterialTheme.typography.bodyLarge,
                        shape = NxShapes.Field,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = NxColors.Brand,
                            focusedContainerColor = NxColors.Card,
                            unfocusedContainerColor = NxColors.Card,
                            disabledTextColor = NxColors.Slate,
                            disabledContainerColor = NxColors.Card,
                        ),
                    )
                    Box(
                        Modifier.size(56.dp).clip(CircleShape).background(if (ia.ocupada) NxColors.Muted else NxColors.Brand),
                        contentAlignment = Alignment.Center,
                    ) {
                        IconButton(
                            enabled = !ia.ocupada,
                            modifier = Modifier.size(56.dp),
                            onClick = {
                                if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                    ia.grabar(terminar)
                                } else {
                                    permiso.launch(Manifest.permission.RECORD_AUDIO)
                                }
                            },
                        ) { Icon(Icons.Filled.Mic, contentDescription = "Dictar el perfil", tint = Color.White) }
                    }
                }
                NxSecondaryButton(
                    text = when {
                        ia.paso == PasoPerfil.TRANSCRIBIENDO -> "Pasando a texto…"
                        ia.paso == PasoPerfil.PENSANDO -> "Llenando…"
                        ia.armado -> "Aplicar cambio"
                        else -> "Llenar formulario"
                    },
                    loading = ia.ocupada,
                    enabled = PersonalRules.pedidoDePerfil(ia.texto) != null && !ia.ocupada,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { ia.armar(ahora) { alLlenar(it) } },
                )
            }
            ia.error?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText, modifier = Modifier.nxSeVe(it).semantics { liveRegion = LiveRegionMode.Polite })
                when {
                    ia.sinMicrofono -> TextButton(onClick = { abrirAjustesDeLaApp(context) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Abrir Ajustes") }
                    ia.pendiente != null -> TextButton(onClick = { ia.reintentarAudio(ahora) { alLlenar(it) } }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Mandar el audio otra vez") }
                }
            }
            ia.hecho?.takeIf { !ia.ocupada }?.let { p ->
                Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (ia.armado) {
                        // Sin la IA no hay palomita: el aviso y el «hecho» juntos se contradecían.
                        if (p.origen == "regla") {
                            Renglon(Icons.Outlined.ErrorOutline, NxColors.WarningText, "La IA no contestó y se llenó con reglas básicas. Revísalo antes de guardar. ${p.resumen.orEmpty()}".trim())
                        } else {
                            Renglon(Icons.Filled.CheckCircle, NxColors.Brand, p.resumen.orEmpty())
                        }
                    } else {
                        Renglon(Icons.Outlined.ErrorOutline, NxColors.WarningText, p.resumen.orEmpty())
                    }
                    p.avisos.orEmpty().forEach { Renglon(Icons.Outlined.ErrorOutline, NxColors.WarningText, it) }
                }
            }
        }
    }
}

@Composable
private fun Renglon(icono: ImageVector, tinta: Color, texto: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icono, contentDescription = null, tint = tinta, modifier = Modifier.size(20.dp))
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
    }
}

/** Lo que trae el puesto, con un interruptor por parte. Lo apagado sale del menú de la web y de las apps. */
@Composable
internal fun QueVe(partes: List<ParteDelPerfilDto>, delTipo: List<String>, ocultas: List<String>, onCambio: (List<String>) -> Unit) {
    val suyas = partes.filter { it.id in delTipo }
    if (suyas.isEmpty()) return
    val quitadas = suyas.filter { it.id in ocultas }
    var abierto by rememberSaveable { mutableStateOf(false) }
    NxGrupo {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button, onClickLabel = if (abierto) "Cerrar" else "Abrir") { abierto = !abierto }
                .heightIn(min = 56.dp)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Qué puede ver", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Text(PersonalRules.cuantoVe(suyas.size, quitadas.size), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                if (quitadas.isNotEmpty()) {
                    Text("No verá: ${quitadas.joinToString(", ") { it.etiqueta }}", style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                }
            }
            Icon(if (abierto) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = NxColors.Muted)
        }
        AnimatedVisibility(abierto) {
            Column {
                suyas.forEach { p ->
                    val ve = p.id !in ocultas
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .toggleable(value = ve, role = Role.Switch) { onCambio(PersonalRules.conParte(ocultas, p.id, it)) }
                            .heightIn(min = 56.dp)
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(p.etiqueta, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                            p.ayuda?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
                        }
                        Switch(checked = ve, onCheckedChange = null)
                    }
                }
                Text(
                    "Inicio, Actividades, Asistencias y Chat son de todo el personal y no se quitan.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(16.dp),
                )
            }
        }
    }
}
