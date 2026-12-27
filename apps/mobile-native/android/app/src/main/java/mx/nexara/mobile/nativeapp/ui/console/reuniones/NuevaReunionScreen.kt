package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.console.herramientas.FilaDeChips
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/**
 * «Nueva reunión» y «Editar la reunión», igual que en la web (`Convocar.tsx`): por dónde es, tipo, título, día y hora, de qué es
 * y quiénes. Nada se manda hasta tocar «Convocar» o «Guardar»; el servidor valida de verdad y su mensaje se enseña tal cual.
 */
@Composable
fun NuevaReunionScreen(
    onCreada: (Long) -> Unit,
    onSalir: () -> Unit,
    /** Con ella se cambia una que ya existe. */
    editarId: Long? = null,
    vm: NuevaReunionViewModel = viewModel(),
) {
    val s by vm.state.collectAsState()
    val f = s.form
    val haptics = rememberNxHaptics()
    var hoja by remember { mutableStateOf(HojaNueva.NINGUNA) }
    var confirmaSalir by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { vm.arrancar(editarId) }

    // Creada sin tropiezos: se abre su ficha. Con aviso (los invitados no se guardaron) se enseña primero.
    LaunchedEffect(s.creadaId, s.avisoPostCreacion) {
        val id = s.creadaId
        if (id != null && s.avisoPostCreacion == null) {
            haptics.exito()
            onCreada(id)
        }
    }

    val lista = !s.editando || s.reunion != null
    // Con algo capturado, salir pregunta antes de tirarlo; ya creada, se sale sin preguntar.
    val conAlgo = vm.hayCambios() && s.creadaId == null
    NxSheet(
        onDismiss = { if (!s.guardando) { if (conAlgo) confirmaSalir = true else onSalir() } },
        titulo = if (editarId == null) "Nueva reunión" else "Editar la reunión",
        protegida = conAlgo || s.guardando,
        etiquetaCancelar = "Cancelar",
        etiquetaAccion = if (!lista) null else if (s.editando) "Guardar" else "Convocar",
        onAccion = if (lista) ({ haptics.tick(); vm.guardar() }) else null,
        accionCargando = s.guardando,
        accionHabilitada = s.editando || f.asistentes.isNotEmpty(),
        motivoDeshabilitada = "Elige a quién convocar.".takeIf { !s.editando && f.asistentes.isEmpty() },
    ) {
        if (!lista) {
            s.errorReunion?.let { NxErrorBlock(it, onRetry = vm::cargarReunion) } ?: NxSkeletonList(itemCount = 5, itemHeight = 64.dp)
            return@NxSheet
        }
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
            s.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            if (s.cambiaMedio) {
                NxSegmented(
                    options = listOf("En persona", "Videollamada"),
                    selectedIndex = if (f.video) 1 else 0,
                    onSelect = { i -> haptics.tick(); vm.cambiar { it.copy(video = i == 1) } },
                )
            }
            if (!s.editando) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    NxSectionTitle(title = "Tipo de reunión")
                    FilaDeChips {
                        ConvocarRules.TIPOS.forEach { (clave, nombre, _) ->
                            NxFilterPill(nombre, null, f.tipo == clave, onClick = { haptics.tick(); vm.cambiar { it.copy(tipo = clave) } })
                        }
                    }
                }
            }
            NxFormTextField(
                value = f.titulo,
                onValueChange = { t -> vm.cambiar { it.copy(titulo = t.take(200)) } },
                label = if (s.editando) "Título" else "Título (opcional)",
                error = when {
                    !s.intentado -> null
                    s.editando && f.titulo.isBlank() -> "Ponle un título."
                    f.titulo.trim().length > 200 -> "El título es muy largo."
                    else -> null
                },
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                    CampoDia(
                        etiqueta = "Día",
                        valor = f.fecha,
                        onChange = { d -> vm.cambiar { it.copy(fecha = d) } },
                        modifier = Modifier.weight(1f),
                        error = if (s.intentado && !ConvocarRules.fechaValida(f.fecha)) "Elige el día" else null,
                    )
                    CampoHora(
                        etiqueta = "Hora",
                        valor = f.hora,
                        onChange = { h -> vm.cambiar { it.copy(hora = h) } },
                        modifier = Modifier.weight(1f),
                        error = when {
                            !s.intentado -> null
                            !ConvocarRules.horaValida(f.hora) -> "No es válida"
                            s.aGuardar.video && f.hora.isBlank() -> "Falta la hora"
                            else -> null
                        },
                    )
                }
                if (s.aGuardar.video) {
                    Text("A esa hora les suena a todos en su app.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                if (!s.editando && ConvocarRules.esDeDiaPasado(f.fecha, java.time.LocalDate.parse(vm.hoy()))) {
                    Text("Ese día ya pasó. Se puede convocar igual, por ejemplo para anotar una junta de ayer.", style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                } else if (!s.editando && ConvocarRules.esDeHoraPasada(f.fecha, f.hora, vm.ahora())) {
                    Text("Esa hora ya pasó. Cámbiala si la junta todavía no empieza.", style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                NxSectionTitle(title = "¿De qué es?")
                FilaDeChips {
                    ConvocarRules.Destino.entries.forEach { d ->
                        NxFilterPill(d.corta, null, f.destino == d, onClick = { haptics.tick(); vm.elegirDestino(d) })
                    }
                }
                if (f.destino.pideElegir) {
                    Text("Su minuta y sus acuerdos salen ahí.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                if (f.destino.pideElegir) {
                    Column(Modifier.padding(top = 2.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        NxGrupo {
                            NxFila(
                                principal = nombreElegido(s, f.destino, f.destinoId) ?: "Elegir ${f.destino.etiqueta.replaceFirst("De ", "")}",
                                onClick = { hoja = HojaNueva.DESTINO },
                                separador = false,
                            )
                        }
                        if (s.intentado && !ConvocarRules.deQueEsCompleto(f.destino, f.destinoId)) {
                            Text("Elige a cuál.", style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                        }
                        s.errorOpciones?.let { NxErrorBlock(it, onRetry = vm::cargarOpciones) }
                    }
                }
            }
            NxGrupo(titulo = if (s.porVenir) "Convocados" else "Estuvieron") {
                NxFila(
                    principal = if (f.asistentes.isEmpty()) "Elegir personas" else if (f.asistentes.size == 1) "1 persona" else "${f.asistentes.size} personas",
                    secundario = resumenNombres(s, f.asistentes),
                    onClick = { hoja = HojaNueva.PERSONAS },
                    separador = false,
                )
            }
            // En una que ya existe, los de fuera se cambian en sus datos.
            if (!s.editando) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSectionTitle(title = "Invitados de fuera", subtitle = "Alguien de otra empresa. No necesita cuenta.")
                    InvitadosEditor(
                        lista = f.invitados,
                        onCambio = { l -> vm.cambiar { it.copy(invitados = l) } },
                        mostrarErrores = s.intentado,
                    )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                NxFormTextField(
                    value = f.agenda,
                    onValueChange = { a -> vm.cambiar { it.copy(agenda = a.take(4000)) } },
                    label = "Agenda (opcional)",
                    singleLine = false,
                    minLines = 3,
                )
                if (!s.editando) Text("Si la dejas vacía, se pone la del tipo de reunión.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            if (s.porVenir) {
                NxGrupo {
                    PerfilFilaInterruptor(
                        titulo = "Avisarles en su teléfono",
                        descripcion = if (s.editando) "Si cambia el día o la hora, y a quien se sume." else "Les llega con el día y la hora.",
                        checked = f.avisar,
                        onChange = { v -> vm.cambiar { it.copy(avisar = v) } },
                    )
                }
            }
        }
    }

    when (hoja) {
        HojaNueva.PERSONAS -> HojaPersonas(
            titulo = if (s.porVenir) "¿Quién va?" else "¿Quién estuvo?",
            personas = s.personas,
            elegidas = f.asistentes,
            varias = true,
            onDismiss = { hoja = HojaNueva.NINGUNA },
            onConfirmar = { ids -> vm.cambiar { it.copy(asistentes = ids) }; hoja = HojaNueva.NINGUNA },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = vm::cargarPersonas,
        )
        HojaNueva.DESTINO -> HojaDestino(
            destino = f.destino,
            s = s,
            onDismiss = { hoja = HojaNueva.NINGUNA },
            onElegir = { id -> vm.cambiar { it.copy(destinoId = id) }; hoja = HojaNueva.NINGUNA },
            onReintentar = vm::cargarOpciones,
        )
        HojaNueva.NINGUNA -> Unit
    }

    if (confirmaSalir) {
        AlertDialog(
            onDismissRequest = { confirmaSalir = false },
            title = { Text(if (s.editando) "¿Salir sin guardar?" else "¿Salir sin convocar la reunión?") },
            text = { Text("Se pierde lo que cambiaste.") },
            confirmButton = { TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { confirmaSalir = false; onSalir() }) { Text("Salir") } },
            dismissButton = { TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { confirmaSalir = false }) { Text("Seguir editando") } },
        )
    }

    val id = s.creadaId
    if (id != null && s.avisoPostCreacion != null) {
        AlertDialog(
            onDismissRequest = {},
            title = { Text(if (s.editando) "Reunión guardada" else "Reunión convocada") },
            text = { Text(s.avisoPostCreacion.orEmpty()) },
            confirmButton = { TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { onCreada(id) }) { Text("Ver la reunión") } },
        )
    }
}

