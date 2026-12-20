package mx.nexara.mobile.nativeapp.ui.console.perfil

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AvisosParcheBody
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import mx.nexara.mobile.nativeapp.data.profile.MiPerfilRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPremiumRules.CampoContrasena

/** Un bloque de red del perfil: cada uno carga, falla y se reintenta por su cuenta (uno caído no tumba a los demás). */
sealed interface CargaPerfil<out T> {
    data object Cargando : CargaPerfil<Nothing>
    data class Listo<T>(val datos: T) : CargaPerfil<T>
    data class Error(val mensaje: String) : CargaPerfil<Nothing>

    /** Esta cuenta no lo tiene (sin empresa activa, portal de clientes…): el bloque no se muestra. */
    data object NoAplica : CargaPerfil<Nothing>
}

sealed interface FotoPerfilEstado {
    data object Quieta : FotoPerfilEstado
    data object Subiendo : FotoPerfilEstado
    data class Error(val mensaje: String) : FotoPerfilEstado
}

data class ContrasenaUi(
    val enviando: Boolean = false,
    val errores: Map<CampoContrasena, String> = emptyMap(),
    /** Epoch ms hasta cuando la cuenta sigue bloqueada (429): mientras no pase, no se deja reintentar. */
    val bloqueadaHastaMs: Long? = null,
    val exito: PerfilPremiumRules.ResultadoContrasena? = null,
)

data class PerfilPremiumUi(
    /** `false` en el portal de clientes y de sucursal: esos tokens no abren los endpoints de «me» (401). Sin bloques nuevos. */
    val aplica: Boolean = true,
    val hoy: LocalDate = LocalDate.of(2026, 1, 1),
    val mes: String = "2026-01",
    val numeros: CargaPerfil<MiResumenMesDto> = CargaPerfil.Cargando,
    val avisos: CargaPerfil<AvisosPerfilDto> = CargaPerfil.Cargando,
    /** Claves en vuelo (`noMolestar` incluida): una fila no se toca dos veces mientras espera al servidor. */
    val avisosEnVuelo: Set<String> = emptySet(),
    val avisosError: String? = null,
    val dispositivos: CargaPerfil<List<DispositivoDto>> = CargaPerfil.Cargando,
    val cerrando: Set<Long> = emptySet(),
    /** Sesiones ya cerradas a las que no se les pudieron quitar los avisos: se ofrece reintentar. */
    val avisosPendientes: Set<Long> = emptySet(),
    val cierreMensaje: PerfilPremiumRules.MensajeCierre? = null,
    val foto: FotoPerfilEstado = FotoPerfilEstado.Quieta,
    val contrasena: ContrasenaUi = ContrasenaUi(),
)

/**
 * El Perfil premium: foto, «Mis números del mes», Avisos, Dispositivos con sesión y Cambiar contraseña.
 * Todo va por `MiPerfilRepository` (sin cola sin conexión). Lo de «Mis datos», jornada y firma sigue en `MyProfileViewModel`.
 *
 * Contraseñas: viven solo en la pantalla y en la llamada; no se guardan, no se encolan, no se escriben en ningún registro.
 */
class PerfilPremiumViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = MiPerfilRepository(app.applicationContext)
    private val _estado = MutableStateFlow(PerfilPremiumUi())
    val estado: StateFlow<PerfilPremiumUi> = _estado.asStateFlow()

    private var trabajoNumeros: Job? = null

    init {
        val hoy = NxReloj.hoyEn(NxFormat.ZONA_MEXICO)
        val usuario = AuthRepository(app.applicationContext).loadSession()
        val aplica = usuario != null && !usuario.isClient && !usuario.isBranchUser
        _estado.value = PerfilPremiumUi(
            aplica = aplica,
            hoy = hoy,
            mes = PerfilPremiumRules.mesDe(hoy),
            numeros = if (aplica) CargaPerfil.Cargando else CargaPerfil.NoAplica,
            avisos = if (aplica) CargaPerfil.Cargando else CargaPerfil.NoAplica,
            dispositivos = if (aplica) CargaPerfil.Cargando else CargaPerfil.NoAplica,
        )
        if (aplica) {
            cargarNumeros()
            cargarAvisos()
            cargarDispositivos()
        }
    }

    // ── Mis números ─────────────────────────────────────────────────────────

    fun cargarNumeros(mes: String = _estado.value.mes) {
        trabajoNumeros?.cancel()
        _estado.update { it.copy(mes = mes, numeros = CargaPerfil.Cargando) }
        trabajoNumeros = viewModelScope.launch {
            val resultado: CargaPerfil<MiResumenMesDto> = try {
                val r = withContext(Dispatchers.IO) { repo.resumenMes(mes) }
                if (PerfilPremiumRules.seMide(r)) CargaPerfil.Listo(r) else CargaPerfil.NoAplica
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                // «Sin empresa activa» (403): esta cuenta no tiene números que mostrar; no es un error que reintentar.
                if (PerfilPremiumRules.esSinPermiso(e)) CargaPerfil.NoAplica
                else CargaPerfil.Error(PerfilPremiumRules.errorDeLectura(e, "tus números del mes"))
            }
            _estado.update { if (it.mes == mes) it.copy(numeros = resultado) else it }
        }
    }

    fun mesAnterior() {
        PerfilPremiumRules.mesAnterior(_estado.value.mes)?.let { cargarNumeros(it) }
    }

    fun mesSiguiente() {
        val s = _estado.value
        PerfilPremiumRules.mesSiguiente(s.mes, s.hoy)?.let { cargarNumeros(it) }
    }

    // ── Avisos y No molestar ────────────────────────────────────────────────

    fun cargarAvisos() {
        _estado.update { it.copy(avisos = CargaPerfil.Cargando, avisosError = null) }
        viewModelScope.launch {
            val r: CargaPerfil<AvisosPerfilDto> = try {
                CargaPerfil.Listo(withContext(Dispatchers.IO) { repo.avisos() })
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                CargaPerfil.Error(PerfilPremiumRules.errorDeLectura(e, "tus avisos"))
            }
            _estado.update { it.copy(avisos = r) }
        }
    }

    fun cambiarAviso(clave: String, activo: Boolean) =
        enviarParche(clave, PerfilPremiumRules.parcheCategoria(clave, activo))

    /** Cualquier campo del horario de silencio; solo viaja lo que cambió. */
    fun cambiarNoMolestar(activo: Boolean? = null, desde: String? = null, hasta: String? = null) {
        val actual = (_estado.value.avisos as? CargaPerfil.Listo)?.datos?.noMolestar
        val d = desde ?: actual?.desde
        val h = hasta ?: actual?.hasta
        if (desde != null || hasta != null) {
            PerfilPremiumRules.errorHorario(d, h)?.let { msg ->
                _estado.update { it.copy(avisosError = msg) }
                return
            }
        }
        enviarParche(CLAVE_NO_MOLESTAR, PerfilPremiumRules.parcheNoMolestar(activo, desde, hasta))
    }

    private fun enviarParche(clave: String, parche: AvisosParcheBody) {
        val antes = (_estado.value.avisos as? CargaPerfil.Listo)?.datos ?: return
        if (clave in _estado.value.avisosEnVuelo) return
        // Se ve al instante; si el servidor no lo acepta se vuelve a lo de antes y se dice por qué.
        _estado.update {
            it.copy(
                avisos = CargaPerfil.Listo(PerfilPremiumRules.aplicarParche(antes, parche)),
                avisosEnVuelo = it.avisosEnVuelo + clave,
                avisosError = null,
            )
        }
        viewModelScope.launch {
            try {
                val guardado = withContext(Dispatchers.IO) { repo.cambiarAvisos(parche) }
                _estado.update { it.copy(avisos = CargaPerfil.Listo(guardado), avisosEnVuelo = it.avisosEnVuelo - clave) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                val deshacer = PerfilPremiumRules.inversoDe(antes, parche)
                _estado.update {
                    val ahora = (it.avisos as? CargaPerfil.Listo)?.datos ?: antes
                    it.copy(
                        avisos = CargaPerfil.Listo(PerfilPremiumRules.aplicarParche(ahora, deshacer)),
                        avisosEnVuelo = it.avisosEnVuelo - clave,
                        avisosError = PerfilPremiumRules.errorDeGuardado(e, "guardar el cambio"),
                    )
                }
            }
        }
    }

    fun descartarErrorAvisos() = _estado.update { it.copy(avisosError = null) }

    // ── Dispositivos con sesión ─────────────────────────────────────────────

    fun cargarDispositivos() {
        _estado.update { it.copy(dispositivos = CargaPerfil.Cargando) }
        viewModelScope.launch {
            val r: CargaPerfil<List<DispositivoDto>> = try {
                CargaPerfil.Listo(withContext(Dispatchers.IO) { repo.dispositivos() })
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                CargaPerfil.Error(PerfilPremiumRules.errorDeLectura(e, "tus sesiones"))
            }
            _estado.update { it.copy(dispositivos = r) }
        }
    }

    /** Cierra una sesión ajena. La actual no tiene botón; un doble toque no manda dos veces (y el API contesta `yaCerrada`). */
    fun cerrarDispositivo(id: Long) {
        val lista = (_estado.value.dispositivos as? CargaPerfil.Listo)?.datos ?: return
        val equipo = lista.firstOrNull { it.id == id } ?: return
        if (equipo.actual == true || id in _estado.value.cerrando) return
        _estado.update { it.copy(cerrando = it.cerrando + id, cierreMensaje = null) }
        viewModelScope.launch {
            try {
                val c = withContext(Dispatchers.IO) { repo.cerrarDispositivo(id) }
                val mensaje = PerfilPremiumRules.mensajeCierre(equipo.nombre, c)
                // Con `avisosQuitados: null` la sesión ya cerró pero sus avisos siguen: la fila se queda para reintentar.
                val sinQuitarAvisos = c.avisosQuitados == null
                _estado.update { s ->
                    val actual = (s.dispositivos as? CargaPerfil.Listo)?.datos.orEmpty()
                    s.copy(
                        cerrando = s.cerrando - id,
                        dispositivos = CargaPerfil.Listo(if (sinQuitarAvisos) actual else actual.filterNot { it.id == id }),
                        avisosPendientes = if (sinQuitarAvisos) s.avisosPendientes + id else s.avisosPendientes - id,
                        cierreMensaje = mensaje,
                    )
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                _estado.update {
                    it.copy(
                        cerrando = it.cerrando - id,
                        cierreMensaje = PerfilPremiumRules.MensajeCierre(PerfilPremiumRules.errorDeGuardado(e, "cerrar esa sesión"), advertencia = true),
                    )
                }
            }
        }
    }

    fun descartarCierreMensaje() = _estado.update { it.copy(cierreMensaje = null) }

    // ── Foto ────────────────────────────────────────────────────────────────

    /** Prepara (gira, baja a 1600 px, JPEG) y sube. La sesión guarda la URL nueva: el encabezado y el chat la recogen solos. */
    fun subirFoto(uri: Uri) {
        if (_estado.value.foto is FotoPerfilEstado.Subiendo) return
        _estado.update { it.copy(foto = FotoPerfilEstado.Subiendo) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    val jpeg = PerfilFoto.prepararJpeg(getApplication(), uri)
                    repo.cambiarFoto(jpeg)
                }
                _estado.update { it.copy(foto = FotoPerfilEstado.Quieta) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: PerfilFoto.FotoIlegible) {
                _estado.update { it.copy(foto = FotoPerfilEstado.Error(e.message ?: "No se pudo usar esa foto.")) }
            } catch (e: Exception) {
                _estado.update { it.copy(foto = FotoPerfilEstado.Error(PerfilPremiumRules.errorDeFoto(e))) }
            }
        }
    }

    fun fotoDenegada() = _estado.update {
        it.copy(foto = FotoPerfilEstado.Error("Sin permiso de cámara no podemos tomar la foto. Actívalo en los ajustes del teléfono o elige una de tu galería."))
    }

    fun descartarErrorFoto() = _estado.update { it.copy(foto = FotoPerfilEstado.Quieta) }

    // ── Cambiar contraseña ──────────────────────────────────────────────────

    /**
     * Un 400 de contraseña incorrecta es un error de CAMPO: la sesión sigue abierta (este endpoint no usa el 401 para eso y
     * la app solo cierra sesión con un 401). 429: se bloquea el botón por el tiempo que diga el servidor.
     */
    fun cambiarContrasena(actual: String, nueva: String, confirmar: String) {
        val c = _estado.value.contrasena
        if (c.enviando) return
        val ahoraMs = NxReloj.ahoraMs()
        if (c.bloqueadaHastaMs != null && ahoraMs < c.bloqueadaHastaMs) return
        val locales = PerfilPremiumRules.validarContrasena(actual, nueva, confirmar)
        if (locales.isNotEmpty()) {
            _estado.update { it.copy(contrasena = ContrasenaUi(errores = locales)) }
            return
        }
        _estado.update { it.copy(contrasena = ContrasenaUi(enviando = true)) }
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { repo.cambiarContrasena(actual, nueva) }
                _estado.update { it.copy(contrasena = ContrasenaUi(exito = PerfilPremiumRules.resultadoContrasena(r))) }
                // Cambiar la contraseña cierra las demás sesiones: la lista de equipos ya no es la que se vio.
                cargarDispositivos()
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                val error = PerfilPremiumRules.errorDeContrasena(e)
                _estado.update {
                    it.copy(
                        contrasena = ContrasenaUi(
                            errores = mapOf(error.campo to error.mensaje),
                            bloqueadaHastaMs = error.bloqueoMinutos?.let { m -> NxReloj.ahoraMs() + m * 60_000L },
                        ),
                    )
                }
            }
        }
    }

    fun limpiarContrasena() = _estado.update { it.copy(contrasena = ContrasenaUi()) }

    private companion object {
        const val CLAVE_NO_MOLESTAR = "noMolestar"
    }
}
