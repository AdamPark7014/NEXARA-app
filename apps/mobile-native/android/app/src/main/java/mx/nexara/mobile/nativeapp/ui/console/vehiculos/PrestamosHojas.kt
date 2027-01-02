package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFechaHora
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFoto
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import retrofit2.HttpException

/** Las hojas de un préstamo de vehículo. Espejo: `UI/Core/Vehiculos/PrestamosHojas.swift`. */

internal const val NOTA_MAX = 250

@Composable
internal fun Aviso(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

/** Corre [accion] y deja el error en palabras; sin señal, lo escrito sigue en la hoja. */
internal fun CoroutineScope.intentar(
    fallo: String,
    alEmpezar: () -> Unit,
    alFallar: (String, Throwable) -> Unit,
    alTerminar: () -> Unit,
    accion: suspend () -> Unit,
) {
    alEmpezar()
    launch {
        try {
            withContext(Dispatchers.IO) { accion() }
            alTerminar()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            alFallar(e.toUserMessage(fallo), e)
        }
    }
}

/**
 * Mover el regreso. Quien lo trae ([gestiona] = false) lo pide y espera respuesta; quien gestiona lo extiende aquí mismo. Si otra persona
 * ya la apartó, el servidor contesta con quién y se decide a propósito.
 */
@Composable
internal fun HojaMasTiempo(
    prestamoId: Long,
    nombre: String,
    hasta: String?,
    /** Lo que ya pidió quien lo trae, para partir de ahí. */
    pedido: String?,
    gestiona: Boolean,
    onListo: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val ahora = NxReloj.ahora()
    val atajos = remember(hasta) { PrestamosRules.atajos(hasta, NxReloj.ahora()) }
    var nueva by remember { mutableStateOf(PrestamosRules.instante(pedido)?.let(PrestamosRules::aCampo) ?: atajos.first().second) }
    var nota by remember { mutableStateOf("") }
    var choque by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var enviando by remember { mutableStateOf(false) }
    val falla = PrestamosRules.fallaDeExtension(nueva, hasta, ahora)

    fun cambiar(valor: String) {
        nueva = valor
        choque = null
    }

    fun guardar(aunqueChoque: Boolean) {
        val iso = PrestamosRules.aIso(nueva) ?: return
        if (falla != null || enviando) return
        alcance.intentar(
            fallo = "No se pudo guardar",
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, e ->
                enviando = false
                if (gestiona && (e as? HttpException)?.code() == 409) choque = texto else error = texto
            },
            alTerminar = {
                onListo(
                    if (gestiona) "$nombre se devuelve ${PrestamosRules.deCampo(nueva)?.let { PrestamosRules.momento(it, ahora) }}. Ya se le avisó."
                    else "Enviado. Te avisamos cuando contesten.",
                )
            },
        ) {
            if (gestiona) repo.extender(prestamoId, iso, nota, aunqueChoque) else repo.pedirExtension(prestamoId, iso, nota)
        }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (gestiona) "Extender préstamo" else "Pedir más tiempo",
        subtitulo = "$nombre se devuelve ${PrestamosRules.instante(hasta)?.let { PrestamosRules.momento(it, ahora) } ?: "sin fecha acordada"}",
        abrirCompleta = true,
        etiquetaAccion = if (choque != null) "Extender de todos modos" else if (gestiona) "Extender" else "Pedir",
        accionHabilitada = falla == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falla,
        onAccion = { guardar(aunqueChoque = choque != null) },
    ) {
        (choque ?: error)?.let { NxAvisoDeAccion(it) }
        ChipsQueBajan {
            atajos.forEach { (texto, valor) -> NxFilterPill(label = texto, count = null, selected = valor == nueva, onClick = { cambiar(valor) }) }
        }
        NxCampoFechaHora("Nuevo regreso", nueva, ::cambiar)
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = if (gestiona) "Nota para quien lo trae (opcional)" else "Por qué (opcional)",
            imeAction = ImeAction.Done,
        )
    }
}

