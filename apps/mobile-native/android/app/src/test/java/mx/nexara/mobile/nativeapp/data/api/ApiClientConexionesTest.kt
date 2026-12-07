package mx.nexara.mobile.nativeapp.data.api

import okhttp3.OkHttpClient
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Todos los repositorios viajan por las mismas conexiones. Antes cada `ApiClient.authed` creaba un `OkHttpClient` con su
 * propio pool: un apretón de manos TLS por repositorio y, al volver de la pantalla apagada, cada pool descubría por su
 * lado que sus sockets estaban muertos (Inicio tardaba o se quedaba en blanco).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class ApiClientConexionesTest {

    private fun cliente(tokenProvider: () -> String?, offline: Boolean = true): OkHttpClient =
        ApiClient.authed(tokenProvider = tokenProvider, withOffline = offline).callFactory() as OkHttpClient

    @Test
    fun `dos repositorios comparten pool de conexiones y despachador`() {
        val a = cliente({ "token-a" })
        val b = cliente({ "token-b" }, offline = false)
        assertNotSame(a, b)
        assertSame(a.connectionPool, b.connectionPool)
        assertSame(a.dispatcher, b.dispatcher)
    }
}
