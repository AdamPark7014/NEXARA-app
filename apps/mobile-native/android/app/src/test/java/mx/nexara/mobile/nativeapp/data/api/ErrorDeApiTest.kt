package mx.nexara.mobile.nativeapp.data.api

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ErrorDeApiTest {
    @Test
    fun `lee el codigo y el mensaje tal cual`() {
        val e = errorDeApiDeCuerpo("""{"statusCode":400,"code":"SIN_ASIGNAR","message":"Eso no justifica. Tienes 2 pendientes: AN-0410 y AN-0412. Inicia uno ahora."}""")
        assertEquals("SIN_ASIGNAR", e.codigo)
        assertEquals("Eso no justifica. Tienes 2 pendientes: AN-0410 y AN-0412. Inicia uno ahora.", e.mensaje)
    }

    @Test
    fun `sin codigo queda null`() {
        val e = errorDeApiDeCuerpo("""{"statusCode":400,"message":"Escribe al menos 15 caracteres."}""")
        assertNull(e.codigo)
        assertEquals("Escribe al menos 15 caracteres.", e.mensaje)
        assertEquals("Datos inválidos, revisa el formulario.", errorDeApiDeCuerpo("<html>").mensaje)
    }
}