/** Mover la salida y el regreso de lo que pedí y nadie ha firmado: antes había que cancelar y pedir otra. */
@Composable
internal fun HojaCambiarHora(
    solicitud: mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto,
    onCerrar: () -> Unit,
    onListo: (String) -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val inicial = remember(solicitud.id) { PrestamosRules.horarioSugerido(solicitud, NxReloj.ahora()) }
    var desde by remember(solicitud.id) { mutableStateOf(inicial.first) }
    var hasta by remember(solicitud.id) { mutableStateOf(inicial.second) }
    var error by remember { mutableStateOf<String?>(null) }
    var enviando by remember { mutableStateOf(false) }
    val falla = PrestamosRules.fallaDeHorario(desde, hasta, NxReloj.ahora())

    fun guardar() {
        val sale = PrestamosRules.aIso(desde) ?: return
        val regresa = PrestamosRules.aIso(hasta) ?: return
        if (falla != null || enviando) return
        alcance.intentar(
            fallo = "No se pudo cambiar la hora",
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, _ -> enviando = false; error = texto },
            alTerminar = { onListo("Hora cambiada. Te avisamos cuando contesten.") },
        ) { repo.cambiarHora(solicitud.id ?: 0L, sale, regresa) }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Cambiar hora",
        subtitulo = solicitud.nombreVehiculo?.trim()?.takeIf { it.isNotEmpty() } ?: "Vehículo",
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        accionHabilitada = falla == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falla,
        onAccion = { guardar() },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        NxCampoFechaHora("Salida", desde, { desde = it })
        NxCampoFechaHora("Regreso", hasta, { hasta = it })
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChipsQueBajan(contenido: @Composable () -> Unit) = FlowRow(
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalArrangement = Arrangement.spacedBy(4.dp),
) { contenido() }

/** Una confirmación con motivo opcional: soltar la unidad, cancelar un préstamo o contestar que no se extiende. */
@Composable
internal fun HojaConMotivo(
    titulo: String,
    texto: String,
    accion: String,
    fallo: String,
    onAccion: suspend (String) -> Unit,
    onListo: () -> Unit,
    onCerrar: () -> Unit,
) {
    val alcance = rememberCoroutineScope()
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = titulo,
        etiquetaAccion = accion,
        accionHabilitada = !enviando,
        accionCargando = enviando,
        etiquetaCancelar = "Volver",
        onAccion = {
            if (!enviando) {
                alcance.intentar(
                    fallo = fallo,
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { mensaje, _ -> enviando = false; error = mensaje },
                    alTerminar = onListo,
                ) { onAccion(nota) }
            }
        },
    ) {
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = "Por qué (opcional)",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )
        error?.let { NxAvisoDeAccion(it) }
    }
}

/** Reportar un golpe, una falla o una multa, con fotos. Queda en Revisión. */
@Composable
internal fun HojaReportarVehiculo(vehiculoId: Long, nombre: String, onListo: () -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    var tipo by remember { mutableStateOf(PrestamosRules.TIPOS_DE_REPORTE.first()) }
    var descripcion by remember { mutableStateOf("") }
    var fotos by remember { mutableStateOf<List<ByteArray>>(emptyList()) }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun agregar(uris: List<android.net.Uri>) {
        alcance.launch {
            val libres = PrestamosRules.MAX_FOTOS - fotos.size
            val leidas = withContext(Dispatchers.IO) { uris.take(libres).map { runCatching { PerfilFoto.prepararJpeg(contexto, it) } } }
            fotos = (fotos + leidas.mapNotNull { it.getOrNull() }).take(PrestamosRules.MAX_FOTOS)
            error = leidas.firstNotNullOfOrNull { it.exceptionOrNull() }?.let { it.message ?: "No se pudo leer la foto" }
        }
    }
    val camara = rememberCameraCapture { agregar(listOf(it.uri)) }
    val galeria = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(PrestamosRules.MAX_FOTOS)) { agregar(it) }

    val listo = PrestamosRules.reporteListo(descripcion)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Reportar problema",
        subtitulo = nombre,
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Enviar reporte",
        accionHabilitada = listo && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = "Cuenta qué pasó.".takeIf { !listo },
        onAccion = {
            if (listo && !enviando) {
                alcance.intentar(
                    fallo = "No se pudo mandar el reporte. Lo que escribiste sigue aquí.",
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { mensaje, _ -> enviando = false; error = mensaje },
                    alTerminar = onListo,
                ) { repo.reportar(vehiculoId, tipo.clave, descripcion, fotos) }
            }
        },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        ChipsQueBajan {
            PrestamosRules.TIPOS_DE_REPORTE.forEach { t ->
                NxFilterPill(label = t.etiqueta, count = null, selected = t == tipo, onClick = { tipo = t })
            }
        }
        NxFormTextField(
            value = descripcion,
            onValueChange = { descripcion = it.take(1000) },
            label = "Qué pasó",
            singleLine = false,
            minLines = 3,
            imeAction = ImeAction.Default,
        )
        if (descripcion.isBlank()) Aviso(tipo.ejemplo)
        if (fotos.isNotEmpty()) {
            ChipsQueBajan {
                fotos.forEachIndexed { i, bytes ->
                    FotoDelReporte(bytes, numero = i + 1, onQuitar = { if (!enviando) fotos = fotos.filterIndexed { j, _ -> j != i } })
                }
            }
            Aviso("Toca una foto para quitarla.")
        }
        if (fotos.size < PrestamosRules.MAX_FOTOS) {
            ChipsQueBajan {
                NxTextButton("Tomar foto", onClick = camara, icon = Icons.Outlined.PhotoCamera, enabled = !enviando)
                NxTextButton(
                    "Elegir de la galería",
                    onClick = { galeria.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    icon = Icons.Outlined.PhotoLibrary,
                    enabled = !enviando,
                )
            }
            Aviso("Hasta ${PrestamosRules.MAX_FOTOS} fotos: una de cerca y una donde se vea todo el lado.")
        }
    }
}

@Composable
private fun FotoDelReporte(bytes: ByteArray, numero: Int, onQuitar: () -> Unit) {
    val imagen = remember(bytes) {
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = 4 })?.asImageBitmap()
    }
    Box(
        Modifier.size(72.dp).clip(RoundedCornerShape(12.dp)).clickable(onClickLabel = "Quitar la foto $numero", onClick = onQuitar),
    ) {
        imagen?.let { Image(it, contentDescription = "Foto $numero", contentScale = ContentScale.Crop, modifier = Modifier.size(72.dp)) }
    }
}
