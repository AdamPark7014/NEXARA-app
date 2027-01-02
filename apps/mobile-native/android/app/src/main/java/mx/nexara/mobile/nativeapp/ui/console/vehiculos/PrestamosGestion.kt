package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

data class PrestamosUi(
    val cargado: Boolean = false,
    val filas: List<FilaVehiculoDto> = emptyList(),
    val gestiona: Boolean = true,
    /** Registrar servicios, papeles y corregir unidades. */
    val inventario: Boolean = false,
    val error: String? = null,
) {
    val sePuedeAsignar: Boolean get() = cargado && gestiona && PrestamosRules.asignables(filas).isNotEmpty()

    /** Ya contestó el servidor, bien o mal: la pantalla lo espera para pintarse completa. */
    val contesto: Boolean get() = cargado || error != null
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
    onAviso: (String) -> Unit,
    /** Abre «Asignar vehículo». */
    onAsignar: () -> Unit,
    /** Las que alguien ya pidió y nadie ha autorizado: no cuentan como libres. */
    pedidas: Set<Long> = emptySet(),
    /** Cuántas hay libres; donde la lista de disponibles va abajo sería decirlo dos veces. */
    conLibres: Boolean = true,
    /** Abre un préstamo ([FichaDelPrestamo]). Aparte de la lista: si no, el renglón que se va de la vista se llevaría su ficha. */
    onAbrir: (Long) -> Unit,
) {
    val vm: PrestamosViewModel = viewModel()
    val state by vm.state.collectAsState()

    // La lectura la pide la pantalla (`VehiculosScreen`): mientras se espera a tenerlo todo, esta sección no está en pantalla.
    if (!state.gestiona) return

    val ahora = NxReloj.ahora()
    val prestados = PrestamosRules.prestados(state.filas)
    val sePuedeAsignar = state.sePuedeAsignar
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        state.error?.let { NxRefreshErrorBanner(it, onRetry = vm::cargar) }
        if (state.cargado && (prestados.isNotEmpty() || sePuedeAsignar)) {
            NxSectionHeader(
                title = "Prestados y apartados",
                trailing = if (sePuedeAsignar) {
                    { NxTextButton("Asignar", onClick = onAsignar) }
                } else {
                    null
                },
            )
            // «1 de 3 libre ahora» va al pie del grupo: suelta era una tarjeta más, y lo que abría ya lo abre «Asignar».
            NxGrupo(pie = if (state.inventario && conLibres) PrestamosRules.pieDeLibres(state.filas, pedidas) else null) {
                if (prestados.isEmpty()) NxFila(principal = "Nadie trae vehículo", separador = false, negrita = false)
                prestados.forEachIndexed { i, v ->
                    val (texto, tono) = PrestamosRules.estadoDeFila(v)
                    val tarde = PrestamosRules.tardeDeSalida(v, ahora)
                    NxFila(
                        principal = PrestamosRules.nombreDe(v),
                        modifier = Modifier.nxRenglonAbierto(v.id),
                        secundario = PrestamosRules.resumenDeFila(v, ahora),
                        // Con el mismo ícono que las disponibles: es la misma lista de unidades.
                        inicio = { MosaicoVehiculo() },
                        // La que sale hoy lleva su paso; «sale hoy…» o «debía salir…» ya dice cómo va.
                        fin = { if (PrestamosRules.tocaEntregar(v, ahora)) NxBotonDeFila("Entregar", onClick = { onAbrir(v.id) }) else NxStatusChip(texto, tono) },
                        onClick = { onAbrir(v.id) },
                        extra = if (tarde != null) {
                            { androidx.compose.material3.Text(tarde, style = androidx.compose.material3.MaterialTheme.typography.bodyMedium, color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText) }
                        } else {
                            null
                        },
                        separador = i < prestados.lastIndex,
                    )
                }
            }
        }
    }
}

/**
 * «Administrar la flotilla», al final: revisar daños y el mantenimiento en un solo grupo con su título. Eran dos tarjetas sueltas, y
 * entre lo prestado y lo disponible parecían un vehículo más. [revision] pinta el renglón «Revisión» (recibe si lleva separador);
 * `null` cuando no se ofrece o cuando urge y ya está arriba. Espejo: `AdministrarFlotilla` en `PrestamosGestionView.swift`.
 */