private enum class HojaNueva { NINGUNA, PERSONAS, DESTINO }

private fun nombreElegido(s: NuevaReunionUiState, destino: ConvocarRules.Destino, id: Long?): String? {
    if (id == null) return null
    val o = s.opciones ?: return null
    return when (destino) {
        ConvocarRules.Destino.PROYECTO -> o.proyectos.orEmpty().firstOrNull { it.id == id }?.let { ConvocarRules.etiquetaProyecto(it.nombre, it.cliente) }
        ConvocarRules.Destino.SERVICIO -> o.clientesServicio.orEmpty().firstOrNull { it.id == id }?.nombre
        ConvocarRules.Destino.COMERCIAL -> o.clientesFinales.orEmpty().firstOrNull { it.id == id }?.nombre
        ConvocarRules.Destino.INTERNA -> null
    }
}

private fun resumenNombres(s: NuevaReunionUiState, ids: Set<Long>): String? {
    if (ids.isEmpty()) return null
    val nombres = ids.mapNotNull { id ->
        s.personas.firstOrNull { it.id == id }?.nombre ?: s.reunion?.asistentes?.firstOrNull { it.userId == id }?.user?.nombre
    }
    if (nombres.isEmpty()) return null
    return if (nombres.size <= 3) nombres.joinToString(", ") else nombres.take(2).joinToString(", ") + " y ${nombres.size - 2} más"
}

