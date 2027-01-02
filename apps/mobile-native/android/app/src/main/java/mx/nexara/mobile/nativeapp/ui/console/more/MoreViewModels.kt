package mx.nexara.mobile.nativeapp.ui.console.more

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.KpiExtraPorDecidirDto
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.activities.BoardRange
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Estado de una pantalla de consulta.
 *
 * La regla que ordena todo esto: **un fallo al refrescar no borra lo que ya se
 * veía**. Si la primera carga falla no hay nada que enseñar y va [error]; si
 * falla un refresco posterior, los datos viejos se quedan en pantalla y el fallo
 * se cuenta en [avisoRefresco], que es una cinta, no una pantalla en blanco.
 * En campo, con media raya de señal, perder la lista por un refresco fallido es
 * peor que leer un dato de hace dos minutos.
 */
data class CargaUiState<T>(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val datos: T? = null,
    /** Primera carga fallida: no hay nada en pantalla. */
    val error: String? = null,
    /** Refresco fallido con datos viejos todavía en pantalla. */
    val avisoRefresco: String? = null,
) {
    val hayDatos: Boolean get() = datos != null
}

/** Base de las cuatro pantallas: cargar, refrescar y reintentar, sin repetirse. */
abstract class CargaViewModel<T>(app: Application) : AndroidViewModel(app) {
    protected val repo = CoreExtrasRepository(app.applicationContext)

    private val _state = MutableStateFlow(CargaUiState<T>())
    val state: StateFlow<CargaUiState<T>> = _state

    /** Qué pedir al API. Se llama fuera del hilo principal (el repo ya lo hace). */
    protected abstract suspend fun cargar(): T

    /** Texto del error cuando ni el servidor dice nada útil. */
    protected abstract val mensajeDeFallo: String

    private var arrancado = false

    /**
     * La primera carga la dispara la pantalla, no el constructor.
     *
     * `viewModelScope` usa `Dispatchers.Main.immediate`: lanzar desde el `init`
     * de esta clase base ejecutaría [cargar] —que vive en la subclase— antes de
     * que las propiedades de la subclase (el rango, el filtro) existan. Se
     * llama desde un `LaunchedEffect`, y solo una vez: girar el teléfono no
     * vuelve a pedirlo todo.
     */
    fun arrancar() {
        if (arrancado) return
        arrancado = true
        lanzar(refresco = false)
    }

    fun refrescar() = lanzar(refresco = true)

    fun reintentar() = lanzar(refresco = _state.value.hayDatos)

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    protected fun lanzar(refresco: Boolean) {
        _state.update {
            if (refresco) it.copy(refrescando = true, avisoRefresco = null)
            else it.copy(cargando = true, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            try {
                val datos = cargar()
                _state.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        datos = datos,
                        error = null,
                        avisoRefresco = null,
                    )
                }
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage(mensajeDeFallo)
                _state.update {
                    if (it.hayDatos) {
                        // Lo de antes se queda: solo se avisa de que no se pudo actualizar.
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje)
                    }
                }
            }
        }
    }
}

// ── KPIs del equipo ──────────────────────────────────────────────────────────

/**
 * Los KPI del equipo del periodo elegido. El rango reutiliza [BoardRange], el
 * mismo Hoy · Semana · Mes de la pizarra: dos controles distintos para la misma
 * idea serían dos cosas que aprender.
 */
class KpisEquipoViewModel(app: Application) : CargaViewModel<KpisEquipoDto>(app) {
    override val mensajeDeFallo = "No se pudo cargar el desempeño del equipo"

    private val _rango = MutableStateFlow(BoardRange.SEMANA)
    val rango: StateFlow<BoardRange> = _rango

    private val _consulta = MutableStateFlow("")
    val consulta: StateFlow<String> = _consulta

    override suspend fun cargar(): KpisEquipoDto {
        val (desde, hasta) = BoardRange.fechas(_rango.value)
        return repo.kpisEquipo(desde, hasta)
    }

