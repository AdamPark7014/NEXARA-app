package mx.nexara.mobile.nativeapp.ui.console.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CorreccionBitacoraDto
import mx.nexara.mobile.nativeapp.data.api.CorreccionPermisosDto
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.console.screens.CorreccionAsistenciaRules.Tipo

/** Lo que se manda al guardar una corrección; [instante] solo cuando se pide hora; [attendanceId] al tocar una checada que ya existe. */
data class CorreccionSolicitud(
    val tipo: Tipo,
    val userId: Long,
    val attendanceId: Long?,
    val instante: Instant?,
    val motivo: String,
    /** Al quitar una entrada: también se quita la salida de esa jornada (ya confirmado). */
    val conSalida: Boolean = false,
)

/**
 * Correcciones de asistencia de Equipo (Adam, 20-12-2026): qué puede hacer quien mira (`attendance/correccion/permisos`),
 * «Cambios de este día» de cada persona y el guardado de cada corrección. Las reglas de cuándo se ofrece cada una viven
 * en [CorreccionAsistenciaRules]; la regla de negocio, en la API.
 */
class CorreccionAsistenciaViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ConsoleRepository(app.applicationContext)
    private val sesion = AuthRepository(app.applicationContext).loadSession()

    /** Quien mira, para no ofrecerle corregirse a sí mismo. */
    val yoId: Long? = sesion?.id

    /** Dirección sí corrige su propia checada; el resto de los jefes y RH, no. */
    val sobreMi: Boolean = CorreccionAsistenciaRules.corrigeLoPropio(sesion?.email, sesion?.isSuperAdmin == true)

    private val _permisos = MutableStateFlow<CorreccionPermisosDto?>(null)

    /** `null` mientras carga o si no se pudo leer: entonces no se ofrece ninguna corrección. */
    val permisos: StateFlow<CorreccionPermisosDto?> = _permisos

    private var cargandoPermisos = false

    /** Sube con cada corrección guardada: la bitácora abierta se vuelve a leer. */
    private val _version = MutableStateFlow(0)
    val version: StateFlow<Int> = _version

    sealed interface Bitacora {
        data object Cargando : Bitacora
        data class Lista(val eventos: List<CorreccionBitacoraDto>) : Bitacora
        data class Fallo(val mensaje: String) : Bitacora
    }

    private val _bitacoras = MutableStateFlow<Map<String, Bitacora>>(emptyMap())

    /** Por `userId|fecha` (ver [clave]). */
    val bitacoras: StateFlow<Map<String, Bitacora>> = _bitacoras

    /** Una sola vez por sesión: lo que puede cada rol no cambia a media pantalla. Se reintenta mientras no haya respuesta. */
    fun cargarPermisos() {
        if (_permisos.value != null || cargandoPermisos) return
        cargandoPermisos = true
        viewModelScope.launch {
            try {
                _permisos.value = withContext(Dispatchers.IO) { repo.correccionPermisos() }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Sin permisos no se ofrece nada; el siguiente refresco de la lista lo intenta otra vez.
            } finally {
                cargandoPermisos = false
            }
        }
    }

    /**
     * «Cambios de este día» de [userId]. Si ya había una lista se deja mientras llega la nueva (no parpadea); un fallo
     * no la borra. Un 403 (no es su equipo) se lee como «sin cambios».
     */
    fun cargarBitacora(userId: Long, fecha: String) {
        val k = clave(userId, fecha)
        _bitacoras.update { if (it[k] is Bitacora.Lista) it else it + (k to Bitacora.Cargando) }
        viewModelScope.launch {
            val nuevo: Bitacora = try {
                Bitacora.Lista(CorreccionAsistenciaRules.bitacoraVisible(withContext(Dispatchers.IO) { repo.correccionBitacora(userId, fecha) }))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (e.isForbidden()) Bitacora.Lista(emptyList()) else Bitacora.Fallo("No se pudieron cargar los cambios de este día")
            }
            _bitacoras.update { actual ->
                // Un fallo no pisa una lista que ya se tenía.
                if (nuevo is Bitacora.Fallo && actual[k] is Bitacora.Lista) actual else actual + (k to nuevo)
            }
        }
    }

    /**
     * Guarda la corrección y avisa a las bitácoras abiertas. Lanza el error del servidor (con su `message` en español,
     * ver `toUserMessage`) para que la hoja lo muestre tal cual; no toca la red desde el hilo principal.
     */
    suspend fun guardar(s: CorreccionSolicitud) {
        val motivo = CorreccionAsistenciaRules.motivoLimpio(s.motivo)
        withContext(Dispatchers.IO) {
            when (s.tipo) {
                Tipo.PONER_ENTRADA, Tipo.PONER_SALIDA -> repo.registrarChecadaAsistida(
                    userId = s.userId,
                    type = CorreccionAsistenciaRules.tipoDeChecada(s.tipo),
                    timestampIso = requireNotNull(s.instante) { "Falta la hora" }.toString(),
                    motivo = motivo,
                )
                Tipo.CAMBIAR_ENTRADA, Tipo.CAMBIAR_SALIDA -> repo.corregirChecada(
                    attendanceId = requireNotNull(s.attendanceId) { "Falta la checada" },
                    timestampIso = requireNotNull(s.instante) { "Falta la hora" }.toString(),
                    motivo = motivo,
                )
                Tipo.DESHACER_SALIDA -> repo.deshacerSalidaDe(requireNotNull(s.attendanceId) { "Falta la salida" }, motivo)
                Tipo.QUITAR_ENTRADA -> repo.quitarEntrada(
                    attendanceId = requireNotNull(s.attendanceId) { "Falta la entrada" },
                    motivo = motivo,
                    conSalida = s.conSalida,
                )
            }
        }
        _version.update { it + 1 }
    }

    companion object {
        fun clave(userId: Long, fecha: String) = "$userId|$fecha"
    }
}
