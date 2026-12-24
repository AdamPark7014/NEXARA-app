package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CoreExtrasApi
import mx.nexara.mobile.nativeapp.data.api.OcupacionDePersonaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.ui.console.more.EdicionProyectoRules
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

/**
 * Editar el plan de un proyecto (`proyectos/:id/…`). Va **sin** la capa offline: la API contesta el proyecto ya cambiado y un
 * cambio encolado caería encima de lo que otro ya corrigió.
 */
class EdicionProyectoRepository(context: Context) {
    private val appContext = context.applicationContext
    private val authRepo = AuthRepository(appContext)
    private val api: CoreExtrasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(CoreExtrasApi::class.java)

    suspend fun aplicar(id: Long, c: EdicionProyectoRules.Cambio): ProyectoDetalleDto = withContext(Dispatchers.IO) {
        when (c.metodo) {
            EdicionProyectoRules.Metodo.AGREGAR -> api.agregarAlProyecto(id, c.ruta, cuerpoConNulos(c.cuerpo))
            EdicionProyectoRules.Metodo.CAMBIAR -> api.cambiarDelProyecto(id, c.ruta, cuerpoConNulos(c.cuerpo))
            EdicionProyectoRules.Metodo.QUITAR -> api.quitarDelProyecto(id, c.ruta)
        }
    }

    /** Guarda la ficha y, si cambió quien lo lleva, deja al anterior como coordinador (si eso falla, la ficha ya quedó). */
    suspend fun guardarFicha(id: Long, cuerpo: Map<String, Any?>, anterior: Long?): ProyectoDetalleDto {
        val despues = withContext(Dispatchers.IO) { api.cambiarFichaDelProyecto(id, cuerpoConNulos(cuerpo)) }
        val ajuste = EdicionProyectoRules.anteriorACoordinador(anterior, despues) ?: return despues
        return runCatching { aplicar(id, ajuste) }.getOrDefault(despues)
    }

    suspend fun proyecto(id: Long): ProyectoDetalleDto = withContext(Dispatchers.IO) { api.proyecto(id) }

    suspend fun programacion(id: Long) = withContext(Dispatchers.IO) { api.programacionDelProyecto(id) }

    suspend fun programar(id: Long, cuerpo: Map<String, Any?>) =
        withContext(Dispatchers.IO) { api.programarActividades(id, cuerpoConNulos(cuerpo)) }

    suspend fun actividadesSinProyecto(id: Long) = withContext(Dispatchers.IO) { api.actividadesSinProyecto(id) }

    suspend fun ocupacion(id: Long, userId: Long): OcupacionDePersonaDto =
        withContext(Dispatchers.IO) { api.ocupacionDePersona(id, userId) }

    suspend fun preparar(uris: List<Uri>): PreparacionDeSubida =
        ActividadAdjuntosRepository(appContext).preparar(uris, EdicionProyectoRules::rechazoDeDocumento)

    suspend fun subirDocumentos(id: Long, archivos: List<ArchivoPorSubir>, tipo: String, nombre: String): ProyectoDetalleDto =
        withContext(Dispatchers.IO) {
            val partes = archivos.map { a ->
                MultipartBody.Part.createFormData("files", a.nombre, a.archivo.asRequestBody(a.mime.toMediaTypeOrNull()))
            }
            val texto = "text/plain".toMediaType()
            val conNombre = nombre.trim().takeIf { it.isNotEmpty() && archivos.size == 1 }
            api.subirDocumentosDelProyecto(id, partes, tipo.toRequestBody(texto), conNombre?.toRequestBody(texto)).also {
                // Las copias se borran solo si subieron: si falla, el siguiente intento las vuelve a leer.
                archivos.mapNotNull { it.archivo.parentFile }.toSet().forEach { it.deleteRecursively() }
            }
        }
}

/** JSON con los nulos escritos: así se borra un dato (Moshi los omitiría). */
internal fun cuerpoConNulos(cuerpo: Map<String, Any?>): RequestBody {
    val o = JSONObject()
    cuerpo.forEach { (clave, valor) ->
        o.put(
            clave,
            when (valor) {
                null -> JSONObject.NULL
                is List<*> -> JSONArray(valor)
                else -> valor
            },
        )
    }
    return o.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
}
