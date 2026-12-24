package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AlmacenDto
import mx.nexara.mobile.nativeapp.data.api.AlmacenExtrasApi
import mx.nexara.mobile.nativeapp.data.api.AlmacenRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.EmpaqueCodigoDto
import mx.nexara.mobile.nativeapp.data.api.LoteDto
import mx.nexara.mobile.nativeapp.data.api.LoteRequest
import mx.nexara.mobile.nativeapp.data.api.MovimientoCreadoDto
import mx.nexara.mobile.nativeapp.data.api.MovimientoEnPresentacionRequest
import mx.nexara.mobile.nativeapp.data.api.PresentacionRequest

/** Lotes, presentaciones y almacenes. Sin cola: encolado, saldría repetido o rechazado sin que nadie lo vea. */
class AlmacenExtrasRepository(context: Context) {
    private val sesion = AuthRepository(context.applicationContext)
    private val api: AlmacenExtrasApi = ApiClient.authed(
        tokenProvider = { sesion.token() },
        companyIdProvider = { sesion.companyId() },
        withOffline = false,
    ).create(AlmacenExtrasApi::class.java)

    suspend fun lotes(): List<LoteDto> = withContext(Dispatchers.IO) { api.lotes() }

    /** Sin [id] es un alta. */
    suspend fun guardarLote(id: Long?, body: LoteRequest) = withContext(Dispatchers.IO) {
        (if (id == null) api.nuevoLote(body) else api.corregirLote(id, body)).close()
    }

    suspend fun borrarLote(id: Long) = withContext(Dispatchers.IO) { api.borrarLote(id).close() }

    suspend fun almacenes(): List<AlmacenDto> = withContext(Dispatchers.IO) { api.almacenes() }

    /** Sin [id] es un alta. */
    suspend fun guardarAlmacen(id: Long?, body: AlmacenRequest) = withContext(Dispatchers.IO) {
        (if (id == null) api.nuevoAlmacen(body) else api.corregirAlmacen(id, body)).close()
    }

    suspend fun presentaciones(productId: Long): List<EmpaqueCodigoDto> =
        withContext(Dispatchers.IO) { api.presentaciones(productId) }

    suspend fun nuevaPresentacion(productId: Long, nombre: String, piezas: Double): EmpaqueCodigoDto =
        withContext(Dispatchers.IO) { api.nuevaPresentacion(productId, PresentacionRequest(nombre, piezas)) }

    suspend fun mover(body: MovimientoEnPresentacionRequest): MovimientoCreadoDto = withContext(Dispatchers.IO) { api.mover(body) }
}
