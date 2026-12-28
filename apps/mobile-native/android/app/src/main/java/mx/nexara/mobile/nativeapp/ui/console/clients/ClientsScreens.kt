package mx.nexara.mobile.nativeapp.ui.console.clients

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import android.app.Application
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.access.ClientSector
import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxContactoAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.console.util.copiarAlPortapapeles
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxListRow
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTarjetaAbierta
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTituloConRecuento

/**
 * Clientes de NEXARA Core — las tres pantallas de
 * `apps/web/app/(panels)/erp/clientes`: padrón por sector, ficha con datos
 * fiscales y proyectos, y alta con consulta de RFC.
 */

/** «RFC · XAXX010101000» y, debajo, la razón social: el RFC lleva su etiqueta. */
private fun ClientDto.subtitleLine(): String =
    listOfNotNull(
        taxId?.takeIf { it.isNotBlank() }?.let { "RFC · $it" },
        legalName?.takeIf { it.isNotBlank() },
    )
        .joinToString("\n")
        .ifBlank { "Sin datos fiscales" }

// ── Padrón ──────────────────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClientsListScreen(
    onOpenClient: (Long) -> Unit,
    onNewClient: (ClientSector?) -> Unit,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    /** La ficha desactivó, reactivó o eliminó un cliente: hay que volver a pedir la lista. */
    refreshRequested: Boolean = false,
    onRefreshConsumed: () -> Unit = {},
) {
    val vm: ClientsListViewModel = viewModel()
    val state by vm.state.collectAsState()

    LaunchedEffect(refreshRequested) {
        if (refreshRequested) {
            vm.load(refresh = true)
            onRefreshConsumed()
        }
    }

    if (state.allowedSectors.isEmpty()) {
        NxEmptyState(
            title = "Sin acceso al padrón",
            subtitle = "Tu correo no tiene sectores de clientes asignados.",
            icon = IconosModulo.Clientes,
        )
        return
    }

    // Sin encabezado repetido: la barra ya dice «Clientes». Arriba, lo que más se usa: buscar.
    Box(Modifier.fillMaxSize()) {
        NxPullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.load(refresh = true) },
            modifier = Modifier.fillMaxSize(),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = contentPadding.calculateStartPadding(LocalLayoutDirection.current),
                    end = contentPadding.calculateEndPadding(LocalLayoutDirection.current),
                    top = contentPadding.calculateTopPadding(),
                    // Espacio para que el botón «Nuevo cliente» no tape la última fila.
                    bottom = RellenoConFab + 8.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    NxSearchField(
                        value = state.query,
                        onValueChange = vm::setQuery,
                        placeholder = "Buscar nombre, RFC o razón social",
                    )
                }

                if (state.allowedSectors.size > 1) {
                    item {
                        // Carrusel único de chips: llega al borde, con degradado, y el primero queda en el margen.
                        NxFilterBar(sangrado = NxMedidas.MargenLateral) {
                            state.allowedSectors.forEach { sector ->
                                NxFilterChip(
                                    selected = state.sector == sector,
                                    onClick = { vm.selectSector(sector) },
                                    label = { Text(sector.shortLabel, maxLines = 1) },
                                    leadingIcon = {
                                        Icon(
                                            imageVector = sector.glyph.icon,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    },
                                )
                            }
                        }
                    }
                }

                state.sector?.let { sector ->
                    item {
                        // La cuenta va dentro del título («Todos · 12»), no suelta a la derecha.
                        NxSectionTitle(
                            title = nxTituloConRecuento(sector.shortLabel, state.visible.size.takeIf { !state.loading }),
                            subtitle = sector.help,
                        )
                    }
                }

                state.error?.let { err ->
                    item {
                        if (state.items.isEmpty()) {
                            NxErrorBlock(err) { vm.load() }
                        } else {
                            NxRefreshErrorBanner(err, onRetry = { vm.load(refresh = true) })
                        }
                    }
                }

                when {
                    state.loading -> item { NxSkeletonList() }
                    state.error != null && state.items.isEmpty() -> Unit
                    state.items.isNotEmpty() && state.visible.isEmpty() -> item {
                        NxEmptyState(
                            title = "Sin coincidencias",
                            subtitle = "Ningún cliente de este sector coincide con «${state.query.trim()}».",
                            actionLabel = "Limpiar búsqueda",
                            onAction = { vm.setQuery("") },
                            icon = IconosModulo.Clientes,
                        )
                    }
                    state.visible.isEmpty() -> item {
                        if (state.permisos.puedeAgregar) {
                            NxEmptyState(
                                title = "Nadie en este sector todavía",
                                subtitle = "Da de alta el primer cliente del sector.",
                                actionLabel = "Nuevo cliente",
                                onAction = { onNewClient(state.sector) },
                                icon = IconosModulo.Clientes,
                            )
                        } else {
                            NxEmptyState(
                                title = "Nadie en este sector todavía",
                                subtitle = "Aún no hay clientes dados de alta en este sector.",
                                icon = IconosModulo.Clientes,
                            )
                        }
                    }
                    else -> items(state.visible, key = { it.id }) { client ->
                        if (client.id == state.visible.first().id) mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(client.id, abrir = onOpenClient)
                        val inactivo = ClientRules.isInactive(client.status)
                        val encargado = client.owner?.nombre?.split(Regex("\\s+"))?.take(2)?.joinToString(" ")
                            ?: "Sin encargado"
                        NxListRow(
                            title = client.name.orEmpty().ifBlank { "Sin nombre" },
                            modifier = Modifier.nxTarjetaAbierta(client.id),
                            subtitle = client.subtitleLine(),
                            meta = listOfNotNull(
                                client.sectorNames
                                    .mapNotNull { ClientSector.fromApi(it)?.shortLabel }
                                    .joinToString(" · ")
                                    .ifBlank { null },
                                // El encargado va en el texto, no en un chip que se corta con nombres largos.
                                encargado.takeIf { state.showOwner },
                            ).joinToString("\n").ifBlank { null },
                            // El único chip es el estado: «Inactivo». Un chip «Ver» no dice nada.
                            chipText = if (inactivo) ClientRules.STATUS_INACTIVO else null,
                            chipTone = NxTone.Warning,
                            onClick = { onOpenClient(client.id) },
                        )
                    }
                }
            }
        }

        // Solo quien puede agregar ve el botón; el servidor vuelve a comprobarlo.
        if (state.permisos.puedeAgregar) {
            MoreFab(text = "Nuevo cliente", onClick = { onNewClient(state.sector) })
        }
    }
}

