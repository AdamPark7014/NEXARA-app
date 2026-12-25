package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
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

    // Un toque «atrás» con algo capturado pregunta antes de tirarlo; ya creada, se sale sin preguntar.
    BackHandler(enabled = vm.hayCambios() && s.creadaId == null && !s.guardando) { confirmaSalir = true }

    // Creada sin tropiezos: se abre su ficha. Con aviso (los invitados no se guardaron) se enseña primero.
    LaunchedEffect(s.creadaId, s.avisoPostCreacion) {
        val id = s.creadaId
        if (id != null && s.avisoPostCreacion == null) {
            haptics.exito()
            onCreada(id)
        }
    }

    if (s.editando && s.reunion == null) {
        NxScreenScaffold {
            Column(Modifier.padding(16.dp)) {
                if (s.errorReunion == null) {
                    NxSkeletonList(itemCount = 5, itemHeight = 64.dp)
                } else {
                    NxEmptyState(title = s.errorReunion.orEmpty(), subtitle = "", actionLabel = "Reintentar", onAction = vm::cargarReunion, icon = IconosModulo.Reuniones)
                }
            }
        }
        return
    }
    NxScreenScaffold {
        Column(Modifier.fillMaxSize()) {
            LazyColumn(
                state = rememberLazyListState(),
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
            ) {
                if (s.cambiaMedio) {
                    item(key = "medio") {
                        NxSegmented(
                            options = listOf("En persona", "Videollamada"),
                            selectedIndex = if (f.video) 1 else 0,
                            onSelect = { i -> haptics.tick(); vm.cambiar { it.copy(video = i == 1) } },
                        )
                    }
                }
                if (!s.editando) item(key = "tipo") {
                    NxGrupo(titulo = "Tipo de reunión") {
                        ConvocarRules.TIPOS.forEach { (clave, nombre, cuando) ->
                            NxFila(
                                principal = nombre,
                                secundario = cuando,
                                fin = if (f.tipo == clave) ({ Icon(Icons.Filled.Check, contentDescription = "Elegido", tint = NxColors.Brand, modifier = Modifier.size(22.dp)) }) else null,
                                onClick = { haptics.tick(); vm.cambiar { it.copy(tipo = clave) } },
                                flecha = false,
                            )
                        }
                    }
                }
                item(key = "titulo") {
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
                }
                item(key = "cuando") {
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
                }
                item(key = "de-que-es") {
                    NxGrupo(titulo = "¿De qué es?", pie = "Interna es una junta del equipo. Si es de un proyecto o de un cliente, se liga para que su minuta y acuerdos salgan ahí.") {
                        ConvocarRules.Destino.entries.forEach { d ->
                            NxFila(
                                principal = d.etiqueta,
                                fin = if (f.destino == d) ({ Icon(Icons.Filled.Check, contentDescription = "Elegido", tint = NxColors.Brand, modifier = Modifier.size(22.dp)) }) else null,
                                onClick = { haptics.tick(); vm.elegirDestino(d) },
                                flecha = false,
                            )
                        }
                    }
                    if (f.destino.pideElegir) {
                        Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                item(key = "personas") {
                    NxGrupo(titulo = if (s.porVenir) "Convocados" else "Estuvieron") {
                        NxFila(
                            principal = if (f.asistentes.isEmpty()) "Elegir personas" else if (f.asistentes.size == 1) "1 persona" else "${f.asistentes.size} personas",
                            secundario = resumenNombres(s, f.asistentes),
                            onClick = { hoja = HojaNueva.PERSONAS },
                            separador = false,
                        )
                    }
                }
                // En una que ya existe, los de fuera se cambian en sus datos.
                if (!s.editando) item(key = "invitados") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSectionTitle(title = "Invitados de fuera", subtitle = "Alguien de otra empresa. No necesita cuenta.")
                        InvitadosEditor(
                            lista = f.invitados,
                            onCambio = { l -> vm.cambiar { it.copy(invitados = l) } },
                            mostrarErrores = s.intentado,
                        )
                    }
                }
                item(key = "agenda") {
                    NxFormTextField(
                        value = f.agenda,
                        onValueChange = { a -> vm.cambiar { it.copy(agenda = a.take(4000)) } },
                        label = "Agenda (opcional)",
                        singleLine = false,
                        minLines = 3,
                    )
                    if (!s.editando) Text("Si la dejas vacía, se pone la del tipo de reunión.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, modifier = Modifier.padding(top = 4.dp))
                }
                if (s.porVenir) {
                    item(key = "avisar") {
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
            Dock(boton = if (s.editando) "Guardar" else "Convocar", guardando = s.guardando, error = s.error, onCrear = { haptics.tick(); vm.guardar() })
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

@Composable
private fun Dock(boton: String, guardando: Boolean, error: String?, onCrear: () -> Unit) {
    HorizontalDivider(color = NxTheme.colors.border, thickness = 0.5.dp)
    Column(
        Modifier.fillMaxWidth().background(NxTheme.colors.card).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Junto al botón: al final de la lista no se veía y parecía que no pasaba nada.
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        NxPrimaryButton(text = boton, onClick = onCrear, loading = guardando, enabled = !guardando, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
    }
}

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
    NxSheet(onDismiss = onDismiss, titulo = "Elegir ${destino.etiqueta.replaceFirst("De ", "")}", fraccionDeAlto = 0.85f) {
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