    fun cambiarRango(nuevo: BoardRange) {
        if (_rango.value == nuevo) return
        _rango.value = nuevo
        // Cambiar de periodo es pedir otra cosa, no refrescar la misma: se
        // enseña el esqueleto en vez de dejar los números del rango anterior,
        // que se leerían como si fueran del nuevo.
        lanzar(refresco = false)
    }

    fun buscar(texto: String) { _consulta.value = texto }

    fun descripcionRango(hoy: LocalDate = NxReloj.hoy()): String =
        BoardRange.descripcion(_rango.value, hoy)

    // ── Horas extra por aprobar

    private val _extra = MutableStateFlow(HorasExtraUiState())
    val extra: StateFlow<HorasExtraUiState> = _extra

    /** `persona` null = todo el equipo. */
    fun abrirExtra(persona: Long? = null) { _extra.value = HorasExtraUiState(abierta = true, solo = persona) }

    /** Al cerrar se vuelven a leer los totales, una sola vez aunque se hayan decidido diez días. */
    fun cerrarExtra() {
        val cambio = _extra.value.decididos.isNotEmpty()
        _extra.update { it.copy(abierta = false) }
        if (cambio) refrescar()
    }

    fun decidirExtra(p: HorasExtraRules.Persona, d: KpiExtraPorDecidirDto, minutos: Int, aprobar: Boolean) =
        mandarExtra(p, listOf(d to minutos), aprobar)

    fun aprobarTodo(p: HorasExtraRules.Persona) =
        mandarExtra(p, p.dias.map { it to HorasExtraRules.porOmision(it.minutos ?: 0) }, aprobar = true)

    /** Uno por uno: si el tercero falla, los dos primeros ya quedaron y la hoja lo enseña. */
    private fun mandarExtra(p: HorasExtraRules.Persona, dias: List<Pair<KpiExtraPorDecidirDto, Int>>, aprobar: Boolean) {
        if (_extra.value.ocupado != null) return
        viewModelScope.launch {
            try {
                for ((d, minutos) in dias) {
                    val fecha = d.fecha ?: continue
                    val clave = HorasExtraRules.clave(p.id, fecha)
                    _extra.update { it.copy(ocupado = clave, error = null, hecho = null) }
                    repo.decidirHorasExtra(p.id, fecha, minutos, aprobar)
                    _extra.update { it.copy(decididos = it.decididos + clave, hecho = HorasExtraRules.hecho(p.nombre, fecha, minutos, aprobar)) }
                }
            } catch (e: Throwable) {
                _extra.update { it.copy(error = e.toUserMessage("No se pudo guardar la decisión")) }
            }
            _extra.update { it.copy(ocupado = null) }
        }
    }
}

data class HorasExtraUiState(
    val abierta: Boolean = false,
    val solo: Long? = null,
    /** Los días que ya se decidieron en esta hoja (`HorasExtraRules.clave`): dejan de salir sin volver a pedir todo. */
    val decididos: Set<String> = emptySet(),
    /** El día que se está guardando. */
    val ocupado: String? = null,
    val error: String? = null,
    val hecho: String? = null,
)

// ── Proyectos ────────────────────────────────────────────────────────────────

class ProyectosViewModel(app: Application) : CargaViewModel<List<ProyectoResumenDto>>(app) {
    override val mensajeDeFallo = "No se pudieron cargar los proyectos"

    /** Lo mismo que pide `POST proyectos`; si no lo tiene, ni se ofrece. */
    val puedeCrear: Boolean by lazy {
        AuthRepository(getApplication()).loadSession()?.let { u -> QuienMueveProyectosRules.abreNuevos(u.isSuperAdmin, u.permissions, u.roleKey) } ?: false
    }

    /** «Obra»: dirección, quien coordina operaciones y el arquitecto. */
    val veObra: Boolean by lazy { PorRol.veTiemposDeObra(AuthRepository(getApplication()).loadSession()) }

