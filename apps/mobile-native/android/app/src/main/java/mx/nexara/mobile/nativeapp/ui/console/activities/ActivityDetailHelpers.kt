package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamilia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.tinta
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.*
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

internal val ActivStatusColors: Map<String, NxFamilia> = mapOf(
    // Primero: «No cumplida» es un fallo (rojo), no un cierre neutro.
    "no cumplida" to NxFamilia.ROJO,
    "incumplida" to NxFamilia.ROJO,
    "pendiente" to NxFamilia.AMBAR,
    "en proceso" to NxFamilia.AZUL,
    "proceso" to NxFamilia.AZUL,
    "asignada" to NxFamilia.MORADO,
    "asignado" to NxFamilia.MORADO,
    "finalizada" to NxFamilia.VERDE,
    "finalizado" to NxFamilia.VERDE,
    "completada" to NxFamilia.VERDE,
    "cancelada" to NxFamilia.ROJO,
    "cancelado" to NxFamilia.ROJO,
    "rechazado" to NxFamilia.ROJO,
)

/** Familia de color del estatus (probable en la JVM); [activStatusColor] la traduce al tema. */
fun activStatusFamilia(estatus: String): NxFamilia {
    val s = estatus.lowercase()
    return ActivStatusColors.entries.firstOrNull { s.contains(it.key) }?.value ?: NxFamilia.GRIS
}

@Composable
fun activStatusColor(estatus: String): Color = NxTheme.colors.tinta(activStatusFamilia(estatus))

fun activStatusTone(estatus: String): NxTone {
    val s = estatus.lowercase()
    return when {
        s.contains("no cumplida") || s.contains("incumplida") -> NxTone.Danger
        s.contains("finaliz") || s.contains("complet") -> NxTone.Success
        s.contains("cancel") || s.contains("rechaz") -> NxTone.Danger
        s.contains("pendiente") -> NxTone.Warning
        s.contains("proceso") || s.contains("curso") -> NxTone.Brand
        s.contains("asign") -> NxTone.Brand
        else -> NxTone.Neutral
    }
}

val STATUS_FILTER_OPTIONS = listOf("Todos", "Pendiente", "En proceso", "Asignada", "Finalizada", "Cancelada")

/**
 * Cómo se dice en pantalla un estatus del API: UN vocabulario («En curso», no «En Proceso»;
 * «En revisión», no «Por Validar»; «Terminada», no «Finalizada»). Lo que se guarda y se manda
 * al servidor sigue siendo el valor del API; esto solo es el rótulo.
 */
fun estatusVisible(estatus: String?): String {
    val s = estatus.orEmpty().trim()
    val k = s.lowercase()
    return when {
        k.isEmpty() -> "Sin estado"
        k.contains("reprogram") -> "Reprogramar"
        k.contains("pendiente") -> "Pendiente"
        k.contains("asignad") -> "Asignada"
        else -> CoreActivityRules.estatusUi(s).label.takeIf { it != "Por empezar" } ?: NxStatusLabels.label(s)
    }
}

val ACTIVITY_STATUSES = listOf(
    "Pendiente",
    "Asignada",
    "En Proceso",
    "Por Validar",
    "Finalizada",
    "Cancelada",
    "Reprogramar",
)
val ACTIVITY_PRIORITIES = listOf("BAJA", "MEDIA", "ALTA", "URGENTE")
val VIATIC_CATEGORIES = listOf(
    "COMBUSTIBLE", "CASETA", "HOSPEDAJE", "ALIMENTACION", "TRANSPORTE", "OTROS",
)

val INCIDENT_TYPES = listOf(
    "ACCESO_DENEGADO", "FALTA_MATERIAL", "FALLA_EQUIPO", "CONDICION_INSEGURA", "CLIMA",
    "ALCANCE_ADICIONAL", "RETRASO_CLIENTE", "DANO_INSTALACION", "OTRO",
)
val INCIDENT_SEVERITIES = listOf("BAJA", "MEDIA", "ALTA", "CRITICA")
val RECOMMENDATION_TYPES = listOf(
    "CORRECTIVO", "PREVENTIVO", "MEJORA", "ACTUALIZACION", "CAPACITACION", "AMPLIACION",
)
val RECOMMENDATION_PRIORITIES = listOf("BAJA", "MEDIA", "ALTA", "URGENTE")

