package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.MicOff
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.reuniones.ColaPartes
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.reuniones.GrabacionRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Las órdenes del panel de grabación. Cada una es un toque; el permiso del micrófono lo resuelve quien arma esto. */
internal class AccionesGrabacion(
    val grabar: () -> Unit,
    val pausar: () -> Unit,
    val reanudar: () -> Unit,
    val terminar: () -> Unit,
    val salirSinEsperar: () -> Unit,
    val concluirConLoGrabado: () -> Unit,
    val subirPendientes: () -> Unit,
    val dejarSubida: () -> Unit,
    val regenerar: () -> Unit,
    val borrar: () -> Unit,
    val pegarTexto: () -> Unit,
)

/**
 * La tarjeta de grabar la junta. Cuatro momentos: todavía no se graba (el botón grande), grabando (cronómetro, nivel,
 * pausa y terminar), subiendo lo que falta (con o sin señal) y escribiendo la minuta. Lo que dice el servidor y lo que
 * pasa en el micrófono del teléfono se juntan aquí; la minuta ya lista se enseña en `MinutaSeccion`.
 */
@Composable
internal fun GrabacionPanel(
    local: GrabacionActiva.Estado,
    s: ReunionDetalleUiState,
    acciones: AccionesGrabacion,
    modifier: Modifier = Modifier,
) {
    val g = s.grabacion
    val propia = local.reunionId != null && local.reunionId == s.reunion?.id
    val ocupado = s.ocupado != null
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when {
            propia && (local.fase == GrabacionActiva.Fase.GRABANDO || local.fase == GrabacionActiva.Fase.PAUSADA) ->
                Grabando(local, acciones)
            propia && local.fase == GrabacionActiva.Fase.SUBIENDO -> Subiendo(local, acciones)
            propia && (local.fase == GrabacionActiva.Fase.CONCLUYENDO || local.fase == GrabacionActiva.Fase.CONCLUIDA) && g?.estado != "LISTA" ->
                Escribiendo(sinSenal = local.sinSenal)
            propia && local.fase == GrabacionActiva.Fase.ERROR && local.error != null ->
                FallaLocal(local.error, acciones, s.partesEnTelefono, ocupado)
            else -> when (GrabacionRules.situacion(g?.disponible, g?.existe, g?.estado)) {
                GrabacionRules.Situacion.NO_DISPONIBLE ->
                    NxInfoNote("La grabación con IA no está activada en este momento. Puedes pegar la transcripción para armar la minuta.")
                GrabacionRules.Situacion.ESCRIBIENDO -> Escribiendo(sinSenal = false)
                GrabacionRules.Situacion.ERROR -> FallaServidor(g?.error, acciones, ocupado)
                GrabacionRules.Situacion.RETOMAR -> Retomar(s, acciones, ocupado)
                GrabacionRules.Situacion.LISTA -> if (s.partesEnTelefono > 0) PartesEnTelefono(s, acciones) else Unit
                GrabacionRules.Situacion.SIN_GRABACION -> if (s.partesEnTelefono > 0) Retomar(s, acciones, ocupado) else NuevaGrabacion(acciones, ocupado)
            }
        }
        if (propia && local.error != null && local.fase != GrabacionActiva.Fase.ERROR) {
            Text(local.error, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        // Mientras la junta se graba o se escribe la minuta, lo que va captando la IA (sin esperar al final).
        if (g?.estado != "LISTA") NotasEnVivo(s)
    }
}

/** Lo que la IA lleva entendido de la junta: decisiones, acuerdos, temas… lo más reciente arriba. */
@Composable
private fun NotasEnVivo(s: ReunionDetalleUiState) {
    val renglones = MinutaRules.renglonesEnVivo(s.notas)
    if (renglones.isEmpty()) return
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Notas en vivo", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
            renglones.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
        }
    }
}