    override suspend fun cargar(): List<ProyectoResumenDto> {
        // Actuales y anteriores (2.3, 2.7) se leen aparte: si fallan, la lista de siempre se ve igual.
        runCatching { repo.situacionClientes() }.onSuccess { _situaciones.value = ProyectosRules.situaciones(it) }
        return repo.proyectos()
    }

    /** Situación de cada cliente de proyecto, por su id de operación. Vacío: aún no llega o no llegó. */
    private val _situaciones = MutableStateFlow<Map<Long, ProyectosRules.Situacion>>(emptyMap())
    val situaciones: StateFlow<Map<Long, ProyectosRules.Situacion>> = _situaciones

    /**
     * El chip que eligió la persona; null = aún no elige y abre en el primer grupo con alguien (actuales si hay;
     * Adam, 13-12 y 16-12-2026).
     */
    private val _grupo = MutableStateFlow<ProyectosRules.GrupoCliente?>(null)
    val grupo: StateFlow<ProyectosRules.GrupoCliente?> = _grupo

    fun elegirGrupo(g: ProyectosRules.GrupoCliente) { _grupo.value = g }

    private val _filtro = MutableStateFlow(ProyectosRules.Filtro.VIGENTES)
    val filtro: StateFlow<ProyectosRules.Filtro> = _filtro

    private val _consulta = MutableStateFlow("")
    val consulta: StateFlow<String> = _consulta

    /** `false`: la lista de proyectos; `true`: los clientes de proyecto. */
    private val _verClientes = MutableStateFlow(false)
    val verClientes: StateFlow<Boolean> = _verClientes

    /** El cliente elegido en «Clientes de proyecto»: la lista queda solo con lo suyo. */
    private val _cliente = MutableStateFlow<ProyectosRules.ClienteDeProyecto?>(null)
    val cliente: StateFlow<ProyectosRules.ClienteDeProyecto?> = _cliente

    fun cambiarFiltro(nuevo: ProyectosRules.Filtro) { _filtro.value = nuevo }

    fun verClientes(si: Boolean) { _verClientes.value = si }

    fun elegirCliente(c: ProyectosRules.ClienteDeProyecto?) {
        _cliente.value = c
        if (c != null) {
            _filtro.value = ProyectosRules.Filtro.VIGENTES
            _verClientes.value = false
        }
    }

    fun buscar(texto: String) { _consulta.value = texto }
}

// ── Almacén ──────────────────────────────────────────────────────────────────

class AlmacenViewModel(app: Application) : CargaViewModel<CoreExtrasRepository.Almacen>(app) {
    override val mensajeDeFallo = "No se pudo cargar el almacén"

    /** Se lee una vez: la sesión no cambia con la pantalla abierta, y el servidor decide de todos modos. */
    val perfil: AlmacenRules.Perfil = AuthRepository(app.applicationContext).loadSession().let { sesion ->
        AlmacenRules.perfil(PorRol.direccionQueConsulta(sesion), PorRol.operaAlmacen(sesion))
    }

    /** Christian, Getzemani y Adam: ven «Borrar para siempre». El servidor lo vuelve a revisar. */
    val puedeBorrar: Boolean = PorRol.puedeBorrarDefinitivo(AuthRepository(app.applicationContext).loadSession())

    /** «Nuevo artículo» y «Corregir el artículo». */
    val corrigeArticulos: Boolean = PorRol.corrigeArticulos(AuthRepository(app.applicationContext).loadSession())

    /** «Almacenes»: dar de alta y corregir. */
    val administraAlmacenes: Boolean = PorRol.administraAlmacenes(AuthRepository(app.applicationContext).loadSession())

    fun articuloGuardado(aviso: String) {
        falloAlBorrar = false
        _aviso.value = aviso
        refrescar()
    }

    /** El resultado de borrar (o su error), para la cinta de arriba. */
    private val _aviso = MutableStateFlow<String?>(null)
    val aviso: StateFlow<String?> = _aviso
    private var borrando = false

    /** El último aviso es de algo que no se pudo: va con su ícono de error, no con la palomita. */
    var falloAlBorrar = false
        private set

