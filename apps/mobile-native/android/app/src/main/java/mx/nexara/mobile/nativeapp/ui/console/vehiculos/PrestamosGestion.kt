package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

data class PrestamosUi(
    val cargado: Boolean = false,
    val filas: List<FilaVehiculoDto> = emptyList(),
    val gestiona: Boolean = true,
    /** Registrar servicios, papeles y corregir unidades. */
    val inventario: Boolean = false,
    val error: String? = null,
) {
    val sePuedeAsignar: Boolean get() = cargado && gestiona && PrestamosRules.asignables(filas).isNotEmpty()
}

class PrestamosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = VehiclesRepository(app.applicationContext)
    private val _state = MutableStateFlow(PrestamosUi())
    val state: StateFlow<PrestamosUi> = _state

    fun cargar() {
        viewModelScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { repo.estatus() }
                // Una API vieja no manda `acceso`: esta sección ya solo se pinta a quien tiene `vehicles.review`.
                _state.value = PrestamosUi(true, d.vehiculos.orEmpty(), d.acceso?.gestiona ?: true, d.acceso?.inventario == true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(error = e.toUserMessage("No se pudo cargar quién trae cada vehículo")) }
            }
        }
    }
}

/**
 * «Prestados» para quien gestiona vehículos: quién trae cada unidad, hasta cuándo y quién pide más tiempo. De ahí se asigna, se extiende,
 * se contesta, se cancela lo que nadie recogió y se registra la salida o el regreso por la persona. Espejo: `PrestamosGestionView.swift`.
 */
@Composable
internal fun PrestamosDeQuienGestiona(
    /** Cambia cuando la pantalla se refresca o se registró una salida o un regreso. */
    vuelta: Any?,
    onAviso: (String) -> Unit,
    onChecklist: (FlujoChecklist) -> Unit,
    onCambio: () -> Unit,
    /** Abre «Asignar vehículo». */
    onAsignar: () -> Unit,
) {
    val vm: PrestamosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val yoId = remember(contexto) { AuthRepository(contexto).loadSession()?.id }
    var abierto by remember { mutableStateOf<Long?>(null) }
    var hoja by remember { mutableStateOf<HojaDeGestion?>(null) }
    var mantenimiento by remember { mutableStateOf(false) }

    LaunchedEffect(vuelta) { vm.cargar() }
    if (!state.gestiona) return

    fun listo(aviso: String) {
        hoja = null
        abierto = null
        onAviso(aviso)
        vm.cargar()
        onCambio()
    }

    val ahora = NxReloj.ahora()
    val prestados = PrestamosRules.prestados(state.filas)
    val sePuedeAsignar = state.sePuedeAsignar
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        state.error?.let { NxRefreshErrorBanner(it, onRetry = vm::cargar) }
        val daMantenimiento = state.inventario && state.filas.isNotEmpty()
        if (state.cargado && (prestados.isNotEmpty() || sePuedeAsignar)) {
            NxSectionHeader(
                title = "Prestados y apartados",
                trailing = if (sePuedeAsignar) {
                    { NxTextButton("Asignar", onClick = onAsignar) }
                } else {
                    null
                },
            )
            NxGrupo {
                if (prestados.isEmpty()) NxFila(principal = "Nadie trae vehículo", separador = false, negrita = false)
                prestados.forEachIndexed { i, v ->
                    val (texto, tono) = PrestamosRules.estadoDeFila(v)
                    NxFila(
                        principal = PrestamosRules.nombreDe(v),
                        secundario = PrestamosRules.resumenDeFila(v, ahora),
                        fin = { NxStatusChip(texto, tono) },
                        onClick = { abierto = v.id },
                        separador = i < prestados.lastIndex,
                    )
                }
            }
        }
        // Aparte: es de toda la flotilla, no de lo prestado.
        if (state.cargado && daMantenimiento) {
            NxGrupo {
                NxFila(
                    principal = "Mantenimiento y papeles",
                    secundario = "Servicios, seguro, verificación y datos de la unidad",
                    onClick = { mantenimiento = true },
                    separador = false,
                )
            }
        }
    }

    if (mantenimiento) {
        HojaMantenimiento(
            filas = state.filas,
            onCambio = { aviso ->
                onAviso(aviso)
                vm.cargar()
            },
            onCerrar = { mantenimiento = false },
        )
    }

    val fila = state.filas.firstOrNull { it.id == abierto }
    if (fila != null && hoja == null) {
        HojaDelPrestamo(
            v = fila,
            yoId = yoId,
            onHoja = { hoja = it },
            onChecklist = { abierto = null; onChecklist(it) },
            onCerrar = { abierto = null },
        )
    }
    val nombre = fila?.let { PrestamosRules.nombreDe(it) }.orEmpty()
    val prestamoId = fila?.prestamoId ?: 0L
    when (hoja) {
        null -> Unit
        HojaDeGestion.Extender -> HojaMasTiempo(
            prestamoId = prestamoId,
            nombre = nombre,
            hasta = fila?.hasta,
            pedido = fila?.extension?.hasta,
            gestiona = true,
            onListo = ::listo,
            onCerrar = { hoja = null },
        )
        HojaDeGestion.Negar -> HojaConMotivo(
            titulo = "No extender",
            texto = "${fila?.conQuien?.nombre ?: "Quien lo trae"} regresa $nombre como estaba acordado. Se le avisa.",
            accion = "No extender",
            fallo = "No se pudo guardar la respuesta",
            onAccion = { repo.negarExtension(prestamoId, it) },
            onListo = { listo("Listo, ya se le avisó.") },
            onCerrar = { hoja = null },
        )
        HojaDeGestion.Cancelar -> HojaConMotivo(
            titulo = "Cancelar el préstamo",
            texto = "${fila?.conQuien?.nombre ?: "Quien lo pidió"} no ha pasado por $nombre. Queda libre y se le avisa.",
            accion = "Cancelar préstamo",
            fallo = "No se pudo cancelar el préstamo",
            onAccion = { repo.liberar(prestamoId, it) },
            onListo = { listo("$nombre quedó libre.") },
            onCerrar = { hoja = null },
        )
        HojaDeGestion.Reportar -> HojaReportarVehiculo(
            vehiculoId = fila?.id ?: 0L,
            nombre = nombre,
            onListo = { listo("Reporte enviado. Quedó en Revisión.") },
            onCerrar = { hoja = null },
        )
    }
}

