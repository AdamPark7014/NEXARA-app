package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.VerLoQueSeFirma
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.AprobacionesRules
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.MarcaCubres
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/**
 * La hoja de detalle de una aprobación (dirección v2, decisión 5): el monto en 28 negrita, quién lo pide,
 * en qué paso va y qué falta; «Aprobar» abajo y «Rechazar» con su motivo. Es el ÚNICO camino para lo de
 * dinero grande o sin importe conocido; lo rutinario también se aprueba deslizando desde la lista.
 */
@Composable
internal fun AprobacionHoja(
    espera: InicioV2Rules.Espera,
    onCerrar: () -> Unit,
    onDecidida: () -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { AprobacionesRepository(context.applicationContext) }
    val scope = rememberCoroutineScope()
    val haptics = rememberNxHaptics()
    val p = espera.pendiente
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var rechazando by remember { mutableStateOf(false) }
    var motivo by remember { mutableStateOf("") }

    fun decidir(aprobar: Boolean, nota: String?) {
        val id = espera.aprobacionId ?: return
        enviando = true
        error = null
        scope.launch {
            try {
                val r = repo.decidir(id, aprobar, nota)
                if (aprobar) haptics.exito() else haptics.tick()
                @Suppress("UNUSED_VARIABLE") val mensaje = AprobacionesRules.mensajeDeDecision(aprobar, r)
                onDecidida()
            } catch (t: Throwable) {
                haptics.rechazo()
                enviando = false
                error = t.toUserMessage("No se pudo registrar tu aprobación")
            }
        }
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = espera.titulo,
        subtitulo = p?.flujo,
        // Con el concepto, el paso y quién cubres el contenido pasa de media pantalla: abierta a medias, «Aprobar» y «Rechazar» quedaban fuera de la vista.
        abrirCompleta = true,
        etiquetaAccion = "Aprobar",
        onAccion = { decidir(true, null) },
        accionCargando = enviando,
        etiquetaDestructiva = "Rechazar",
        onDestructiva = { rechazando = true },
        etiquetaCancelar = "Cerrar",
    ) {
        AprobacionHojaContenido(espera, error)
    }

    if (rechazando) {
        AlertDialog(
            onDismissRequest = { if (!enviando) rechazando = false },
            title = { Text("¿Por qué lo rechazas?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Se le avisa a quien lo pidió, con tu motivo.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = { motivo = it },
                        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        minLines = 2,
                        shape = NxShapes.Field,
                        label = { Text("Motivo") },
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = AprobacionesRules.motivoValido(motivo) && !enviando,
                    onClick = { rechazando = false; decidir(false, motivo) },
                ) { Text("Rechazar", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { rechazando = false }) { Text("Cancelar") } },
        )
    }
}


/** Lo que dice la hoja: el importe en 28, quién lo pide, en qué paso va y cuánto espera; con su error si el servidor lo rechazó. */
@Composable
internal fun androidx.compose.foundation.layout.ColumnScope.AprobacionHojaContenido(espera: InicioV2Rules.Espera, error: String?) {
    val p = espera.pendiente
    Text(
        espera.importeCentavos?.let { Dinero.pesos(it) } ?: "Importe sin dato",
        style = MaterialTheme.typography.headlineMedium.copy(fontFeatureSettings = "tnum"),
        color = NxColors.Slate,
        modifier = Modifier.fillMaxWidth(),
    )
    if (p?.cubresA != null) MarcaCubres(p.cubresA)
    if (p != null) {
        NxGrupo {
            // El concepto que la lista ya enseña (cliente · proyecto, proveedor, categoría): la hoja no puede decir menos que la fila.
            p.detalle?.takeIf { it.isNotBlank() }?.let { NxFila(principal = "De qué", secundario = it, flecha = false, maxLineasSecundario = 3) }
            // Con su cara: quien autoriza decide sobre una persona, no sobre un nombre suelto.
            NxFila(
                principal = "Lo pide",
                secundario = "${p.solicita} · ${p.solicitaRol}",
                flecha = false,
                fin = { NxAvatar(p.solicita, modifier = Modifier.abrePersona(p.solicitaId, p.solicita), fotoUrl = p.solicitaFoto, lado = 40.dp) },
            )
            NxFila(principal = "Va en", secundario = p.paso + if (p.cierraElFlujo) " · tu aprobación es la última" else "", flecha = false)
            NxFila(principal = "Espera", secundario = "${p.esperaTexto} · llegó ${p.recibida.replaceFirstChar { it.lowercase() }}", flecha = false, separador = false)
        }
    }
    if (p != null) VerLoQueSeFirma(p.titulo, p.entidad, p.entidadId, Modifier.padding(horizontal = 16.dp))
    error?.let {
        Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    }
}
