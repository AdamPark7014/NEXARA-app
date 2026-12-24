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
import androidx.compose.runtime.produceState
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
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture
import mx.nexara.mobile.nativeapp.ui.console.activities.DateTimePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFoto
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGastoRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SeccionDestinoGasto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import retrofit2.HttpException

/** Las hojas de un préstamo de vehículo. Espejo: `UI/Core/Vehiculos/PrestamosHojas.swift`. */

private const val NOTA_MAX = 250

@Composable
private fun Aviso(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

/** Corre [accion] y deja el error en palabras; sin señal, lo escrito sigue en la hoja. */
private fun CoroutineScope.intentar(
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

/** Para qué es la unidad, con lo que se elige de proyectos y clientes. Lo usan pedir y prestar. */
private class ParaQue {
    var destino by mutableStateOf<DestinoGasto?>(DestinoGasto.PROYECTO)
    var eleccion by mutableStateOf<Pair<Long, String>?>(null)

    val elegido: DestinoElegido?
        get() = DestinoGastoRules.elegido(
            destino,
            proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO },
            clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO },
            foraneo = false,
        )

    val falta: String?
        get() = when {
            elegido != null -> null
            destino == DestinoGasto.SERVICIO -> "Elige el cliente de servicio."
            else -> "Elige el proyecto."
        }
}

@Composable
private fun SeccionParaQue(para: ParaQue, opciones: OpcionesDestino?, habilitado: Boolean) = SeccionDestinoGasto(
    destino = para.destino,
    onDestino = { para.destino = it },
    eleccion = para.eleccion,
    onEleccion = { para.eleccion = it },
    foraneo = false,
    onForaneo = {},
    opciones = opciones,
    error = null,
    habilitado = habilitado,
    conForaneo = false,
    titulo = "¿Para qué es?",
)

@Composable
private fun rememberOpciones(): OpcionesDestino? {
    val contexto = LocalContext.current
    val opciones by produceState<OpcionesDestino?>(initialValue = null) {
        value = ViaticosRepository(contexto.applicationContext).opcionesDestino()
    }
    return opciones
}

/**
 * Pedir un vehículo: cuál, para qué y cuándo. Se puede apartar para mañana uno que hoy anda afuera, y la actividad es opcional: quien no
 * tiene actividades (ventas, diseño, administración) también pide.
 */
@Composable
internal fun HojaPedirVehiculo(
    flotilla: List<VehiculoPedibleDto>,
    actividades: List<MyActivityItemDto>,
    /** La unidad que ya se eligió en la lista. */
    inicial: Long?,
    onListo: () -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val opciones = rememberOpciones()
    val ahora = NxReloj.ahora()
    val para = remember { ParaQue() }
    val orden = remember(flotilla) { PrestamosRules.ordenar(flotilla) }
    var vehiculoId by remember { mutableStateOf(inicial) }
    var sale by remember { mutableStateOf(PrestamosRules.salidaSugerida(NxReloj.ahora())) }
    var regresa by remember { mutableStateOf(PrestamosRules.regresoSugerido(NxReloj.ahora())) }
    var actividad by remember { mutableStateOf<Long?>(null) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val vehiculo = flotilla.firstOrNull { it.id == vehiculoId }
    val falta = when {
        flotilla.isEmpty() -> "Aún no hay vehículos dados de alta."
        vehiculo == null -> "Elige el vehículo."
        else -> para.falta ?: PrestamosRules.fallaDePeriodo(sale, regresa, ahora)
    }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Pedir vehículo",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Enviar solicitud",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            val destino = para.elegido
            val desde = PrestamosRules.aIso(sale)
            val hasta = PrestamosRules.aIso(regresa)
            if (!enviando && vehiculo != null && destino != null && desde != null && hasta != null) {
                alcance.intentar(
                    fallo = "No se pudo enviar la solicitud",
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { texto, _ -> enviando = false; error = texto },
                    alTerminar = onListo,
                ) { repo.solicitar(destino, vehiculo.id, nota, desde, hasta, actividad) }
            }
        },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        PickerField(
            label = "Vehículo",
            value = vehiculo?.let { PrestamosRules.opcion(it, ahora) },
            placeholder = "Elige el vehículo",
            options = orden,
            optionText = { PrestamosRules.opcion(it, ahora) },
            onPick = { vehiculoId = it?.id },
            allowClear = false,
        )
        SeccionParaQue(para, opciones, habilitado = !enviando)
        DateTimePickerField(label = "Sale", value = sale, onValueChange = { sale = it })
        DateTimePickerField(label = "Regresa", value = regresa, onValueChange = { regresa = it })
        PrestamosRules.avisoDeUnidad(vehiculo, sale, ahora)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        if (actividades.isNotEmpty()) {
            PickerField(
                label = "Actividad (opcional)",
                value = actividades.firstOrNull { it.id == actividad }?.let(::nombreDeActividad),
                placeholder = "Sin actividad",
                options = actividades,
                optionText = ::nombreDeActividad,
                onPick = { actividad = it?.id },
            )
            if (actividad != null) Aviso("El kilometraje se carga a ese trabajo.")
        }
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = "Nota (opcional)",
            imeAction = ImeAction.Done,
        )
    }
}