@Composable
private fun NuevaGrabacion(a: AccionesGrabacion, ocupado: Boolean) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Grabar la reunión", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            Text(
                "Pon el teléfono en la mesa y toca grabar. Mientras tanto ves las notas en vivo y, al terminar, sale la minuta con resumen, temas y acuerdos.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            NxPrimaryButton(text = "Grabar reunión", onClick = a.grabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            NxTextButton(text = "Mejor pegar la transcripción", onClick = a.pegarTexto, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Grabando(e: GrabacionActiva.Estado, a: AccionesGrabacion) {
    val pausada = e.fase == GrabacionActiva.Fase.PAUSADA
    val nivel by animateFloatAsState(if (pausada) 0f else e.nivel, label = "nivel")
    NxCard(
        color = if (pausada) NxColors.WarningSoft else NxColors.Card,
        borderColor = (if (pausada) NxColors.Warning else NxColors.Danger).copy(alpha = 0.4f),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxStatusChip(if (pausada) "En pausa" else "Grabando", if (pausada) NxTone.Warning else NxTone.Danger)
                Text(
                    "Se sigue grabando con la pantalla apagada",
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                    modifier = Modifier.weight(1f),
                )
            }
            Text(
                MinutaRules.cronometro(e.transcurridoMs),
                style = MaterialTheme.typography.displaySmall.copy(fontFeatureSettings = "tnum", fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Llevas ${MinutaRules.duracionLegible(e.transcurridoMs)} grabando" },
            )
            LinearProgressIndicator(
                progress = { nivel },
                modifier = Modifier.fillMaxWidth().heightIn(min = 6.dp),
                color = if (pausada) NxColors.Warning else NxColors.Brand,
                trackColor = NxColors.Border,
            )
            if (e.sinSonido && !pausada) {
                Aviso(Icons.Outlined.MicOff, "No se oye nada desde hace unos segundos. Revisa que el micrófono no esté tapado ni lo use otra app (una llamada, por ejemplo).")
            }
            if (e.cercaDelTope) {
                GrabacionRules.aviso(e.transcurridoMs)?.let { Aviso(Icons.Outlined.ErrorOutline, it) }
            }
            EstadoDeSubida(e)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(
                    text = if (pausada) "Reanudar" else "Pausar",
                    onClick = if (pausada) a.reanudar else a.pausar,
                    icon = if (pausada) Icons.Filled.PlayArrow else Icons.Filled.Pause,
                    modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                )
            }
            NxPrimaryButton(text = "Terminar y generar minuta", onClick = a.terminar, icon = Icons.Filled.Stop, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
        }
    }
}