    fun descartarAvisoBorrado() { _aviso.value = null }

    /** `DELETE stock/products/:id`: el artículo, sus existencias y sus movimientos dejan de existir. */
    fun borrarArticulo(nivel: StockLevelDto) {
        val productId = nivel.product?.id ?: return
        if (borrando) return
        borrando = true
        viewModelScope.launch {
            try {
                val r = repo.borrarArticulo(productId)
                falloAlBorrar = false
                _aviso.value = r.mensaje?.trim()?.ifEmpty { null } ?: "Artículo borrado."
                refrescar()
                if (_movimientos.value.hayDatos) cargarMovimientos()
            } catch (e: Throwable) {
                falloAlBorrar = true
                _aviso.value = e.toUserMessage("No se pudo borrar el artículo")
            } finally {
                borrando = false
            }
        }
    }

    /** Lo último que entró y salió de un producto, para su ficha. */
    suspend fun movimientosDe(productId: Long): List<MovimientoStockDto> = repo.movimientosDeAlmacen(productId)

    /** Lanza si el servidor dice que no: la hoja lo enseña y se queda abierta. */
    suspend fun cambiarMinimo(nivel: StockLevelDto, minimo: Double) {
        repo.cambiarMinimo(nivel.id ?: return, minimo)
        falloAlBorrar = false
        _aviso.value = MinimoRules.aviso(AlmacenRules.titulo(nivel), minimo)
        refrescar()
    }

    override suspend fun cargar(): CoreExtrasRepository.Almacen {
        // Un refresco también trae lo último que se movió, si ya se abrió esa pestaña.
        if (_movimientos.value.hayDatos || _movimientos.value.error != null) cargarMovimientos()
        val leido = repo.almacen()
        // Solo la primera vez: abre donde hay algo que ver, y después manda la persona.
        if (!_vistaElegida.value) {
            _vista.value = AlmacenRules.vistaInicial(leido.bajoMinimo.size, leido.niveles.size)
            _vistaElegida.value = true
        }
        return leido
    }

    /** Hasta la primera lectura ninguna pestaña va marcada: marcar «Bajo mínimo» y brincar a «Inventario» parecía un error. */
    private val _vistaElegida = MutableStateFlow(false)
    val vistaElegida: StateFlow<Boolean> = _vistaElegida

    private val _vista = MutableStateFlow(AlmacenRules.Vista.BAJO_MINIMO)
    val vista: StateFlow<AlmacenRules.Vista> = _vista

    private val _consulta = MutableStateFlow("")
    val consulta: StateFlow<String> = _consulta

    private val _movimientos = MutableStateFlow(CargaUiState<List<MovimientoStockDto>>(cargando = false))
    val movimientos: StateFlow<CargaUiState<List<MovimientoStockDto>>> = _movimientos

    fun cambiarVista(nueva: AlmacenRules.Vista) {
        _vistaElegida.value = true
        _vista.value = nueva
        // Cada pestaña busca en lo suyo: una búsqueda vieja escondería filas sin caja a la vista.
        _consulta.value = ""
        // Son 500 renglones: se piden hasta que alguien abre la pestaña.
        if (nueva == AlmacenRules.Vista.MOVIMIENTOS && !_movimientos.value.hayDatos) cargarMovimientos()
    }

    fun buscar(texto: String) { _consulta.value = texto }

    fun cargarMovimientos() {
        _movimientos.update { it.copy(cargando = !it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val lista = repo.movimientosDeAlmacen()
                _movimientos.update { it.copy(cargando = false, datos = lista, error = null, avisoRefresco = null) }
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudieron cargar los movimientos")
                _movimientos.update {
                    if (it.hayDatos) it.copy(cargando = false, avisoRefresco = mensaje)
                    else it.copy(cargando = false, error = mensaje)
                }
            }
        }
    }

    fun descartarAvisoMovimientos() = _movimientos.update { it.copy(avisoRefresco = null) }
}
