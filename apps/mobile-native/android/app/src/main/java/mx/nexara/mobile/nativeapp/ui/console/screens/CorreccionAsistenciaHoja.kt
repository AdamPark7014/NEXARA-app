package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.ui.console.screens.CorreccionAsistenciaRules.Tipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import retrofit2.HttpException

/*
 * «Corregir» en la ficha de una persona del equipo (Adam, 20-12-2026: «que los más altos mandos puedan hacerlo tanto
 * web como móvil»): una hoja inferior con las correcciones que aplican —poner la entrada o salida que faltó, cambiar su
 * hora, deshacer la salida de hoy, quitar una entrada mal puesta— y, al elegir una, su formulario: hora (con el día que
 * se está viendo) y motivo. Espejo de los modales de `erp/asistencias/page.tsx`; qué se ofrece lo decide
 * [CorreccionAsistenciaRules] con lo que dice la API, y el servidor vuelve a exigirlo todo.
 *
 * Solo en línea: sin señal se dice y el botón se apaga (la ruta no se encola, ver `OfflineHttpInterceptor`).
 */

/**
 * La hoja de «Corregir». Con una sola opción abre directo su formulario (un toque menos); con varias, primero se elige.
 *
 * @param opciones las que aplican a [persona] hoy (ver [CorreccionAsistenciaRules.opciones]).
 * @param onListo se guardó: el llamador cierra la hoja y recarga el equipo.
 */
@Composable
internal fun CorreccionAsistenciaHoja(
    persona: AttendancePersona,
    opciones: List<Tipo>,
    fecha: String,
    vm: CorreccionAsistenciaViewModel,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    var elegida by remember { mutableStateOf(opciones.singleOrNull()) }
    val tipo = elegida
    if (tipo == null) {
        ElegirCorreccion(persona = persona, opciones = opciones, fecha = fecha, onElegir = { elegida = it }, onCerrar = onCerrar)
    } else {
        FormularioCorreccion(persona = persona, tipo = tipo, fecha = fecha, vm = vm, onCerrar = onCerrar, onListo = onListo)
    }
}

// ── Paso 1: qué se corrige ───────────────────────────────────────────────────

@Composable
private fun ElegirCorreccion(
    persona: AttendancePersona,
    opciones: List<Tipo>,
    fecha: String,
    onElegir: (Tipo) -> Unit,
    onCerrar: () -> Unit,
) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Corregir asistencia",
        subtitulo = "${persona.nombre} · ${etiquetaDia(fecha, fecha == hoyIso())}",
        etiquetaCancelar = "Cancelar",
    ) {
        if (opciones.isEmpty()) {
            Text(
                "No hay correcciones disponibles para este día.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
        } else {
            NxCard(contentPadding = PaddingValues(0.dp)) {
                opciones.forEachIndexed { i, t ->
                    if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                    FilaOpcion(
                        titulo = CorreccionAsistenciaRules.etiqueta(t),
                        detalle = CorreccionAsistenciaRules.descripcion(t, persona),
                        peligro = t == Tipo.QUITAR_ENTRADA,
                        onClick = { onElegir(t) },
                    )
                }
            }
        }
    }
}

@Composable
private fun FilaOpcion(titulo: String, detalle: String, peligro: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 60.dp)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleSmall,
                color = if (peligro) NxColors.DangerText else NxColors.Slate,
            )
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
        }
        Icon(
            Icons.AutoMirrored.Outlined.KeyboardArrowRight,
            contentDescription = null,
            tint = NxColors.Muted,
            modifier = Modifier.size(24.dp),
        )
    }
}

// ── Paso 2: hora y motivo ────────────────────────────────────────────────────

