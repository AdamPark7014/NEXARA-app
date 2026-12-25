package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.ui.console.incidencias.IncidenciasRhRules
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CargoPerdidaBody
import mx.nexara.mobile.nativeapp.data.api.CargoPerdidaDto
import mx.nexara.mobile.nativeapp.data.api.ConformidadBody
import mx.nexara.mobile.nativeapp.data.api.DecidirCargoBody
import mx.nexara.mobile.nativeapp.data.api.EvaluacionBody
import mx.nexara.mobile.nativeapp.data.api.EvaluacionDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaCambioBody
import mx.nexara.mobile.nativeapp.data.api.IncidenciaPersonalBody
import mx.nexara.mobile.nativeapp.data.api.IncidenciaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.MedidaEstadoBody
import mx.nexara.mobile.nativeapp.data.api.MedidaPersonalBody
import mx.nexara.mobile.nativeapp.data.api.MedidaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.EmpleadoRefDto
import mx.nexara.mobile.nativeapp.data.api.SemanaBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.common.ProtectedPdfButton
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagoSemanalRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

private fun tono(estado: String?): NxTone = when (estado) {
    "APLICADA", "APROBADO", "EN_COBRO", "FIRMADA" -> NxTone.Success
    "CANCELADA", "ANULADA", "RECHAZADO" -> NxTone.Danger
    "PENDIENTE_DIRECCION", "NOTIFICADA" -> NxTone.Warning
    else -> NxTone.Neutral
}

private fun nombre(p: EmpleadoRefDto?): String = p?.nombre?.trim()?.ifEmpty { null } ?: "Persona"

private fun dia(iso: String?): String = runCatching { NxFormat.fechaCorta(LocalDate.parse(iso.orEmpty().take(10))) }.getOrDefault("")

/** La lista de un registro de personal: cargando, vacía, con error o lista. */
@Composable
private fun <T> Registro(
    clave: Any,
    cargar: suspend () -> List<T>,
    falla: String,
    vacio: String,
    pista: String,
    contenido: @Composable (List<T>) -> Unit,
) {
    var lista by remember(clave) { mutableStateOf<List<T>?>(null) }
    var error by remember(clave) { mutableStateOf<String?>(null) }
    var intento by remember(clave) { mutableIntStateOf(0) }
    LaunchedEffect(clave, intento) {
        error = null
        try {
            lista = cargar()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage(falla)
        }
    }
    val filas = lista
    when {
        error != null -> NxErrorBlock(error.orEmpty(), onRetry = { intento++ })
        filas == null -> NxSkeletonList(itemCount = 4, itemHeight = 64.dp)
        filas.isEmpty() -> NxEmptyState(title = vacio, subtitle = pista, icon = IconosModulo.Usuarios)
        else -> contenido(filas)
    }
}

