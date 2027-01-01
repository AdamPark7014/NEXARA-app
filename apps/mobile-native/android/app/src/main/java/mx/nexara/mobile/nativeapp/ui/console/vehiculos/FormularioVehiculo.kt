package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividadDelGasto
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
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
import mx.nexara.mobile.nativeapp.data.api.VehiculoPedibleDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividad
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoAQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.ParaQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.rememberParaQuien
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFechaHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * Pedir un vehículo: cuál, para qué y cuándo. Se puede apartar para mañana uno que hoy anda afuera. Siempre va ligado a una
 * actividad (Adam, 28-12-2026); si no existe, se solicita desde el mismo buscador.
 */
@Composable
internal fun HojaPedirVehiculo(
    flotilla: List<VehiculoPedibleDto>,
    /** La unidad que ya se eligió en la lista. */
    inicial: Long?,
    onListo: () -> Unit,
    onCerrar: () -> Unit,
    /** «Ya traes: Versa.» */
    yaTengo: String? = null,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    FormularioVehiculo(
        titulo = "Pedir vehículo",
        accion = "Enviar solicitud",
        fallo = "No se pudo enviar la solicitud",
        flotilla = flotilla,
        inicial = inicial,
        quien = null,
        onEnviar = { d -> repo.solicitar(null, d.vehiculo.id, d.nota, d.desde, d.hasta, d.actividadId) },
        onListo = { onListo() },
        onCerrar = onCerrar,
        yaTengo = yaTengo,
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
        onEnviar = { d -> repo.asignar(d.vehiculo.id, d.usuarioId ?: 0L, d.actividadId, null, d.desde, d.hasta, d.nota) },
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
    /** De ella sale a qué se carga el viaje. */
    val actividadId: Long,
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
    onEnviar: suspend (DatosDeVehiculo) -> Unit,
    onListo: (DatosDeVehiculo) -> Unit,
    onCerrar: () -> Unit,
    /** Quién trae cada unidad, para avisar si la persona ya trae otra. */
    filas: List<FilaVehiculoDto> = emptyList(),
    errorDeCarga: String? = null,
    yaTengo: String? = null,
) {
    val alcance = rememberCoroutineScope()
    val ahora = NxReloj.ahora()
    val asigna = quien != null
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
    val fija = quien?.fija
    val actividad = fija?.let(AsignarRules::comoAsignable) ?: miActividad
    val falta = when {
        quien != null && quien.persona == null -> "Elige a la persona."
        flotilla != null && orden.isEmpty() -> "Aún no hay vehículos dados de alta."
        vehiculo == null -> "Elige el vehículo."
        actividad == null -> "Elige la actividad."
        else -> PrestamosRules.fallaDePeriodo(sale, regresa, ahora)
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
        if (enviando || falta != null || vehiculo == null || actividad == null || desde == null || hasta == null) return
        val datos = DatosDeVehiculo(
            vehiculo = vehiculo,
            usuarioId = quien?.personaId,
            actividadId = actividad.id,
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
        yaTengo?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText) }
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
        if (fija != null) {
            CampoActividad(actividades = null, elegida = actividad, onElegir = {}, habilitado = false, fija = true)
        } else {
            CampoActividadDelGasto(
                elegidas = listOfNotNull(miActividad),
                onCambio = { miActividad = it.firstOrNull(); moverFechas(it.firstOrNull()?.fecha) },
                habilitado = !enviando,
                proponer = !asigna,
            )
        }
        NxCampoFechaHora("Sale", sale, { sale = it; tocoFechas = true })
        NxCampoFechaHora("Regresa", regresa, { regresa = it; tocoFechas = true })
        PrestamosRules.avisoDeUnidad(vehiculo, sale, ahora, asigna, regresa)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        // La salida del choque a un toque: sale cuando queda libre y se conserva cuánto dura el viaje.
        PrestamosRules.libreDesde(vehiculo, sale, ahora, regresa)?.let { libre ->
            NxBotonDeFila(
                titulo = "Salir ${PrestamosRules.momento(libre, ahora)}",
                onClick = {
                    val a = PrestamosRules.deCampo(sale)
                    val b = PrestamosRules.deCampo(regresa)
                    val dura = if (a != null && b != null && b > a) java.time.Duration.between(a, b) else java.time.Duration.ofHours(4)
                    sale = PrestamosRules.aCampo(libre)
                    regresa = PrestamosRules.aCampo(libre.plus(dura))
                    tocoFechas = true
                },
                habilitado = !enviando,
            )
        }
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(NOTA_MAX) },
            label = "Nota (opcional)",
            imeAction = ImeAction.Done,
        )
    }
}
