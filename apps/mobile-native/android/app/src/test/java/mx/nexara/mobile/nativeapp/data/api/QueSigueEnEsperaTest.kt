package mx.nexara.mobile.nativeapp.data.api

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * `GET me/que-sigue` trae además `enEspera`: lo que la persona pidió y nadie ha decidido. La app nueva tiene que seguir
 * leyendo la respuesta de una API que todavía no lo manda, y la que lo manda en `null`.
 */
class QueSigueEnEsperaTest {

    private val adaptador = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(QueSigueDto::class.java)

    @Test
    fun laRespuestaDeUnaApiViejaSeSigueLeyendo() {
        val vieja = adaptador.fromJson("""{"aplica":true,"area":"campo","sugerencias":[],"resumen":null}""")!!
        assertNull(vieja.enEspera)
        assertEquals("campo", vieja.area)

        val sinNada = adaptador.fromJson("""{"aplica":false,"area":null,"sugerencias":[],"resumen":null,"enEspera":null}""")!!
        assertNull(sinNada.enEspera)
    }

    @Test
    fun loQueEsperaLlegaConSuLineaYSusFilas() {
        val json = """
            {"aplica":false,"area":null,"sugerencias":[],"resumen":null,
             "enEspera":{"resumen":"Nissan Frontier y un viático","filas":[
               {"clave":"vehiculo:7","tipo":"vehiculo","titulo":"Nissan Frontier","detalle":"Hoy, de 09:00 a 18:00","href":"/erp/vehiculos"},
               {"clave":"viatico:9","tipo":"viatico","titulo":"Viático","detalle":null,"href":"/erp/finance/viatics"}]}}
        """.trimIndent()
        val espera = adaptador.fromJson(json)!!.enEspera!!
        assertEquals("Nissan Frontier y un viático", espera.resumen)
        assertEquals(listOf("vehiculo:7", "viatico:9"), espera.filas.map { it.clave })
        assertEquals("Hoy, de 09:00 a 18:00", espera.filas.first().detalle)
        assertNull(espera.filas.last().detalle)
    }
}
