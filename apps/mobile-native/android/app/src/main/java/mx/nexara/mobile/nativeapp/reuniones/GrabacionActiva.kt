package mx.nexara.mobile.nativeapp.reuniones

import android.content.Context
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Lo que la pantalla sabe de la grabación que corre en el servicio `GrabacionServicio`. Una sola por proceso:
 * el micrófono es uno. La pantalla solo LEE este estado y manda órdenes al servicio con `GrabacionServicio.*`.
 */
object GrabacionActiva {
    enum class Fase {
        /** No hay grabación en este momento. */
        INACTIVA,
        GRABANDO,
        PAUSADA,

        /** Ya no graba: sube lo que falta (con señal tarda segundos; sin señal se queda esperando). */
        SUBIENDO,

        /** Todo subido: el servidor está concluyendo la grabación. */
        CONCLUYENDO,

        /** El servidor ya recibió «concluir»: la minuta se escribe allá. */
        CONCLUIDA,

        /** No se pudo seguir; ver [Estado.error]. Las partes grabadas siguen en el teléfono. */
        ERROR,
    }

    data class Estado(
        val reunionId: Long? = null,
        val titulo: String = "",
        val fase: Fase = Fase.INACTIVA,
        /** Lo que lleva la junta, contando lo que el servidor ya tenía de antes. */
        val transcurridoMs: Long = 0L,
        /** 0…1, para el medidor. */
        val nivel: Float = 0f,
        /** Cinco segundos o más sin oír nada: el micrófono está tapado, en silencio o lo tiene otra app. */
        val sinSonido: Boolean = false,
        /** Partes que siguen en el teléfono sin subir. */
        val pendientes: Int = 0,
        val subidas: Int = 0,
        /** Partes que el servidor rechazó (se guardan en el teléfono, no se tiran). */
        val rechazadas: Int = 0,
        /** El último intento de subir falló por falta de señal: se reintenta solo. */
        val sinSenal: Boolean = false,
        /** Faltan 10 min o menos para el tope de 3 horas. */
        val cercaDelTope: Boolean = false,
        val error: String? = null,
    ) {
        val activa: Boolean get() = fase == Fase.GRABANDO || fase == Fase.PAUSADA || fase == Fase.SUBIENDO || fase == Fase.CONCLUYENDO
    }

    private val _estado = MutableStateFlow(Estado())
    val estado: StateFlow<Estado> = _estado.asStateFlow()

    fun actualizar(cambio: (Estado) -> Estado) = _estado.update(cambio)

    fun reiniciar(nuevo: Estado = Estado()) {
        _estado.value = nuevo
    }

    /** La carpeta donde esperan las partes de una reunión (en el almacenamiento privado de la app). */
    fun carpetaDe(contexto: Context, reunionId: Long): File =
        File(File(contexto.applicationContext.filesDir, "grabaciones-reuniones"), reunionId.toString())

    /** Partes que quedaron en el teléfono sin subir, en el orden de subida. */
    fun partesPendientes(contexto: Context, reunionId: Long): List<ColaPartes.Parte> =
        ColaPartes.ordenar(carpetaDe(contexto, reunionId).list()?.toList().orEmpty())
}
