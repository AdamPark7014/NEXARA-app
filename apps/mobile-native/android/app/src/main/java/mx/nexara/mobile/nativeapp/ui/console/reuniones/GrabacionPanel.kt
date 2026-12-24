package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.reuniones.ColaPartes
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.reuniones.GrabacionRules
import mx.nexara.mobile.nativeapp.ui.chat.EstadoPresencia
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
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
    val usarNotas: () -> Unit,
)

/** Lo que pasa en el micrófono de este teléfono con esta reunión; nada si no es ella o si el servidor ya lo resolvió. */
private fun faseAqui(local: GrabacionActiva.Estado, s: ReunionDetalleUiState): GrabacionActiva.Fase? {
    if (local.reunionId == null || local.reunionId != s.reunion?.id) return null
    val resuelta = s.grabacion?.estado == "LISTA" || s.grabacion?.estado == "ERROR"
    return when (local.fase) {
        GrabacionActiva.Fase.INACTIVA -> null
        GrabacionActiva.Fase.CONCLUYENDO, GrabacionActiva.Fase.CONCLUIDA -> local.fase.takeIf { !resuelta }
        GrabacionActiva.Fase.ERROR -> local.fase.takeIf { local.error != null }
        else -> local.fase
    }
}

/** Hay algo que decir de la grabación. */
internal fun hayPanelDeGrabacion(local: GrabacionActiva.Estado, s: ReunionDetalleUiState): Boolean {
    val r = s.reunion ?: return false
    return faseAqui(local, s) != null || PanelReunion.momento(r, s.grabacion, s.partesEnTelefono).let { it != PanelReunion.Momento.NADA && it != PanelReunion.Momento.SIN_MINUTA }
}

/**
 * En qué va la grabación: grabando (cronómetro, nivel, pausa y terminar), subiendo lo que falta (con o sin señal), escribiendo la
 * minuta, o quedó a medias. Junta lo que pasa en el micrófono del teléfono con lo que dice el servidor (`PanelReunion.momento`).
 * La minuta ya escrita está en `LoQueSeDijo`; empezar una grabación, en `SinMinuta`.
 */
