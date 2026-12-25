package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.LocationOff
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.GeocercaAlertaDto
import mx.nexara.mobile.nativeapp.data.api.GeocercaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.data.parametros.ParametrosEmpresa

/**
 * Geocerca de actividades — espejo de `apps/api/src/activities/geofence/geocerca.ts`:
 * quien inicia una actividad (foto de entrada con GPS) debe quedarse y registrar la salida
 * a menos de [RADIO_M] metros de ese punto. Si la salida tiene que coincidir con el inicio lo
 * decide la API por tipo de actividad (`exigeMismaUbicacion`): servicio, proyecto, obra y
 * tarea sí —menos recolección, entrega y compra de material—; comercial no.
 */
object ActivityGeofence {
    /** 500 m y no 100: un sitio grande (un Walmart) no cabe en 100 m. Es el valor de fábrica: el de la empresa sale de [radioM]. */
    const val RADIO_M = ParametrosEmpresa.RADIO_GEOCERCA_FABRICA

    /** El radio de la empresa (`actividades.radio_geocerca_m` de `me/navigation`); sin dato, [RADIO_M]. */
    fun radioM(): Int = ParametrosEmpresa.radioGeocercaM

    private const val RADIO_TIERRA_M = 6_371_000.0

    fun distanciaM(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Int {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLng = Math.toRadians(lng2 - lng1)
        val h = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLng / 2) * sin(dLng / 2)
        return (2 * RADIO_TIERRA_M * asin(min(1.0, sqrt(h)))).roundToInt()
    }

    fun mensajeSalida(distancia: Int, radio: Int = radioM()): String =
        "La salida se registra donde iniciaste la actividad: estás a $distancia m y el máximo es $radio m; " +
            "regresa al punto de inicio o justifica tu salida de zona para tomar la foto de salida."

    /** Distancia de un punto al inicio de la geocerca, o null si no hay contra qué medir. */
    fun distanciaAlInicio(geocerca: GeocercaDto?, lat: Double?, lng: Double?): Int? {
        val o = geocerca?.origen ?: return null
        val oLat = o.latitude ?: return null
        val oLng = o.longitude ?: return null
        if (lat == null || lng == null) return null
        return distanciaM(oLat, oLng, lat, lng)
    }

    /** Texto del chip de una salida, el mismo que la web (iOS `ActivityGeofence.estadoAlerta`). */
    fun estadoAlerta(status: String?, revision: String?): String = when {
        revision == "objetada" -> "Objetada"
        status != "JUSTIFICADA" -> "Sin justificar"
        revision == "aceptada" -> "Justificada · aceptada"
        revision == "pendiente" -> "Justificada · por revisar"
        else -> "Justificada"
    }

    /** Ya la justificó y nadie la ha revisado: el jefe puede aceptarla u objetarla. */
    fun porRevisar(status: String?, revision: String?): Boolean =
        status == "JUSTIFICADA" && (revision == null || revision == "pendiente")

    /** Mínimo de letras de la nota al objetar (lo mismo que pide la API). */
    fun notaObjecionLista(nota: String): Boolean = nota.trim().length >= 5

    private val hora: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

    fun horaDe(iso: String?): String = runCatching {
        Instant.parse(iso).atZone(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO).format(hora)
    }.getOrDefault("—")
}

/**
 * «Ubicación de la actividad»: punto de inicio, seguimiento de ubicación cada pocos minutos,
 * si está dentro del radio y las salidas de zona con su justificación.
 */
