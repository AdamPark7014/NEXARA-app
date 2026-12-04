package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DeshacerEntradaDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteApi
import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteHistorialDto
import mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest
import retrofit2.HttpException
import retrofit2.Response

/** Cómo terminó el envío de una nota: ya en el servidor (con su entrada) o guardada en la cola del teléfono. */
data class NotaEnviada(
    /**
     * `true` = sin señal, o con la señal cortada a media petición: la cola sin conexión la guardó
     * (con su clave) y la manda al volver la conexión o con «Enviar ahora».
     */
    val encolada: Boolean,
    /** La entrada creada; `null` si quedó en la cola (todavía no existe) o si la API no la devolvió. */
    val entrada: ExpedienteEntradaDto?,
)

/**
 * Historial de un registro (`expediente/:tipo/:id`).
 *
 * Las **lecturas** van sin la capa offline, a propósito: la caché de GET serviría un historial
 * viejo sin avisar. Sin señal se dice «sin conexión» y se conserva en pantalla lo que ya se había
 * leído.
 *
 * Las **notas** sí van por la capa offline (la misma cola de mutaciones que usa el resto de la
 * app, no una segunda): sin señal, o con la señal cortada a media petición, la nota queda guardada
 * en el teléfono con su `Idempotency-Key` y se envía al volver la conexión o con «Enviar ahora». La
 * respuesta de la cola (202, `{"queued":true}`) no es una entrada, por eso [agregarNota] la
 * distingue en [NotaEnviada] y la pantalla no da por hecho algo que todavía no está en el servidor.
 *
 * Guardar un envío cortado no duplica: la clave es la misma en el primer envío, en cada repetición
 * y en cada reenvío de la cola, y con ella el servidor contesta la nota que ya guardó en vez de
 * guardar otra.
 */
class ExpedienteRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)

    private fun cliente(conCola: Boolean): ExpedienteApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = conCola,
    ).create(ExpedienteApi::class.java)

    private val api: ExpedienteApi = cliente(conCola = false)

    /** Solo para agregar notas; no se arma hasta que se manda una. */
    private val apiNotas: ExpedienteApi by lazy { cliente(conCola = true) }

    suspend fun historial(tipo: String, registroId: Long, limite: Int = LIMITE): ExpedienteHistorialDto =
        withContext(Dispatchers.IO) { api.historial(tipo, registroId, limite) }

    /**
     * @param clave la `Idempotency-Key` de este envío. La misma nota repetida lleva la misma clave,
     *   y si la cola la guarda y la reenvía, también (ver [ExpedienteApi.agregarNota]).
     */
    suspend fun agregarNota(tipo: String, registroId: Long, nota: String, clave: String): NotaEnviada =
        withContext(Dispatchers.IO) {
            interpretar(apiNotas.agregarNota(tipo, registroId, clave, NotaExpedienteRequest(nota)))
        }

    /** Deshace una entrada del Historial. Sin cola: un error sube como [HttpException] o [java.io.IOException]. */
    suspend fun deshacer(tipo: String, registroId: Long, entradaId: Long): DeshacerEntradaDto =
        withContext(Dispatchers.IO) { api.deshacer(tipo, registroId, entradaId) }

    companion object {
        /** Cuántas entradas se piden: las 100 más recientes. */
        const val LIMITE = 100

        /** La cabecera con la que la cola sin conexión marca lo que guardó en vez de enviar. */
        private const val CABECERA_OFFLINE = "X-Nexara-Offline"

        /**
         * De la respuesta de la red a [NotaEnviada]. Un error de la API sube como [HttpException]
         * (para que `HistorialFallos` lo clasifique); un 202 de la cola es una nota guardada.
         */
        fun interpretar(respuesta: Response<ExpedienteEntradaDto>): NotaEnviada {
            if (!respuesta.isSuccessful) throw HttpException(respuesta)
            if (respuesta.headers()[CABECERA_OFFLINE].equals("queued", ignoreCase = true)) {
                return NotaEnviada(encolada = true, entrada = null)
            }
            return NotaEnviada(encolada = false, entrada = respuesta.body())
        }
    }
}
