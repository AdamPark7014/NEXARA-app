package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DateTimePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividad
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoAQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.ParaQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.rememberParaQuien
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGastoRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SeccionDestinoGasto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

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
    val mias = remember(actividades) {
        actividades.map { ActividadAsignableDto(id = it.id, folio = it.anNumber, titulo = it.titulo, fecha = it.fechaMaxima) }
    }
    FormularioVehiculo(
        titulo = "Pedir vehículo",
        accion = "Enviar solicitud",
        fallo = "No se pudo enviar la solicitud",
        flotilla = flotilla,
        inicial = inicial,
        quien = null,
        misActividades = mias,
        onEnviar = { d -> repo.solicitar(d.destino, d.vehiculo.id, d.nota, d.desde, d.hasta, d.actividadId) },
        onListo = { onListo() },
        onCerrar = onCerrar,
    )
}

/**
 * Asignar un vehículo sin que lo pidan (Adam, 25-12-2026): el mismo formulario de pedir, con «A quién». Sale aprobado y apartado; la persona
 * registra la salida y el regreso con sus fotos. Con [actividad] se abre desde ese trabajo y ya trae a su responsable.
 */
@Composable
internal fun HojaAsignarVehiculo(
    actividad: ActividadFija? = null,
    onListo: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val quien = rememberParaQuien(actividad)
    var filas by remember { mutableStateOf<List<FilaVehiculoDto>?>(null) }
    var errorDeCarga by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        try {
            filas = withContext(Dispatchers.IO) { repo.estatus() }.vehiculos.orEmpty()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            errorDeCarga = e.toUserMessage("No se pudieron cargar los vehículos")
        }
    }
    FormularioVehiculo(
        titulo = "Asignar vehículo",
        accion = "Asignar",
        fallo = "No se pudo asignar el vehículo",
        flotilla = filas?.let(PrestamosRules::asignables),
        filas = filas.orEmpty(),
        errorDeCarga = errorDeCarga,
        inicial = null,
        quien = quien,
        misActividades = emptyList(),
        onEnviar = { d -> repo.asignar(d.vehiculo.id, d.usuarioId ?: 0L, d.actividadId, d.destino, d.desde, d.hasta, d.nota) },
        onListo = { d ->
            val nombre = quien.persona?.let(AsignarRules::nombreDe) ?: "esa persona"
            onListo("${PrestamosRules.nombreDe(d.vehiculo)} queda apartado para $nombre. Ya le avisamos.")
        },
        onCerrar = onCerrar,
    )
}

private class DatosDeVehiculo(
    val vehiculo: VehiculoPedibleDto,
    val usuarioId: Long?,
    val actividadId: Long?,
    /** `null` con actividad: el destino sale de ella. */
    val destino: DestinoElegido?,
    val desde: String,
    val hasta: String,
    val nota: String,
)

