package mx.nexara.mobile.nativeapp.data.material

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ArticuloMaterialDto
import mx.nexara.mobile.nativeapp.data.api.CantidadRenglonBody
import mx.nexara.mobile.nativeapp.data.api.CantidadesMaterialBody
import mx.nexara.mobile.nativeapp.data.api.MaterialApi
import mx.nexara.mobile.nativeapp.data.api.PedidoMaterialBody
import mx.nexara.mobile.nativeapp.data.api.RechazarMaterialBody
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.data.api.parteJpeg
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto

/** Material del almacén. Sin cola: apartar, entregar y recibir dependen de lo que haya en ese momento, y el servidor contesta ahí mismo. */
class MaterialRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: MaterialApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(MaterialApi::class.java)

    suspend fun buscar(consulta: String): List<ArticuloMaterialDto> = io { api.catalogo(consulta.trim()) }

    suspend fun mio(): List<SolicitudMaterialDto> = io { api.mio() }

    suspend fun deTodos(soloAbiertas: Boolean): List<SolicitudMaterialDto> = io { api.deTodos(if (soloAbiertas) "abiertas" else "todas") }

    suspend fun pedir(pedido: PedidoMaterialBody): SolicitudMaterialDto = io { api.pedir(pedido) }

    suspend fun asignar(pedido: PedidoMaterialBody): SolicitudMaterialDto = io { api.asignar(pedido) }

    suspend fun aprobar(id: Long, cantidades: Map<Long, Double>) = io { api.aprobar(id, cuerpo(cantidades)) }

    suspend fun rechazar(id: Long, motivo: String) = io { api.rechazar(id, RechazarMaterialBody(motivo.trim())) }

    suspend fun cancelar(id: Long) = io { api.cancelar(id) }

    suspend fun recibir(id: Long, cantidades: Map<Long, Double>) = io { api.recibir(id, cuerpo(cantidades)) }

    suspend fun entregar(id: Long, fotos: List<GeoPhoto>) = io { api.entregar(id, partes(fotos, "material")) }

    suspend fun comprobar(id: Long, usadas: Map<Long, Double>, nota: String, fotos: List<GeoPhoto>) = io {
        val items = usadas.entries.joinToString(",", "[", "]") { (renglon, cantidad) -> "{\"id\":$renglon,\"cantidad\":$cantidad}" }
        api.comprobar(id, textoMultipart(items), nota.trim().ifEmpty { null }?.let(::textoMultipart), partes(fotos, "uso"))
    }

    private fun cuerpo(cantidades: Map<Long, Double>) = CantidadesMaterialBody(cantidades.map { (id, n) -> CantidadRenglonBody(id, n) })

    private fun partes(fotos: List<GeoPhoto>, nombre: String) = fotos.mapIndexed { i, foto -> foto.parteJpeg("fotos", "$nombre-${i + 1}.jpg") }

    private suspend fun <T> io(bloque: suspend () -> T): T = withContext(Dispatchers.IO) { bloque() }
}
