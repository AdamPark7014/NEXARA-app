package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividadDelGasto
import mx.nexara.mobile.nativeapp.ui.console.servicios.ServiciosGestionRules.Paso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/** Asignar, visto bueno, reabrir, cancelar y pedir viático. Los pasos que valen salen del estado; quién puede lo decide la API. */
@Composable
internal fun PasosDeGestion(t: ServicioTicketDto, state: ServiciosUiState, vm: ServiciosViewModel) {
    if (t.puedeGestionar != true) return
    val pasos = ServiciosGestionRules.pasos(t)
    val libre = state.ocupado == null
    // Un formulario a la vez; al cambiar el estado del ticket se cierra.
    var forma by rememberSaveable(t.id, t.estado) { mutableStateOf<String?>(null) }
    var persona by rememberSaveable(t.id, t.atiende?.id) { mutableStateOf(t.atiende?.id) }
    var motivo by rememberSaveable(t.id, t.estado) { mutableStateOf("") }
    val ancho = Modifier.fillMaxWidth()
    val sinPersonas = if (state.personasNoCargaron) listOf("las personas") else emptyList()

    when (forma) {
        "asignar" -> Formulario(
            titulo = if (t.atiende == null) "Asignar" else "Reasignar",
            accion = if (t.atiende == null) "Asignar" else "Reasignar",
            habilitado = libre && persona != null && persona != t.atiende?.id,
            cargando = state.ocupado == "asignar",
            onCancelar = { forma = null },
            onEnviar = { persona?.let { vm.asignar(it) { forma = null } } },
        ) {
            NxAvisoDeApoyo(sinPersonas, vm::cargarPersonas)
            CampoPersona("¿Quién lo atiende?", "Elige a la persona", state.personas.filter { it.atiende != false }, persona, conNadie = false) { persona = it }
        }
        "reabrir", "cancelar" -> {
            val reabre = forma == "reabrir"
            Formulario(
                titulo = if (reabre) "Reabrir ticket" else "Cancelar ticket",
                accion = if (reabre) "Reabrir" else "Cancelar el ticket",
                habilitado = libre && motivo.isNotBlank(),
                cargando = state.ocupado == forma,
                peligro = !reabre,
                onCancelar = { forma = null },
                onEnviar = { if (reabre) vm.reabrir(motivo) { forma = null } else vm.cancelarTicket(motivo) { forma = null } },
            ) {
                NxFormTextField(
                    motivo, { motivo = it.take(600) },
                    label = if (reabre) "¿Por qué se reabre?" else "¿Por qué se cancela?", singleLine = false, minLines = 2,
                )
            }
        }
        "viatico" -> {
            var usuarioId by rememberSaveable { mutableStateOf(t.atiende?.id) }
            var categoria by rememberSaveable { mutableStateOf("COMBUSTIBLE") }
            var monto by rememberSaveable { mutableStateOf("") }
            var para by rememberSaveable { mutableStateOf("") }
            var actividad by remember { mutableStateOf<List<ActividadAsignableDto>>(emptyList()) }
            val falta = ServiciosGestionRules.faltaActividad(actividad.size) ?: ServiciosGestionRules.faltaViatico(monto)
            Formulario(
                titulo = "Pedir viático",
                accion = "Pedir viático",
                habilitado = libre && falta == null,
                cargando = state.ocupado == "viatico",
                onCancelar = { forma = null },
                onEnviar = { ServiciosGestionRules.monto(monto)?.let { vm.pedirViatico(usuarioId, categoria, it, para, actividad.firstOrNull()?.id) { forma = null } } },
            ) {
                NxAvisoDeApoyo(sinPersonas, vm::cargarPersonas)
                CampoActividadDelGasto(actividad, { actividad = it }, habilitado = libre, terminadas = true)
                CamposDeViatico(state.personas, usuarioId, { usuarioId = it }, categoria, { categoria = it }, monto, { monto = it }, para, { para = it })
                Text("Queda pendiente de aprobar, como cualquier viático.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (Paso.CERRAR in pasos) {
                if (t.puedeCerrar != false) {
                    NxPrimaryButton(
                        text = "Dar visto bueno", icon = Icons.Outlined.Check, loading = state.ocupado == "cerrar", enabled = libre, onClick = vm::cerrarTicket,
                    )
                }
                Text(ServiciosGestionRules.notaDeCierre(t), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            if (Paso.ASIGNAR in pasos) {
                if (t.atiende == null) {
                    NxPrimaryButton(text = "Asignar", enabled = libre, onClick = { forma = "asignar" })
                } else {
                    NxSecondaryButton(text = "Reasignar", enabled = libre, onClick = { forma = "asignar" }, modifier = ancho)
                }
            }
            if (Paso.REABRIR in pasos) NxSecondaryButton(text = "Reabrir", enabled = libre, onClick = { forma = "reabrir" }, modifier = ancho)
            if (t.estado != "CANCELADO") NxTextButton(text = "Pedir viático", enabled = libre, onClick = { forma = "viatico" })
            if (Paso.CANCELAR in pasos) {
                NxTextButton(text = "Cancelar ticket", enabled = libre, contentColor = NxColors.DangerText, onClick = { forma = "cancelar" })
            }
        }
    }
}

@Composable
private fun Formulario(
    titulo: String,
    accion: String,
    habilitado: Boolean,
    cargando: Boolean,
    onCancelar: () -> Unit,
    onEnviar: () -> Unit,
    peligro: Boolean = false,
    campos: @Composable () -> Unit,
) {
    NxGrupo(titulo = titulo) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            campos()
            if (peligro) {
                NxSecondaryButton(text = accion, enabled = habilitado, loading = cargando, contentColor = NxColors.DangerText, onClick = onEnviar, modifier = Modifier.fillMaxWidth())
            } else {
                NxPrimaryButton(text = accion, enabled = habilitado, loading = cargando, onClick = onEnviar)
            }
            NxTextButton(text = "Volver", enabled = !cargando, onClick = onCancelar)
        }
    }
}

/** Cómo quedó, qué dijo el cliente o por qué se canceló. */
@Composable
internal fun ComoQuedo(t: ServicioTicketDto) {
    val ahora = remember(t) { Instant.now() }
    if (t.estado == "CANCELADO") {
        t.canceladoMotivo?.trim()?.ifEmpty { null }?.let { Texto("Por qué se canceló", it, null) }
        return
    }
    if (t.estado != "RESUELTO" && t.estado != "CERRADO") return
    val pie = ServiciosGestionRules.comoQuedo(t, ahora).ifEmpty { null }
    val texto = listOfNotNull(t.resolucion?.trim()?.ifEmpty { null }, t.comentarioCliente?.trim()?.ifEmpty { null }?.let { "El cliente dijo: «$it»" })
        .joinToString("\n\n")
    if (texto.isNotEmpty() || pie != null) Texto("Cómo quedó", texto.ifEmpty { "Sin nota de cierre." }, pie)
}

@Composable
private fun Texto(titulo: String, texto: String, pie: String?) {
    NxGrupo(titulo = titulo, pie = pie) {
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.padding(16.dp))
    }
}

