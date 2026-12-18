package mx.nexara.mobile.nativeapp.ui.console.viaticos

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DocumentScanner
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.errorDeApi
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules.Tono
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionViaticoDto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

data class ComprobarTicketsUiState(
    val cargando: Boolean = true,
    val datos: ComprobacionViaticoDto? = null,
    val error: String? = null,
    val subiendo: Boolean = false,
    /** La foto que la IA no pudo leer, esperando el total escrito a mano. */
    val pendiente: GeoPhoto? = null,
    val avisoPendiente: String? = null,
    /** Lo que se dijo al guardar el último ticket (cuánto falta o las gracias). */
    val mensaje: String? = null,
    /** Dudas del último ticket: no se rechaza, lo revisa administración. */
    val ultimasDudas: List<String> = emptyList(),
)

/**
 * Comprobar ticket por ticket (Adam, 18-12-2026): foto → la IA de la API lee el total → la API dice cuánto falta.
 * Doble toque: mientras sube, no se manda otra. Sin red: el ticket queda en la cola y se dice.
 */
class ComprobarTicketsViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ComprobacionTicketsRepository(app)
    private val _state = MutableStateFlow(ComprobarTicketsUiState())
    val state: StateFlow<ComprobarTicketsUiState> = _state.asStateFlow()
    private var viaticoId: Long = 0L

    fun cargar(id: Long) {
        viaticoId = id
        viewModelScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { repo.comprobacion(id) }
                _state.update { it.copy(cargando = false, datos = d, error = null) }
            } catch (e: Throwable) {
                val msg = if (e.isForbidden()) "Solo quien gastó sube sus tickets." else e.toUserMessage("No se pudo cargar la comprobación")
                _state.update { it.copy(cargando = false, error = msg) }
            }
        }
    }

    fun subir(foto: GeoPhoto, centavos: Long? = null, onCambio: () -> Unit) {
        if (_state.value.subiendo || viaticoId <= 0L) return
        _state.update { it.copy(subiendo = true, error = null) }
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { repo.subir(viaticoId, foto, centavos) }
                _state.update {
                    it.copy(
                        subiendo = false,
                        pendiente = null,
                        avisoPendiente = null,
                        mensaje = ComprobacionTicketsRules.alGuardar(r),
                        ultimasDudas = r.dudas.orEmpty(),
                    )
                }
                onCambio()
                if (r.queued != true) cargar(viaticoId)
            } catch (e: Throwable) {
                val err = e.errorDeApi("No se pudo subir el ticket")
                if (err.codigo == ComprobacionTicketsRules.SIN_TOTAL) {
                    _state.update { it.copy(subiendo = false, pendiente = foto, avisoPendiente = err.mensaje) }
                } else {
                    _state.update { it.copy(subiendo = false, error = err.mensaje) }
                }
            }
        }
    }

    fun cancelarPendiente() = _state.update { it.copy(pendiente = null, avisoPendiente = null) }
}

