package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxParejas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.bg
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

/**
 * Las piezas visuales de Herramientas: la tarjeta del kit, la del préstamo y el
 * diálogo de prórroga.
 *
 * Viven aparte de la pantalla porque la pantalla ya tiene bastante con decidir
 * qué lista enseñar; aquí no se decide nada, solo se dibuja lo que
 * [HerramientasRules] ya resolvió.
 */

/** Alto mínimo de cualquier cosa que se toque: guantes y sol de mediodía. */
internal val AlturaToque = 48.dp

/** Una herramienta o un préstamo, como fila de una lista agrupada (iOS `NxAgrupadaLista`): sin tarjeta propia. */
@Composable
internal fun FilaDeHerramienta(modifier: Modifier = Modifier, contenido: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = contenido,
    )
}

/** Las filas de una lista en una sola tarjeta, con separador fino entre ellas. */
@Composable
internal fun <T> ListaDeHerramientas(elementos: List<T>, fila: @Composable (T) -> Unit) {
    NxGrupo { NxParejas(elementos) { fila(it) } }
}

/** Chips en una fila; si no caben, bajan al siguiente renglón: nunca se cortan. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FilaDeChips(contenido: @Composable () -> Unit) {
    FlowRow(
        Modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { contenido() }
}

/** El tono de las reglas, traducido al del design system. */
internal fun HerramientasRules.Tono.nx(): NxTone = when (this) {
    HerramientasRules.Tono.NEUTRO -> NxTone.Neutral
    HerramientasRules.Tono.EXITO -> NxTone.Success
    HerramientasRules.Tono.AVISO -> NxTone.Warning
    HerramientasRules.Tono.PELIGRO -> NxTone.Danger
    HerramientasRules.Tono.INFO -> NxTone.Info
    HerramientasRules.Tono.MARCA -> NxTone.Brand
}

/**
 * Una herramienta del kit.
 *
 * El kit no es un préstamo: es lo que la persona trae siempre y de lo que
 * responde. Por eso lo que manda en la tarjeta es la identificación de la pieza
 * —el código interno es el que lleva pegado en la etiqueta— y lo que reclama
 * atención: un daño que nadie ha dictaminado o una revisión pasada de fecha.
 */