private fun nombreDeActividad(a: MyActivityItemDto): String =
    listOfNotNull(a.titulo, a.anNumber).filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { "Actividad ${a.id}" }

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
        DateTimePickerField(label = "Nuevo regreso", value = nueva, onValueChange = ::cambiar)
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = if (gestiona) "Nota para quien lo trae (opcional)" else "Por qué (opcional)",
            imeAction = ImeAction.Done,
        )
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

/** Prestar sin que lo pidan: a quién, para qué y hasta cuándo. Sale aprobado; la persona registra la salida con sus fotos. */
@Composable
internal fun HojaPrestar(filas: List<FilaVehiculoDto>, onListo: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val opciones = rememberOpciones()
    val ahora = NxReloj.ahora()
    val para = remember { ParaQue() }
    val libres = remember(filas) { PrestamosRules.prestables(filas) }
    var vehiculoId by remember { mutableStateOf(libres.singleOrNull()?.id) }
    var persona by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var eligiendo by remember { mutableStateOf(false) }
    var hasta by remember { mutableStateOf(PrestamosRules.regresoSugerido(NxReloj.ahora())) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    if (eligiendo) {
        HojaDeEleccion(
            titulo = "¿A quién?",
            opciones = opciones?.personas,
            vacio = "No se pudo cargar a las personas. Cierra y vuelve a intentar.",
            onElegir = { persona = it; eligiendo = false },
            onCerrar = { eligiendo = false },
        )
    }

    val vehiculo = libres.firstOrNull { it.id == vehiculoId }
    val falta = when {
        vehiculo == null -> "Elige el vehículo."
        persona == null -> "Elige a la persona."
        else -> para.falta ?: PrestamosRules.fallaDeExtension(hasta, null, ahora)
    }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Prestar vehículo",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Prestar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            val quien = persona
            val destino = para.elegido
            val iso = PrestamosRules.aIso(hasta)
            if (!enviando && vehiculo != null && quien != null && destino != null && iso != null) {
                alcance.intentar(
                    fallo = "No se pudo prestar el vehículo",
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { mensaje, _ -> enviando = false; error = mensaje },
                    alTerminar = { onListo("${PrestamosRules.nombreDe(vehiculo)} queda para ${quien.second}. Al salir registra las fotos.") },
                ) { repo.prestar(vehiculo.id, quien.first, destino, iso, nota) }
            }
        },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        PickerField(
            label = "Vehículo",
            value = vehiculo?.let(::opcionParaPrestar),
            placeholder = "Elige el vehículo",
            options = libres,
            optionText = ::opcionParaPrestar,
            onPick = { vehiculoId = it?.id },
            allowClear = false,
        )
        vehiculo?.revision?.let {
            Text(
                "Está en revisión${it.motivo?.trim()?.takeIf { m -> m.isNotEmpty() }?.let { m -> ": $m" }.orEmpty()}. Préstalo solo si ya se puede manejar.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.WarningText,
            )
        }
        NxGrupo {
            NxFila(
                principal = persona?.second ?: "Elige a la persona",
                secundario = "A quién",
                onClick = { if (!enviando) eligiendo = true },
                separador = false,
            )
        }
        PrestamosRules.yaTrae(filas, vehiculo?.id, persona?.first)?.let { Aviso("${persona?.second} ya trae $it.") }
        SeccionParaQue(para, opciones, habilitado = !enviando)
        DateTimePickerField(label = "Hasta cuándo", value = hasta, onValueChange = { hasta = it })
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = "Nota (opcional)",
            imeAction = ImeAction.Done,
        )
    }
}

private fun opcionParaPrestar(v: FilaVehiculoDto): String =
    listOfNotNull(PrestamosRules.nombreDe(v), v.placas?.trim()?.takeIf { it.isNotEmpty() }, "en revisión".takeIf { v.revision != null }).joinToString(" · ")
