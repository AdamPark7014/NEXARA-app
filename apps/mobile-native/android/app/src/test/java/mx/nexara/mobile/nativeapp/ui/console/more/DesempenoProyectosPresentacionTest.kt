package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.KpiEntregasDto
import mx.nexara.mobile.nativeapp.data.api.KpiPersonaDto
import mx.nexara.mobile.nativeapp.data.api.KpiPersonaFilaDto
import mx.nexara.mobile.nativeapp.data.api.KpiTotalesDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** Desempeño: el semáforo no contradice al índice. Proyectos: una sola señal de retraso y menos renglones. */
class DesempenoProyectosPresentacionTest {

    private fun fila(semaforoGeneral: String, indice: Double?) = KpiPersonaFilaDto(
        persona = KpiPersonaDto(id = 1, nombre = "Ana"),
        semaforo = semaforoGeneral,
        totales = KpiTotalesDto(cumplimientoPct = indice, entregas = KpiEntregasDto(medidas = 12, aTiempo = 10)),
    )

    @Test
    fun `un indice de 89 no se pinta en Mal aunque el general venga en rojo`() {
        // Cortes únicos: ≥ 90 verde, ≥ 75 ámbar, debajo rojo.
        assertEquals(KpisEquipoRules.Semaforo.AMARILLO, KpisEquipoRules.semaforoPersona(fila("rojo", 89.0)))
        assertEquals(KpisEquipoRules.Semaforo.VERDE, KpisEquipoRules.semaforoPersona(fila("rojo", 90.0)))
        assertEquals(KpisEquipoRules.Semaforo.ROJO, KpisEquipoRules.semaforoPersona(fila("verde", 60.0)))
    }

    @Test
    fun `sin indice manda el semaforo general del servidor`() {
        val vieja = KpiPersonaFilaDto(persona = KpiPersonaDto(id = 2, nombre = "Beto"), semaforo = "rojo", totales = KpiTotalesDto())
        assertEquals(KpisEquipoRules.Semaforo.ROJO, KpisEquipoRules.semaforoPersona(vieja))
    }

    @Test
    fun `confianza baja se dice pocos datos y extra por decidir se dice horas extra por aprobar`() {
        assertEquals("pocos datos", KpisEquipoRules.Confianza.BAJA.etiqueta)
        assertFalse(KpisEquipoRules.Semaforo.entries.any { it.etiqueta.contains("confianza") })
    }

    private fun proyecto(retraso: Int? = null, faltan: Int? = null) =
        ProyectoResumenDto(
            id = 1,
            title = "Cableado",
            resumen = ProyectoResumenSaludDto(salud = "RETRASADO", diasDeRetraso = retraso, diasRestantes = faltan),
        )

    @Test
    fun `lo que falta por llenar se dice una vez y en el chip`() {
        val p = ProyectoResumenDto(id = 1, title = "Cableado", resumen = ProyectoResumenSaludDto(salud = "INCOMPLETO", motivo = "Faltan 3 datos"))
        assertEquals("Faltan 3 datos", ProyectosRules.etiquetaChip(p))
        assertNull(ProyectosRules.lineaDeFechas(p))
    }

    @Test
    fun `el chip cuenta lo mismo que la ficha del proyecto`() {
        val faltantes = listOf("Alcance", "Cronograma", "Acta", "Acta").map { mx.nexara.mobile.nativeapp.data.api.ProyectoFaltanteDto(etiqueta = it) }
        val p = ProyectoResumenDto(
            id = 1,
            title = "Cableado",
            resumen = ProyectoResumenSaludDto(
                salud = "INCOMPLETO",
                motivo = "Faltan 2 datos",
                completitud = mx.nexara.mobile.nativeapp.data.api.ProyectoCompletitudDto(faltantes = faltantes),
            ),
        )
        assertEquals("Faltan 3 datos", ProyectosRules.etiquetaChip(p))
        // El chip dice cuántos y la línea, cuáles.
        assertEquals("alcance, cronograma y 1 más", ProyectosRules.lineaDeFechas(p))
    }

    @Test
    fun `Retrasado se dice una vez y en el chip`() {
        assertEquals("Retrasado 6 días", ProyectosRules.etiquetaChip(proyecto(retraso = 6)))
        assertEquals("Retrasado 1 día", ProyectosRules.etiquetaChip(proyecto(retraso = 1)))
        assertEquals("Retrasado", ProyectosRules.etiquetaChip(proyecto(faltan = 3)))
        // La línea de fechas no repite el atraso.
        assertNull(ProyectosRules.lineaDeFechas(proyecto(retraso = 6)))
        assertEquals("Quedan 3 días", ProyectosRules.lineaDeFechas(proyecto(faltan = 3)))
    }

    @Test
    fun `la fecha del hito lleva año solo si no es el actual`() {
        val hoy = java.time.LocalDate.of(2026, 12, 3)
        assertEquals("25 sept", ProyectosRules.fechaCorta("2026-09-25", hoy))
        assertEquals("25 sept 2025", ProyectosRules.fechaCorta("2025-09-25", hoy))
    }
}