@Composable
internal fun TarjetaKit(
    asignacion: KitAsignacionDto,
    hoy: LocalDate,
    onReportar: () -> Unit,
) {
    val titulo = HerramientasRules.tituloPieza(asignacion)
    val identificacion = HerramientasRules.identificacionPieza(asignacion)
    val abiertos = HerramientasRules.eventosAbiertos(asignacion)
    val revisionVencida = HerramientasRules.revisionVencida(asignacion, hoy)
    val estadoPieza = HerramientasRules.etiquetaEstadoPieza(asignacion.inventoryItem?.status)
    val desdeCuando = HerramientasRules.fechaCorta(asignacion.assignedAt)
    val plazoRevision = HerramientasRules.textoPlazo(asignacion.proximaInspeccion, hoy)

    // La tarjeta se lee de una sola vez con lector de pantalla: los chips sueltos
    // sonarían a lista de palabras sin sujeto.
    val descripcion = buildString {
        append("$titulo. $identificacion. $estadoPieza. ")
        if (desdeCuando.isNotEmpty()) append("Asignada desde el $desdeCuando. ")
        if (abiertos > 0) append("$abiertos daños sin resolver. ")
        plazoRevision?.let { append("Revisión: $it. ") }
    }

    FilaDeHerramienta {
        Column(
            verticalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier.clearAndSetSemantics { contentDescription = descripcion },
        ) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            // Código, modelo y serie en una línea (si no cabe, baja a la segunda).
            Text(
                identificacion,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (desdeCuando.isNotEmpty()) {
                Text(
                    "Asignada desde el $desdeCuando",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }

            // Toda fila lleva su chip: lo que pide atención o, si no hay nada, «Sin pendientes».
            FilaDeChips {
                val mostrarEstado = HerramientasRules.estadoPiezaMerecePalabra(asignacion.inventoryItem?.status)
                if (mostrarEstado) NxStatusChip(estadoPieza, HerramientasRules.tonoEstadoPieza(asignacion.inventoryItem?.status).nx())
                if (abiertos > 0) {
                    NxStatusChip(if (abiertos == 1) "1 daño sin cerrar" else "$abiertos daños sin cerrar", NxTone.Warning)
                }
                if (revisionVencida) NxStatusChip("Revisión vencida", NxTone.Danger)
                if (!mostrarEstado && abiertos == 0 && !revisionVencida) NxStatusChip("Sin pendientes", NxTone.Success)
            }

            // El plazo de revisión solo se enseña cuando hay revisión programada:
            // recordar una fecha que nadie fijó sería inventarse una obligación.
            if (!revisionVencida && plazoRevision != null) {
                Text(
                    "Próxima revisión: ${HerramientasRules.fechaCorta(asignacion.proximaInspeccion)} · $plazoRevision",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }

            // El último parte abierto, con sus palabras: un «1 daño sin cerrar» sin
            // decir cuál obliga a llamar a alguien para saber de qué se trata.
            asignacion.events.orEmpty()
                .firstOrNull { it.resolvedAt == null }
                ?.description
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?.let { parte ->
                    Text(
                        parte,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Slate,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(NxTone.Warning.bg(), RoundedCornerShape(8.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }

            asignacion.notes?.trim()?.takeIf { it.isNotEmpty() }?.let { nota ->
                Text(nota, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3)
            }
        }

        MoreBotonContorno(
            onClick = onReportar,
            modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
        ) {
            Text("Reportar daño", color = NxColors.BrandDark, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Entregada, devuelta, dañada o rechazada: lo que alguien pudo registrar por error. */
internal val ESTADOS_CORREGIBLES = setOf("IN_USE", "RETURNED", "DAMAGED", "REJECTED")

/**
 * Un préstamo.
 *
 * Lo primero que busca alguien que abre esto parado en la ventanilla del almacén
 * es el código de recolección, así que cuando sirve se enseña grande y aparte,
 * no escondido en una línea de metadatos.
 */
@Composable
internal fun TarjetaPrestamo(
    prestamo: PrestamoHerramientaDto,
    hoy: LocalDate,
    ahora: Instant,
    onRenovar: () -> Unit,
    onComprobar: () -> Unit,
    onCancelar: () -> Unit,
    onCorregido: (() -> Unit)? = null,
) {
    val cancelada = HerramientasRules.esCancelada(prestamo)
    val titulo = HerramientasRules.tituloPrestamo(prestamo)
    val identificacion = HerramientasRules.identificacionPrestamo(prestamo)
    val estado = if (cancelada) "Cancelada" else HerramientasRules.etiquetaEstado(prestamo.status)
    val plazo = HerramientasRules.textoPlazo(prestamo.expectedReturnDate, hoy)
        ?.takeIf { HerramientasRules.correPlazo(prestamo) }
    val codigo = prestamo.pickupCode?.trim().orEmpty()
    val codigoVigente = HerramientasRules.codigoVigente(prestamo, ahora)
    val devolver = HerramientasRules.fechaCorta(prestamo.expectedReturnDate)

    val descripcion = buildString {
        append("$titulo. $identificacion. $estado. ")
        if (devolver.isNotEmpty()) append("Devolver el $devolver. ")
        plazo?.let { append("$it. ") }
        HerramientasRules.quienAsigno(prestamo)?.let { append("Te la asignó $it. ") }
        if (codigoVigente) append("Código de recolección $codigo. ")
    }

    FilaDeHerramienta {
        Column(
            verticalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier.clearAndSetSemantics { contentDescription = descripcion },
        ) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            // Modelo y serie en una línea (si no cabe, baja a la segunda).
            Text(
                identificacion,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            FilaDeChips {
                NxStatusChip(estado, if (cancelada) NxTone.Neutral else HerramientasRules.tonoEstado(prestamo.status).nx())
                plazo?.let {
                    NxStatusChip(it, HerramientasRules.tonoPlazo(prestamo.expectedReturnDate, hoy).nx())
                }
                (prestamo.renewalCount ?: 0).takeIf { it > 0 }?.let { veces ->
                    NxStatusChip(if (veces == 1) "1 prórroga" else "$veces prórrogas", NxTone.Info)
                }
            }

            if (devolver.isNotEmpty() && HerramientasRules.estaAbierto(prestamo)) {
                Text(
                    "Devolver el $devolver",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }

            if (codigoVigente) {
                CodigoDeRecoleccion(codigo, HerramientasRules.fechaCorta(prestamo.pickupExpiresAt))
            }

            HerramientasRules.quienAsigno(prestamo)?.let {
                Text("Te la asignó $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }

            prestamo.reason?.trim()?.takeIf { it.isNotEmpty() }?.let { motivo ->
                Text(
                    motivo,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // Lo que dijo quien decidió: si te la rechazaron o la recibieron con
            // daño, el porqué importa más que el estado.
            listOfNotNull(
                prestamo.damageDescription?.trim()?.takeIf { it.isNotEmpty() },
                prestamo.adminNotes?.trim()?.takeIf { it.isNotEmpty() && !cancelada },
            ).forEach { nota ->
                Text(
                    nota,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Slate,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(NxTone.Neutral.bg(), RoundedCornerShape(8.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                )
            }
        }

        // Fuera de la columna de arriba: esa se lee de corrido y aquí cada foto se abre con un toque.
        EvidenciaDelPrestamo(prestamo)

        if (HerramientasRules.sePuedeComprobar(prestamo)) {
            MoreBotonContorno(
                onClick = onComprobar,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Text(
                    if (HerramientasRules.fotosDeUso(prestamo).isEmpty()) "Comprobar uso" else "Agregar foto",
                    color = NxColors.BrandDark,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        if (HerramientasRules.sePuedeRenovar(prestamo)) {
            MoreBotonContorno(
                onClick = onRenovar,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Text("Pedir más plazo", color = NxColors.BrandDark, fontWeight = FontWeight.SemiBold)
            }
        }
        if (HerramientasRules.sePuedeCancelar(prestamo)) CancelarSolicitud(titulo, onCancelar)
        if (onCorregido != null && !cancelada && prestamo.status in ESTADOS_CORREGIBLES) {
            CorregirBoton(
                modulo = ModuloCorreccion.HERRAMIENTA,
                registro = prestamo.id.toString(),
                version = prestamo.status,
                alAbrir = true,
                onHecho = onCorregido,
            )
        }
    }
}

/** «Cancelar solicitud», con su pregunta: se arrepintió antes de que le contestaran. */
@Composable
private fun CancelarSolicitud(titulo: String, onCancelar: () -> Unit) {
    var preguntando by remember { mutableStateOf(false) }
    // Lo raro no va con el mismo peso que lo de diario.
    NxTextButton("Cancelar solicitud", onClick = { preguntando = true }, modifier = Modifier.fillMaxWidth(), contentColor = NxColors.DangerText)
    if (preguntando) {
        AlertDialog(
            onDismissRequest = { preguntando = false },
            title = { Text("¿Cancelar la solicitud?") },
            text = { Text("$titulo deja de estar pedida. Si la vuelves a necesitar, la pides otra vez.") },
            confirmButton = {
                TextButton(onClick = { preguntando = false; onCancelar() }) { Text("Sí, cancelarla", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { preguntando = false }) { Text("No") } },
        )
    }
}

/**
 * El código que el almacén teclea al entregar.
 *
 * Va con espacios cada tres caracteres y en cuerpo grande porque se lee en voz
 * alta a través de una ventanilla, muchas veces con el teléfono en una mano y
 * una escalera en la otra.
 */
@Composable
private fun CodigoDeRecoleccion(codigo: String, caduca: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(NxTone.Info.bg(), RoundedCornerShape(8.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            "Código para recoger en almacén",
            style = MaterialTheme.typography.labelSmall,
            color = NxColors.Muted,
        )
        Text(
            codigo.chunked(3).joinToString(" "),
            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
            color = NxTone.Info.fg(),
        )
        if (caduca.isNotEmpty()) {
            Text(
                "Sirve hasta el $caduca",
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
            )
        }
    }
}

/** «Otra fecha» (quien administra): cambia el día en que vuelve; un toque para lo de siempre, calendario para lo demás. */
@Composable
internal fun HojaOtraFecha(
    prestamo: PrestamoHerramientaDto,
    hoy: LocalDate,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (LocalDate) -> Unit,
) {
    val atajos = remember(prestamo.id) { SeguimientoHerramientas.atajos(prestamo, hoy) }
    var texto by remember(prestamo.id) { mutableStateOf(atajos.first().second.toString()) }
    val dia = HerramientasRules.fecha(texto)
    val falla = SeguimientoHerramientas.fallaDeFecha(dia, prestamo, hoy)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Otra fecha",
        etiquetaAccion = if (enviando) "Guardando…" else "Guardar fecha",
        onAccion = { dia?.let(onGuardar) },
        accionHabilitada = !enviando && falla == null,
        accionCargando = enviando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(HerramientasRules.tituloPrestamo(prestamo), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                HerramientasRules.fecha(prestamo.expectedReturnDate)?.let {
                    Text(
                        "${HerramientasRules.personaDe(prestamo)} la devolvería ${SeguimientoHerramientas.elDia(it, hoy)}. Le llega un aviso con el día nuevo.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
            FilaDeChips {
                atajos.forEach { (etiqueta, fecha) ->
                    NxFilterChip(
                        selected = fecha == dia,
                        onClick = { texto = fecha.toString() },
                        enabled = !enviando,
                        label = { Text(etiqueta) },
                        modifier = Modifier.heightIn(min = AlturaToque),
                    )
                }
            }
            DatePickerField(label = "Se devuelve el", value = texto, onValueChange = { texto = it })
            (falla ?: error)?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = if (falla != null) NxColors.WarningText else NxColors.DangerText)
            }
        }
    }
}

/**
 * Pedir más plazo.
 *
 * No hay selector de calendario a propósito: en campo se piensa en «una semana
 * más», no en «el 14 de octubre». Las tres opciones salen de [HerramientasRules.fechasSugeridas],
 * que cuenta desde la fecha vigente del préstamo —o desde hoy si ya venció, para
 * que nadie pida una prórroga que nace vencida— y debajo se enseña la fecha
 * exacta que se va a mandar, que es lo que la persona tiene que reconocer.
 */
@Composable
internal fun DialogoRenovar(
    prestamo: PrestamoHerramientaDto,
    hoy: LocalDate,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (LocalDate, String?) -> Unit,
) {
    val opciones = remember(prestamo.id, prestamo.expectedReturnDate) {
        HerramientasRules.fechasSugeridas(prestamo, hoy)
    }
    var elegida by remember(prestamo.id) { mutableIntStateOf(0) }
    var motivo by remember(prestamo.id) { mutableStateOf("") }
    val fecha = opciones.getOrNull(elegida)?.second

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Pedir más plazo",
        etiquetaAccion = if (enviando) "Enviando…" else "Pedir",
        onAccion = { fecha?.let { onConfirmar(it, motivo.trim().takeIf { t -> t.isNotEmpty() }) } },
        accionHabilitada = !enviando && fecha != null,
        accionCargando = enviando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(HerramientasRules.tituloPrestamo(prestamo), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                HerramientasRules.textoPlazo(prestamo.expectedReturnDate, hoy)?.let { plazo ->
                    Text(
                        "Ahora la devuelves el ${HerramientasRules.fechaCorta(prestamo.expectedReturnDate, hoy)} · $plazo",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
            Text("¿Hasta cuándo?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            NxGrupo {
                opciones.forEachIndexed { indice, (etiqueta, dia) ->
                    if (indice > 0) HorizontalDivider(color = NxColors.BorderSubtle, modifier = Modifier.padding(start = 14.dp))
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .selectable(selected = indice == elegida, enabled = !enviando, role = Role.RadioButton) { elegida = indice }
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(etiqueta, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                            Text("Hasta el ${HerramientasRules.fechaCorta(dia, hoy)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                        if (indice == elegida) Icon(Icons.Outlined.Check, contentDescription = null, tint = NxTheme.colors.brandText)
                    }
                }
            }
            OutlinedTextField(
                value = motivo,
                onValueChange = { motivo = it.take(500) },
                label = { Text("¿Por qué? (opcional)") },
                supportingText = { Text("Queda pendiente: quien opera el almacén tiene que aprobarla.") },
                enabled = !enviando,
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
            error?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
            }
        }
    }
}
