package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Test

/** Mismas reglas que `apps/web/lib/equipos-api.ts` (b0a9aa3a7). */
class EquiposRulesTest {
    private val domo = EquipoCatalogoDto("base-1", "camaras", "Cámara domo", "Hikvision", "DS-2CD")

    @Test
    fun ponerSumaUnidadSiYaEsta() {
        val una = EquiposRules.poner(emptyList(), domo)
        assertEquals("Cámara domo · Hikvision DS-2CD", una[0].nombre)
        assertEquals(2, EquiposRules.poner(una, domo)[0].cantidad)
    }

    @Test
    fun puntosPorUnidadConMomentosDelTipo() {
        val p = EquiposRules.puntos(listOf(EquipoElegido("x", "c", "Cámara", 3), EquipoElegido(null, "r", "Switch", 1)), "proyectos.levantamiento")
        assertEquals(listOf("Cámara 1", "Cámara 2", "Cámara 3", "Switch"), p.map { it.nombre })
        assertEquals(listOf("ANTES"), p[0].momentos)
        assertEquals(listOf("DESPUES"), EquiposRules.momentosDeEquipo("proyectos.pruebas"))
        assertEquals(listOf("ANTES", "DESPUES"), EquiposRules.momentosDeEquipo("servicios.preventivo"))
        assertEquals(40, EquiposRules.puntos(listOf(EquipoElegido("x", "c", "Cámara", 90)), null).size)
    }

    @Test
    fun filasPorUnidadYSoloLoLlenadoSeManda() {
        val e = EquipoDeActividadDto(
            id = 3, familia = "computo", nombre = "Impresora", cantidad = 2,
            campos = listOf(CampoEquipoDto("serie", "Número de serie"), CampoEquipoDto("contador", "Contador", "numero")),
            valores = listOf(mapOf("serie" to "AB1", "contador" to 1520.0)),
        )
        val f = DatosEquiposRules.filas(e)
        assertEquals(mapOf("serie" to "AB1", "contador" to "1520"), f[0])
        assertEquals(mapOf("serie" to "", "contador" to ""), f[1])
        assertEquals(listOf(mapOf("serie" to "AB1", "contador" to "1520"), emptyMap<String, String>()), DatosEquiposRules.valores(f))
    }
}
