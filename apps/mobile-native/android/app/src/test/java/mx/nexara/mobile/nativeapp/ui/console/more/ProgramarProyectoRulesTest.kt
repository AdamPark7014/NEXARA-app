package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mismos casos que iOS `ProgramarProyectoTests`. */
class ProgramarProyectoRulesTest {
    private val r = ProgramarProyectoRules
    private val hoy = LocalDate.parse("2027-01-13") // miércoles
    private val f = ProgramarProyectoRules.Forma(hitoId = 5, inicio = "2027-01-11", fin = "2027-01-19", persona = 7)

    @Test
    fun `cuenta de lunes a viernes sin los dias que ya pasaron`() {
        assertEquals(7, r.dias(f.inicio, f.fin).size)
        assertEquals(5, r.porCrear(f, hoy, null))
        assertEquals(2, r.yaPasaron(f, hoy))
        assertEquals(15, r.porCrear(f.copy(porSitio = true), hoy, 3))
        // Entera en fin de semana: sus días de calendario.
        assertEquals(2, r.dias("2027-01-16", "2027-01-17").size)
        assertEquals(0, r.dias("2027-01-19", "2027-01-11").size)
    }

    @Test
    fun `dice que falta antes de crear`() {
        assertNull(r.falta(f, hoy, null))
        assertEquals("Pon el primer y el último día.", r.falta(f.copy(fin = ""), hoy, null))
        assertEquals("El último día no puede ser antes del primero.", r.falta(f.copy(fin = "2027-01-01"), hoy, null))
        assertEquals("Elige quién la lleva.", r.falta(f.copy(persona = null), hoy, null))
        assertEquals("Todos esos días ya pasaron: mueve las fechas.", r.falta(f.copy(fin = "2027-01-12"), hoy, null))
        assertEquals(
            "Serían 250 actividades y el tope por vez es 200. Prográmala por partes.",
            r.falta(f.copy(porSitio = true), hoy, 50),
        )
    }

    @Test
    fun `avisa sin estorbar`() {
        assertEquals(
            listOf("2 días ya pasaron y no se crean.", "Termina después del fin planeado del proyecto."),
            r.avisos(f, hoy, "2027-01-04", "2027-01-18T00:00:00.000Z"),
        )
        assertEquals(emptyList<String>(), r.avisos(f.copy(inicio = "2027-01-13"), hoy, null, null))
    }

    @Test
    fun `manda la etapa y cuenta lo que paso`() {
        assertEquals(
            mapOf(
                "porSitio" to false,
                "etapas" to listOf(
                    mapOf("hitoId" to 5L, "inicio" to "2027-01-11", "fin" to "2027-01-19", "responsableId" to 7L, "apoyoIds" to listOf(9L)),
                ),
            ),
            r.cuerpo(f.copy(apoyo = listOf(9, 7, 9))),
        )
        assertEquals("Se crearon 5 actividades de un día.", r.resultado(5, yaEstaban = false, fallidas = 0, apoyosFallidos = 0))
        assertEquals(
            "No se creó ninguna actividad nueva. Los días que ya estaban programados no se repitieron.",
            r.resultado(0, yaEstaban = true, fallidas = 0, apoyosFallidos = 0),
        )
        assertEquals(
            "Se creó 1 actividad de un día. 2 días no se pudieron crear: vuelve a programar la etapa con las mismas fechas y solo se crea lo que falta. Faltó sumar apoyo en alguna: súmalo desde la actividad.",
            r.resultado(1, yaEstaban = false, fallidas = 2, apoyosFallidos = 1),
        )
    }
}