@Composable
internal fun ElegirPersona(repo: PersonalRepository, elegida: EmpleadoRefDto?, onElegir: (EmpleadoRefDto?) -> Unit) {
    var personas by remember { mutableStateOf<List<EmpleadoRefDto>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    LaunchedEffect(intento) {
        error = null
        runCatching { repo.personal() }.onSuccess { personas = it }.onFailure { error = it.toUserMessage("No se pudo cargar al personal") }
    }
    PickerField(
        label = "Persona",
        value = elegida?.nombre,
        placeholder = "Elige a la persona",
        options = personas,
        optionText = { it.nombre.orEmpty() },
        onPick = onElegir,
        allowClear = false,
    )
    error?.let { NxErrorBlock(it, onRetry = { intento++ }) }
}

@Composable
private fun ElegirTipo(lista: List<Pair<String, String>>, elegido: String, onElegir: (String) -> Unit) {
    PickerField(
        label = "Tipo",
        value = PersonalRules.etiqueta(lista, elegido),
        placeholder = "Elige el tipo",
        options = lista,
        optionText = { it.second },
        onPick = { it?.let { t -> onElegir(t.first) } },
        allowClear = false,
    )
}

@Composable
internal fun Confirmar(titulo: String, texto: String, accion: String, onSi: () -> Unit, onNo: () -> Unit) {
    AlertDialog(
        onDismissRequest = onNo,
        title = { Text(titulo) },
        text = { Text(texto) },
        confirmButton = { TextButton(onClick = onSi) { Text(accion, color = NxColors.DangerText) } },
        dismissButton = { TextButton(onClick = onNo) { Text("Volver") } },
    )
}

@Composable
private fun Texto(etiqueta: String, valor: String?) {
    val limpio = valor?.trim()?.ifEmpty { null } ?: return
    Column {
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        Text(limpio, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
    }
}

// ── Incidencias ──────────────────────────────────────────────────────────────

/** Faltas, permisos, descuentos y extras de la semana: lo que alimenta la prenómina. */
@Composable
internal fun IncidenciasPersonal(repo: PersonalRepository, puedeEscribir: Boolean, puedeAplicar: Boolean) {
    val hoy = remember { NxFormat.hoyMexico() }
    var semanaIso by rememberSaveable { mutableStateOf(PersonalRules.lunes(hoy).toString()) }
    val semana = LocalDate.parse(semanaIso)
    var recarga by remember { mutableIntStateOf(0) }
    var nueva by rememberSaveable { mutableStateOf(false) }
    var abierta by remember { mutableStateOf<IncidenciaPersonalDto?>(null) }
    var aplicar by remember { mutableStateOf(false) }
    var aviso by remember { mutableStateOf<String?>(null) }
    val envio = recordarEnvio()

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxPeriodNavigator(
            etiqueta = PagoSemanalRules.titulo(semana, hoy),
            onAnterior = { semanaIso = semana.minusWeeks(1).toString() },
            onSiguiente = { semanaIso = semana.plusWeeks(1).toString() },
        )
        if (puedeEscribir) NxPrimaryButton(text = "Registrar incidencia", icon = Icons.Filled.Add, onClick = { nueva = true })
        aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        envio.error?.let { NxErrorBlock(it) }
        Registro(
            clave = semanaIso to recarga,
            cargar = { repo.api.incidencias(semanaIso) },
            falla = "No se pudieron cargar las incidencias",
            vacio = "Sin incidencias en esta semana",
            pista = if (puedeEscribir) "Lo que registres aquí llega a la prenómina." else "",
        ) { lista ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                NxGrupo {
                    lista.forEachIndexed { i, r ->
                        NxFila(
                            principal = nombre(r.user),
                            secundario = listOf(PersonalRules.etiqueta(PersonalRules.INCIDENCIAS, r.tipo), dia(r.fecha), r.concepto.orEmpty())
                                .filter { it.isNotBlank() }.joinToString(" · "),
                            fin = { NxStatusChip(PersonalRules.estado(r.estado), tono(r.estado)) },
                            onClick = { abierta = r },
                            separador = i < lista.lastIndex,
                        )
                    }
                }
                val totales = PersonalRules.totales(lista)
                if (totales.isNotEmpty()) {
                    NxGrupo(titulo = "Totales por persona") {
                        totales.forEachIndexed { i, (quien, cuenta) ->
                            NxFila(principal = quien, secundario = cuenta, separador = i < totales.lastIndex)
                        }
                    }
                }
                if (puedeAplicar) {
                    NxSecondaryButton(
                        text = "Pasar a prenómina",
                        loading = envio.ocupado,
                        onClick = { aplicar = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }

    if (nueva) {
        HojaIncidencia(repo, semana, PersonalRules.diaInicial(semana, hoy), onCerrar = { nueva = false }) {
            nueva = false
            aviso = "Incidencia registrada."
            recarga++
        }
    }
    abierta?.let { r ->
        HojaIncidenciaAbierta(repo, r, puedeEscribir, onCerrar = { abierta = null }) {
            abierta = null
            aviso = it
            recarga++
        }
    }
    if (aplicar) {
        Confirmar(
            titulo = "¿Pasar la semana a prenómina?",
            texto = "Los descuentos, préstamos y faltas injustificadas con monto se descuentan en el pago. Después ya no se pueden editar aquí.",
            accion = "Pasar a prenómina",
            onSi = {
                aplicar = false
                envio.enviar("No se pudo pasar a prenómina") {
                    val n = repo.api.aplicarSemana(SemanaBody(semanaIso)).aplicadas ?: 0
                    aviso = if (n == 0) "No había nada con monto por pasar." else if (n == 1) "Pasó 1 incidencia a prenómina." else "Pasaron $n incidencias a prenómina."
                    recarga++
                }
            },
            onNo = { aplicar = false },
        )
    }
}

@Composable
internal fun HojaIncidencia(repo: PersonalRepository, semana: LocalDate, inicial: LocalDate, onCerrar: () -> Unit, conDecidir: Boolean = false, onHecho: () -> Unit) {
    val envio = recordarEnvio()
    var persona by remember { mutableStateOf<EmpleadoRefDto?>(null) }
    var fecha by rememberSaveable { mutableStateOf(inicial.toString()) }
    var tipo by rememberSaveable { mutableStateOf("RETARDO") }
    var concepto by rememberSaveable { mutableStateOf("") }
    var cantidad by rememberSaveable { mutableStateOf("") }
    var monto by rememberSaveable { mutableStateOf("") }
    var porDecidir by rememberSaveable { mutableStateOf(true) }
    val seDecide = conDecidir && IncidenciasRhRules.seDecide(tipo)
    val falta = PersonalRules.faltaIncidencia(persona?.id, concepto, monto, cantidad)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Registrar incidencia",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Registrar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo registrar") {
                repo.api.crearIncidencia(
                    IncidenciaPersonalBody(
                        userId = persona!!.id,
                        fecha = fecha,
                        tipo = tipo,
                        concepto = concepto.trim(),
                        cantidad = PersonalRules.numero(cantidad),
                        monto = PersonalRules.numero(monto),
                        semanaNomina = semana.toString(),
                        porDecidir = if (seDecide) porDecidir else null,
                    ),
                ).close()
                onHecho()
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            ElegirPersona(repo, persona) { persona = it }
            ElegirTipo(PersonalRules.INCIDENCIAS, tipo) { tipo = it }
            DatePickerField(label = "Fecha", value = fecha, onValueChange = { fecha = it })
            NxFormTextField(value = concepto, onValueChange = { concepto = it.take(200) }, label = "Concepto")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                NxFormTextField(value = cantidad, onValueChange = { cantidad = it }, label = "Días u horas", keyboardType = KeyboardType.Decimal, modifier = Modifier.weight(1f))
                NxFormTextField(value = monto, onValueChange = { monto = it }, label = "Monto", keyboardType = KeyboardType.Decimal, modifier = Modifier.weight(1f))
            }
            if (seDecide) {
                NxGrupo(pie = "Primero se lee qué pasó y luego se decide. Apagado, cuenta desde ya.") {
                    NxFila(principal = "Dejarla por decidir", fin = { Switch(checked = porDecidir, onCheckedChange = { porDecidir = it }) }, separador = false)
                }
            }
            Text(
                "Cuenta para la semana del ${PagoSemanalRules.titulo(semana)}. Los días y el monto, solo si aplican.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

/** Corregir el concepto o el monto, o cancelarla: solo mientras no haya pasado a prenómina. */
@Composable
private fun HojaIncidenciaAbierta(repo: PersonalRepository, r: IncidenciaPersonalDto, puedeEscribir: Boolean, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val editable = puedeEscribir && r.estado == "REGISTRADA"
    var concepto by remember(r.id) { mutableStateOf(r.concepto.orEmpty()) }
    var cantidad by remember(r.id) { mutableStateOf(r.cantidad.orEmpty()) }
    var monto by remember(r.id) { mutableStateOf(r.monto.orEmpty()) }
    var cancelar by remember { mutableStateOf(false) }
    val falta = PersonalRules.faltaIncidencia(r.userId, concepto, monto, cantidad)
    NxSheet(
        onDismiss = onCerrar,
        titulo = nombre(r.user),
        subtitulo = "${PersonalRules.etiqueta(PersonalRules.INCIDENCIAS, r.tipo)} · ${dia(r.fecha)}",
        etiquetaAccion = if (editable) "Guardar" else null,
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = if (!editable) null else ({
            envio.enviar("No se pudo guardar") {
                repo.api.cambiarIncidencia(
                    r.id,
                    IncidenciaCambioBody(concepto = concepto.trim(), cantidad = PersonalRules.numero(cantidad).orEmpty(), monto = PersonalRules.numero(monto).orEmpty()),
                ).close()
                onHecho("Incidencia corregida.")
            }
        }),
        etiquetaDestructiva = if (editable) "Cancelar la incidencia" else null,
        onDestructiva = if (editable) ({ cancelar = true }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            if (editable) {
                NxFormTextField(value = concepto, onValueChange = { concepto = it.take(200) }, label = "Concepto")
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    NxFormTextField(value = cantidad, onValueChange = { cantidad = it }, label = "Días u horas", keyboardType = KeyboardType.Decimal, modifier = Modifier.weight(1f))
                    NxFormTextField(value = monto, onValueChange = { monto = it }, label = "Monto", keyboardType = KeyboardType.Decimal, modifier = Modifier.weight(1f))
                }
            } else {
                NxStatusChip(PersonalRules.estado(r.estado), tono(r.estado))
                Texto("Concepto", r.concepto)
                Texto("Días u horas", r.cantidad)
                Texto("Monto", r.monto?.let(Dinero::parsearCentavos)?.let(Dinero::pesos))
            }
        }
    }
    if (cancelar) {
        Confirmar(
            titulo = "¿Cancelar la incidencia?",
            texto = "Deja de contar para la prenómina. Queda en la lista como cancelada.",
            accion = "Cancelar la incidencia",
            onSi = {
                cancelar = false
                envio.enviar("No se pudo cancelar") {
                    repo.api.cambiarIncidencia(r.id, IncidenciaCambioBody(estado = "CANCELADA")).close()
                    onHecho("Incidencia cancelada.")
                }
            },
            onNo = { cancelar = false },
        )
    }
}

// ── Medidas ──────────────────────────────────────────────────────────────────

/** Amonestaciones, actas y suspensiones. Las multas al trabajador no existen aquí (art. 107 LFT). */
@Composable
internal fun MedidasPersonal(repo: PersonalRepository) {
    var recarga by remember { mutableIntStateOf(0) }
    var nueva by rememberSaveable { mutableStateOf(false) }
    var abierta by remember { mutableStateOf<MedidaPersonalDto?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxPrimaryButton(text = "Registrar medida", icon = Icons.Filled.Add, onClick = { nueva = true })
        aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        Registro(
            clave = recarga,
            cargar = { repo.api.medidas() },
            falla = "No se pudieron cargar las medidas",
            vacio = "Sin medidas registradas",
            pista = "Amonestaciones, actas y suspensiones quedan en el expediente de la persona.",
        ) { lista ->
            NxGrupo {
                lista.forEachIndexed { i, m ->
                    NxFila(
                        principal = nombre(m.user),
                        secundario = "${PersonalRules.etiqueta(PersonalRules.MEDIDAS, m.tipo)} · ${dia(m.createdAt)}",
                        fin = { NxStatusChip(PersonalRules.estado(m.estado), tono(m.estado)) },
                        onClick = { abierta = m },
                        separador = i < lista.lastIndex,
                    )
                }
            }
        }
    }
    val hecho: (String) -> Unit = {
        nueva = false
        abierta = null
        aviso = it
        recarga++
    }
    if (nueva) HojaMedida(repo, onCerrar = { nueva = false }, onHecho = hecho)
    abierta?.let { HojaMedidaAbierta(repo, it, onCerrar = { abierta = null }, onHecho = hecho) }
}

@Composable
private fun HojaMedida(repo: PersonalRepository, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var persona by remember { mutableStateOf<EmpleadoRefDto?>(null) }
    var tipo by rememberSaveable { mutableStateOf("AMONESTACION_VERBAL") }
    var hechos by rememberSaveable { mutableStateOf("") }
    var testigos by rememberSaveable { mutableStateOf("") }
    var descargo by rememberSaveable { mutableStateOf("") }
    var dias by rememberSaveable { mutableIntStateOf(1) }
    val falta = PersonalRules.faltaMedida(persona?.id, hechos)
    val acta = tipo == "ACTA_ADMINISTRATIVA"
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Registrar medida",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Registrar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo registrar") {
                val creada = repo.api.crearMedida(
                    MedidaPersonalBody(
                        userId = persona!!.id,
                        tipo = tipo,
                        hechos = hechos.trim(),
                        testigos = if (acta) testigos.trim() else null,
                        descargo = if (acta) descargo.trim() else null,
                        diasSuspension = if (tipo == "SUSPENSION") dias else null,
                    ),
                )
                onHecho(creada.avisoReglamento?.ifBlank { null } ?: "Medida registrada en borrador.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            ElegirPersona(repo, persona) { persona = it }
            ElegirTipo(PersonalRules.MEDIDAS, tipo) { tipo = it }
            if (tipo == "SUSPENSION") {
                PickerField(
                    label = "Días de suspensión",
                    value = if (dias == 1) "1 día" else "$dias días",
                    placeholder = "Elige",
                    options = (1..8).toList(),
                    optionText = { if (it == 1) "1 día" else "$it días" },
                    onPick = { it?.let { d -> dias = d } },
                    allowClear = false,
                )
            }
            NxFormTextField(value = hechos, onValueChange = { hechos = it }, label = "Qué pasó, cuándo y dónde", singleLine = false, minLines = 4)
            if (acta) {
                NxFormTextField(value = testigos, onValueChange = { testigos = it }, label = "Testigos", singleLine = false, minLines = 2)
                NxFormTextField(value = descargo, onValueChange = { descargo = it }, label = "Lo que dice la persona", singleLine = false, minLines = 2)
            }
        }
    }
}

@Composable
private fun HojaMedidaAbierta(repo: PersonalRepository, m: MedidaPersonalDto, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val paso = PersonalRules.siguiente(m.estado, m.tipo, m.avisoReglamento)
    var hoja by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    var anular by remember { mutableStateOf(false) }
    val falta = if (paso?.pideHoja == true && hoja == null) "Agrega la hoja con la firma" else null
    NxSheet(
        onDismiss = onCerrar,
        titulo = nombre(m.user),
        subtitulo = "${PersonalRules.etiqueta(PersonalRules.MEDIDAS, m.tipo)} · ${dia(m.createdAt)}",
        etiquetaAccion = if (paso?.pideHoja == true) "Guardar la hoja firmada" else paso?.etiqueta,
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = paso?.let { p ->
            {
                envio.enviar("No se pudo actualizar la medida") {
                    val url = hoja?.takeIf { p.pideHoja }?.let { repo.subir(it.bytes, it.nombre, it.mime, firmado = true) }
                    repo.api.moverMedida(m.id, MedidaEstadoBody(p.estado, url)).close()
                    onHecho("Medida actualizada: ${PersonalRules.estado(p.estado).lowercase()}.")
                }
            }
        },
        etiquetaDestructiva = if (PersonalRules.puedeAnularse(m.estado)) "Anular" else null,
        onDestructiva = if (PersonalRules.puedeAnularse(m.estado)) ({ anular = true }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            NxStatusChip(PersonalRules.estado(m.estado), tono(m.estado))
            Texto("Hechos", m.hechos)
            Texto("Testigos", m.testigos)
            Texto("Lo que dice la persona", m.descargo)
            m.diasSuspension?.let { Texto("Suspensión", if (it == 1) "1 día" else "$it días") }
            m.avisoReglamento?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            m.pdfUrl?.takeIf { it.isNotBlank() }?.let { ProtectedPdfButton(url = it, label = "Ver la hoja firmada", title = "Medida firmada") }
            if (paso?.pideHoja == true) CampoHojaFirmada(hoja, !envio.ocupado) { hoja = it }
        }
    }
    if (anular) {
        Confirmar(
            titulo = "¿Anular la medida?",
            texto = "Deja de contar, pero queda en el historial como anulada. No se puede volver a activar.",
            accion = "Anular",
            onSi = {
                anular = false
                envio.enviar("No se pudo anular") {
                    repo.api.moverMedida(m.id, MedidaEstadoBody("ANULADA")).close()
                    onHecho("Medida anulada.")
                }
            },
            onNo = { anular = false },
        )
    }
}

@Composable
private fun CampoHojaFirmada(hoja: ComprobanteAdjunto?, enabled: Boolean, onCambio: (ComprobanteAdjunto?) -> Unit) = CampoDeComprobante(
    comprobante = hoja,
    enabled = enabled,
    onCambio = onCambio,
    titulo = "Hoja firmada",
    hint = "Tómale foto a la hoja con la firma: se guarda en PDF.",
    tituloCamara = "Hoja firmada",
    ayudaCamara = "Encuadra la hoja completa y que se lea la firma.",
    quitar = "Quitar",
)

// ── Evaluaciones ─────────────────────────────────────────────────────────────

/** Calificación, fortalezas, áreas de mejora y metas de cada persona. */
@Composable
internal fun EvaluacionesPersonal(repo: PersonalRepository) {
    var recarga by remember { mutableIntStateOf(0) }
    var nueva by rememberSaveable { mutableStateOf(false) }
    var abierta by remember { mutableStateOf<EvaluacionDto?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxPrimaryButton(text = "Nueva evaluación", icon = Icons.Filled.Add, onClick = { nueva = true })
        aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        Registro(
            clave = recarga,
            cargar = { repo.api.evaluaciones() },
            falla = "No se pudieron cargar las evaluaciones",
            vacio = "Sin evaluaciones",
            pista = "Registra la primera evaluación de desempeño.",
        ) { lista ->
            NxGrupo {
                lista.forEachIndexed { i, e ->
                    NxFila(
                        principal = nombre(e.user),
                        secundario = listOfNotNull(
                            EvaluacionRules.calificacion(e.overallRating),
                            PersonalRules.etiqueta(EvaluacionRules.PERIODOS, e.period),
                            dia(e.reviewDate).ifEmpty { null },
                        ).joinToString(" · "),
                        fin = { NxStatusChip(EvaluacionRules.estado(e.status), tonoEvaluacion(e.status)) },
                        onClick = { abierta = e },
                        separador = i < lista.lastIndex,
                    )
                }
            }
        }
    }
    val hecho: (String) -> Unit = {
        nueva = false
        abierta = null
        aviso = it
        recarga++
    }
    if (nueva) HojaEvaluacion(repo, null, onCerrar = { nueva = false }, onHecho = hecho)
    abierta?.let { e ->
        if (e.status == "DRAFT") {
            HojaEvaluacion(repo, e, onCerrar = { abierta = null }, onHecho = hecho)
        } else {
            HojaEvaluacionEnviada(repo, e, onCerrar = { abierta = null }, onHecho = hecho)
        }
    }
}

private fun tonoEvaluacion(estado: String?): NxTone = when (estado) {
    "ACKNOWLEDGED" -> NxTone.Success
    "SUBMITTED" -> NxTone.Warning
    else -> NxTone.Neutral
}

/** Nueva, o el borrador [e] para seguir escribiéndolo y enviarlo. */
@Composable
private fun HojaEvaluacion(repo: PersonalRepository, e: EvaluacionDto?, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val antes = remember { e?.let(EvaluacionRules::desde) ?: EvaluacionRules.Formulario(fecha = NxFormat.hoyMexico().toString()) }
    var f by remember { mutableStateOf(antes) }
    var persona by remember { mutableStateOf(e?.user) }
    val falta = EvaluacionRules.falta(persona?.id, f)
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (e == null) "Nueva evaluación" else nombre(e.user),
        subtitulo = if (e == null) null else "Borrador",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = if (e == null) "Guardar borrador" else "Guardar",
        accionHabilitada = falta == null && (e == null || f != antes),
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo guardar la evaluación") {
                if (e == null) {
                    repo.api.crearEvaluacion(EvaluacionRules.cuerpo(persona?.id, f)).close()
                    onHecho("Evaluación guardada en borrador. Ábrela para enviarla.")
                } else {
                    repo.api.corregirEvaluacion(e.id, EvaluacionRules.cuerpo(null, f)).close()
                    onHecho("Evaluación corregida.")
                }
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            if (e == null) ElegirPersona(repo, persona) { persona = it }
            PickerField(
                label = "Calificación",
                value = EvaluacionRules.calificacion(f.calificacion),
                placeholder = "Del 1 al 5",
                options = EvaluacionRules.CALIFICACIONES,
                optionText = { EvaluacionRules.calificacion(it).orEmpty() },
                onPick = { it?.let { c -> f = f.copy(calificacion = c) } },
                allowClear = false,
            )
            PickerField(
                label = "Periodo",
                value = PersonalRules.etiqueta(EvaluacionRules.PERIODOS, f.periodo),
                placeholder = "Elige el periodo",
                options = EvaluacionRules.PERIODOS,
                optionText = { it.second },
                onPick = { it?.let { p -> f = f.copy(periodo = p.first) } },
                allowClear = false,
            )
            DatePickerField(label = "Fecha", value = f.fecha, onValueChange = { f = f.copy(fecha = it) })
            NxFormTextField(value = f.fortalezas, onValueChange = { f = f.copy(fortalezas = it) }, label = "Fortalezas", singleLine = false, minLines = 2)
            NxFormTextField(value = f.mejora, onValueChange = { f = f.copy(mejora = it) }, label = "Áreas de mejora", singleLine = false, minLines = 2)
            NxFormTextField(value = f.metas, onValueChange = { f = f.copy(metas = it) }, label = "Metas", singleLine = false, minLines = 2)
            NxFormTextField(value = f.comentarios, onValueChange = { f = f.copy(comentarios = it) }, label = "Comentarios", singleLine = false, minLines = 2)
            if (e != null) {
                NxSecondaryButton(
                    text = if (f == antes) "Enviar evaluación" else "Guardar y enviar",
                    enabled = falta == null && !envio.ocupado,
                    onClick = {
                        envio.enviar("No se pudo enviar la evaluación") {
                            if (f != antes) repo.api.corregirEvaluacion(e.id, EvaluacionRules.cuerpo(null, f)).close()
                            repo.api.avanzarEvaluacion(e.id, "submit").close()
                            onHecho("Evaluación enviada.")
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun HojaEvaluacionEnviada(repo: PersonalRepository, e: EvaluacionDto, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val porConfirmar = e.status == "SUBMITTED"
    NxSheet(
        onDismiss = onCerrar,
        titulo = nombre(e.user),
        subtitulo = "${PersonalRules.etiqueta(EvaluacionRules.PERIODOS, e.period)} · ${dia(e.reviewDate)}",
        etiquetaAccion = if (porConfirmar) "Confirmar recibido" else null,
        accionCargando = envio.ocupado,
        onAccion = if (!porConfirmar) null else ({
            envio.enviar("No se pudo confirmar la evaluación") {
                repo.api.avanzarEvaluacion(e.id, "acknowledge").close()
                onHecho("Evaluación recibida.")
            }
        }),
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            NxStatusChip(EvaluacionRules.estado(e.status), tonoEvaluacion(e.status))
            Texto("Calificación", EvaluacionRules.calificacion(e.overallRating))
            Texto("Evaluó", e.reviewer?.nombre)
            Texto("Fortalezas", e.strengths)
            Texto("Áreas de mejora", e.areasOfImprovement)
            Texto("Metas", e.goals)
            Texto("Comentarios", e.comments)
            if (porConfirmar) {
                NxSecondaryButton(
                    text = "Regresar a borrador",
                    enabled = !envio.ocupado,
                    onClick = {
                        envio.enviar("No se pudo regresar a borrador") {
                            repo.api.corregirEvaluacion(e.id, EvaluacionBody(status = "DRAFT")).close()
                            onHecho("La evaluación volvió a borrador: ya se puede corregir.")
                        }
                    },
                )
            }
        }
    }
}

// ── Cargos por pérdida ───────────────────────────────────────────────────────

/** La deuda por una pérdida o daño (art. 110 LFT): borrador, hoja firmada, dirección decide y se cobra por semana. */
@Composable
internal fun CargosPersonal(repo: PersonalRepository, decide: Boolean) {
    var recarga by remember { mutableIntStateOf(0) }
    var nuevo by rememberSaveable { mutableStateOf(false) }
    var abierto by remember { mutableStateOf<CargoPerdidaDto?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxPrimaryButton(text = "Registrar cargo", icon = Icons.Filled.Add, onClick = { nuevo = true })
        aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        Registro(
            clave = recarga,
            cargar = { repo.api.cargos() },
            falla = "No se pudieron cargar los cargos",
            vacio = "Sin cargos por pérdida",
            pista = "Cuando algo se pierde o se daña, se registra aquí con su evidencia.",
        ) { lista ->
            NxGrupo {
                lista.forEachIndexed { i, c ->
                    NxFila(
                        principal = nombre(c.user),
                        secundario = "${pesos(c.montoTotal)} · ${dia(c.createdAt)}",
                        fin = { NxStatusChip(PersonalRules.estado(c.estado), tono(c.estado)) },
                        onClick = { abierto = c },
                        separador = i < lista.lastIndex,
                    )
                }
            }
        }
    }
    val hecho: (String) -> Unit = {
        nuevo = false
        abierto = null
        aviso = it
        recarga++
    }
    if (nuevo) HojaCargo(repo, onCerrar = { nuevo = false }, onHecho = hecho)
    abierto?.let { HojaCargoAbierto(repo, it, decide, onCerrar = { abierto = null }, onHecho = hecho) }
}

private fun pesos(monto: String?): String = Dinero.pesos(Dinero.parsearCentavos(monto.orEmpty()) ?: 0L)

@Composable
private fun HojaCargo(repo: PersonalRepository, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var persona by remember { mutableStateOf<EmpleadoRefDto?>(null) }
    var monto by rememberSaveable { mutableStateOf("") }
    var hechos by rememberSaveable { mutableStateOf("") }
    var descargo by rememberSaveable { mutableStateOf("") }
    var actividad by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var actividades by remember { mutableStateOf<List<Pair<Long, String>>>(emptyList()) }
    var evidencia by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    var falloActividades by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    LaunchedEffect(intento) {
        falloActividades = null
        runCatching { repo.actividades() }.onSuccess { actividades = it }.onFailure { falloActividades = it.toUserMessage("No se pudieron cargar las actividades") }
    }
    val centavos = Dinero.parsearCentavos(monto)
    val falta = PersonalRules.faltaCargo(persona?.id, centavos, hechos, actividad?.first, descargo, evidencia != null)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Registrar cargo",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Registrar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo registrar") {
                val foto = evidencia!!
                val url = repo.subir(foto.bytes, foto.nombre, foto.mime, firmado = false)
                repo.api.crearCargo(
                    CargoPerdidaBody(
                        userId = persona!!.id,
                        montoTotal = centavos!! / 100.0,
                        hechos = hechos.trim(),
                        actividadId = actividad!!.first,
                        descargo = descargo.trim(),
                        evidenciaUrl = url,
                    ),
                ).close()
                onHecho("Cargo en borrador. Sigue la hoja firmada por la persona.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            ElegirPersona(repo, persona) { persona = it }
            CampoImporte(valor = monto, onValorChange = { monto = it }, label = "Monto de la pérdida")
            NxFormTextField(value = hechos, onValueChange = { hechos = it }, label = "Qué se perdió o dañó y cómo", singleLine = false, minLines = 3)
            PickerField(
                label = "Actividad donde ocurrió",
                value = actividad?.second,
                placeholder = "Elige la actividad",
                options = actividades,
                optionText = { it.second },
                onPick = { actividad = it },
                allowClear = false,
            )
            falloActividades?.let { NxErrorBlock(it, onRetry = { intento++ }) }
            NxFormTextField(value = descargo, onValueChange = { descargo = it }, label = "Lo que dice la persona", singleLine = false, minLines = 2)
            CampoDeComprobante(
                comprobante = evidencia,
                enabled = !envio.ocupado,
                onCambio = { evidencia = it },
                titulo = "Evidencia",
                tituloCamara = "Evidencia de la pérdida",
                ayudaCamara = "Que se vea el daño o lo que falta.",
                quitar = "Quitar",
            )
        }
    }
}

/** «Revisar» un cargo desde Aprobaciones: lo busca, enseña lo que pasó y la hoja firmada, y ahí mismo se decide. */
@Composable
internal fun HojaCargoPorDecidir(id: Long, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { PersonalRepository(context) }
    var cargo by remember(id) { mutableStateOf<CargoPerdidaDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var intento by remember(id) { mutableIntStateOf(0) }
    LaunchedEffect(id, intento) {
        error = null
        try {
            cargo = repo.api.cargos().firstOrNull { it.id == id }
            if (cargo == null) error = "Este cargo ya no está. Actualiza la lista."
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el cargo")
        }
    }
    val c = cargo
    if (c != null) {
        HojaCargoAbierto(repo, c, decide = true, onCerrar = onCerrar, onHecho = onHecho)
    } else {
        NxSheet(onDismiss = onCerrar, titulo = "Cargo por pérdida", etiquetaCancelar = "Cerrar") {
            error?.let { NxErrorBlock(it, onRetry = { intento++ }) }
                ?: Text("Abriendo…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        }
    }
}

@Composable
private fun HojaCargoAbierto(repo: PersonalRepository, c: CargoPerdidaDto, decide: Boolean, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val borrador = c.estado == "BORRADOR"
    val porDecidir = decide && c.estado == "PENDIENTE_DIRECCION"
    val firmado = !c.conformidadPdfUrl.isNullOrBlank()
    var hoja by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    var rechazar by remember { mutableStateOf(false) }
    var motivo by remember { mutableStateOf("") }
    val falta = if (borrador && !firmado && hoja == null) "Agrega la hoja con la firma" else null
    NxSheet(
        onDismiss = onCerrar,
        titulo = nombre(c.user),
        subtitulo = pesos(c.montoTotal),
        fraccionDeAlto = 0.9f,
        etiquetaAccion = if (borrador) "Enviar a dirección" else if (porDecidir) "Aprobar" else null,
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = when {
            borrador -> ({
                envio.enviar("No se pudo enviar") {
                    hoja?.let { h -> repo.api.conformidad(c.id, ConformidadBody(repo.subir(h.bytes, h.nombre, h.mime, firmado = true))).close() }
                    repo.api.enviarCargo(c.id).close()
                    onHecho("Enviado a dirección.")
                }
            })
            porDecidir -> ({
                envio.enviar("No se pudo aprobar") {
                    repo.api.decidirCargo(c.id, DecidirCargoBody("aprobar")).close()
                    onHecho("Cargo aprobado.")
                }
            })
            else -> null
        },
        etiquetaDestructiva = if (porDecidir) "Rechazar" else null,
        onDestructiva = if (porDecidir) ({ rechazar = true }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            NxStatusChip(PersonalRules.estado(c.estado), tono(c.estado))
            Texto("Qué pasó", c.hechos)
            Texto("Lo que dice la persona", c.descargo)
            Texto("Motivo del rechazo", c.motivoRechazo)
            c.planCuotasJson?.cuotas?.takeIf { it.isNotEmpty() }?.let { cuotas ->
                Texto("Se cobraría en", if (cuotas.size == 1) "1 semana" else "${cuotas.size} semanas, hasta ${PagoSemanalRules.pesos(cuotas.maxOf { it.monto ?: 0.0 })} por semana")
            }
            c.evidenciaUrl?.takeIf { it.isNotBlank() }?.let { url ->
                if (url.endsWith(".pdf", ignoreCase = true)) {
                    ProtectedPdfButton(url = url, label = "Ver la evidencia", title = "Evidencia")
                } else {
                    mx.nexara.mobile.nativeapp.ui.common.ProtectedImage(
                        url = url,
                        contentDescription = "Evidencia",
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                        contentScale = androidx.compose.ui.layout.ContentScale.FillWidth,
                    )
                }
            }
            if (firmado) ProtectedPdfButton(url = c.conformidadPdfUrl.orEmpty(), label = "Ver la hoja firmada", title = "Conformidad firmada")
            if (borrador) CampoHojaFirmada(hoja, !envio.ocupado) { hoja = it }
        }
    }
    if (rechazar) {
        AlertDialog(
            onDismissRequest = { rechazar = false },
            title = { Text("Rechazar el cargo") },
            text = { NxFormTextField(value = motivo, onValueChange = { motivo = it }, label = "Motivo", singleLine = false, minLines = 2) },
            confirmButton = {
                TextButton(
                    enabled = motivo.isNotBlank(),
                    onClick = {
                        rechazar = false
                        envio.enviar("No se pudo rechazar") {
                            repo.api.decidirCargo(c.id, DecidirCargoBody("rechazar", motivo.trim())).close()
                            onHecho("Cargo rechazado.")
                        }
                    },
                ) { Text("Rechazar", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { rechazar = false }) { Text("Volver") } },
        )
    }
}