@Composable
internal fun GrabacionPanel(local: GrabacionActiva.Estado, s: ReunionDetalleUiState, acciones: AccionesGrabacion, modifier: Modifier = Modifier) {
    val r = s.reunion ?: return
    val g = s.grabacion
    val ocupado = s.ocupado != null
    val fase = faseAqui(local, s)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when (fase) {
            GrabacionActiva.Fase.GRABANDO, GrabacionActiva.Fase.PAUSADA -> Grabando(local, acciones)
            GrabacionActiva.Fase.SUBIENDO -> Subiendo(local, acciones)
            GrabacionActiva.Fase.CONCLUYENDO, GrabacionActiva.Fase.CONCLUIDA -> Escribiendo(g, sinSenal = local.sinSenal)
            GrabacionActiva.Fase.ERROR -> FallaLocal(local.error.orEmpty(), acciones, s.partesEnTelefono, ocupado)
            GrabacionActiva.Fase.INACTIVA, null -> when (PanelReunion.momento(r, g, s.partesEnTelefono)) {
                PanelReunion.Momento.EN_OTRO_LADO -> NotaDeReunion("Se está grabando ahora. Las notas aparecen conforme hablan y la minuta se escribe al concluir.")
                PanelReunion.Momento.RETOMAR -> Retomar(s, acciones, ocupado)
                PanelReunion.Momento.ESCRIBIENDO -> Escribiendo(g, sinSenal = false)
                PanelReunion.Momento.FALLA -> FallaServidor(g?.error, acciones, ocupado, cargando = s.ocupado == AccionReunion.REGENERAR)
                PanelReunion.Momento.FALTA_SUBIR -> PartesEnTelefono(s, acciones)
                PanelReunion.Momento.SIN_MINUTA, PanelReunion.Momento.NADA -> Unit
            }
        }
        if (fase != null && fase != GrabacionActiva.Fase.ERROR && local.error != null) {
            Text(local.error, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        // Mientras se graba o se escribe la minuta, lo que NEXARA va entendiendo (sin esperar al final).
        if (g?.estado != "LISTA") NotasEnVivo(s)
    }
}

/** Una reunión sin minuta: grabarla o usar las notas. Las dos siguen el mismo camino (`SinMinuta.tsx`). */
@Composable
internal fun SinMinuta(puedeGrabar: Boolean, yaPaso: Boolean, principal: Boolean, ocupado: Boolean, onGrabar: () -> Unit, onNotas: () -> Unit) {
    NxGrupo(titulo = if (yaPaso) "Sin minuta" else "La minuta") {
        Column(Modifier.padding(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                if (puedeGrabar) {
                    "Graba la reunión y al concluir NEXARA escribe la minuta con sus acuerdos. También sirve pegar o dictar tus notas."
                } else {
                    "Pega o dicta tus notas y NEXARA escribe la minuta con sus acuerdos. Grabar no está disponible por ahora."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            if (puedeGrabar) {
                val ancho = Modifier.fillMaxWidth().heightIn(min = 56.dp)
                if (principal) {
                    NxPrimaryButton(text = "Comenzar a grabar", onClick = onGrabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = ancho)
                } else {
                    NxSecondaryButton(text = "Comenzar a grabar", onClick = onGrabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = ancho)
                }
                NxTextButton(text = "Usar mis notas", onClick = onNotas, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
            } else {
                NxSecondaryButton(text = "Usar mis notas", onClick = onNotas, enabled = !ocupado, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
            }
        }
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
<<<<<<< Updated upstream
                gapSize = 0.dp,
=======
>>>>>>> Stashed changes
                drawStopIndicator = {},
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
            NxPrimaryButton(text = "Concluir y escribir la minuta", onClick = a.terminar, icon = Icons.Filled.Stop, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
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
private fun Escribiendo(g: EstadoGrabacionDto?, sinSenal: Boolean) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PresenciaAsistente(estado = EstadoPresencia.PENSANDO, talla = 32.dp)
                Text("Escribiendo la minuta", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, modifier = Modifier.semantics { heading() })
            }
            Text(
                if (sinSenal) "No hay señal en este momento. Se reintenta solo." else PanelReunion.textoEscribiendo(g),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            LinearProgressIndicator(progress = { g?.let(PanelReunion::avance) ?: 0f }, modifier = Modifier.fillMaxWidth(), color = NxColors.Brand, trackColor = NxColors.Border, gapSize = 0.dp, drawStopIndicator = {})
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
private fun FallaServidor(error: String?, a: AccionesGrabacion, ocupado: Boolean, cargando: Boolean) {
    NxCard(color = NxColors.DangerSoft, borderColor = NxColors.Danger.copy(alpha = 0.35f)) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(error?.takeIf { it.isNotBlank() } ?: "No se pudo escribir la minuta.", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
            NxPrimaryButton(text = "Volver a intentar", onClick = a.regenerar, enabled = !ocupado, loading = cargando, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
        }
    }
}

/** La grabación quedó abierta: escribir la minuta con lo que hay o seguir donde se quedó. */
@Composable
private fun Retomar(s: ReunionDetalleUiState, a: AccionesGrabacion, ocupado: Boolean) {
    val grabado = s.grabacion?.duracionMs ?: 0L
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("La grabación quedó sin concluir", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            Text(
                (if (grabado > 0) "Hay ${MinutaRules.duracionLegible(grabado)} grabados. " else "") + "Puedes seguir donde se quedó o escribir la minuta con lo que hay.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            if (s.partesEnTelefono > 0) {
                Text(
                    if (s.subiendoPartes) "Subiendo lo guardado en tu teléfono (${ColaPartes.textoPendientes(s.partesEnTelefono)})." else "En tu teléfono quedó audio sin subir (${ColaPartes.textoPendientes(s.partesEnTelefono)}).",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.WarningText,
                )
            }
            NxPrimaryButton(text = "Concluir y escribir la minuta", onClick = a.concluirConLoGrabado, enabled = !ocupado, loading = s.ocupado == AccionReunion.CONCLUIR, icon = Icons.Filled.Check, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            NxSecondaryButton(text = "Seguir grabando", onClick = a.grabar, enabled = !ocupado, icon = Icons.Filled.Mic, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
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