@Composable
internal fun AdministrarFlotilla(onAviso: (String) -> Unit, revision: (@Composable (Boolean) -> Unit)? = null) {
    val vm: PrestamosViewModel = viewModel()
    val state by vm.state.collectAsState()
    var mantenimiento by remember { mutableStateOf(false) }
    val conMantenimiento = state.gestiona && state.cargado && state.inventario && state.filas.isNotEmpty()
    if (revision == null && !conMantenimiento) return
    // Mismo título de sección que «Prestados y apartados» y «Disponibles», y un solo grupo debajo.
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionHeader(title = "Administrar la flotilla")
        NxGrupo {
            revision?.invoke(conMantenimiento)
            if (conMantenimiento) {
                val porRenovar = PrestamosRules.papelesPorRenovar(state.filas)
                NxFila(
                    principal = "Mantenimiento y papeles",
                    secundario = "Servicios, seguro, verificación y datos de la unidad",
                    inicio = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro("HERRAMIENTAS", lado = 40.dp) },
                    onClick = { mantenimiento = true },
                    extra = if (porRenovar != null) {
                        { androidx.compose.material3.Text(porRenovar, style = androidx.compose.material3.MaterialTheme.typography.bodyMedium, color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText) }
                    } else {
                        null
                    },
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
}

/** El préstamo abierto y lo que se hace con él: en el teléfono es una hoja; con [alLado], en tableta acostada va a la derecha. */
@Composable
internal fun FichaDelPrestamo(
    abierto: Long?,
    alLado: Boolean,
    /** Al entrar abre el primero; a dirección no: su panel empieza con la ficha de una unidad. */
    abrePrimero: Boolean = alLado,
    onAbrir: (Long?) -> Unit,
    onAviso: (String) -> Unit,
    onChecklist: (FlujoChecklist) -> Unit,
    onCambio: () -> Unit,
) {
    val vm: PrestamosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    val yoId = remember(contexto) { AuthRepository(contexto).loadSession()?.id }
    var hoja by remember { mutableStateOf<HojaDeGestion?>(null) }

    fun listo(aviso: String) {
        hoja = null
        onAbrir(null)
        onAviso(aviso)
        vm.cargar()
        onCambio()
    }

    val prestados = if (state.gestiona) PrestamosRules.prestados(state.filas) else emptyList()
    if (abrePrimero) {
        NxAbrirPrimero(prestados.firstOrNull()?.id, abrir = onAbrir)
        // Nadie trae nada: la lista usa todo el ancho.
        NxSoloLista(state.cargado && prestados.isEmpty())
    }
    val fila = prestados.firstOrNull { it.id == abierto }
    // Al lado, la ficha se queda puesta mientras se contesta encima.
    if (fila != null && (hoja == null || (alLado && LocalNxMuelle.current != null))) {
        HojaDelPrestamo(
            v = fila,
            yoId = yoId,
            idEnPanel = fila.id.takeIf { alLado },
            onHoja = { hoja = it },
            onChecklist = { onAbrir(null); onChecklist(it) },
            onCerrar = { onAbrir(null) },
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
    idEnPanel: Long?,
    onHoja: (HojaDeGestion) -> Unit,
    onChecklist: (FlujoChecklist) -> Unit,
    onCerrar: () -> Unit,
) {
    val ahora = NxReloj.ahora()
    val salida = PrestamosRules.flujoDeQuienGestiona(v, devolucion = false)
    val regreso = PrestamosRules.flujoDeQuienGestiona(v, devolucion = true)
    val esPrestamo = (v.prestamoId ?: 0L) > 0L
    val toca = regreso ?: salida
    NxSheet(
        onDismiss = onCerrar,
        titulo = PrestamosRules.nombreDe(v),
        subtitulo = listOfNotNull(v.placas?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin placas", v.destinoNombre).joinToString(" · "),
        abrirCompleta = true,
        etiquetaCancelar = "Cerrar",
        idEnPanel = idEnPanel,
        // Lo que sigue es un botón abajo, no un renglón más entre «Extender» y «Cancelar».
        pie = if (toca == null) null else ({
            mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton(
                text = if (regreso != null) "Registrar regreso" else "Entregar",
                onClick = { onChecklist(toca) },
            )
        }),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(PrestamosRules.resumenDeFila(v, ahora), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
            // La lista ya dice el atraso; la ficha no lo calla.
            PrestamosRules.tardeDeSalida(v, ahora)?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText)
            }
        }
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
            if (esPrestamo && v.extension == null) NxFila(principal = "Extender préstamo", onClick = { onHoja(HojaDeGestion.Extender) })
            NxFila(principal = "Reportar problema", onClick = { onHoja(HojaDeGestion.Reportar) }, separador = salida != null)
            // Lo que no se quiere tocar por error va al final y en rojo.
            if (salida != null) NxFila(principal = "Cancelar el préstamo", onClick = { onHoja(HojaDeGestion.Cancelar) }, separador = false, colorPrincipal = NxColors.DangerText)
        }
    }
}
