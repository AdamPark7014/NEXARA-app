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
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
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
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionViaticoDto
import mx.nexara.mobile.nativeapp.data.viaticos.LecturaDeFotoDto
import mx.nexara.mobile.nativeapp.data.viaticos.TicketSubidoDto
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet

data class ComprobarTicketsUiState(
    val cargando: Boolean = true,
    val datos: ComprobacionViaticoDto? = null,
    val error: String? = null,
    val subiendo: Boolean = false,
    /** «Leyendo 2 de 3…» cuando se escanearon varios tickets seguidos. */
    val progreso: String? = null,
    /** El ticket que la IA no pudo leer, esperando el total escrito a mano. */
    val pendiente: ArchivoTicket? = null,
    val avisoPendiente: String? = null,
    /** Otros tickets del mismo escaneo que también esperan su total, en orden. */
    val cola: List<ArchivoTicket> = emptyList(),
    /** Lo que se dijo al guardar el último ticket (cuánto falta o las gracias). */
    val mensaje: String? = null,
    /** Dudas del último ticket: no se rechaza, lo revisa administración. */
    val ultimasDudas: List<String> = emptyList(),
    /** Se está corrigiendo, quitando, juntando o separando un ticket. */
    val cambiando: Boolean = false,
    /** Lo que se hizo con un ticket ya subido («Importe corregido.»). */
    val cambio: String? = null,
    /** La foto suelta de un viático de antes: la IA lee su total para que quien revisa lo apruebe o lo corrija. */
    val leyendoFoto: Boolean = false,
    val lecturaFoto: LecturaDeFotoDto? = null,
    /** Con cuál se repite la foto suelta: se contesta antes de aprobarla. */
    val fotoRepetida: String? = null,
    /** Quien mira no ve la comprobación de este viático (403): el bloque del detalle no sale. */
    val sinPermiso: Boolean = false,
)

