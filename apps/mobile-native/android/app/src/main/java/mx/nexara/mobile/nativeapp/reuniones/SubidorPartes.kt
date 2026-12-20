package mx.nexara.mobile.nativeapp.reuniones

import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withTimeoutOrNull
import retrofit2.HttpException

/**
 * Sube las partes del disco al servidor, en orden y sin perder ninguna:
 *  - con señal, una tras otra; al subirse, el archivo se borra;
 *  - sin señal (o un 5xx, 408, 429, 401) espera 3 s, 6 s… hasta 30 s y vuelve a intentar; si la red regresa
 *    ([despertarPorRed]) lo intenta de inmediato;
 *  - lo que el servidor rechaza de plano (otro 4xx: «ya concluyó», «no es audio») no se reintenta, pero tampoco se
 *    tira: el archivo se renombra `.rechazada` y se queda en el teléfono.
 *
 * La política vive en [ColaPartes]; aquí solo está el ciclo. [subir] recibe la parte y su archivo y lanza
 * `HttpException`/`IOException` si falla (así se prueba sin red).
 */
class SubidorPartes(
    private val carpeta: File,
    private val subir: suspend (ColaPartes.Parte, File) -> Unit,
    private val alCambiar: (Cambio) -> Unit = {},
) {
    data class Cambio(val pendientes: Int, val subidas: Int, val rechazadas: Int, val sinSenal: Boolean, val ultimoError: String?)

    private val red = Channel<Unit>(Channel.CONFLATED)
    private val nuevas = Channel<Unit>(Channel.CONFLATED)
    private var subidas = 0
    private var rechazadas = 0
    private var sinSenal = false
    private var ultimoError: String? = null

    /** La red volvió: si estaba esperando entre reintentos, sigue ya. */
    fun despertarPorRed() {
        red.trySend(Unit)
    }

    /** Se cerró una parte nueva: si estaba esperando, la sube. */
    fun avisarParte() {
        nuevas.trySend(Unit)
    }

    /** Sube lo que haya y se queda esperando las partes que sigan llegando, hasta que se cancele. */
    suspend fun correr() {
        while (currentCoroutineContext().isActive) {
            subirTodo()
            nuevas.receive()
        }
    }

    fun pendientes(): Int = ColaPartes.ordenar(carpeta.list()?.toList().orEmpty()).size

    private fun avisar() = alCambiar(Cambio(pendientes(), subidas, rechazadas, sinSenal, ultimoError))

    /**
     * Sube todo lo que haya en la carpeta y regresa cuando no queda nada (o se cancela la corrutina). Las partes
     * nuevas que lleguen mientras corre también se suben antes de regresar.
     */
    suspend fun subirTodo() {
        var fallos = 0
        avisar()
        while (currentCoroutineContext().isActive) {
            val parte = ColaPartes.ordenar(carpeta.list()?.toList().orEmpty()).firstOrNull() ?: break
            val archivo = File(carpeta, parte.nombreArchivo)
            if (!archivo.exists()) {
                delay(100)
                continue
            }
            try {
                subir(parte, archivo)
                archivo.delete()
                subidas++
                fallos = 0
                sinSenal = false
                ultimoError = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val status = (e as? HttpException)?.code()
                when (ColaPartes.veredicto(status)) {
                    ColaPartes.Veredicto.DESCARTAR -> {
                        archivo.renameTo(File(carpeta, parte.nombreArchivo + ".rechazada"))
                        rechazadas++
                        fallos = 0
                        sinSenal = false
                        ultimoError = "El servidor no aceptó la parte ${parte.numero}" + (status?.let { " ($it)" } ?: "")
                    }
                    ColaPartes.Veredicto.REINTENTAR -> {
                        fallos++
                        sinSenal = status == null
                        ultimoError = if (status == null) null else "El servidor no contestó bien ($status). Se reintenta."
                        avisar()
                        withTimeoutOrNull(ColaPartes.esperaTrasFallo(fallos)) { red.receive() }
                    }
                }
            }
            avisar()
        }
        avisar()
    }

    /** Para que quien espera «ya no queda nada» no tenga que adivinar: se le avisa en cada cambio de [alCambiar]. */
    suspend fun esperarVacia(cada: Long = 500L) {
        while (currentCoroutineContext().isActive && pendientes() > 0) delay(cada)
    }
}