val INCIDENT_TYPE_LABEL = mapOf(
    "ACCESO_DENEGADO" to "No dieron acceso",
    "FALTA_MATERIAL" to "Faltó material",
    "FALLA_EQUIPO" to "Falló el equipo",
    "CONDICION_INSEGURA" to "Condición insegura",
    "CLIMA" to "Clima",
    "ALCANCE_ADICIONAL" to "Alcance adicional",
    "RETRASO_CLIENTE" to "Retraso del cliente",
    "DANO_INSTALACION" to "Daño en la instalación",
    "OTRO" to "Otro",
)
val SEVERITY_LABEL = mapOf("BAJA" to "Baja", "MEDIA" to "Media", "ALTA" to "Alta", "CRITICA" to "Crítica")
val RECOMMENDATION_TYPE_LABEL = mapOf(
    "CORRECTIVO" to "Correctivo",
    "PREVENTIVO" to "Preventivo",
    "MEJORA" to "Mejora",
    "ACTUALIZACION" to "Actualización",
    "CAPACITACION" to "Capacitación",
    "AMPLIACION" to "Ampliación",
)
val PRIORITY_LABEL = mapOf("BAJA" to "Baja", "MEDIA" to "Media", "ALTA" to "Alta", "URGENTE" to "Urgente")
val RECOMMENDATION_STATUS_LABEL = mapOf(
    "ABIERTA" to "Abierta",
    "COTIZADA" to "Cotizada",
    "ACEPTADA" to "Aceptada",
    "RECHAZADA" to "Rechazada",
    "DESCARTADA" to "Descartada",
)
val SEVERITY_COLOR: Map<String, NxFamilia> = mapOf(
    "BAJA" to NxFamilia.GRIS,
    "MEDIA" to NxFamilia.AMBAR,
    "ALTA" to NxFamilia.AMBAR,
    "CRITICA" to NxFamilia.ROJO,
)

fun matchesFilter(estatus: String, filter: String): Boolean {
    if (filter == "Todos") return true
    return estatus.lowercase().contains(filter.lowercase())
}

fun toIsoDateTime(local: String): String {
    if (local.endsWith("Z")) return local
    return if (local.contains("T")) "${local}Z" else "${local}T12:00:00.000Z"
}

internal val ISO_DATE_FMT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
internal val ISO_DATE_TIME_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")
/** «4 nov» (con año solo si no es el actual), como en el resto de la app. Lo que se guarda y se manda sigue en ISO. */
private fun fechaLegible(fecha: LocalDate): String = NxFormat.fechaCorta(fecha)

private val HORA_LEGIBLE: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

internal fun parseIsoLocalDate(value: String): LocalDate? = runCatching {
    if (value.isBlank()) null else LocalDate.parse(value.take(10), ISO_DATE_FMT)
}.getOrNull()

internal fun parseIsoLocalDateTime(value: String): Pair<LocalDate, LocalTime>? = runCatching {
    if (value.isBlank()) return null
    if (value.contains("T") && value.length >= 16) {
        val date = LocalDate.parse(value.take(10), ISO_DATE_FMT)
        val time = LocalTime.parse(value.substring(11, 16))
        date to time
    } else if (value.length >= 10) {
        LocalDate.parse(value.take(10), ISO_DATE_FMT) to LocalTime.of(12, 0)
    } else {
        null
    }
}.getOrNull()

/**
 * El DatePicker de Material trabaja en UTC: entrega y espera medianoche UTC.
 * Leerlo con la zona del teléfono adelantaba o atrasaba un día (en México, con
 * UTC-6, «hoy» se guardaba como el día anterior). Igual que
 * [CoreActivityKinds.dateToPickerMillis] / [CoreActivityKinds.pickerMillisToDate].
 */
internal fun LocalDate.toPickerMillis(): Long =
    atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()

internal fun millisToLocalDate(millis: Long): LocalDate =
    Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate()

/** «Hoy» es el de México, no el del reloj del teléfono. */
internal fun todayInMexico(): LocalDate = NxReloj.hoyEn(CoreActivityKinds.MEXICO)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePickerField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var showPicker by remember { mutableStateOf(false) }
    val display = runCatching { parseIsoLocalDate(value) }.getOrNull()?.let(::fechaLegible) ?: ""

    Box(modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = display,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text("Seleccionar fecha") },
            modifier = Modifier.fillMaxWidth(),
            trailingIcon = {
                Row {
                    if (value.isNotBlank()) {
                        IconButton(onClick = { onValueChange("") }) {
                            Icon(Icons.Default.Clear, contentDescription = "Limpiar")
                        }
                    }
                    IconButton(onClick = { showPicker = true }) {
                        Icon(Icons.Default.DateRange, contentDescription = "Seleccionar fecha")
                    }
                }
            },
        )
        CapaQueAbreElCalendario(hayValor = value.isNotBlank(), etiqueta = label) { showPicker = true }
    }

    if (showPicker) {
        val datePickerState = rememberDatePickerState(
            initialSelectedDateMillis = (parseIsoLocalDate(value) ?: todayInMexico()).toPickerMillis(),
        )
        DatePickerDialog(
            onDismissRequest = { showPicker = false },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        datePickerState.selectedDateMillis?.let { millis ->
                            onValueChange(millisToLocalDate(millis).format(ISO_DATE_FMT))
                        }
                        showPicker = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { showPicker = false }) { Text("Cancelar") }
            },
        ) {
            DatePicker(state = datePickerState)
        }
    }
}

