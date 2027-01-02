package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.SupervisedUserCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.KeyboardOptions
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * «Cuando no esté» (perfil de quien aprueba, API v2): ceder las aprobaciones del flujo a otra persona entre dos días, ver quién te cubre, cancelarlo, y
 * lo que te cubren a ti («Cubres a Luis», con «Devolver»). El servidor decide qué es válido; sus mensajes salen tal cual.
 */
@Composable
fun PerfilCuandoNoEsta(vm: DelegacionesViewModel, modifier: Modifier = Modifier) {
    val s by vm.state.collectAsState()
    val c = NxTheme.colors
    val oscuro = c.isDark
    val tinta = ModulosRules.tintaDe(CoreExtraModule.APROBACIONES.key, oscuro)
    val hoy = runCatching { java.time.LocalDate.parse(s.hoy) }.getOrNull() ?: mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.hoyMexico()

    NxGrupo(modifier = modifier, titulo = "Cuando no esté") {
        val recibidas = s.recibidas.map { DelegacionesRules.lineaRecibida(it, hoy) }
        val dadas = s.dadas.map { DelegacionesRules.lineaDada(it, hoy) }
        when {
            s.cargando && recibidas.isEmpty() && dadas.isEmpty() -> {
                Column(Modifier.fillMaxWidth().padding(16.dp)) {
                    Text("Revisando tus delegaciones…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
            }
            s.error != null && recibidas.isEmpty() && dadas.isEmpty() -> {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    // Un toque vuelve a leer todo lo que falló en la pantalla, y al volver la señal se lee solo.
                    val reintentar = mx.nexara.mobile.nativeapp.ui.enterprise.nxReintentar({ vm.cargar() })
                    Text(s.error!!, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
                    TextButton(onClick = { reintentar?.invoke() }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Reintentar") }
                }
            }
        }
        recibidas.forEach { l ->
            FilaDelegacion(l, tinta, enCurso = s.cancelandoId == l.id, onAccion = { vm.cancelar(l.id) })
            HorizontalDivider(color = c.borderSubtle, thickness = 0.5.dp, modifier = Modifier.padding(start = 16.dp))
        }
        dadas.forEach { l ->
            FilaDelegacion(l, tinta, enCurso = s.cancelandoId == l.id, onAccion = { vm.cancelar(l.id) })
            HorizontalDivider(color = c.borderSubtle, thickness = 0.5.dp, modifier = Modifier.padding(start = 16.dp))
        }
        s.errorCancelar?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.DangerText,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        NxFila(
            principal = if (dadas.isEmpty()) "Elegir quién te cubre" else "Programar otra ausencia",
            secundario = if (dadas.isEmpty()) "Tus aprobaciones pasan a otra persona mientras no estés" else null,
            inicio = { NxMosaico(tinta, Icons.Filled.Add, lado = 40.dp) },
            onClick = vm::abrirHoja,
            separador = false,
        )
        Text(
            "Cubre las aprobaciones del flujo (cotizaciones, gastos, compras y cierres). No incluye vehículos, multas, solicitudes de RH ni evidencias.",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
        )
    }
    if (s.hojaAbierta) HojaDelegar(vm, s)
}

@Composable
private fun FilaDelegacion(l: DelegacionesRules.Linea, tinta: mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta, enCurso: Boolean, onAccion: () -> Unit) {
    NxFila(
        principal = l.titulo,
        secundario = l.detalle.ifBlank { null },
        inicio = { NxMosaico(tinta, Icons.Outlined.SupervisedUserCircle, lado = 40.dp) },
        fin = {
            androidx.compose.foundation.layout.Column(horizontalAlignment = androidx.compose.ui.Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                DelegacionesRules.textoEstado(l.estado)?.let {
                    NxStatusChip(it, if (l.estado == DelegacionesRules.Estado.VIGENTE) NxTone.Success else NxTone.Neutral)
                }
                if (l.accion != null) {
                    TextButton(onClick = onAccion, enabled = !enCurso, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(if (enCurso) "…" else l.accion, color = NxColors.DangerText)
                    }
                }
            }
        },
        flecha = false,
        separador = false,
        maxLineasSecundario = 3,
    )
}

/** La hoja del formulario: a quién, desde y hasta qué día, y el motivo. «Delegar mis aprobaciones» como única acción. */
@Composable
private fun HojaDelegar(vm: DelegacionesViewModel, s: DelegacionesUiState) {
    val c = NxTheme.colors
    val listo = DelegacionesRules.puedeEnviar(s.delegado?.id, s.desde, s.hasta, s.motivo)
    NxSheet(
        onDismiss = vm::cerrarHoja,
        titulo = "Cuando no esté",
        subtitulo = "Elige quién aprueba por ti entre dos días",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Delegar mis aprobaciones",
        onAccion = vm::enviar,
        accionHabilitada = listo && !s.enviando,
        accionCargando = s.enviando,
    ) {
        if (s.delegado != null) {
            NxGrupo {
                NxFila(
                    principal = s.delegado.nombre.orEmpty().ifBlank { "Persona" },
                    secundario = "Aprobará por ti",
                    inicio = { NxAvatar(s.delegado.nombre.orEmpty(), lado = 40.dp, semilla = s.delegado.id.toString()) },
                    fin = { Text("Cambiar", style = MaterialTheme.typography.labelLarge, color = c.brandText) },
                    flecha = false,
                    onClick = { vm.elegirPersona(null) },
                    separador = false,
                )
            }
        } else {
            OutlinedTextField(
                value = s.consulta,
                onValueChange = vm::buscarPersonas,
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = NxShapes.Field,
                label = { Text("Quién aprueba por ti") },
                placeholder = { Text("Busca por nombre") },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            )
            when {
                s.errorPersonas != null -> Text(s.errorPersonas, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                s.buscandoPersonas && s.personas == null -> CircularProgressIndicator(color = NxColors.Brand, modifier = Modifier.padding(8.dp))
                else -> {
                    val todas = s.personas.orEmpty()
                    val lista = todas.take(DelegacionesRules.PERSONAS_VISIBLES)
                    if (lista.isEmpty()) {
                        Text("Nadie coincide con lo que escribiste.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    } else {
                        NxGrupo {
                            lista.forEachIndexed { i, p ->
                                NxFila(
                                    principal = p.nombre.orEmpty().ifBlank { "Persona ${p.id}" },
                                    inicio = { NxAvatar(p.nombre.orEmpty(), lado = 40.dp, semilla = p.id.toString()) },
                                    flecha = false,
                                    onClick = { vm.elegirPersona(p) },
                                    separador = i < lista.lastIndex,
                                )
                            }
                        }
                        if (todas.size > lista.size) {
                            Text("Escribe un nombre para ver a las otras ${todas.size - lista.size}.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                    }
                }
            }
        }
        DatePickerField(label = "Desde", value = s.desde, onValueChange = vm::cambiarDesde)
        DatePickerField(label = "Hasta (incluido)", value = s.hasta, onValueChange = vm::cambiarHasta)
        OutlinedTextField(
            value = s.motivo,
            onValueChange = vm::cambiarMotivo,
            modifier = Modifier.fillMaxWidth(),
            minLines = 1,
            maxLines = 4,
            shape = NxShapes.Field,
            label = { Text("Motivo") },
            placeholder = { Text("Viaje a Monterrey") },
            supportingText = { Text("${s.motivo.length}/${DelegacionesRules.MOTIVO_MAX}") },
        )
        s.errorEnvio?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.DangerText,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}