@Composable
fun GeocercaActividadCard(
    activityId: Long,
    refreshKey: Int,
    onEstado: (GeocercaDto?) -> Unit = {},
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    var estado by remember(activityId) { mutableStateOf<GeocercaDto?>(null) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var recargar by remember { mutableIntStateOf(0) }
    var justificando by remember { mutableStateOf<GeocercaAlertaDto?>(null) }

    LaunchedEffect(activityId, refreshKey, recargar) {
        // Seguimiento paulatino: se refresca solo mientras la pantalla está abierta.
        while (true) {
            try {
                val nuevo = withContext(Dispatchers.IO) { repo.geocerca(activityId) }
                estado = nuevo
                error = null
                onEstado(nuevo)
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo cargar la ubicación de la actividad")
            }
            if (estado?.seguimientoActivo != true) break
            delay(120_000)
        }
    }

    val e = estado ?: run {
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 12.sp, color = NxColors.Muted) }
        return
    }
    if (e.origen == null) return
    val radio = e.radioM ?: ActivityGeofence.radioM()
    val alertas = e.alertas.orEmpty()
    val abierta = alertas.firstOrNull { it.abierta == true && it.status != "JUSTIFICADA" }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(if (abierta != null) NxColors.DangerSoft else NxColors.BrandTint)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxIconText(
                text = "Ubicación de la actividad",
                icon = Icons.Outlined.GpsFixed,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            when (e.dentro) {
                true -> NxStatusChip("Dentro de $radio m", NxTone.Success)
                false -> NxStatusChip("Fuera de zona", NxTone.Danger, icon = Icons.Outlined.LocationOff)
                null -> NxStatusChip("Esperando ubicación", NxTone.Neutral)
            }
        }
        Text(
            if (e.exigeMismaUbicacion == true) {
                "La foto de salida solo se acepta a no más de $radio m del punto de inicio."
            } else {
                "La foto de salida lleva tu ubicación y no tiene que coincidir con el inicio."
            },
            fontSize = 12.sp,
            color = NxColors.Muted,
        )
        DatoLinea("Inicio", ActivityGeofence.horaDe(e.origen.at))
        e.ultimo?.let { u ->
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                NxIconText(
                    text = "Última ubicación",
                    icon = Icons.Outlined.MyLocation,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                )
                Text(
                    ActivityGeofence.horaDe(u.at),
                    fontSize = 12.sp,
                    color = NxColors.Slate,
                )
                Text(
                    "a ${u.distanciaM ?: "—"} m del inicio",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                )
            }
        }
        val puntos = e.puntos.orEmpty()
        if (puntos.isNotEmpty()) {
            Text(
                if (e.seguimientoActivo == true) "Seguimiento cada ~10 min" else "Recorrido registrado",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = NxColors.Muted,
            )
            puntos.take(6).forEach { p ->
                val fuera = (p.distanciaM ?: 0) > radio
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(ActivityGeofence.horaDe(p.at), fontSize = 12.sp, color = NxColors.Slate)
                    Text(
                        "${p.distanciaM ?: "—"} m",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (fuera) NxColors.DangerText else nxTinta(CoreActivityRules.VERDE),
                    )
                }
            }
        } else if (e.seguimientoActivo == true) {
            Text("Aún no llega tu primer punto de seguimiento.", fontSize = 12.sp, color = NxColors.Muted)
        }

        alertas.forEach { a -> AlertaZonaFila(a, onJustificar = if (a.status != "JUSTIFICADA") ({ justificando = a }) else null) }
    }

    justificando?.let { alerta ->
        JustificarZonaDialog(
            activityId = activityId,
            alerta = alerta,
            onDismiss = { justificando = null },
            onJustificada = {
                justificando = null
                recargar++
            },
        )
    }
}

/** Etiqueta y valor, cada uno en su renglón. */
@Composable
private fun DatoLinea(etiqueta: String, valor: String, valorColor: Color = NxColors.Slate) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(etiqueta, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = NxColors.Muted)
        Text(valor, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = valorColor)
    }
}