/**
 * Un campo de solo lectura se come el toque: un `clickable` puesto en el campo nunca se dispara, y el
 * calendario no abría. Sin él no se podía pedir préstamo, solicitar vehículo ni registrar un pago.
 * Esta capa va encima y deja libres los botones de la derecha.
 */
@Composable
private fun BoxScope.CapaQueAbreElCalendario(hayValor: Boolean, etiqueta: String, onAbrir: () -> Unit) {
    Box(
        Modifier
            .matchParentSize()
            .padding(end = if (hayValor) 96.dp else 48.dp)
            .semantics { contentDescription = etiqueta }
            .clickable(onClickLabel = "Elegir fecha", onClick = onAbrir),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateTimePickerField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var showDatePicker by remember { mutableStateOf(false) }
    var showTimePicker by remember { mutableStateOf(false) }
    var pendingDate by remember { mutableStateOf<LocalDate?>(null) }

    val parsed = parseIsoLocalDateTime(value)
    val display = parsed?.let { (d, t) -> "${fechaLegible(d)}, ${HORA_LEGIBLE.format(t)}" } ?: ""

    Box(modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = display,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text("Seleccionar fecha y hora") },
            modifier = Modifier.fillMaxWidth(),
            trailingIcon = {
                Row {
                    if (value.isNotBlank()) {
                        IconButton(onClick = { onValueChange("") }) {
                            Icon(Icons.Default.Clear, contentDescription = "Limpiar")
                        }
                    }
                    IconButton(onClick = { showDatePicker = true }) {
                        Icon(Icons.Default.DateRange, contentDescription = "Seleccionar fecha")
                    }
                }
            },
        )
        CapaQueAbreElCalendario(hayValor = value.isNotBlank(), etiqueta = label) { showDatePicker = true }
    }

    if (showDatePicker) {
        val initial = parsed?.first ?: todayInMexico()
        val datePickerState = rememberDatePickerState(initialSelectedDateMillis = initial.toPickerMillis())
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        datePickerState.selectedDateMillis?.let { millis ->
                            pendingDate = millisToLocalDate(millis)
                            showDatePicker = false
                            showTimePicker = true
                        }
                    },
                ) { Text("Siguiente") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { showDatePicker = false }) { Text("Cancelar") }
            },
        ) {
            DatePicker(state = datePickerState)
        }
    }

    if (showTimePicker) {
        val initialTime = parsed?.second ?: LocalTime.of(9, 0)
        val timePickerState = rememberTimePickerState(
            initialHour = initialTime.hour,
            initialMinute = initialTime.minute,
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { showTimePicker = false },
            title = { Text("Hora") },
            text = {
                TimePicker(state = timePickerState)
            },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    onClick = {
                        val date = pendingDate ?: parsed?.first ?: todayInMexico()
                        val time = LocalTime.of(timePickerState.hour, timePickerState.minute)
                        onValueChange(ISO_DATE_TIME_FMT.format(date.atTime(time)))
                        showTimePicker = false
                        pendingDate = null
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { showTimePicker = false; pendingDate = null }) { Text("Cancelar") }
            },
        )
    }
}

fun activityMapStr(m: Map<String, Any?>?, vararg keys: String): String {
    if (m == null) return ""
    for (key in keys) {
        val v = m[key]
        if (v != null) {
            val s = v.toString().trim()
            if (s.isNotBlank() && s != "null") return s
        }
    }
    return ""
}

@Composable
fun ActivityPlaceholderTab(message: String) {
    Box(Modifier.fillMaxSize(), Alignment.Center) {
        Text(message, color = NxColors.Fg2, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun ADetailRow(label: String, value: String, nota: String? = null) {
    if (value == "—" || value.isBlank()) return
    val segunda = nota?.trim()?.takeIf { it.isNotEmpty() }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(label, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            Text(
                value,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
                color = NxColors.Slate,
                textAlign = androidx.compose.ui.text.style.TextAlign.End,
                modifier = Modifier.weight(1f),
            )
        }
        // Con nota (el desglose del tiempo estándar): segunda línea tenue y a todo lo ancho.
        if (segunda != null) {
            Text(segunda, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
        }
    }
}