// ── Ficha ───────────────────────────────────────────────────────────────────

@Composable
fun ClientDetailScreen(
    clientId: Long,
    // La barra superior ya trae la flecha de volver; no se repite un «← Clientes».
    @Suppress("UNUSED_PARAMETER") onBack: () -> Unit,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    /** Se desactivó o reactivó: el padrón debe recargarse al volver. */
    onChanged: () -> Unit = {},
    /** Se eliminó: regresar al padrón (y recargarlo). */
    onDeleted: () -> Unit = {},
) {
    val app = LocalContext.current.applicationContext as Application
    val vm: ClientDetailViewModel = viewModel(
        key = "client-$clientId",
        factory = ClientDetailViewModel.factory(app, clientId),
    )
    val state by vm.state.collectAsState()
    val client = state.client
    var confirm by remember { mutableStateOf<ClientConfirm?>(null) }
    var editandoContacto by remember { mutableStateOf(false) }

    LaunchedEffect(state.cambios) {
        if (state.cambios > 0) onChanged()
    }
    LaunchedEffect(state.deleted) {
        if (state.deleted) onDeleted()
    }

    confirm?.let { c ->
        ConfirmActionDialog(
            title = c.title,
            message = c.message,
            confirmLabel = c.confirmLabel,
            danger = c.danger,
            onDismiss = { confirm = null },
            onConfirm = {
                confirm = null
                c.onConfirm()
            },
        )
    }

    if (editandoContacto && client != null) {
        HojaEditarContacto(
            client = client,
            conFiscales = state.permisos.puedeEditar,
            guardando = state.guardandoContacto,
            error = state.errorContacto,
            onCerrar = {
                editandoContacto = false
                vm.limpiarErrorContacto()
            },
            onGuardar = { cuerpo -> vm.guardarContacto(cuerpo) { editandoContacto = false } },
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(contentPadding),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (state.loading && client == null) {
            item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
        }

        state.error?.let { err ->
            item { NxErrorBlock(err) { vm.load() } }
        }

        if (client != null) {
            item {
                NxSectionHeader(
                    title = client.name.orEmpty().ifBlank { "Sin nombre" },
                    subtitle = "Encargado: ${client.owner?.nombre ?: "—"}",
                    trailing = if (state.showOwnerActions) {
                        {
                            OwnerActionsMenu(
                                toggleLabel = ClientRules.toggleActiveTitle(state.inactivo),
                                deleteLabel = ClientRules.DELETE_TITLE,
                                contentDescription = "Opciones del cliente",
                                inactivo = state.inactivo,
                                puedeDesactivar = state.permisos.puedeDesactivar,
                                puedeEliminar = state.permisos.puedeEliminar,
                                enabled = !state.busy && !state.deleted,
                                onToggleActive = {
                                    val inactivo = state.inactivo
                                    confirm = ClientConfirm(
                                        title = ClientRules.toggleActiveTitle(inactivo),
                                        message = ClientRules.toggleActiveMessage(client.name, inactivo),
                                        confirmLabel = ClientRules.toggleActiveConfirmLabel(inactivo),
                                        danger = !inactivo,
                                        onConfirm = { vm.setActive(activo = inactivo) },
                                    )
                                },
                                onDelete = {
                                    confirm = ClientConfirm(
                                        title = ClientRules.DELETE_TITLE,
                                        message = ClientRules.deleteMessage(client.name),
                                        confirmLabel = "Eliminar",
                                        danger = true,
                                        onConfirm = { vm.delete() },
                                    )
                                },
                            )
                        }
                    } else {
                        null
                    },
                )
            }

            if (state.inactivo || state.busy) {
                item {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (state.inactivo) {
                            NxStatusChip(ClientRules.STATUS_INACTIVO, NxTone.Warning, icon = Icons.Outlined.Block)
                        }
                        if (state.busy) {
                            Text("Guardando…", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                    }
                }
            }

            item {
                NxPanelShell {
                    Text("Fiscal", fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    ClientFactRow("Razón social", client.legalName)
                    // Mantener pulsado el RFC lo copia (para pegarlo en una factura o en el SAT).
                    ClientFactRow("RFC", client.taxId, copiable = true)
                    ClientFactRow("Dirección", client.fiscalAddress)
                    ClientFactRow("Código postal", client.fiscalZipCode)
                    ClientFactRow("Régimen", DatosFiscalesRules.etiqueta(client.fiscalRegime))
                    ClientFactRow("Correo", client.billingEmail)
                    ClientFactRow("Teléfono", client.billingPhone)
                    // Teléfono, correo y dirección se tocan: Llamar, WhatsApp, Correo y Mapa (solo los que hay).
                    NxContactoAcciones(
                        telefono = client.billingPhone,
                        correo = client.billingEmail,
                        direccion = client.fiscalAddress,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                    // Corregir teléfono, correo y dirección sin pasar por la computadora (tanda 2 de «funciones que faltan»).
                    if (state.puedeEditarContacto) {
                        NxSecondaryButton(
                            text = ClientContactoRules.etiqueta(state.permisos),
                            icon = Icons.Outlined.Edit,
                            compacto = true,
                            enabled = !state.busy,
                            onClick = {
                                vm.limpiarErrorContacto()
                                editandoContacto = true
                            },
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                }
            }

            item {
                NxPanelShell {
                    Text("Sectores", fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        state.clientSectors.forEach { sector ->
                            NxStatusChip(sector.shortLabel, NxTone.Brand, icon = sector.glyph.icon)
                        }
                    }
                    if (state.addableSectors.isNotEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            state.addableSectors.forEach { sector ->
                                MoreBotonContorno(
                                    onClick = { vm.addSector(sector) },
                                    enabled = !state.busy,
                                ) { Text("+ ${sector.shortLabel}") }
                            }
                        }
                    }
                }
            }

            if (state.hasProyecto) {
                item {
                    val fichas = LocalAbrirFicha.current
                    NxPanelShell {
                        Text("Proyectos (${state.projects.size})", fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        if (client.serviceClientId == null) {
                            Text(
                                "Falta puente operativo.",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        } else {
                            if (state.projects.isEmpty()) {
                                Text(
                                    "Sin proyectos aún.",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            } else {
                                state.projects.forEach { project ->
                                    val inactivo = ClientRules.isProjectInactive(project.status)
                                    NxListRow(
                                        title = project.title.orEmpty().ifBlank { "Proyecto ${project.id}" },
                                        subtitle = ClientRules.projectStatusLabel(project.status)
                                            .takeUnless { inactivo },
                                        chipText = if (inactivo) ClientRules.STATUS_INACTIVO else null,
                                        chipTone = NxTone.Warning,
                                        onClick = fichas.proyecto.con(project.id),
                                        // Mismos permisos que el cliente: solo Christian.
                                        trailing = if (state.showOwnerActions) {
                                            {
                                                OwnerActionsMenu(
                                                    toggleLabel = ClientRules.projectToggleTitle(inactivo),
                                                    deleteLabel = ClientRules.PROJECT_DELETE_TITLE,
                                                    contentDescription = "Opciones del proyecto",
                                                    inactivo = inactivo,
                                                    puedeDesactivar = state.permisos.puedeDesactivar,
                                                    puedeEliminar = state.permisos.puedeEliminar,
                                                    enabled = !state.busy,
                                                    onToggleActive = {
                                                        confirm = ClientConfirm(
                                                            title = ClientRules.projectToggleTitle(inactivo),
                                                            message = ClientRules.projectToggleMessage(
                                                                project.title,
                                                                inactivo,
                                                            ),
                                                            confirmLabel = ClientRules.toggleActiveConfirmLabel(inactivo),
                                                            danger = !inactivo,
                                                            onConfirm = {
                                                                vm.setProjectActive(project.id, activo = inactivo)
                                                            },
                                                        )
                                                    },
                                                    onDelete = {
                                                        confirm = ClientConfirm(
                                                            title = ClientRules.PROJECT_DELETE_TITLE,
                                                            message = ClientRules.projectDeleteMessage(project.title),
                                                            confirmLabel = "Eliminar",
                                                            danger = true,
                                                            onConfirm = { vm.deleteProject(project.id) },
                                                        )
                                                    },
                                                )
                                            }
                                        } else {
                                            null
                                        },
                                    )
                                    Spacer(Modifier.height(6.dp))
                                }
                            }
                            if (state.canCreateProject) {
                                Spacer(Modifier.height(8.dp))
                                NxFormTextField(
                                    value = state.projectTitle,
                                    onValueChange = vm::setProjectTitle,
                                    label = "Nombre del proyecto",
                                )
                                Spacer(Modifier.height(8.dp))
                                DatePickerField(
                                    label = "Inicio",
                                    value = state.projectStart,
                                    onValueChange = vm::setProjectStart,
                                )
                                Spacer(Modifier.height(8.dp))
                                MoreBoton(
                                    onClick = { vm.createProject() },
                                    enabled = !state.busy,
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text("Crear proyecto") }
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }
}

/** Confirmación pendiente en la ficha (desactivar, reactivar, eliminar). */
internal data class ClientConfirm(
    val title: String,
    val message: String,
    val confirmLabel: String,
    val danger: Boolean,
    val onConfirm: () -> Unit,
)

/**
 * Menú ⋮ del dueño (cliente o proyecto): solo aparece con `puedeDesactivar` o
 * `puedeEliminar` (Christian).
 */
@Composable
private fun OwnerActionsMenu(
    toggleLabel: String,
    deleteLabel: String,
    contentDescription: String,
    inactivo: Boolean,
    puedeDesactivar: Boolean,
    puedeEliminar: Boolean,
    enabled: Boolean,
    onToggleActive: () -> Unit,
    onDelete: () -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }, enabled = enabled) {
            Icon(Icons.Default.MoreHoriz, contentDescription = contentDescription)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (puedeDesactivar) {
                DropdownMenuItem(
                    text = { Text(toggleLabel) },
                    leadingIcon = {
                        Icon(
                            if (inactivo) Icons.Outlined.RestartAlt else Icons.Outlined.Block,
                            contentDescription = null,
                        )
                    },
                    onClick = {
                        open = false
                        onToggleActive()
                    },
                )
            }
            if (puedeEliminar) {
                DropdownMenuItem(
                    text = { Text(deleteLabel, color = NxColors.DangerText) },
                    leadingIcon = {
                        Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = NxColors.DangerText)
                    },
                    onClick = {
                        open = false
                        onDelete()
                    },
                )
            }
        }
    }
}

/**
 * Confirmación de una acción del dueño. Con [danger] el botón va en rojo
 * (eliminar, desactivar); el texto ya avisa si no se puede deshacer.
 */
@Composable
internal fun ConfirmActionDialog(
    title: String,
    message: String,
    confirmLabel: String,
    danger: Boolean,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title, fontWeight = FontWeight.SemiBold) },
        text = { Text(message, style = MaterialTheme.typography.bodyMedium) },
        confirmButton = {
            // Lo destructivo no es un botón lleno: texto `danger-text` (sistema de apps).
            if (danger) {
                TextButton(onClick = onConfirm) {
                    Text(confirmLabel, style = MaterialTheme.typography.labelLarge, color = NxColors.DangerText)
                }
            } else {
                MoreBoton(onClick = onConfirm) { Text(confirmLabel) }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ClientFactRow(label: String, value: String?, copiable: Boolean = false) {
    val contexto = LocalContext.current
    val aCopiar = if (copiable) ContactoRules.copiable(value) else null
    Row(
        Modifier
            .fillMaxWidth()
            .then(
                if (aCopiar != null) {
                    // 48 dp de toque y la pulsación larga copia; TalkBack lo anuncia como acción de la fila.
                    Modifier.heightIn(min = 48.dp).combinedClickable(
                        onClick = {},
                        onLongClick = { copiarAlPortapapeles(contexto, label, aCopiar) },
                        onLongClickLabel = "Copiar $label",
                    )
                } else {
                    Modifier
                },
            )
            .padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, modifier = Modifier.padding(end = 12.dp))
        Text(
            value?.takeIf { it.isNotBlank() } ?: "—",
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = NxColors.Slate,
            modifier = Modifier.weight(1f, fill = false),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
    }
}

// ── Alta ────────────────────────────────────────────────────────────────────

@Composable
fun NewClientScreen(
    presetSector: ClientSector?,
    // La barra superior («Nuevo cliente») ya trae título y flecha de volver.
    @Suppress("UNUSED_PARAMETER") onBack: () -> Unit,
    onCreated: (Long) -> Unit,
    contentPadding: PaddingValues = PaddingValues(16.dp),
) {
    val app = LocalContext.current.applicationContext as Application
    val vm: NewClientViewModel = viewModel(factory = NewClientViewModel.factory(app, presetSector))
    val state by vm.state.collectAsState()

    LaunchedEffect(state.createdId) {
        state.createdId?.let(onCreated)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(contentPadding),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column {
                Text("Sectores", fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(6.dp))
                NxFilterBar(contentPadding = PaddingValues(0.dp)) {
                    state.allowedSectors.forEach { sector ->
                        NxFilterChip(
                            selected = sector in state.sectors,
                            onClick = { vm.toggleSector(sector) },
                            label = { Text(sector.shortLabel) },
                            leadingIcon = {
                                Icon(
                                    imageVector = sector.glyph.icon,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                        )
                    }
                }
            }
        }

        item {
            NxFormTextField(
                value = state.name,
                onValueChange = { vm.setField("name", it) },
                label = "Nombre comercial *",
            )
        }
        item {
            NxFormTextField(
                value = state.legalName,
                onValueChange = { vm.setField("legalName", it) },
                label = "Razón social *",
            )
        }
        item {
            Column {
                NxFormTextField(
                    value = state.taxId,
                    onValueChange = { vm.setField("taxId", it) },
                    label = "RFC",
                )
                Spacer(Modifier.height(6.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MoreBotonContorno(onClick = { vm.lookupRfc() }, enabled = !state.lookupBusy) {
                        Text(if (state.lookupBusy) "Consultando…" else "Consultar RFC")
                    }
                    state.lookupMessage?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        item {
            NxFormTextField(
                value = state.fiscalRegime,
                onValueChange = { vm.setField("fiscalRegime", it) },
                label = "Régimen fiscal",
            )
        }
        item {
            NxFormTextField(
                value = state.fiscalAddress,
                onValueChange = { vm.setField("fiscalAddress", it) },
                label = "Dirección fiscal",
            )
        }
        item {
            NxFormTextField(
                value = state.fiscalZipCode,
                onValueChange = { vm.setField("fiscalZipCode", it) },
                label = "CP fiscal",
            )
        }
        item {
            NxFormTextField(
                value = state.billingEmail,
                onValueChange = { vm.setField("billingEmail", it) },
                label = "Email de facturación",
            )
        }
        item {
            NxFormTextField(
                value = state.billingPhone,
                onValueChange = { vm.setField("billingPhone", it) },
                label = "Teléfono",
            )
        }
        item {
            NxFormTextField(
                value = state.notes,
                onValueChange = { vm.setField("notes", it) },
                label = "Notas",
                singleLine = false,
                minLines = 2,
            )
        }

        state.error?.let { err ->
            item { NxErrorBlock(err) }
        }

        item {
            MoreBoton(
                onClick = { vm.create() },
                enabled = !state.saving,
                modifier = Modifier.fillMaxWidth(),
            ) { Text(if (state.saving) "Guardando…" else "Crear cliente") }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }
}