@Composable
fun AlertaZonaFila(
    a: GeocercaAlertaDto,
    onJustificar: (() -> Unit)? = null,
    /** «Aceptar» y «Objetar» para quien revisa sus evidencias. */
    revisar: (@Composable () -> Unit)? = null,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(NxColors.Card)
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                NxIconText(
                    text = "Salió de zona",
                    icon = Icons.Outlined.LocationOff,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.DangerText,
                )
                Text(ActivityGeofence.horaDe(a.detectedAt), fontSize = 12.sp, color = NxColors.Slate)
                Text(
                    "hasta ${a.maxDistanciaM ?: a.distanciaM ?: "—"} m",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.DangerText,
                )
            }
            NxStatusChip(
                ActivityGeofence.estadoAlerta(a.status, a.revision),
                when {
                    a.revision == "objetada" -> NxTone.Danger
                    a.status == "JUSTIFICADA" -> NxTone.Info
                    else -> NxTone.Warning
                },
            )
        }
        Text(
            if (a.returnedAt != null) "Regresó a las ${ActivityGeofence.horaDe(a.returnedAt)}" else "Sigue fuera de la zona",
            fontSize = 12.sp,
            color = NxColors.Muted,
        )
        a.justificacion?.takeIf { it.isNotBlank() }?.let {
            Text("Motivo: $it", fontSize = 12.sp, color = NxColors.Slate)
        }
        // Sin esto, quien salió no sabía por qué se la regresaron.
        a.notaRevision?.takeIf { a.revision == "objetada" && it.isNotBlank() }?.let {
            Text("Objetada: «$it». Hay que volver a justificar o regresar al punto.", fontSize = 12.sp, color = NxColors.DangerText)
        }
        a.fotoUrl?.takeIf { it.isNotBlank() }?.let { url ->
            ProtectedImage(
                url = url,
                contentDescription = "Foto de la justificación",
                modifier = Modifier
                    .size(96.dp)
                    .clip(RoundedCornerShape(8.dp)),
            )
        }
        revisar?.invoke()
        onJustificar?.let {
            NxPrimaryButton(text = "Justificar con motivo y foto", onClick = it, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun JustificarZonaDialog(
    activityId: Long,
    alerta: GeocercaAlertaDto,
    onDismiss: () -> Unit,
    onJustificada: () -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    var motivo by remember { mutableStateOf("") }
    var foto by remember { mutableStateOf<GeoPhoto?>(null) }
    var camara by remember { mutableStateOf(false) }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = { if (!enviando) onDismiss() },
        title = { Text("¿Por qué saliste de la zona?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Tu encargado y dirección verán tu explicación.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
                DatoLinea("Salida", ActivityGeofence.horaDe(alerta.detectedAt))
                DatoLinea("Se alejó hasta", "${alerta.maxDistanciaM ?: alerta.distanciaM ?: "—"} m")
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = { Text("Motivo") },
                    placeholder = { Text("Ej. Fui por material a la ferretería de enfrente") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 96.dp),
                )
                foto?.let {
                    androidx.compose.foundation.Image(
                        bitmap = it.preview.asImageBitmap(),
                        contentDescription = "Foto para comprobar",
                        modifier = Modifier
                            .size(120.dp)
                            .clip(RoundedCornerShape(8.dp)),
                    )
                }
                NxSecondaryButton(
                    text = if (foto == null) "Tomar foto para comprobarlo" else "Tomar otra foto",
                    onClick = { camara = true },
                    enabled = !enviando,
                    icon = Icons.Outlined.PhotoCamera,
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, fontSize = 12.sp) }
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (enviando) "Enviando…" else "Enviar",
                modifier = Modifier,
                enabled = !enviando && motivo.trim().length >= 5,
                onClick = {
                    enviando = true
                    error = null
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) {
                                repo.justificarZona(activityId, alerta.id, motivo.trim(), foto?.dataUrl)
                            }
                            onJustificada()
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo enviar la justificación")
                        } finally {
                            enviando = false
                        }
                    }
                },
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !enviando, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar") }
        },
    )

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Foto para comprobar",
            requireLocation = false,
            onCaptured = {
                foto = it
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}