/** Lista de proyectos o clientes para «¿De qué es?», con buscador. */
@Composable
private fun HojaDestino(
    destino: ConvocarRules.Destino,
    s: NuevaReunionUiState,
    onDismiss: () -> Unit,
    onElegir: (Long) -> Unit,
    onReintentar: () -> Unit,
) {
    var busqueda by remember { mutableStateOf("") }
    val opciones: List<Pair<Long, String>> = remember(s.opciones, destino) {
        val o = s.opciones
        when (destino) {
            ConvocarRules.Destino.PROYECTO -> o?.proyectos.orEmpty().mapNotNull { p -> p.id?.let { it to ConvocarRules.etiquetaProyecto(p.nombre, p.cliente) } }
            ConvocarRules.Destino.SERVICIO -> o?.clientesServicio.orEmpty().mapNotNull { c -> c.id?.let { it to c.nombre.orEmpty().ifBlank { "Cliente" } } }
            ConvocarRules.Destino.COMERCIAL -> o?.clientesFinales.orEmpty().mapNotNull { c -> c.id?.let { it to c.nombre.orEmpty().ifBlank { "Cliente" } } }
            ConvocarRules.Destino.INTERNA -> emptyList()
        }
    }
    val lista = remember(opciones, busqueda) { opciones.filter { busqueda.isBlank() || it.second.lowercase().contains(busqueda.trim().lowercase()) } }
    NxSheet(onDismiss = onDismiss, titulo = "Elegir ${destino.etiqueta.replaceFirst("De ", "")}", fraccionDeAlto = 0.85f, desplazable = false) {
        Column(Modifier.weight(1f).padding(horizontal = NxMedidas.MargenLateral).padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSearchField(value = busqueda, onValueChange = { busqueda = it }, placeholder = "Buscar")
            when {
                s.cargandoOpciones && s.opciones == null -> Text("Cargando…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 16.dp))
                s.errorOpciones != null && s.opciones == null -> NxErrorBlock(s.errorOpciones, onRetry = onReintentar)
                lista.isEmpty() -> NxInfoNote(if (busqueda.isBlank()) "No hay nada que elegir aquí todavía." else "Nada se llama así.")
                else -> LazyColumn(Modifier.weight(1f, fill = false)) {
                    items(lista, key = { it.first }) { (id, nombre) ->
                        NxFila(principal = nombre, onClick = { onElegir(id) }, maxLineasPrincipal = 2)
                    }
                }
            }
        }
    }
}
