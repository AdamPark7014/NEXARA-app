package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Lo que se puede hacer con la minuta ya escrita. */
internal class AccionesMinuta(
    val verPdf: () -> Unit,
    val enviar: () -> Unit,
    val corregir: () -> Unit,
    val regenerar: () -> Unit,
    val verTranscripcion: () -> Unit,
    val borrar: () -> Unit,
    val elegirResponsable: (Int) -> Unit,
    val cambiarPropuesta: (Int, (MinutaRules.Propuesta) -> MinutaRules.Propuesta) -> Unit,
    val guardarPropuestas: () -> Unit,
)

/**
 * La minuta que escribió la IA, en el teléfono: resumen, lo más importante, temas, decisiones, acuerdos para guardar
 * (con responsable, fecha y si se vuelven actividad), pendientes, preguntas, riesgos, cifras y próximos pasos. Mismo
 * orden y mismos textos que la web (`MinutaReunion.tsx`).
 */
@Composable
internal fun MinutaSeccion(
    g: EstadoGrabacionDto,
    s: ReunionDetalleUiState,
    nombreDe: (Long?) -> String?,
    acciones: AccionesMinuta,
) {
    val m = g.minuta ?: return
    val ocupado = s.ocupado != null
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MoreCabecera(titulo = "Minuta", subtitulo = m.tituloSugerido?.takeIf { it.isNotBlank() })
        if (m.editadaAt != null) NxInfoNote("Esta minuta se corrigió a mano.")
        // Acciones: PDF y correo arriba; lo demás, más abajo.
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxSecondaryButton(
                text = "Ver PDF",
                onClick = acciones.verPdf,
                enabled = !ocupado,
                loading = s.ocupado == AccionReunion.PDF,
                icon = Icons.Outlined.PictureAsPdf,
                modifier = Modifier.weight(1f).heightIn(min = 52.dp),
            )
            NxSecondaryButton(
                text = "Enviar",
                onClick = acciones.enviar,
                enabled = !ocupado,
                loading = s.ocupado == AccionReunion.ENVIAR,
                icon = Icons.Outlined.Email,
                modifier = Modifier.weight(1f).heightIn(min = 52.dp),
            )
        }
        m.resumenEjecutivo?.takeIf { it.isNotBlank() }?.let { r ->
            MoreTarjeta {
                Text("Resumen", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
                Text(r, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
        }
        Lista("Lo más importante", m.loMasImportante)
        m.temas.orEmpty().takeIf { it.isNotEmpty() }?.let { temas ->
            MoreCabecera(titulo = "Temas", trailing = "${temas.size}")
            temas.forEach { t ->
                MoreTarjeta {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                        Text(t.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, modifier = Modifier.weight(1f))
                        t.estado?.let { e -> ESTADO_TEMA[e]?.let { (texto, tono) -> NxStatusChip(texto, tono) } }
                    }
                    t.resumen?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
                    t.puntos.orEmpty().filter { it.isNotBlank() }.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                    t.conclusion?.takeIf { it.isNotBlank() }?.let { Text("Conclusión: $it", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                }
            }
        }
        Lista("Decisiones", m.decisiones)
        Propuestas(s, nombreDe, acciones, confirmadosAt = g.acuerdosConfirmadosAt)
        Lista("Pendientes", m.pendientes)
        Lista("Preguntas abiertas", m.preguntasAbiertas)
        m.riesgos.orEmpty().takeIf { it.isNotEmpty() }?.let { r ->
            MoreCabecera(titulo = "Riesgos", trailing = "${r.size}")
            MoreTarjeta {
                r.forEach { x ->
                    Text("• ${x.riesgo.orEmpty()}" + (x.mitigacion?.takeIf { it.isNotBlank() }?.let { " (mitigación: $it)" } ?: ""), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                }
            }
        }
        m.cifras.orEmpty().takeIf { it.isNotEmpty() }?.let { c ->
            MoreCabecera(titulo = "Cifras", trailing = "${c.size}")
            MoreTarjeta { c.forEach { x -> Text("• ${x.dato.orEmpty()}" + (x.contexto?.takeIf { it.isNotBlank() }?.let { " — $it" } ?: ""), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) } }
        }
        Lista("Próximos pasos", m.proximosPasos)
        Seguimiento(m)
        // Corregir, volver a escribir, transcripción, borrar.
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            NxSecondaryButton(text = "Corregir la minuta", onClick = acciones.corregir, enabled = !ocupado, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
            NxTextButton(text = "Volver a escribirla con la IA", onClick = acciones.regenerar, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
            NxTextButton(text = "Ver la transcripción", onClick = acciones.verTranscripcion, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
            NxTextButton(text = "Borrar la grabación", onClick = acciones.borrar, enabled = !ocupado, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
        }
    }
}

private val ESTADO_TEMA: Map<String, Pair<String, NxTone>> = mapOf(
    "decidido" to ("Decidido" to NxTone.Success),
    "en_seguimiento" to ("En seguimiento" to NxTone.Warning),
    "abierto" to ("Abierto" to NxTone.Info),
    "informativo" to ("Informativo" to NxTone.Neutral),
)

@Composable
private fun Lista(titulo: String, items: List<String>?) {
    val l = items.orEmpty().filter { it.isNotBlank() }
    if (l.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MoreCabecera(titulo = titulo, trailing = "${l.size}")
        MoreTarjeta { l.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) } }
    }
}

@Composable
private fun Seguimiento(m: MinutaDto) {
    val seg = m.seguimiento.orEmpty().filter { !it.acuerdo.isNullOrBlank() }
    if (seg.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MoreCabecera(titulo = "Seguimiento de la junta anterior", trailing = "${seg.size}")
        MoreTarjeta {
            seg.forEach { x ->
                Text(
                    "• ${x.acuerdo.orEmpty()}" + listOfNotNull(x.responsable?.takeIf { it.isNotBlank() }, x.estado?.takeIf { it.isNotBlank() }?.replace('_', ' ')).joinToString(" · ").let { if (it.isEmpty()) "" else " ($it)" },
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                )
            }
        }
    }
}

/** Acuerdos, lecciones y riesgos que sugiere la IA para guardar. Los acuerdos marcados se vuelven actividad del responsable. */
@Composable
private fun Propuestas(
    s: ReunionDetalleUiState,
    nombreDe: (Long?) -> String?,
    acciones: AccionesMinuta,
    confirmadosAt: String?,
) {
    if (confirmadosAt != null && s.propuestas.isEmpty()) {
        NxInfoNote("Los acuerdos de esta minuta ya se guardaron. Los ves en la lista de acuerdos de abajo.")
        return
    }
    if (s.propuestas.isEmpty()) return
    val ocupado = s.ocupado != null
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MoreCabecera(titulo = "Acuerdos para guardar", subtitulo = "Marca los que se guardan. A cada acuerdo se le elige responsable.")
        s.propuestas.forEachIndexed { i, p ->
            MoreTarjeta {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                    Checkbox(checked = p.incluir, onCheckedChange = { v -> acciones.cambiarPropuesta(i) { it.copy(incluir = v) } })
                    Column(Modifier.weight(1f).padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        NxStatusChip(MinutaRules.TIPO_ETIQUETA[p.tipo] ?: p.tipo, if (p.tipo == "ACUERDO") NxTone.Info else NxTone.Neutral)
                        Text(p.descripcion, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                }
                if (p.incluir && p.tipo == "ACUERDO") {
                    val nombre = nombreDe(p.responsableId)
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Button) { acciones.elegirResponsable(i) },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Responsable", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                            Text(
                                nombre ?: p.textoResponsable?.let { "Se oyó «$it»: elige a quién" } ?: "Elegir responsable",
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (p.faltaResponsable) NxColors.DangerText else NxColors.Slate,
                            )
                        }
                    }
                    CampoDia(
                        etiqueta = "Fecha compromiso (opcional)",
                        valor = p.fechaCompromiso,
                        onChange = { d -> acciones.cambiarPropuesta(i) { it.copy(fechaCompromiso = d) } },
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MinutaRules.PRIORIDADES.forEach { pr ->
                            NxFilterChip(selected = p.prioridad == pr, onClick = { acciones.cambiarPropuesta(i) { it.copy(prioridad = pr) } }, label = { Text(MinutaRules.PRIORIDAD_ETIQUETA[pr].orEmpty()) })
                        }
                    }
                    Row(Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil), verticalAlignment = Alignment.CenterVertically) {
                        Text("Crear actividad para el responsable", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                        Switch(checked = p.crearActividad && p.responsableId != null, enabled = p.responsableId != null, onCheckedChange = { v -> acciones.cambiarPropuesta(i) { it.copy(crearActividad = v) } })
                    }
                }
            }
        }
        MinutaRules.avisoFaltantes(s.propuestas)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        NxPrimaryButton(
            text = MinutaRules.textoGuardar(s.propuestas),
            onClick = acciones.guardarPropuestas,
            enabled = !ocupado && MinutaRules.cuerposParaGuardar(s.propuestas).isNotEmpty(),
            loading = s.ocupado == AccionReunion.GUARDAR_ACUERDOS,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
        )
    }
}