/** Viáticos del ticket y su historia, lo último arriba. */
@Composable
internal fun DineroEHistoria(t: ServicioTicketDto) {
    if (t.puedeGestionar != true) return
    val ahora = remember(t) { Instant.now() }
    val viaticos = t.viaticos.orEmpty()
    val fichas = LocalAbrirFicha.current
    if (viaticos.isNotEmpty()) {
        NxGrupo(titulo = "Viáticos") {
            viaticos.forEachIndexed { i, v ->
                NxFila(
                    principal = ServiciosGestionRules.conceptoDeViatico(v.categoria),
                    secundario = listOfNotNull(v.persona?.ifBlank { null }, v.estatus?.ifBlank { null }).joinToString(" · "),
                    fin = { Text(ServiciosGestionRules.pesos(v.monto ?: 0.0), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) },
                    onClick = fichas.viatico.con(v.id),
                    flecha = fichas.viatico.con(v.id) != null,
                    negrita = false,
                    separador = i < viaticos.lastIndex,
                )
            }
        }
    }
    val eventos = t.eventos.orEmpty().asReversed()
    if (eventos.isEmpty()) return
    var todos by rememberSaveable(t.id) { mutableStateOf(false) }
    val visibles = if (todos) eventos else eventos.take(4)
    NxGrupo(titulo = "Historia") {
        visibles.forEachIndexed { i, e ->
            NxFila(
                principal = ServiciosGestionRules.evento(e.tipo, e.detalle),
                secundario = listOfNotNull(
                    e.autor?.ifBlank { null },
                    ServiciosGestionRules.cuando(e.fecha, ahora),
                    e.detalle?.ifBlank { null }?.takeIf { !ServiciosGestionRules.esAsignacion(e.tipo) },
                ).joinToString(" · "),
                negrita = false,
                separador = i < visibles.lastIndex || !todos && eventos.size > 4,
            )
        }
        if (!todos && eventos.size > 4) NxFila(principal = "Ver toda la historia", separador = false, negrita = false, onClick = { todos = true })
    }
}
