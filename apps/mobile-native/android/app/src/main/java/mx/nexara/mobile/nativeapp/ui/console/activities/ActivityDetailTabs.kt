package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels

@Composable
fun ActivityInfoTab(
    a: ActivityDto,
    @Suppress("UNUSED_PARAMETER") statusColor: Color,
    canEdit: Boolean = false,
    editing: Boolean = false,
    saving: Boolean = false,
    saveError: String? = null,
    editEstatus: String = a.estatus,
    editPrioridad: String = "",
    editDescripcion: String = "",
    editIndicaciones: String = "",
    editFechaInicio: String = "",
    editFechaEntrega: String = "",
    editFechaFin: String = "",
    showManagerFields: Boolean = true,
    onStartEdit: () -> Unit = {},
    onCancelEdit: () -> Unit = {},
    onEstatusChange: (String) -> Unit = {},
    onPrioridadChange: (String) -> Unit = {},
    onDescripcionChange: (String) -> Unit = {},
    onIndicacionesChange: (String) -> Unit = {},
    onFechaInicioChange: (String) -> Unit = {},
    onFechaEntregaChange: (String) -> Unit = {},
    onFechaFinChange: (String) -> Unit = {},
    onSave: () -> Unit = {},
    /** Bloque extra al final del detalle (p. ej. resumen de evidencias del equipo). */
    extraContent: (@Composable () -> Unit)? = null,
    /** Bloque arriba de todo (comenzar la actividad, semáforo: contrato B). */
    topContent: (@Composable () -> Unit)? = null,
    /** La cabecera v2 ya pinta el estado: aquí solo queda «Editar». */
    showStatusChip: Boolean = true,
) {
    LazyColumn(
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        // Lo primero es el trabajo: el lugar y el contacto dejaban las instrucciones fuera de la vista.
        if (!editing && (!a.descripcion.isNullOrBlank() || !a.indicaciones.isNullOrBlank())) {
            item {
                NxCard {
                    Text("Qué hay que hacer", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    if (!a.descripcion.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text("Descripción", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                        Text(a.descripcion!!, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    }
                    if (!a.indicaciones.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text("Indicaciones", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                        Text(a.indicaciones!!, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    }
                }
            }
        }
        if (topContent != null) {
            item { topContent() }
        }
        if (showStatusChip || (canEdit && !editing)) {
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    if (showStatusChip) {
                        // Un solo vocabulario: «En curso», no «En Proceso» (el del API se traduce).
                        NxStatusChip(
                            estatusVisible(a.estatus),
                            activStatusTone(a.estatus),
                        )
                    } else {
                        Text("Datos de la actividad", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    }
                    if (canEdit && !editing) {
                        NxSecondaryButton(text = "Editar", onClick = onStartEdit)
                    }
                }
            }
        }
        if (editing) {
            item {
                NxCard {
                    NxSectionHeader("Estado y prioridad")
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ACTIVITY_STATUSES.forEach { st ->
                            NxFilterChip(
                                selected = editEstatus == st,
                                onClick = { onEstatusChange(st) },
                                // Se manda el valor del API; se lee el del sistema.
                                label = { Text(estatusVisible(st)) },
                            )
                        }
                    }
                    if (showManagerFields) {
                        Spacer(Modifier.height(12.dp))
                        Text("Prioridad", style = MaterialTheme.typography.labelMedium, color = NxColors.Fg2)
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ACTIVITY_PRIORITIES.forEach { p ->
                                NxFilterChip(
                                    selected = editPrioridad == p,
                                    onClick = { onPrioridadChange(p) },
                                    label = { Text(PRIORITY_LABEL[p] ?: p) },
                                )
                            }
                        }
                    }
                }
            }
            if (showManagerFields) {
                item {
                    NxCard {
                        NxSectionHeader("Detalle")
                        Spacer(Modifier.height(8.dp))
                        DatePickerField(
                            label = "Entrega esperada",
                            value = editFechaEntrega,
                            onValueChange = onFechaEntregaChange,
                        )
                        Spacer(Modifier.height(8.dp))
                        NxFormTextField(
                            value = editDescripcion,
                            onValueChange = onDescripcionChange,
                            label = "Descripción",
                            singleLine = false,
                            minLines = 2,
                            imeAction = ImeAction.Next,
                        )
                        Spacer(Modifier.height(8.dp))
                        NxFormTextField(
                            value = editIndicaciones,
                            onValueChange = onIndicacionesChange,
                            label = "Indicaciones",
                            singleLine = false,
                            minLines = 2,
                            imeAction = ImeAction.Next,
                        )
                    }
                }
            }
            item {
                NxCard {
                    NxSectionHeader("Programación")
                    Spacer(Modifier.height(8.dp))
                    DateTimePickerField(
                        label = "Inicio programado",
                        value = editFechaInicio,
                        onValueChange = onFechaInicioChange,
                    )
                    Spacer(Modifier.height(8.dp))
                    DateTimePickerField(
                        label = "Finalización",
                        value = editFechaFin,
                        onValueChange = onFechaFinChange,
                    )
                    if (!saveError.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(saveError, color = NxColors.DangerText, style = MaterialTheme.typography.bodySmall)
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSecondaryButton(text = "Cancelar", onClick = onCancelEdit, modifier = Modifier.weight(1f))
                        NxPrimaryButton(
                            text = if (saving) "Guardando…" else "Guardar",
                            onClick = onSave,
                            enabled = !saving && editEstatus.isNotBlank(),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        } else {
            // Ficha v3 como la web (2cd930c47): «Qué hay que hacer» va hasta arriba y, en Core, Datos clave sin repetir lo que
            // ya enseñan la cabecera (folio), el lugar (cliente y sucursal), la tira (plan, real, entrega) y la tarjeta de Tiempo.
            val core = !a.coreKind.isNullOrBlank()
            item {
                NxCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!core) {
                            ADetailRow("Folio", a.anNumber.orEmpty())
                            ADetailRow("Responsable", a.responsable?.nombre.orEmpty())
                        }
                        ADetailRow("Creador", a.creador?.nombre.orEmpty())
                        // En Core el cliente ya está en el lugar: aquí solo sale si abre su ficha.
                        val abrirCliente = LocalAbrirFicha.current.clienteComercial.con(a.client?.salesClients?.firstOrNull()?.id)
                        if (!core || abrirCliente != null) ADetailRow("Cliente", a.client?.name.orEmpty(), onClick = abrirCliente)
                        ADetailRow("Proyecto", a.project?.title.orEmpty(), onClick = LocalAbrirFicha.current.proyecto.con(a.project?.id))
                        // El diseño se arma y se abre en la computadora; aquí solo se dice.
                        if ((a.cctvDisenoId ?: 0) > 0) {
                            ADetailRow("Plano", "De esta actividad sale un plano del proyecto", nota = "El diseño se abre desde la computadora, en Proyecto › Planos.")
                        }
                        val equipo = a.assignees.orEmpty().filter { it.retiradoAt.isNullOrBlank() }.mapNotNull { it.user?.nombre?.takeIf(String::isNotBlank) }
                        if (equipo.size > 1) ADetailRow("Equipo", equipo.joinToString(", "))
                        if (!core) ADetailRow("Sucursal", listOfNotNull(a.branchName, a.branchCity, a.branchState).filter { it.isNotBlank() }.joinToString(" · "))
                        ADetailRow("Dirección", a.branchAddress.orEmpty())
                        NxStatusLabels.priority(a.prioridad)?.let { ADetailRow("Prioridad", it) }
                        Complejidad.detalle(a.complejidad, a.complejidadSugerida)?.let { (nivel, ia) -> ADetailRow("Complejidad", nivel, nota = ia) }
                        if (!core) {
                            // Tiempo estándar (29-10): el total y, abajo, su desglose, el destino y si se cambió.
                            ActividadTiempoRules.resumenEstandar(a)?.let { estandar ->
                                ADetailRow("Tiempo estándar", estandar.valor, nota = estandar.detalle)
                            }
                        }
                        TipoLegible.de(a.ticketTypeCustom, a.ticketType)?.let { ADetailRow("Tipo", it) }
                        // «Sistema» (20-12-2026): un «Otro: texto» se lee solo con el texto.
                        ADetailRow("Sistema", SistemaActividadRules.visible(a.sistema))
                        if (!core) {
                            ADetailRow("Asignación", NxFormat.dateTime(a.fechaAsignacion))
                            ADetailRow("Inicio", NxFormat.dateTime(a.fechaInicio))
                        }
                        ActivityPeriodo.cuandoTexto(a.periodo, null)?.let { ADetailRow("Periodo", it) }
                        if (!core) {
                            ADetailRow(
                                "Entrega esperada",
                                CoreActivityKinds.horaCompromisoDe(a.fechaInicio, a.fechaMaxima, a.periodo != null)
                                    ?.let { "${NxFormat.date(a.fechaEntregaEsperada)} · a más tardar $it" }
                                    ?: NxFormat.date(a.fechaEntregaEsperada),
                            )
                            ADetailRow("Finalización", NxFormat.dateTime(a.fechaFinalizacion))
                        }
                    }
                }
            }
            if (extraContent != null) {
                item { extraContent() }
            }
        }
    }
}

/** «INSTALACION» → «Instalación»: el tipo viejo llega en mayúsculas y sin acentos (como la web, 2cd930c47). */
object TipoLegible {
    private val LEGIBLES = mapOf(
        "INSTALACION" to "Instalación", "MANTENIMIENTO" to "Mantenimiento", "PREVENTIVO" to "Preventivo",
        "CORRECTIVO" to "Correctivo", "LEVANTAMIENTO" to "Levantamiento", "SOPORTE" to "Soporte",
        "GARANTIA" to "Garantía", "REVISION" to "Revisión", "CONFIGURACION" to "Configuración",
        "CAPACITACION" to "Capacitación", "EMERGENCIA" to "Emergencia",
    )

    fun de(custom: String?, ticketType: String?): String? {
        // Lo escrito a mano se respeta; si llegó la clave tal cual («ADMINISTRATIVA»), se dice en español normal.
        custom?.trim()?.takeIf { it.isNotEmpty() }?.let { return if (it.length > 4 && it == it.uppercase() && it.none(Char::isWhitespace)) de(null, it) else it }
        val v = ticketType?.trim().orEmpty()
        if (v.isEmpty()) return null
        val clave = v.uppercase()
        LEGIBLES[clave]?.let { return it }
        return if (v == clave) v.first() + v.drop(1).lowercase().replace('_', ' ') else v
    }
}
