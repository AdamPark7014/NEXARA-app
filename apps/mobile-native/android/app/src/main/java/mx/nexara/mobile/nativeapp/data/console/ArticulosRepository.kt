package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ArticuloDto
import mx.nexara.mobile.nativeapp.data.api.ArticuloRequest
import mx.nexara.mobile.nativeapp.data.api.ArticulosApi

/** Alta y corrección de artículos. Sin la capa offline: corregir encima de una copia vieja borraría lo de otro. */
class ArticulosRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ArticulosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(ArticulosApi::class.java)

    suspend fun articulo(id: Long): ArticuloDto = withContext(Dispatchers.IO) { api.articulo(id) }

    suspend fun categorias(): List<String> = withContext(Dispatchers.IO) { api.categorias() }

    /** Sin [id] es un alta. */
    suspend fun guardar(id: Long?, body: ArticuloRequest): ArticuloDto =
        withContext(Dispatchers.IO) { if (id == null) api.crear(body) else api.editar(id, body) }
}