/** La hoja de comprobar: barra de avance, «Te faltan $X», subir con cámara o galería y la lista de tickets. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HojaComprobarTickets(viaticoId: Long, onCerrar: () -> Unit, onCambio: () -> Unit) {
    val vm: ComprobarTicketsViewModel = viewModel(key = "comprobar-$viaticoId")
    val st by vm.state.collectAsState()
    var camara by remember { mutableStateOf(false) }
    var total by remember { mutableStateOf("") }
    var errorGaleria by remember { mutableStateOf<String?>(null) }
    val context = LocalContext.current
    val alcance = rememberCoroutineScope()
    val galeria = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            alcance.launch {
                errorGaleria = null
                runCatching { withContext(Dispatchers.IO) { comprobanteDeGaleria(context, uri) } }
                    .onSuccess { vm.subir(it, null, onCambio) }
                    .onFailure { errorGaleria = it.message ?: "No se pudo leer la imagen" }
            }
        }
    }

    // Escáner de documentos de Google (como CamScanner, Adam 18-12-2026): detecta los bordes del ticket, lo endereza
    // y lo limpia. Sin servicios de Google (o si falla al abrir), cae a la cámara de siempre.
    val escaner = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult(),
    ) { r ->
        val uri = GmsDocumentScanningResult.fromActivityResultIntent(r.data)?.pages?.firstOrNull()?.imageUri
        if (r.resultCode == android.app.Activity.RESULT_OK && uri != null) {
            alcance.launch {
                errorGaleria = null
                runCatching { withContext(Dispatchers.IO) { comprobanteDeGaleria(context, uri) } }
                    .onSuccess { vm.subir(it, null, onCambio) }
                    .onFailure { errorGaleria = it.message ?: "No se pudo leer el escaneo" }
            }
        }
    }
    val escanear: () -> Unit = {
        val actividad = context.actividad()
        if (actividad == null) {
            camara = true
        } else {
            GmsDocumentScanning.getClient(OPCIONES_ESCANER).getStartScanIntent(actividad)
                .addOnSuccessListener { escaner.launch(androidx.activity.result.IntentSenderRequest.Builder(it).build()) }
                .addOnFailureListener { camara = true }
        }
    }

    LaunchedEffect(viaticoId) { vm.cargar(viaticoId) }

    NxModalSheet(onDismissRequest = { if (!st.subiendo) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 28.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Comprobar con tickets", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            val d = st.datos
            if (d == null) {
                if (st.cargando) NxLoadingBlock("Leyendo cuánto llevas…")
                st.error?.let { NxErrorBlock(it) }
                return@Column
            }
            val a = d.avance
            Row(verticalAlignment = Alignment.Bottom) {
                Text(ComprobacionTicketsRules.pesos(a?.comprobado), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                Spacer(Modifier.size(6.dp))
                Text("de ${ComprobacionTicketsRules.pesos(a?.entregado)}", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
            LinearProgressIndicator(
                progress = { ((a?.porcentaje ?: 0) / 100f).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth(),
                color = if (a?.completo == true) NxColors.Success else MaterialTheme.colorScheme.primary,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (a?.completo == true) Icon(Icons.Default.CheckCircle, contentDescription = null, tint = NxColors.Success, modifier = Modifier.size(20.dp))
                Text(
                    a?.mensaje.orEmpty(),
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium,
                    color = if (a?.completo == true) NxColors.SuccessText else NxColors.Slate,
                )
            }
            // Sin red no hay avance nuevo: se dice que el ticket sale al volver la señal.
            st.mensaje?.takeIf { it != a?.mensaje && !it.startsWith("Ticket de") && it != a?.mensaje }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
            if (st.ultimasDudas.isNotEmpty()) {
                Text("Lo revisará administración: ${st.ultimasDudas.joinToString(" ")}", style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText)
            }
            st.error?.let { NxErrorBlock(it) }
            errorGaleria?.let { NxErrorBlock(it) }

            val pendiente = st.pendiente
            if (pendiente != null) {
                Text(st.avisoPendiente ?: "Escribe el total del ticket.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                CampoImporte(valor = total, onValorChange = { total = it }, label = "Total del ticket", enabled = !st.subiendo, imeAction = ImeAction.Done)
                val centavos = Dinero.parsearCentavos(total)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MoreBotonContorno(onClick = { vm.cancelarPendiente() }, enabled = !st.subiendo, modifier = Modifier.weight(1f).heightIn(min = AlturaToque)) {
                        Text("Cancelar")
                    }
                    MoreBoton(
                        onClick = { centavos?.let { vm.subir(pendiente, it, onCambio); total = "" } },
                        enabled = !st.subiendo && centavos != null && centavos > 0,
                        modifier = Modifier.weight(1f).heightIn(min = AlturaToque),
                    ) { Text("Guardar", fontWeight = FontWeight.SemiBold) }
                }
            } else if (d.puedeSubir == true) {
                MoreBoton(
                    onClick = escanear,
                    enabled = !st.subiendo,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                ) {
                    if (st.subiendo) {
                        CircularProgressIndicator(color = LocalContentColor.current, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.size(8.dp))
                        Text("Leyendo el ticket…")
                    } else {
                        Icon(Icons.Default.DocumentScanner, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(8.dp))
                        Text(if ((a?.tickets ?: 0) > 0) "Escanear otro ticket" else "Escanear ticket", fontWeight = FontWeight.SemiBold)
                    }
                }
                MoreBotonContorno(
                    onClick = {
                        galeria.launch(
                            androidx.activity.result.PickVisualMediaRequest(
                                androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly,
                            ),
                        )
                    },
                    enabled = !st.subiendo,
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                ) {
                    Icon(Icons.Default.PhotoLibrary, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(8.dp))
                    Text("Elegir de la galería")
                }
                if (d.iaDisponible == false) {
                    Text("La lectura automática no está disponible: te pediremos el total.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }

            d.tickets.orEmpty().forEach { t ->
                HorizontalDivider(color = NxColors.Border)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(t.estacionComercio ?: ComprobacionTicketsRules.tipo(t.tipo), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                            Text(
                                listOfNotNull(ComprobacionTicketsRules.tipo(t.tipo), t.fechaHora?.take(10)).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                        Text(ComprobacionTicketsRules.pesos(t.monto), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                        val (etiqueta, tono) = ComprobacionTicketsRules.estado(t.estado)
                        NxStatusChip(
                            etiqueta,
                            when (tono) {
                                Tono.Bien -> NxTone.Success
                                Tono.Aviso -> NxTone.Warning
                                Tono.Mal -> NxTone.Danger
                                Tono.Neutro -> NxTone.Neutral
                            },
                        )
                    }
                    ComprobacionTicketsRules.nota(t)?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                    }
                }
            }
        }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Foto del ticket",
            requireLocation = false,
            subtitle = "Que se vea el ticket completo, con el total.",
            onCaptured = {
                camara = false
                vm.subir(it, null, onCambio)
            },
            onDismiss = { camara = false },
        )
    }
}

/** Una página, JPEG, con recorte automático de bordes y limpieza; deja elegir de la galería dentro del escáner. */
private val OPCIONES_ESCANER: GmsDocumentScannerOptions = GmsDocumentScannerOptions.Builder()
    .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
    .setGalleryImportAllowed(true)
    .setPageLimit(1)
    .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
    .build()

private tailrec fun Context.actividad(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.actividad()
    else -> null
}
