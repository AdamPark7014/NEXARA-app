package mx.nexara.mobile.nativeapp.data.api

import java.io.IOException
import kotlinx.coroutines.runBlocking
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

class ListaDeApoyoTest {
    private fun http(codigo: Int) = HttpException(Response.error<Any>(codigo, "".toResponseBody(null)))

    @Test
    fun `una lista que fallo no es una lista vacia`() = runBlocking {
        assertEquals(listOf(1), leerDeApoyo { listOf(1) })
        assertEquals(emptyList<Int>(), leerDeApoyo { emptyList<Int>() })
        assertNull(leerDeApoyo<Int> { throw IOException("sin red") })
        assertNull(leerDeApoyo<Int> { throw http(500) })
    }

    @Test
    fun `sin permiso llega vacia, porque reintentar no la trae`() = runBlocking {
        assertEquals(emptyList<Int>(), leerDeApoyo<Int> { throw http(403) })
    }

    @Test
    fun `el aviso nombra lo que no cargo, igual que la web`() {
        assertEquals("No se pudieron cargar las personas", ListaDeApoyoRules.titulo(listOf("las personas")))
        assertEquals("No se pudieron cargar los clientes ni las personas", ListaDeApoyoRules.titulo(listOf("los clientes", "las personas")))
        assertEquals(
            "No se pudieron cargar los proyectos, los clientes ni las personas",
            ListaDeApoyoRules.titulo(listOf("los proyectos", "los clientes", "las personas")),
        )
    }
}
