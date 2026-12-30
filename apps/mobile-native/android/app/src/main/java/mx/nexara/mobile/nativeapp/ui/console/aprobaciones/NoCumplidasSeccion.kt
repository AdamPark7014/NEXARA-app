package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * La sección «No cumplidas por reprogramar» de la bandeja: cada fila se elige con un toque en toda la fila (no solo en la casilla,
 * se usa caminando) y un botón al final las reprograma con un motivo. No pinta nada si no hay ninguna ni error. Reglas y textos en
 * [NoCumplidasRules].
 */
internal fun LazyListScope.seccionNoCumplidas(
    items: List<NoCumplidasRules.Item>,
    error: String?,
    elegidas: Set<Long>,
    enviando: Boolean,
    enLinea: Boolean,
    onReintentar: () -> Unit,
    onAlternar: (Long) -> Unit,
    onTodas: () -> Unit,
    onReprogramar: () -> Unit,
) {
    if (items.isEmpty() && error == null) return
    item(key = "no-cumplidas-titulo") {
        NxSectionTitle(title = if (items.size > 1) "${NoCumplidasRules.TITULO} · ${items.size}" else NoCumplidasRules.TITULO, subtitle = NoCumplidasRules.SUBTITULO)
    }
    if (error != null) {
        item(key = "no-cumplidas-error") { NxErrorBlock(error, onRetry = onReintentar) }
    }
    if (items.isEmpty()) return
    item(key = "no-cumplidas-lista") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxGrupo {
                val abrirActividad = LocalAbrirFicha.current.actividad
                items.forEachIndexed { i, item ->
                    val marcada = item.id in elegidas
                    // La fila abre la actividad y la casilla la elige; sin ficha que abrir, toda la fila elige.
                    val abrir = abrirActividad.con(item.id)
                    NxFila(
                        principal = item.titulo,
                        secundario = listOf(NoCumplidasRules.linea(item), NoCumplidasRules.fechas(item))
                            .filter { it.isNotBlank() }
                            .joinToString("\n"),
                        onClick = abrir,
                        modifier = if (abrir != null) Modifier else Modifier.toggleable(
                            value = marcada,
                            enabled = !enviando,
                            role = Role.Checkbox,
                            onValueChange = { onAlternar(item.id) },
                        ),
                        inicio = { NxAvatar(nombre = item.responsable ?: item.titulo, modifier = Modifier.abrePersona(item.responsableId, item.responsable), fotoUrl = item.avatarUrl, lado = 40.dp) },
                        fin = {
                            Checkbox(
                                checked = marcada,
                                onCheckedChange = if (abrir != null) ({ onAlternar(item.id) }) else null,
                                enabled = !enviando,
                                modifier = Modifier.semantics { contentDescription = "Elegir ${item.titulo}" },
                            )
                        },
                        flecha = false,
                        separador = i < items.lastIndex,
                        maxLineasSecundario = 3,
                    )
                }
            }
            if (!enLinea) {
                Text(NoCumplidasRules.SIN_CONEXION, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
            }
            // Como en «Lo que me toca decidir»: el secundario a la izquierda y con contorno; el lleno es lo que se vino a hacer.
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(
                    text = if (elegidas.size == items.size) "Quitar todas" else "Elegir todas",
                    onClick = onTodas,
                    enabled = !enviando,
                    modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                )
                NxPrimaryButton(
                    text = NoCumplidasRules.textoBoton(elegidas.size),
                    onClick = onReprogramar,
                    enabled = elegidas.isNotEmpty() && enLinea && !enviando,
                    loading = enviando,
                    modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                )
            }
        }
    }
}

/** Pide el motivo; la hoja se queda abierta mientras el servidor contesta para no perder lo escrito si falla. */
@Composable
internal fun HojaReprogramarNoCumplidas(
    elegidas: Int,
    enviando: Boolean,
    enLinea: Boolean,
    error: String?,
    onConfirmar: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by remember { mutableStateOf("") }
    val valido = NoCumplidasRules.motivoValido(motivo)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = NoCumplidasRules.tituloHoja(elegidas),
        subtitulo = "Pasan al siguiente día laborable a la hora que tenía cada una. El incumplimiento queda registrado y a cada persona le llega el aviso.",
        abrirCompleta = true,
        etiquetaAccion = "Reprogramar",
        onAccion = { onConfirmar(motivo.trim()) },
        accionHabilitada = valido && enLinea && !enviando,
        accionCargando = enviando,
    ) {
        OutlinedTextField(
            value = motivo,
            onValueChange = { motivo = it },
            enabled = !enviando,
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            shape = NxShapes.Field,
            label = { Text("Motivo") },
            placeholder = { Text("Ej. se cruzó con la urgencia de Plaza Norte") },
            supportingText = {
                Text(if (valido) "Listo para reprogramar." else "Mínimo ${NoCumplidasRules.MINIMO_MOTIVO} letras.")
            },
        )
        if (!enLinea) {
            Text(NoCumplidasRules.SIN_CONEXION, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
        error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.padding(top = 4.dp)) }
    }
}