private enum class HojaDeGestion { Extender, Negar, Cancelar, Reportar }

/** Un préstamo de cerca: quién lo trae, cómo hablarle y lo que sigue. */
@Composable
private fun HojaDelPrestamo(
    v: FilaVehiculoDto,
    yoId: Long?,
    onHoja: (HojaDeGestion) -> Unit,
    onChecklist: (FlujoChecklist) -> Unit,
    onCerrar: () -> Unit,
) {
    val ahora = NxReloj.ahora()
    val salida = PrestamosRules.flujoDeQuienGestiona(v, devolucion = false)
    val regreso = PrestamosRules.flujoDeQuienGestiona(v, devolucion = true)
    val esPrestamo = (v.prestamoId ?: 0L) > 0L
    NxSheet(
        onDismiss = onCerrar,
        titulo = PrestamosRules.nombreDe(v),
        subtitulo = listOfNotNull(v.placas?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin placas", v.destinoNombre).joinToString(" · "),
        abrirCompleta = true,
        etiquetaCancelar = "Cerrar",
    ) {
        Text(PrestamosRules.resumenDeFila(v, ahora), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
        NxPersonaAcciones(personaId = v.conQuien?.id, yoId = yoId, nombre = v.conQuien?.nombre, telefono = v.conQuien?.telefono, alAbrir = onCerrar)
        v.extension?.let { e ->
            NxGrupo(titulo = "Pide más tiempo") {
                NxFila(
                    principal = PrestamosRules.instante(e.hasta)?.let { "Hasta ${PrestamosRules.momento(it, ahora)}" } ?: "Sin fecha",
                    secundario = e.motivo,
                )
                NxFila(principal = "Dar más tiempo", onClick = { onHoja(HojaDeGestion.Extender) })
                NxFila(principal = "No extender", onClick = { onHoja(HojaDeGestion.Negar) }, separador = false)
            }
        }
        NxGrupo {
            regreso?.let { NxFila(principal = "Registrar regreso", secundario = "Con las fotos y el tablero", onClick = { onChecklist(it) }) }
            salida?.let { NxFila(principal = "Registrar salida", secundario = "Con las fotos y el tablero", onClick = { onChecklist(it) }) }
            if (esPrestamo && v.extension == null) NxFila(principal = "Extender préstamo", onClick = { onHoja(HojaDeGestion.Extender) })
            if (salida != null) NxFila(principal = "Cancelar el préstamo", onClick = { onHoja(HojaDeGestion.Cancelar) })
            NxFila(principal = "Reportar problema", onClick = { onHoja(HojaDeGestion.Reportar) }, separador = false)
        }
    }
}
