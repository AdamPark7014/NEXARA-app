package mx.nexara.mobile.nativeapp.ui.console.modulos

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.BandejaRules
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

data class ModulosUiState(
    /** Dato vivo de los favoritos que lo tienen, por clave de módulo. */
    val cifras: Map<String, ModulosRules.Cifra> = emptyMap(),
    val buscando: Boolean = false,
    val remotos: List<ModulosRules.Resultado> = emptyList(),
)

/**
 * La lanzadera: favoritos con su dato vivo y la búsqueda global. Cada fuente se pide por su lado y la que
 * falla (o que el rol no tiene) simplemente no aporta resultados; nada se rompe por una sola.
 */
/** Con tantos folios por búsqueda basta: la lista completa está en Cotizaciones. */
private const val MAX_COTIZACIONES_REMOTAS = 20

class ModulosViewModel(app: Application) : AndroidViewModel(app) {
    val favoritosStore = ModulosFavoritosStore(app.applicationContext)
    private val aprobaciones = AprobacionesRepository(app.applicationContext)
    private val cotizaciones = CotizacionesRepository(app.applicationContext)
    private val actividades = CoreActivitiesRepository(app.applicationContext)
    private val personasRepo = AsistenteIaRepository(app.applicationContext)

    private val _state = MutableStateFlow(ModulosUiState())
    val state: StateFlow<ModulosUiState> = _state

    private var jobBusqueda: Job? = null
    private var personas: List<Pair<Long, String>>? = null
    private var clientes: List<Pair<Long, String>>? = null
    private var cotizacionesCache: List<mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto>? = null

    /** Pide el dato vivo solo de los favoritos que tienen (Aprobaciones y Cotizaciones). */
    fun cargarCifras(favoritos: List<String>, extras: List<CoreExtraModule>) {
        viewModelScope.launch {
            val nuevas = withContext(Dispatchers.IO) {
                coroutineScope {
                    val apr = if (CoreExtraModule.APROBACIONES.key in favoritos && CoreExtraModule.APROBACIONES in extras) {
                        // Las firmas del flujo MÁS «Lo que me toca decidir» (`me/decisiones`), como el número del menú de la web.
                        async {
                            BandejaRules.contador(
                                runCatching { aprobaciones.pendientes().size }.getOrNull(),
                                aprobaciones.totalDecisiones(),
                            )
                        }
                    } else {
                        null
                    }
                    val cot = if (CoreExtraModule.COTIZACIONES.key in favoritos && CoreExtraModule.COTIZACIONES in extras) {
                        async { runCatching { cotizaciones.lista() }.getOrNull() }
                    } else {
                        null
                    }
                    buildMap {
                        apr?.await()?.let { put(CoreExtraModule.APROBACIONES.key, ModulosRules.cifraAprobaciones(it)) }
                        cot?.await()?.let { lista ->
                            cotizacionesCache = lista
                            put(
                                CoreExtraModule.COTIZACIONES.key,
                                ModulosRules.cifraCotizaciones(Dinero.pesos(CotizacionesRules.cifras(lista).porCerrarCentavos)),
                            )
                        }
                    }
                }
            }
            _state.update { it.copy(cifras = it.cifras + nuevas) }
        }
    }

    /** Búsqueda con espera de 250 ms: personas, clientes y cotizaciones según lo que el rol abre. */
    fun buscar(consulta: String, conClientes: Boolean, conCotizaciones: Boolean) {
        jobBusqueda?.cancel()
        if (!ModulosRules.consultaRemota(consulta)) {
            _state.update { it.copy(buscando = false, remotos = emptyList()) }
            return
        }
        jobBusqueda = viewModelScope.launch {
            delay(250)
            _state.update { it.copy(buscando = true) }
            val q = ModulosRules.normalizar(consulta)
            val resultados = try {
                withContext(Dispatchers.IO) {
                    coroutineScope {
                        val p = async {
                            if (personas == null) personas = runCatching { personasRepo.personas().map { it.id to it.nombre } }.getOrNull()
                            personas.orEmpty().filter { ModulosRules.normalizar(it.second).contains(q) }.map { (id, n) ->
                                ModulosRules.Resultado(ModulosRules.TipoResultado.PERSONA, id, "persona-$id", n, "Persona")
                            }
                        }
                        val c = async {
                            if (!conClientes) return@async emptyList()
                            if (clientes == null) {
                                clientes = runCatching { actividades.salesClientsTodos().map { it.id to (it.name ?: it.legalName ?: "Cliente ${it.id}") } }.getOrNull()
                            }
                            clientes.orEmpty().filter { ModulosRules.normalizar(it.second).contains(q) }.map { (id, n) ->
                                ModulosRules.Resultado(ModulosRules.TipoResultado.CLIENTE, id, "cliente-$id", n, "Cliente")
                            }
                        }
                        val k = async {
                            if (!conCotizaciones) return@async emptyList()
                            // Los folios los busca el servidor (`cotizaciones/core?search=`: folio, cliente y quien intervino), como la lista de la web;
                            // sin señal se cae a lo que ya se tenía cargado, filtrado aquí.
                            val filas = runCatching { cotizaciones.buscar(consulta) }.getOrElse {
                                cotizacionesCache.orEmpty().filter { c -> CotizacionesRules.coincide(c, consulta) }
                            }
                            filas.take(MAX_COTIZACIONES_REMOTAS).mapNotNull { row ->
                                val id = row.id ?: return@mapNotNull null
                                ModulosRules.Resultado(
                                    ModulosRules.TipoResultado.COTIZACION,
                                    id,
                                    "cotizacion-$id",
                                    row.folio?.trim()?.ifEmpty { null } ?: "Cotización $id",
                                    // Cliente · estado · monto: se ve en qué va sin abrirla.
                                    listOf(CotizacionesRules.clienteTexto(row), CotizacionesRules.etiquetaEstado(row), CotizacionesRules.montoDeFila(row)).joinToString(" · "),
                                )
                            }
                        }
                        p.await() + c.await() + k.await()
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                emptyList()
            }
            _state.update { it.copy(buscando = false, remotos = resultados) }
        }
    }
}