/** Un solo formulario para los dos caminos; [quien] solo existe al asignar. Web: `FormularioVehiculo.tsx`; espejo iOS: `FormularioVehiculo.swift`. */
@Composable
private fun FormularioVehiculo(
    titulo: String,
    accion: String,
    fallo: String,
    /** `null` mientras carga. */
    flotilla: List<VehiculoPedibleDto>?,
    inicial: Long?,
    quien: ParaQuien?,
    misActividades: List<ActividadAsignableDto>,
    onEnviar: suspend (DatosDeVehiculo) -> Unit,
    onListo: (DatosDeVehiculo) -> Unit,
    onCerrar: () -> Unit,
    /** Quién trae cada unidad, para avisar si la persona ya trae otra. */
    filas: List<FilaVehiculoDto> = emptyList(),
    errorDeCarga: String? = null,
) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    val opciones by produceState<OpcionesDestino?>(initialValue = null) {
        value = ViaticosRepository(contexto.applicationContext).opcionesDestino()
    }
    val ahora = NxReloj.ahora()
    val asigna = quien != null
    val para = remember { ParaQue() }
    val orden = remember(flotilla) { PrestamosRules.ordenar(flotilla.orEmpty()) }
    val fechas = remember { PrestamosRules.fechasSugeridas(quien?.actividad?.fecha, NxReloj.ahora()) }
    var vehiculoId by remember { mutableStateOf(inicial) }
    var sale by remember { mutableStateOf(fechas.first) }
    var regresa by remember { mutableStateOf(fechas.second) }
    var tocoFechas by remember { mutableStateOf(false) }
    var miActividad by remember { mutableStateOf<ActividadAsignableDto?>(null) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val vehiculo = orden.firstOrNull { it.id == vehiculoId }
    val actividad = if (quien != null) quien.actividad else miActividad
    val falta = when {
        quien != null && quien.persona == null -> "Elige a la persona."
        flotilla != null && orden.isEmpty() -> "Aún no hay vehículos dados de alta."
        vehiculo == null -> "Elige el vehículo."
        else -> para.falta.takeIf { actividad == null } ?: PrestamosRules.fallaDePeriodo(sale, regresa, ahora)
    }

    // Una actividad de otro día mueve la salida y el regreso a ese día, mientras nadie los haya tocado.
    fun moverFechas(fecha: String?) {
        if (tocoFechas) return
        val (a, b) = PrestamosRules.fechasSugeridas(fecha, NxReloj.ahora())
        sale = a
        regresa = b
    }

    fun enviar() {
        val desde = PrestamosRules.aIso(sale)
        val hasta = PrestamosRules.aIso(regresa)
        if (enviando || falta != null || vehiculo == null || desde == null || hasta == null) return
        val datos = DatosDeVehiculo(
            vehiculo = vehiculo,
            usuarioId = quien?.personaId,
            actividadId = actividad?.id,
            destino = para.elegido.takeIf { actividad == null },
            desde = desde,
            hasta = hasta,
            nota = nota,
        )
        alcance.intentar(
            fallo = fallo,
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, _ -> enviando = false; error = texto },
            alTerminar = { onListo(datos) },
        ) { onEnviar(datos) }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = titulo,
        fraccionDeAlto = 0.92f,
        etiquetaAccion = accion,
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = ::enviar,
    ) {
        (error ?: errorDeCarga)?.let { NxAvisoDeAccion(it) }
        if (quien != null) {
            CampoAQuien(quien, habilitado = !enviando)
            PrestamosRules.yaTrae(filas, vehiculoId, quien.personaId)?.let { otra ->
                quien.persona?.let { Aviso("${AsignarRules.nombreDe(it)} ya trae $otra.") }
            }
        }
        PickerField(
            label = "Vehículo",
            value = vehiculo?.let { PrestamosRules.opcion(it, ahora) },
            placeholder = if (flotilla == null && errorDeCarga == null) "Cargando…" else "Elige el vehículo",
            options = orden,
            optionText = { PrestamosRules.opcion(it, ahora) },
            onPick = { vehiculoId = it?.id },
            allowClear = false,
        )
        if (quien != null) {
            CampoActividad(
                actividades = quien.actividades,
                elegida = quien.actividad,
                onElegir = { quien.elegirActividad(it); moverFechas(it?.fecha) },
                habilitado = !enviando,
                fija = quien.fija != null,
                esperaPersona = quien.personaId == null,
            )
        } else if (misActividades.isNotEmpty()) {
            CampoActividad(
                actividades = misActividades,
                elegida = miActividad,
                onElegir = { miActividad = it; moverFechas(it?.fecha) },
                habilitado = !enviando,
            )
        }
        if (actividad == null) SeccionParaQue(para, opciones, habilitado = !enviando)
        DateTimePickerField(label = "Sale", value = sale, onValueChange = { sale = it; tocoFechas = true })
        DateTimePickerField(label = "Regresa", value = regresa, onValueChange = { regresa = it; tocoFechas = true })
        PrestamosRules.avisoDeUnidad(vehiculo, sale, ahora, asigna)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = "Nota (opcional)",
            imeAction = ImeAction.Done,
        )
    }
}

/** Para qué es la unidad cuando no hay actividad, con lo que se elige de proyectos y clientes. */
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
