package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.MiFirmaApi
import mx.nexara.mobile.nativeapp.data.api.MiFirmaDto

/**
 * «Tus aprobaciones» (`GET workflow/mi-firma`): lo que decidió la persona de la sesión, por semana, contado por el servidor.
 *
 * Solo lectura y **sin cola sin conexión**: una cuenta de decisiones de hace tres horas presentada como la de ahora es peor que no tenerla.
 * Sin red o sin respuesta, la tarjeta se queda con lo último que tenía o no se pinta; el perfil sigue.
 */
class MiFirmaRepository internal constructor(private val api: MiFirmaApi) {
    constructor(context: Context) : this(construir(context))

    private companion object {
        fun construir(context: Context): MiFirmaApi {
            val auth = AuthRepository(context)
            return ApiClient.authed(
                tokenProvider = { auth.token() },
                companyIdProvider = { auth.companyId() },
                withOffline = false,
            ).create(MiFirmaApi::class.java)
        }
    }

    /** [desde] y [hasta] son días `AAAA-MM-DD` de México (el servidor los redondea a semanas completas); sin ellos, las últimas 8 semanas. */
    suspend fun resumen(desde: String? = null, hasta: String? = null): MiFirmaDto =
        withContext(Dispatchers.IO) { api.resumen(desde, hasta) }
}
