package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.FacturaBody
import mx.nexara.mobile.nativeapp.data.api.FacturaCancelarBody
import mx.nexara.mobile.nativeapp.data.api.FacturaClienteDto
import mx.nexara.mobile.nativeapp.data.api.FacturaEnviarBody
import mx.nexara.mobile.nativeapp.data.api.FacturaEximirBody
import mx.nexara.mobile.nativeapp.data.api.FacturaNotaBody
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoBody
import mx.nexara.mobile.nativeapp.data.api.FacturasApi
import mx.nexara.mobile.nativeapp.data.api.parseServerErrorBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import okhttp3.OkHttpClient
import retrofit2.HttpException

/**
 * Facturación. Nada va a la cola de «sin conexión»: timbrar, cancelar o cobrar encolado podría repetirse o llegar tarde ante el
 * SAT, así que sin señal se dice y no se hace.
 */
class FacturasRepository internal constructor(private val api: FacturasApi) {
    constructor(context: Context) : this(construir(context))

    private companion object {
        /** Timbrar espera al proveedor y al SAT: el servidor corta a los 45 s por llamada. */
        const val ESPERA_SEGUNDOS = 100L
        const val POR_PAGINA = 100
        const val MAX_PAGINAS = 20

        fun construir(context: Context): FacturasApi {
            val auth = AuthRepository(context)
            val base = ApiClient.authed(
                tokenProvider = { auth.token() },
                companyIdProvider = { auth.companyId() },
                withOffline = false,
            )
            val cliente = (base.callFactory() as OkHttpClient).newBuilder()
                .readTimeout(ESPERA_SEGUNDOS, TimeUnit.SECONDS)
                .writeTimeout(ESPERA_SEGUNDOS, TimeUnit.SECONDS)
                .build()
            return base.newBuilder().client(cliente).build().create(FacturasApi::class.java)
        }
    }

    private suspend fun <T> io(bloque: suspend () -> T): T = withContext(Dispatchers.IO) { bloque() }

    suspend fun lista(pagina: Int = 1) = io { api.lista(pagina) }

    suspend fun resumen() = io { api.resumen() }

    suspend fun detalle(id: Long) = io { api.detalle(id) }

    suspend fun guardar(id: Long?, cuerpo: FacturaBody) = io { if (id == null) api.crear(cuerpo) else api.editar(id, cuerpo) }

    suspend fun eliminar(id: Long) = io { api.eliminar(id).close() }

    suspend fun timbrar(id: Long) = io { api.timbrar(id).close() }

    suspend fun pagar(id: Long, cuerpo: FacturaPagoBody) = io { api.pagar(id, cuerpo) }

    suspend fun timbrarComplemento(pagoId: Long) = io { api.timbrarComplemento(pagoId).close() }

    suspend fun cancelar(id: Long, cuerpo: FacturaCancelarBody) = io { api.cancelar(id, cuerpo) }

    suspend fun cancelarComplemento(pagoId: Long, cuerpo: FacturaCancelarBody) = io { api.cancelarComplemento(pagoId, cuerpo).close() }

    suspend fun revisarCancelacion(id: Long) = io { api.revisarCancelacion(id) }

    suspend fun notaDeCredito(id: Long, cuerpo: FacturaNotaBody) = io { api.notaDeCredito(id, cuerpo) }

    suspend fun enviar(id: Long, pagoId: Long?, cuerpo: FacturaEnviarBody) =
        io { if (pagoId == null) api.enviar(id, cuerpo) else api.enviarComplemento(pagoId, cuerpo) }

    suspend fun estatusSat(id: Long) = io { api.estatusSat(id) }

    suspend fun cotejar(id: Long) = io { api.cotejar(id).close() }

    suspend fun eximirCotejo(id: Long) = io { api.eximirCotejo(id, FacturaEximirBody("Eximido desde la app")).close() }

    suspend fun documento(id: Long, pagoId: Long?, tipo: String): ByteArray =
        io { (if (pagoId == null) api.documento(id, tipo) else api.documentoDeComplemento(pagoId, tipo)).use { it.bytes() } }

    suspend fun conexion(forzar: Boolean = false) = io { api.conexion(if (forzar) 1 else null) }

    suspend fun crearSeries() = io { api.crearSeries() }

    suspend fun emisor() = io { api.emisor() }

    suspend fun validarRfc(rfc: String) = io { api.validarRfc(rfc) }

    /** Todos los clientes: uno que faltara no se podría elegir. */
    suspend fun clientes(): List<FacturaClienteDto> = io {
        val todos = mutableListOf<FacturaClienteDto>()
        for (pagina in 1..MAX_PAGINAS) {
            val r = api.clientes(pagina, POR_PAGINA)
            val lote = r.data.orEmpty()
            todos += lote
            if (lote.size < POR_PAGINA || todos.size >= (r.meta?.total ?: Int.MAX_VALUE)) break
        }
        todos
    }

    suspend fun proveedores() = io { api.proveedores() }

    /** Quien factura no siempre ve bancos: sin permiso no hay cuentas que ofrecer y el campo no sale. */
    suspend fun cuentas() = io { runCatching { api.cuentas() }.getOrDefault(emptyList()) }
}

/**
 * El mensaje que se enseña. En los 5xx la app dice «Error del servidor», pero aquí el servidor explica qué pasó con el timbrado o
 * con el correo («Facturama no contesta…»), y eso es justo lo que quien factura necesita leer.
 */
fun Throwable.mensajeDeFactura(porOmision: String): String {
    val http = this as? HttpException
    if (http != null && http.code() in 500..599) {
        val cuerpo = runCatching { http.response()?.errorBody()?.string() }.getOrNull().orEmpty()
        mensajeDeCaida(cuerpo)?.let { return it }
    }
    return toUserMessage(porOmision)
}

/** «Internal server error» y las páginas de un proxy no le dicen nada a nadie. */
internal fun mensajeDeCaida(cuerpo: String): String? =
    parseServerErrorBody(cuerpo)?.takeUnless { it.isBlank() || it.contains("internal server error", ignoreCase = true) || it == "Bad Gateway" || it == "Service Unavailable" }
