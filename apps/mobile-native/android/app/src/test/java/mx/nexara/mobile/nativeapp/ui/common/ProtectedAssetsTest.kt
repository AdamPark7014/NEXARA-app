package mx.nexara.mobile.nativeapp.ui.common

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La sesión va con las fotos de nuestro servidor y con ninguna otra. */
class ProtectedAssetsTest {
    private val origen = "https://api.ejemplo.test"

    private fun lleva(url: String, origen: String = this.origen) = ProtectedAssets.esDelServidor(url.toHttpUrl(), origen)

    @Test
    fun `lo de nuestro servidor lleva la sesion`() {
        assertTrue(lleva("https://api.ejemplo.test/uploads/chat/foto.jpg"))
        assertTrue(lleva("https://API.ejemplo.test:443/uploads/chat/stickers/a.webp"))
        assertTrue(lleva("http://localhost:4000/uploads/a.jpg", "http://localhost:4000"))
    }

    @Test
    fun `lo de fuera no la lleva`() {
        assertFalse(lleva("https://otro.test/uploads/chat/foto.jpg"))
        assertFalse(lleva("https://api.ejemplo.test.otro.test/uploads/a.jpg"))
        assertFalse(lleva("https://otro.test/?u=https://api.ejemplo.test/uploads/a.jpg"))
        assertFalse(lleva("https://api.ejemplo.test@otro.test/uploads/a.jpg"))
    }

    @Test
    fun `sin cifrar, en otro puerto o con el origen ilegible tampoco`() {
        assertFalse(lleva("http://api.ejemplo.test/uploads/a.jpg"))
        assertFalse(lleva("https://api.ejemplo.test:8443/uploads/a.jpg"))
        assertFalse(lleva("https://otro.test/a.jpg", ""))
    }
}
