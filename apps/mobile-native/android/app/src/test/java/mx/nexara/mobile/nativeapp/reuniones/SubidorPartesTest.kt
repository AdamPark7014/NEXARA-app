package mx.nexara.mobile.nativeapp.reuniones

import java.io.File
import java.io.IOException
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

class SubidorPartesTest {
    private lateinit var carpeta: File

    @Before
    fun preparar() {
        carpeta = Files.createTempDirectory("subidor-test").toFile()
    }

    @After
    fun limpiar() {
        carpeta.deleteRecursively()
    }

    private fun parte(n: Int) {
        val p = ColaPartes.Parte(n, (n - 1) * 20_000L, 20_000)
        File(carpeta, p.nombreArchivo).writeBytes(byteArrayOf(n.toByte()))
    }

    private fun http(codigo: Int) = HttpException(Response.error<Any>(codigo, "".toResponseBody(null)))

    @Test
    fun `sube en orden, borra lo subido y avisa el avance`() = runBlocking {
        listOf(3, 1, 2).forEach(::parte)
        val vistas = mutableListOf<Int>()
        val cambios = mutableListOf<SubidorPartes.Cambio>()
        val s = SubidorPartes(carpeta, subir = { p, f -> vistas += p.numero; assertTrue(f.exists()) }, alCambiar = { cambios += it })

        s.subirTodo()

        assertEquals(listOf(1, 2, 3), vistas)
        assertEquals(0, s.pendientes())
        assertEquals(3, cambios.last().subidas)
        assertEquals(0, cambios.last().pendientes)
        assertEquals(0, cambios.last().rechazadas)
    }

    @Test
    fun `sin senal reintenta la misma parte y no se salta ninguna`() = runBlocking {
        parte(1); parte(2)
        var intentos = 0
        val vistas = mutableListOf<Int>()
        val cambios = mutableListOf<SubidorPartes.Cambio>()
        lateinit var s: SubidorPartes
        s = SubidorPartes(
            carpeta,
            subir = { p, _ ->
                if (p.numero == 1 && intentos++ < 2) {
                    s.despertarPorRed() // «volvió la red»: el reintento no espera los 3 s
                    throw IOException("sin señal")
                }
                vistas += p.numero
            },
            alCambiar = { cambios += it },
        )

        s.subirTodo()

        assertEquals(3, intentos) // dos fallos y el que sí
        assertEquals(listOf(1, 2), vistas)
        assertEquals(0, s.pendientes())
        assertTrue("debió avisar «sin señal»", cambios.any { it.sinSenal })
        assertFalse(cambios.last().sinSenal)
    }

    @Test
    fun `un error del servidor se reintenta y no se tira la parte`() = runBlocking {
        parte(1)
        var fallo = true
        lateinit var s: SubidorPartes
        s = SubidorPartes(carpeta, subir = { _, _ ->
            if (fallo) {
                fallo = false
                s.despertarPorRed()
                throw http(503)
            }
        })

        s.subirTodo()

        assertEquals(0, s.pendientes())
        assertTrue(carpeta.list()!!.none { it.endsWith(".rechazada") })
    }

    @Test
    fun `lo que el servidor rechaza se guarda aparte y las demas siguen subiendo`() = runBlocking {
        parte(1); parte(2); parte(3)
        val subidas = mutableListOf<Int>()
        val cambios = mutableListOf<SubidorPartes.Cambio>()
        val s = SubidorPartes(
            carpeta,
            subir = { p, _ -> if (p.numero == 2) throw http(409) else subidas += p.numero },
            alCambiar = { cambios += it },
        )

        s.subirTodo()

        assertEquals(listOf(1, 3), subidas)
        assertEquals(0, s.pendientes())
        assertEquals(1, cambios.last().rechazadas)
        assertTrue("debió avisar que el servidor no aceptó la parte", cambios.any { it.ultimoError?.contains("parte 2") == true })
        val rechazada = carpeta.list()!!.single { it.endsWith(".rechazada") }
        assertTrue(rechazada.startsWith("parte-0002-"))
        assertTrue(File(carpeta, rechazada).exists()) // el audio no se pierde
    }

    @Test
    fun `una carpeta vacia no hace nada`() = runBlocking {
        val cambios = mutableListOf<SubidorPartes.Cambio>()
        SubidorPartes(carpeta, subir = { _, _ -> error("no debía subir nada") }, alCambiar = { cambios += it }).subirTodo()
        assertEquals(0, cambios.last().pendientes)
    }
}
