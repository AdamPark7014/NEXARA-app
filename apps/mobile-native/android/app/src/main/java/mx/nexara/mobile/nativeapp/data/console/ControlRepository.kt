package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AjusteControlBody
import mx.nexara.mobile.nativeapp.data.api.AjusteControlDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.ControlApi
import mx.nexara.mobile.nativeapp.data.api.FlujoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ParametroEmpresaDto
import mx.nexara.mobile.nativeapp.data.api.ParametroGuardadoDto
import mx.nexara.mobile.nativeapp.data.api.PasoFirmaBody
import mx.nexara.mobile.nativeapp.data.api.PasosFirmaBody
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.ValorParametroBody
import mx.nexara.mobile.nativeapp.data.api.VistaConfigLlamadasDto

/**
 * Centro de control: el resumen, las reglas que se mueven y lo que en la web es «Reglas de la empresa».
 *
 * Nada de esto se encola sin señal (`OfflineHttpInterceptor.SOLO_EN_LINEA`): una regla que se mueve horas después, cuando
 * nadie la ve, cambiaría cómo trabaja la empresa sin que se note.
 */
class ControlRepository(context: Context) {

    private val authRepo = AuthRepository(context)
    private val api: ControlApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ControlApi::class.java)

    suspend fun resumen(): ResumenControlDto = withContext(Dispatchers.IO) { api.resumen() }

    suspend fun mover(clave: String, posicion: String): AjusteControlDto =
        withContext(Dispatchers.IO) { api.ajustar(AjusteControlBody(clave, posicion)) }

    suspend fun parametros(): List<ParametroEmpresaDto> = withContext(Dispatchers.IO) { api.parametros() }

    suspend fun guardarParametro(clave: String, valor: String): ParametroGuardadoDto =
        withContext(Dispatchers.IO) { api.guardarParametro(clave, ValorParametroBody(valor)) }

    suspend fun firmas(): List<FlujoFirmaDto> = withContext(Dispatchers.IO) { api.firmas() }

    suspend fun guardarFirma(flujo: String, pasos: List<PasoFirmaBody>): FlujoFirmaDto =
        withContext(Dispatchers.IO) { api.guardarFirma(flujo, PasosFirmaBody(pasos)) }

    suspend fun llamadas(): VistaConfigLlamadasDto = withContext(Dispatchers.IO) { api.llamadas() }

    /** Se cambia sobre lo que hay AHORA en el servidor: así no se pisa lo que alguien ajustó mientras tanto en la web. */
    suspend fun cambiarLlamadas(cambio: (ConfigLlamadasDto) -> ConfigLlamadasDto): VistaConfigLlamadasDto = withContext(Dispatchers.IO) {
        val actual = checkNotNull(api.llamadas().config) { "Sin configuración de llamadas" }
        api.guardarLlamadas(cambio(actual))
    }
}