/** «Subidas 4 · por subir 1» y, sin señal, que se guarda en el teléfono y se sube al volver. */
@Composable
private fun EstadoDeSubida(e: GrabacionActiva.Estado) {
    if (e.sinSenal) {
        Aviso(Icons.Outlined.CloudOff, "Sin señal: el audio se guarda en tu teléfono (${ColaPartes.textoPendientes(e.pendientes)}) y se sube solo al volver. No pierdes nada.")
    } else if (e.rechazadas > 0) {
        Aviso(Icons.Outlined.ErrorOutline, "El servidor no aceptó ${if (e.rechazadas == 1) "1 parte" else "${e.rechazadas} partes"} de audio. Siguen guardadas en tu teléfono.")
    } else if (e.pendientes > 0) {
        Text("Subiendo el audio… ${ColaPartes.textoPendientes(e.pendientes)}", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
    }
}

@Composable
private fun Aviso(icono: androidx.compose.ui.graphics.vector.ImageVector, texto: String) {
    Row(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(icono, contentDescription = null, tint = NxColors.WarningText, modifier = Modifier.size(20.dp))
        Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun Subiendo(e: GrabacionActiva.Estado, a: AccionesGrabacion) {
    NxCard(color = if (e.sinSenal) NxColors.WarningSoft else NxColors.Card, borderColor = if (e.sinSenal) NxColors.Warning.copy(alpha = 0.4f) else androidx.compose.ui.graphics.Color.Unspecified) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                if (e.sinSenal) "Esperando señal para subir el audio" else "Subiendo el audio…",
                style = MaterialTheme.typography.titleMedium,
                color = NxColors.Slate,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            Text(
                if (e.sinSenal) {
                    "Grabaste ${MinutaRules.duracionLegible(e.transcurridoMs)}. Está a salvo en tu teléfono (${ColaPartes.textoPendientes(e.pendientes)}). Al volver la señal se sube y se escribe la minuta. Puedes salir y retomarlo desde aquí."
                } else {
                    "Grabaste ${MinutaRules.duracionLegible(e.transcurridoMs)}. Falta poco: ${ColaPartes.textoPendientes(e.pendientes)}."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            if (!e.sinSenal) LinearProgressIndicator(Modifier.fillMaxWidth(), color = NxColors.Brand, trackColor = NxColors.Border)
            NxSecondaryButton(text = "Salir y subir después", onClick = a.salirSinEsperar, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
        }
    }
}

@Composable
private fun Escribiendo(sinSenal: Boolean) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "Escribiendo la minuta…",
                style = MaterialTheme.typography.titleMedium,
                color = NxColors.Slate,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            Text(
                if (sinSenal) "No hay señal en este momento; se reintenta solo." else "Tarda unos minutos según lo que duró la junta. Puedes salir de esta pantalla: te avisamos aquí cuando esté lista.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            LinearProgressIndicator(Modifier.fillMaxWidth(), color = NxColors.Brand, trackColor = NxColors.Border)
        }
    }
}

@Composable
private fun FallaLocal(texto: String, a: AccionesGrabacion, partes: Int, ocupado: Boolean) {
    NxCard(color = NxColors.DangerSoft, borderColor = NxColors.Danger.copy(alpha = 0.35f)) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("No se pudo grabar", style = MaterialTheme.typography.titleMedium, color = NxColors.DangerText)
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            if (partes > 0) Text("Lo grabado antes (${ColaPartes.textoPendientes(partes)}) sigue en tu teléfono.", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            NxPrimaryButton(text = "Intentar de nuevo", onClick = a.grabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
        }
    }
}

@Composable
private fun FallaServidor(error: String?, a: AccionesGrabacion, ocupado: Boolean) {
    NxCard(color = NxColors.DangerSoft, borderColor = NxColors.Danger.copy(alpha = 0.35f)) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("No se pudo escribir la minuta", style = MaterialTheme.typography.titleMedium, color = NxColors.DangerText)
            Text(error?.takeIf { it.isNotBlank() } ?: "Pasó algo al procesar la grabación. El audio está a salvo en el servidor.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            NxPrimaryButton(text = "Volver a intentar", onClick = a.regenerar, enabled = !ocupado, loading = ocupado, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
            NxTextButton(text = "Borrar la grabación", onClick = a.borrar, enabled = !ocupado, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** La grabación quedó a medias (la app se cerró o se salió sin terminar): seguir o concluir con lo que hay. */
@Composable
private fun Retomar(s: ReunionDetalleUiState, a: AccionesGrabacion, ocupado: Boolean) {
    val grabado = s.grabacion?.duracionMs ?: 0L
    NxCard(color = NxColors.WarningSoft, borderColor = NxColors.Warning.copy(alpha = 0.4f)) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("La grabación quedó a medias", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            Text(
                buildString {
                    if (grabado > 0) append("Hay ${MinutaRules.duracionLegible(grabado)} grabados. ")
                    append("Puedes seguir grabando donde te quedaste o armar la minuta con lo que hay.")
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            if (s.partesEnTelefono > 0) {
                Text(
                    if (s.subiendoPartes) "Subiendo lo guardado en tu teléfono (${ColaPartes.textoPendientes(s.partesEnTelefono)})…" else "En tu teléfono quedó audio sin subir (${ColaPartes.textoPendientes(s.partesEnTelefono)}).",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.WarningText,
                )
            }
            NxPrimaryButton(text = "Seguir grabando", onClick = a.grabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            NxSecondaryButton(text = "Concluir con lo grabado", onClick = a.concluirConLoGrabado, enabled = !ocupado, loading = s.ocupado == AccionReunion.CONCLUIR, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
            if (s.ocupado == AccionReunion.CONCLUIR || s.subiendoPartes) {
                NxTextButton(text = "Dejar para después", onClick = a.dejarSubida, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

/** Con la minuta lista, si aún quedó audio en el teléfono se avisa y se sube. */
@Composable
private fun PartesEnTelefono(s: ReunionDetalleUiState, a: AccionesGrabacion) {
    NxInfoNote("En tu teléfono quedó audio sin subir (${ColaPartes.textoPendientes(s.partesEnTelefono)}).")
    NxSecondaryButton(text = if (s.subiendoPartes) "Subiendo…" else "Subir lo que falta", onClick = a.subirPendientes, enabled = !s.subiendoPartes, loading = s.subiendoPartes, modifier = Modifier.fillMaxWidth())
}