/**
 * Comprobar ticket por ticket (Adam, 18-12-2026): escaneo o PDF → la IA de la API lee el total → la API dice cuánto
 * falta. Varios tickets de un escaneo se suben uno tras otro; los que la IA no leyó esperan su total en fila.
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
                _state.update { it.copy(cargando = false, datos = d, error = null, sinPermiso = false) }
            } catch (e: Throwable) {
                val msg = if (e.isForbidden()) "Solo quien gastó sube sus tickets." else e.toUserMessage("No se pudo cargar la comprobación")
                _state.update { it.copy(cargando = false, error = msg, sinPermiso = e.isForbidden()) }
            }
        }
    }

    fun corregir(ticketId: Long, centavos: Long, onCambio: () -> Unit) =
        cambiar("Importe corregido.", onCambio) { repo.corregir(ticketId, centavos) }

    fun quitar(ticketId: Long, onCambio: () -> Unit) = cambiar("Ticket quitado.", onCambio) { repo.quitar(ticketId) }

    fun mismoGasto(ticketId: Long, otroId: Long?, onCambio: () -> Unit) =
        cambiar("Listo: cuenta una sola vez.", onCambio) { repo.mismoGasto(ticketId, otroId) }

    fun otroGasto(ticketId: Long, onCambio: () -> Unit) =
        cambiar("Listo: cuenta como otro gasto.", onCambio) { repo.otroGasto(ticketId) }

    fun aprobar(ticketId: Long, onCambio: () -> Unit) = cambiar("Ticket aprobado.", onCambio) { repo.revisar(viaticoId, ticketId, null) }

    fun rechazar(ticketId: Long, motivo: String, onCambio: () -> Unit) =
        cambiar("Ticket rechazado.", onCambio) { repo.revisar(viaticoId, ticketId, motivo.trim()) }

    private var fotoPedida: String? = null

    /** Una sola vez por foto. Si falla, se escribe a mano: nunca estorba para aprobar. */
    fun leerFoto(url: String) {
        if (fotoPedida == url) return
        fotoPedida = url
        _state.update { it.copy(leyendoFoto = true, lecturaFoto = null) }
        viewModelScope.launch {
            val leida = withContext(Dispatchers.IO) { runCatching { repo.leerFoto(viaticoId) }.getOrNull() }
                ?: LecturaDeFotoDto(mensaje = "No se pudo leer la foto. Escribe el total que se ve.")
            _state.update { it.copy(leyendoFoto = false, lecturaFoto = leida) }
        }
    }

    fun aprobarFoto(centavos: Long, distinto: Boolean = false, onCambio: () -> Unit) =
        cambiar("Foto aprobada.", onCambio, alRepetirse = { aviso -> _state.update { it.copy(fotoRepetida = aviso) } }) {
            repo.aprobarFoto(viaticoId, centavos, distinto)
        }

    fun olvidarFotoRepetida() = _state.update { it.copy(fotoRepetida = null) }

    fun rechazarFoto(motivo: String, onCambio: () -> Unit) = cambiar("Foto rechazada.", onCambio) { repo.rechazarFoto(viaticoId, motivo.trim()) }

    /** Un cambio sobre un ticket ya subido. La API contesta la comprobación al día; si no pudo, se enseña cómo quedó. */
    private fun cambiar(
        hecho: String,
        onCambio: () -> Unit,
        /** La API pregunta si es el mismo gasto que otro: en vez de un error, se contesta. */
        alRepetirse: ((String) -> Unit)? = null,
        accion: suspend () -> ComprobacionViaticoDto,
    ) {
        if (_state.value.cambiando || _state.value.subiendo) return
        _state.update { it.copy(cambiando = true, error = null, cambio = null, mensaje = null, ultimasDudas = emptyList(), fotoRepetida = null) }
        viewModelScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { accion() }
                _state.update { it.copy(cambiando = false, datos = d, cambio = hecho) }
                onCambio()
            } catch (e: Throwable) {
                val err = e.errorDeApi("No se pudo cambiar el ticket")
                if (alRepetirse != null && err.codigo == ComprobacionTicketsRules.POSIBLE_MISMO_GASTO) {
                    _state.update { it.copy(cambiando = false) }
                    alRepetirse(err.mensaje)
                    return@launch
                }
                val msg = e.toUserMessage("No se pudo cambiar el ticket")
                // Quizá alguien lo revisó mientras tanto.
                val d = withContext(Dispatchers.IO) { runCatching { repo.comprobacion(viaticoId) }.getOrNull() }
                _state.update { it.copy(cambiando = false, datos = d ?: it.datos, error = msg) }
            }
        }
    }

    fun subir(archivo: ArchivoTicket, centavos: Long? = null, onCambio: () -> Unit) = subirVarios(listOf(archivo), centavos, onCambio)

    /** Los tickets de un escaneo, uno tras otro. `centavos` solo para el pendiente (uno). */
    fun subirVarios(archivos: List<ArchivoTicket>, centavos: Long? = null, onCambio: () -> Unit) {
        if (_state.value.subiendo || _state.value.cambiando || viaticoId <= 0L || archivos.isEmpty()) return
        _state.update { it.copy(subiendo = true, error = null, cambio = null) }
        viewModelScope.launch {
            val sinTotal = mutableListOf<Pair<ArchivoTicket, String>>()
            var ultimo: TicketSubidoDto? = null
            var error: String? = null
            var guardados = 0
            var sinSumar = 0
            archivos.forEachIndexed { i, a ->
                if (archivos.size > 1) _state.update { it.copy(progreso = "Leyendo ${i + 1} de ${archivos.size}…") }
                try {
                    ultimo = withContext(Dispatchers.IO) { repo.subir(viaticoId, a.bytes, a.mime, a.nombre, centavos) }
                    guardados++
                    if (ultimo?.let(ComprobacionTicketsRules::noSumo) == true) sinSumar++
                } catch (e: Throwable) {
                    val err = e.errorDeApi("No se pudo subir el ticket")
                    if (err.codigo == ComprobacionTicketsRules.SIN_TOTAL) sinTotal += a to err.mensaje else error = err.mensaje
                }
            }
            _state.update { st ->
                // Los que la IA no leyó esperan su total, antes de los que ya estaban en la fila.
                val todos = sinTotal.map { it.first } + st.cola
                st.copy(
                    subiendo = false,
                    progreso = null,
                    error = error,
                    pendiente = todos.firstOrNull(),
                    avisoPendiente = sinTotal.firstOrNull()?.second ?: if (todos.isNotEmpty()) "Escribe el total de este ticket." else null,
                    cola = todos.drop(1),
                    mensaje = ultimo?.let { ComprobacionTicketsRules.alGuardarVarios(guardados, it, sinSumar) } ?: st.mensaje,
                    // Si no se sumó, la duda ya es el mensaje: no hay nada que revisar.
                    ultimasDudas = ultimo?.takeUnless(ComprobacionTicketsRules::noSumo)?.dudas.orEmpty(),
                )
            }
            if (ultimo != null) {
                onCambio()
                if (ultimo?.queued != true) cargar(viaticoId)
            }
        }
    }

    /** Se salta el pendiente (no se sube) y sigue el siguiente de la fila. */
    fun cancelarPendiente() = _state.update {
        it.copy(pendiente = it.cola.firstOrNull(), avisoPendiente = it.cola.firstOrNull()?.let { "Escribe el total de este ticket." }, cola = it.cola.drop(1))
    }

    /** El total escrito a mano para el pendiente: se sube y se quita de la fila. */
    fun guardarPendiente(centavos: Long, onCambio: () -> Unit) {
        val p = _state.value.pendiente ?: return
        _state.update { it.copy(pendiente = null, avisoPendiente = null) }
        subirVarios(listOf(p), centavos, onCambio)
    }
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
                runCatching { withContext(Dispatchers.IO) { imagenDeTicket(context, uri) } }
                    .onSuccess { vm.subir(it, null, onCambio) }
                    .onFailure { errorGaleria = it.message ?: "No se pudo leer la imagen" }
            }
        }
    }
    // PDF de la factura o del comprobante del banco (Adam, 18-12-2026).
    val pdf = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            alcance.launch {
                errorGaleria = null
                runCatching { withContext(Dispatchers.IO) { pdfDeTicket(context, uri) } }
                    .onSuccess { vm.subir(it, null, onCambio) }
                    .onFailure { errorGaleria = it.message ?: "No se pudo leer el PDF" }
            }
        }
    }

    // Escáner de documentos de Google (como CamScanner, Adam 18-12-2026): detecta los bordes del ticket, lo endereza
    // y lo limpia. Sin servicios de Google (o si falla al abrir), cae a la cámara de siempre.
    val escaner = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult(),
    ) { r ->
        // Cada página del escaneo se sube aparte; la API reconoce si dos son papeles del mismo gasto y suma uno.
        val uris = GmsDocumentScanningResult.fromActivityResultIntent(r.data)?.pages.orEmpty().map { it.imageUri }
        if (r.resultCode == android.app.Activity.RESULT_OK && uris.isNotEmpty()) {
            alcance.launch {
                errorGaleria = null
                runCatching { withContext(Dispatchers.IO) { uris.map { ticketEscaneado(context, it) } } }
                    .onSuccess { vm.subirVarios(it, null, onCambio) }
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
            // Verde solo si cuadra: con tickets de más hay algo que revisar.
            val cuadra = ComprobacionTicketsRules.cuadra(a)
            Row(verticalAlignment = Alignment.Bottom) {
                NxDineroText(ComprobacionTicketsRules.pesos(a?.comprobado), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                Spacer(Modifier.size(6.dp))
                Text("de ${ComprobacionTicketsRules.pesos(a?.entregado)}", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
            LinearProgressIndicator(
                progress = { ((a?.porcentaje ?: 0) / 100f).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth(),
                color = if (cuadra) NxColors.Success else MaterialTheme.colorScheme.primary,
                drawStopIndicator = {},
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (cuadra) Icon(Icons.Default.CheckCircle, contentDescription = null, tint = NxColors.Success, modifier = Modifier.size(20.dp))
                Text(
                    a?.mensaje.orEmpty(),
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium,
                    color = if (cuadra) NxColors.SuccessText else NxColors.Slate,
                )
            }
            // Sin red no hay avance nuevo: se dice que el ticket sale al volver la señal.
            st.mensaje?.takeIf { it != a?.mensaje && !it.startsWith("Ticket de") && it != a?.mensaje }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
            st.cambio?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText) }
            if (st.ultimasDudas.isNotEmpty()) {
                Text("Lo revisará administración: ${st.ultimasDudas.joinToString(" ")}", style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText)
            }
            st.error?.let { NxErrorBlock(it) }
            errorGaleria?.let { NxErrorBlock(it) }

            val pendiente = st.pendiente
            if (pendiente != null) {
                Text(st.avisoPendiente ?: "Escribe el total del ticket.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                // Cuál ticket es: con varios escaneados, se enseña el que espera su total.
                val vista = remember(pendiente) {
                    if (pendiente.esPdf) null
                    else runCatching { android.graphics.BitmapFactory.decodeByteArray(pendiente.bytes, 0, pendiente.bytes.size)?.asImageBitmap() }.getOrNull()
                }
                if (vista != null) {
                    Image(vista, contentDescription = "Ticket sin total leído", modifier = Modifier.fillMaxWidth().heightIn(max = 220.dp))
                } else if (pendiente.esPdf) {
                    Text("PDF: ${pendiente.nombre}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                if (st.cola.isNotEmpty()) {
                    Text("Después de este, ${st.cola.size} más esperan su total.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                CampoImporte(valor = total, onValorChange = { total = it }, label = "Total del ticket", enabled = !st.subiendo, imeAction = ImeAction.Done)
                val centavos = Dinero.parsearCentavos(total)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MoreBotonContorno(onClick = { vm.cancelarPendiente() }, enabled = !st.subiendo, modifier = Modifier.weight(1f).heightIn(min = AlturaToque)) {
                        Text("Cancelar")
                    }
                    MoreBoton(
                        onClick = { centavos?.let { vm.guardarPendiente(it, onCambio); total = "" } },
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
                        Text(st.progreso ?: "Leyendo el ticket…")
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
                MoreBotonContorno(
                    onClick = { pdf.launch(arrayOf(ArchivoTicket.MIME_PDF)) },
                    enabled = !st.subiendo,
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                ) {
                    Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(8.dp))
                    Text("Subir PDF (factura o banco)")
                }
                Text(
                    "Puedes escanear varios seguidos. Si un gasto trae voucher y nota, sube los dos: cuentan una sola vez.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
                if (d.iaDisponible == false) {
                    Text("La lectura automática no está disponible: te pediremos el total.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }

            ListaDeComprobantes(datos = d, ocupado = st.subiendo || st.cambiando, vm = vm, onCambio = onCambio)
        }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Foto del ticket",
            requireLocation = false,
            subtitle = "Que se vea el ticket completo, con el total.",
            onCaptured = {
                camara = false
                ArchivoTicket.deFoto(it)?.let { a -> vm.subir(a, null, onCambio) }
            },
            onDismiss = { camara = false },
        )
    }
}

/** Papeles por escaneo: cada página se sube aparte. */
private const val PAGINAS_ESCANEO = 10

/** Hasta 10 páginas (tickets), JPEG, con recorte automático de bordes y limpieza; deja elegir de la galería dentro del escáner. */
private val OPCIONES_ESCANER: GmsDocumentScannerOptions = GmsDocumentScannerOptions.Builder()
    .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
    .setGalleryImportAllowed(true)
    .setPageLimit(PAGINAS_ESCANEO)
    .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
    .build()

private tailrec fun Context.actividad(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.actividad()
    else -> null
}
