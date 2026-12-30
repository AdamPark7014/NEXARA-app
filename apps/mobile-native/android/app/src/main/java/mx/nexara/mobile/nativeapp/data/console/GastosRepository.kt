package mx.nexara.mobile.nativeapp.data.console

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import android.content.Context
import android.util.Base64
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CancelarSolicitudBody
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.data.api.GastosApi
import mx.nexara.mobile.nativeapp.data.api.PagoGastoBody
import mx.nexara.mobile.nativeapp.data.api.ResolverGastoBody
import mx.nexara.mobile.nativeapp.data.api.RevertirViaticoBody
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.gastos.GastoCambios
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody

/**
 * Gastos administrativos de Core: registrarlos con el ticket, autorizarlos y
 * marcarlos pagados.
 *
 * Los importes entran y salen de la pantalla en **centavos enteros** y solo se
 * vuelven decimales aquí, al armar la petición — igual que en Viáticos. Así la
 * cifra que la app enseña es exactamente la que el servidor guarda, sin que un
 * `Double` intermedio se coma un centavo por el camino.
 */
class GastosRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: GastosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(GastosApi::class.java)

    /** Sin cola offline: corregir o cancelar lo propio solo vale si el servidor confirma que nadie lo ha tocado. */
    private val apiSinCola: GastosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(GastosApi::class.java)

    private val textMedia = "text/plain".toMediaType()
    private val jpegMedia = "image/jpeg".toMediaType()

    /** Dirección autoriza y paga; no registra gastos desde aquí. */
    fun esDireccion(): Boolean = PorRol.esDireccion(authRepo.loadSession())

    /** El reporte de gastos en PDF, tal cual sale en la web. */
    suspend fun reporte(desde: String, hasta: String): ByteArray = withContext(Dispatchers.IO) { api.reporte(desde, hasta).use { it.bytes() } }

    /** Quién soy: para separar «lo mío» de lo del resto del departamento. */
    fun miUsuarioId(): Long? = authRepo.loadSession()?.id

    /**
     * ¿Le enseñamos los botones de decidir?
     *
     * Es una pista para no ofrecer lo que casi seguro va a fallar, **no** la
     * autoridad: quien manda es `contabilidad.manage` del lado del servidor, y
     * su 403 se enseña tal cual si alguien llega aquí con un permiso que la
     * sesión guardada no refleja. Al revés también vale: si el rol cambió y la
     * sesión está vieja, el API aceptará la decisión aunque la app la escondiera.
     */
    fun administraGastos(): Boolean {
        val user = authRepo.loadSession() ?: return false
        if (user.isSuperAdmin) return true
        return user.permissions.any {
            it == "contabilidad.manage" || it == "console.admin" || it == "CONSOLE_ADMIN"
        }
    }

    /**
     * El historial de un gasto es de la lista roja: el API solo se lo enseña a administradores de la consola
     * (`esAdministradorConsola`). A los demás no se les ofrece un botón que contesta «no puedes».
     */
    fun veHistorial(): Boolean {
        val user = authRepo.loadSession() ?: return false
        return user.isSuperAdmin || user.permissions.any { it == "console.admin" || it == "CONSOLE_ADMIN" }
    }

    suspend fun lista(): List<GastoDto> = api.lista()

    /**
     * Registra el gasto con la foto del ticket.
     *
     * Devuelve `true` cuando se quedó en la cola sin conexión, para que la
     * pantalla lo diga con esas palabras en vez de fingir que se envió. Un alta
     * sí se puede encolar: es del propio interesado y no mueve dinero por sí
     * sola, igual que pedir un viático.
     */
    suspend fun registrar(
        concepto: String,
        centavos: Long,
        categoria: String,
        esRecurrente: Boolean,
        /** `YYYY-MM-DD`; el servidor la lee a mediodía, no a medianoche. */
        fecha: String,
        ticket: GeoPhoto,
    ): Boolean = api.crear(
        concepto = texto(concepto.trim()),
        monto = texto(importe(centavos)),
        categoria = texto(categoria.trim()),
        esRecurrente = texto(if (esRecurrente) "true" else "false"),
        fecha = texto(fecha),
        ticketEvidencia = parteFoto(ticket),
    ).seEncolo()

    /**
     * Autoriza o rechaza. Devuelve `true` si se quedó en la cola.
     *
     * Ese `true` importa: a diferencia de las decisiones de viático, el
     * interceptor sin conexión **sí** encola esta ruta (`/expenses/` no está en
     * su lista de solo-en-línea), y el servidor todavía puede rechazarla
     * después —porque otro ya la cerró, o porque la póliza falla—. Decir
     * «autorizado» sobre un 202 sería dar por hecho un dinero que nadie
     * autorizó, así que la pantalla enseña que quedó pendiente de mandarse.
     */
    suspend fun resolver(id: Long, aprobar: Boolean, nota: String?): Boolean =
        api.resolver(
            id = id,
            body = ResolverGastoBody(
                action = if (aprobar) "approve" else "reject",
                note = nota?.trim()?.takeIf { it.isNotEmpty() },
            ),
        ).seEncolo()

    /** Marca el pago; el servidor levanta el asiento contable. Mismo aviso de cola. */
    suspend fun marcarPagado(id: Long, pago: PagoGastoBody, comprobante: ComprobanteAdjunto? = null): Boolean {
        if (comprobante == null) return api.marcarPagado(id, pago).seEncolo()
        // Un archivo no puede esperar en la cola sin conexión: se manda ahora o se avisa que no se pudo (y se conserva en pantalla).
        apiSinCola.marcarPagadoConComprobante(
            id = id,
            comprobante = comprobante.parte("comprobante"),
            fechaPago = texto(pago.fechaPago),
            formaPago = texto(pago.formaPago),
            referenciaPago = pago.referenciaPago?.let { texto(it) },
        ).close()
        return false
    }

    /** Retira un gasto que yo registré, mientras siga pendiente (`POST expenses/:id/cancelar`). El motivo es opcional. */
    /** Regresa la decisión de un gasto (`POST expenses/:id/revertir`). Sin cola: la API puede negarlo. */
    suspend fun revertir(id: Long, motivo: String) {
        apiSinCola.revertir(id, RevertirViaticoBody(motivo = motivo.trim())).close()
    }

    suspend fun borrar(id: Long) = apiSinCola.borrar(id).close()

    suspend fun cancelar(id: Long, motivo: String?) {
        apiSinCola.cancelar(id, CancelarSolicitudBody(motivo = motivo?.trim()?.takeIf { it.isNotEmpty() })).close()
    }

    /** Corrige un gasto propio pendiente (`PATCH expenses/:id`): solo viajan los campos que cambiaron; la foto, si se cambió. */
    suspend fun editar(id: Long, cambios: GastoCambios, foto: GeoPhoto?) {
        apiSinCola.editar(
            id = id,
            concepto = cambios.concepto?.let { texto(it) },
            monto = cambios.centavos?.let { texto(importe(it)) },
            categoria = cambios.categoria?.let { texto(it) },
            esRecurrente = cambios.esRecurrente?.let { texto(if (it) "true" else "false") },
            fecha = cambios.fecha?.let { texto(it) },
            ticketEvidencia = foto?.let { parteFoto(it) },
        ).close()
    }

    private fun texto(valor: String): RequestBody = valor.toRequestBody(textMedia)

    /**
     * Centavos → el texto del multipart, con dos decimales y sin comas.
     *
     * El controlador hace `Number(body.monto)`, y una coma de millares lo
     * convertiría en `NaN`, que acaba en «Monto inválido».
     */
    private fun importe(centavos: Long): String = Dinero.formatear(centavos).replace(",", "")

    /** `data:image/jpeg;base64,…` → la parte binaria que espera `FileInterceptor`. */
    private fun parteFoto(foto: GeoPhoto): MultipartBody.Part {
        val bytes = jpegBytes(foto.dataUrl) ?: ByteArray(0)
        return MultipartBody.Part.createFormData(
            "ticketEvidencia",
            "ticket-gasto.jpg",
            bytes.toRequestBody(jpegMedia),
        )
    }

    /** El interceptor offline contesta `{"queued":true}` con un 202 a las mutaciones sin red. */
    private fun ResponseBody.seEncolo(): Boolean = use { body ->
        body.string().contains("\"queued\":true")
    }

    private companion object {
        fun jpegBytes(dataUrl: String): ByteArray? {
            val coma = dataUrl.indexOf(',')
            if (coma < 0) return null
            return runCatching { Base64.decode(dataUrl.substring(coma + 1), Base64.NO_WRAP) }.getOrNull()
        }
    }
}