@Composable
private fun FormularioCorreccion(
    persona: AttendancePersona,
    tipo: Tipo,
    fecha: String,
    vm: CorreccionAsistenciaViewModel,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val enLinea by NetworkMonitor.isOnline.collectAsState()

    // Lo que se toca se fija al abrir: el refresco del equipo (cada 15 s) no cambia a media captura la checada elegida.
    val checadaIso = remember(tipo) {
        when (tipo) {
            Tipo.CAMBIAR_ENTRADA, Tipo.QUITAR_ENTRADA -> persona.entradaIso
            Tipo.CAMBIAR_SALIDA, Tipo.DESHACER_SALIDA -> persona.salidaIso
            else -> null
        }
    }
    val attendanceId = remember(tipo) {
        when (tipo) {
            Tipo.CAMBIAR_ENTRADA, Tipo.QUITAR_ENTRADA -> persona.entradaId
            Tipo.CAMBIAR_SALIDA, Tipo.DESHACER_SALIDA -> persona.salidaId
            else -> null
        }
    }
    val horaDeLaChecada = remember(tipo) { CorreccionAsistenciaRules.hora(checadaIso) }
    val salidaAlAbrir = remember(tipo) { CorreccionAsistenciaRules.hora(persona.salidaIso) }
    val dia = remember(tipo, fecha) { CorreccionAsistenciaRules.diaDeLaHora(tipo, fecha, checadaIso) }
    val pideHora = CorreccionAsistenciaRules.pideHora(tipo)

    var hora by rememberSaveable(tipo) {
        mutableStateOf(CorreccionAsistenciaRules.horaInicial(tipo, fecha, hoyIso(), NxReloj.ahora(), checadaIso))
    }
    var motivo by rememberSaveable(tipo) { mutableStateOf("") }
    // Al quitar una entrada con salida, la API pide confirmar que también se quita (409 si no); lo sabemos de antemano.
    var requiereSalida by remember(tipo) { mutableStateOf(tipo == Tipo.QUITAR_ENTRADA && persona.salidaIso != null) }
    var confirmoSalida by remember(tipo) { mutableStateOf(false) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val ahora = NxReloj.ahora()
    val errorDeHora = if (pideHora) CorreccionAsistenciaRules.errorHora(dia, hora, ahora) else null
    val puedeGuardar = CorreccionAsistenciaRules.puedeGuardar(
        tipo = tipo,
        dia = dia,
        hora = hora,
        motivo = motivo,
        ahora = ahora,
        requiereSalida = requiereSalida,
        confirmoSalida = confirmoSalida,
        guardando = guardando,
        enLinea = enLinea,
    )

    fun guardar() {
        if (guardando) return // doble toque
        if (!NetworkMonitor.isOnline.value) {
            error = CorreccionAsistenciaRules.SIN_CONEXION
            return
        }
        val instante = if (pideHora) CorreccionAsistenciaRules.instante(dia, hora) else null
        if (pideHora) {
            val malaHora = CorreccionAsistenciaRules.errorHora(dia, hora, NxReloj.ahora()) ?: CorreccionAsistenciaRules.HORA_INVALIDA.takeIf { instante == null }
            if (malaHora != null) {
                error = malaHora
                return
            }
        }
        guardando = true
        error = null
        scope.launch {
            try {
                vm.guardar(
                    CorreccionSolicitud(
                        tipo = tipo,
                        userId = persona.userId,
                        attendanceId = attendanceId,
                        instante = instante,
                        motivo = motivo,
                        conSalida = tipo == Tipo.QUITAR_ENTRADA && requiereSalida && confirmoSalida,
                    ),
                )
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // 409 al quitar una entrada: la jornada tiene salida y falta confirmarla; la casilla aparece con el mensaje del servidor.
                if (tipo == Tipo.QUITAR_ENTRADA && !confirmoSalida &&
                    CorreccionAsistenciaRules.pideConfirmarSalida((e as? HttpException)?.code())
                ) {
                    requiereSalida = true
                }
                error = e.toUserMessage("No se pudo guardar la corrección")
            } finally {
                guardando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = CorreccionAsistenciaRules.tituloHoja(tipo),
        subtitulo = "${persona.nombre} · ${etiquetaDia(dia, dia == hoyIso())}",
        abrirCompleta = true,
        etiquetaAccion = CorreccionAsistenciaRules.etiquetaAccion(tipo, conSalida = requiereSalida),
        onAccion = ::guardar,
        accionHabilitada = puedeGuardar,
        accionCargando = guardando,
    ) {
        Text(
            CorreccionAsistenciaRules.nota(tipo, persona.nombre, horaDeLaChecada),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Fg2,
        )

        if (pideHora) {
            CampoHora(
                etiqueta = if (tipo == Tipo.CAMBIAR_ENTRADA || tipo == Tipo.CAMBIAR_SALIDA) "Hora correcta" else "Hora",
                hora = hora,
                error = errorDeHora,
                habilitado = !guardando,
                onHora = {
                    hora = it
                    error = null
                },
            )
        }

        if (tipo == Tipo.QUITAR_ENTRADA && requiereSalida) {
            CasillaSalida(
                texto = CorreccionAsistenciaRules.textoConfirmarSalida(salidaAlAbrir),
                marcada = confirmoSalida,
                habilitada = !guardando,
                onCambio = {
                    confirmoSalida = it
                    if (it) error = null
                },
            )
        }

        OutlinedTextField(
            value = motivo,
            onValueChange = { motivo = it.take(CorreccionAsistenciaRules.MOTIVO_MAXIMO); error = null },
            label = { Text("Motivo") },
            placeholder = { Text(CorreccionAsistenciaRules.placeholderMotivo(tipo)) },
            supportingText = { Text(CorreccionAsistenciaRules.contador(motivo)) },
            minLines = 3,
            enabled = !guardando,
            shape = NxShapes.Field,
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NxColors.Brand,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                cursorColor = NxColors.Brand,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        if (!enLinea) {
            NxInfoNote("Sin conexión. Esta corrección se guarda solo con señal.")
        }
        error?.let {
            NxIconText(
                text = it,
                icon = Icons.Outlined.ErrorOutline,
                fontSize = 13.sp,
                color = NxColors.DangerText,
                iconSize = 16.dp,
            )
        }
    }
}

/** «También quitar su salida de las 17:30»: sin marcarla no se quita la entrada de una jornada con salida. */
@Composable
private fun CasillaSalida(texto: String, marcada: Boolean, habilitada: Boolean, onCambio: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(enabled = habilitada, role = Role.Checkbox) { onCambio(!marcada) }
            .semantics(mergeDescendants = true) { stateDescription = if (marcada) "Marcada" else "Sin marcar" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Checkbox(
            checked = marcada,
            onCheckedChange = null,
            enabled = habilitada,
            colors = CheckboxDefaults.colors(checkedColor = NxColors.Brand),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(texto, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(
                CorreccionAsistenciaRules.AYUDA_CONFIRMAR_SALIDA,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Fg2,
            )
        }
    }
}

/**
 * La hora, a un toque: un campo de solo lectura que abre el reloj de Material (24 h, como toda la app). Sin hora
 * elegida dice «Elige la hora».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CampoHora(
    etiqueta: String,
    hora: String?,
    error: String?,
    habilitado: Boolean,
    onHora: (String) -> Unit,
) {
    var abierto by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = hora.orEmpty(),
            onValueChange = {},
            readOnly = true,
            enabled = habilitado,
            label = { Text(etiqueta) },
            placeholder = { Text("Elige la hora") },
            trailingIcon = { Icon(Icons.Outlined.Schedule, contentDescription = null) },
            singleLine = true,
            isError = error != null,
            supportingText = error?.let { { Text(it) } },
            shape = NxShapes.Field,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NxColors.Brand,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                disabledTextColor = NxColors.Slate,
                disabledBorderColor = NxColors.BorderStrong,
                disabledLabelColor = NxColors.Muted,
                disabledTrailingIconColor = NxColors.Muted,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        // El campo se traga el toque: una capa encima abre el reloj.
        Box(
            Modifier
                .matchParentSize()
                .clickable(enabled = habilitado, role = Role.Button, onClickLabel = "Elegir la hora") { abierto = true },
        )
    }
    if (abierto) {
        val partes = hora?.split(":").orEmpty()
        val estado = rememberTimePickerState(
            initialHour = partes.getOrNull(0)?.toIntOrNull()?.coerceIn(0, 23) ?: 9,
            initialMinute = partes.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 59) ?: 0,
            is24Hour = true,
        )
        // En un teléfono horizontal el reloj de ruedas no cabe: se teclea.
        val tecleado = LocalConfiguration.current.screenHeightDp < 480
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { abierto = false },
            title = { Text(etiqueta) },
            text = {
                if (tecleado) {
                    TimeInput(state = estado)
                } else {
                    TimePicker(state = estado)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onHora("%02d:%02d".format(estado.hour, estado.minute))
                        abierto = false
                    },
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(onClick = { abierto = false }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Cancelar", color = NxColors.Fg2)
                }
            },
        )
    }
}

// ── «Cambios de este día» ────────────────────────────────────────────────────

/**
 * Lo que se corrigió ese día en la ficha de la persona: horas cambiadas, checadas puestas por un jefe, salidas
 * deshechas y entradas quitadas, con quién y por qué (`attendance/correccion/bitacora`). Sin cambios no se pinta nada.
 */
@Composable
internal fun CorreccionBitacoraDia(
    estado: CorreccionAsistenciaViewModel.Bitacora?,
    onReintentar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    when (estado) {
        null, CorreccionAsistenciaViewModel.Bitacora.Cargando -> Unit
        is CorreccionAsistenciaViewModel.Bitacora.Fallo -> Row(
            modifier = modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                estado.mensaje,
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Reintentar", style = MaterialTheme.typography.labelMedium, color = NxColors.BrandDark)
            }
        }
        is CorreccionAsistenciaViewModel.Bitacora.Lista -> if (estado.eventos.isNotEmpty()) {
            Column(
                modifier = modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = "Cambios de este día" },
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("Cambios de este día", style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                estado.eventos.forEach { e ->
                    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(
                            e.texto.orEmpty(),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                        Text(
                            CorreccionAsistenciaRules.bitacoraAutor(e),
                            style = MaterialTheme.typography.labelSmall,
                            color = NxColors.Fg2,
                        )
                    }
                }
            }
        }
    }
}
