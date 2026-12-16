package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto
import mx.nexara.mobile.nativeapp.data.api.TrasladoPasoDto
import mx.nexara.mobile.nativeapp.data.api.TrasladoPersonaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mismos casos que `apps/web/lib/traslados-equipo-api.spec.ts`. */
class TrasladosEquipoRulesTest {

    private fun t(
        estado: String = "en_ruta",
        salio: String? = null,
        llego: String? = null,
        estimada: String? = null,
        modo: String? = "TRANSPORTE",
        proyecto: String? = null,
        cliente: String? = null,
        pasaje: Double? = null,
        desvio: Int? = null,
        id: Long = 1,
    ) = TrasladoEquipoDto(
        activityId = id,
        persona = TrasladoPersonaDto(id = 7, nombre = "Diego Ramírez"),
        estado = estado,
        salioAt = salio,
        llegoAt = llego,
        llegadaEstimadaAt = estimada,
        modo = modo,
        proyecto = proyecto,
        cliente = cliente,
        pasaje = pasaje,
        desvioMaxM = desvio,
    )

    @Test
    fun lineaDeTiempoEnHoraDeMexico() {
        assertEquals("Aún no sale", TrasladosEquipoRules.lineaDeTiempo(t(estado = "por_salir")))
        // 16:10Z = 10:10 en México (UTC-6).
        assertEquals(
            "Camión · salió 10:10 · llega 10:42",
            TrasladosEquipoRules.lineaDeTiempo(t(salio = "2026-12-16T16:10:00Z", estimada = "2026-12-16T16:42:00Z")),
        )
        assertEquals(
            "En auto · llegó 9:58 · 4 min antes",
            TrasladosEquipoRules.lineaDeTiempo(t(modo = "AUTO", salio = "2026-12-16T15:30:00Z", llego = "2026-12-16T15:58:00Z", estimada = "2026-12-16T16:02:00Z")),
        )
        assertEquals(
            "Camión · llegó 10:05 · 3 min tarde",
            TrasladosEquipoRules.lineaDeTiempo(t(salio = "2026-12-16T15:30:00Z", llego = "2026-12-16T16:05:00Z", estimada = "2026-12-16T16:02:00Z")),
        )
        assertEquals(
            "llegó 10:02 · a la hora",
            TrasladosEquipoRules.lineaDeTiempo(t(modo = null, salio = "2026-12-16T15:30:00Z", llego = "2026-12-16T16:02:00Z", estimada = "2026-12-16T16:02:00Z")),
        )
    }

    @Test
    fun quePasaConDesvioYPasaje() {
        assertEquals("Se salió hasta 1.2 km de la ruta. Ya le avisamos en su teléfono.", TrasladosEquipoRules.quePasaCon(t(estado = "fuera_de_ruta", desvio = 1200)))
        assertEquals("Se salió hasta 450 m de la ruta. Ya le avisamos en su teléfono.", TrasladosEquipoRules.quePasaCon(t(estado = "fuera_de_ruta", desvio = 450)))
        assertEquals("Se salió de la ruta. Ya le avisamos en su teléfono.", TrasladosEquipoRules.quePasaCon(t(estado = "fuera_de_ruta")))
        val conProyecto = TrasladosEquipoRules.quePasaCon(t(proyecto = "IPADE Renovación CCTV", pasaje = 8.5))!!
        assertEquals(true, conProyecto.endsWith("al proyecto IPADE Renovación CCTV. Entra como viático de Diego: lo confirma al llegar."))
        assertEquals(true, TrasladosEquipoRules.quePasaCon(t(cliente = "TEKSERVE", pasaje = 8.5))!!.contains("al servicio de TEKSERVE"))
        assertEquals(true, TrasladosEquipoRules.quePasaCon(t(pasaje = 8.5))!!.contains("a su actividad"))
        assertNull(TrasladosEquipoRules.quePasaCon(t(pasaje = 0.0)))
        assertNull(TrasladosEquipoRules.quePasaCon(t()))
    }

    @Test
    fun filtrosComoLaWeb() {
        val lista = listOf(t("en_ruta", id = 1), t("fuera_de_ruta", id = 2), t("por_salir", id = 3), t("llego", id = 4), t("termino", id = 5))
        assertEquals(5, TrasladosEquipoRules.filtrar(lista, TrasladosEquipoRules.Filtro.TODOS).size)
        assertEquals(listOf(4L, 5L), TrasladosEquipoRules.filtrar(lista, TrasladosEquipoRules.Filtro.LLEGARON).map { it.activityId })
        assertEquals(listOf(2L), TrasladosEquipoRules.filtrar(lista, TrasladosEquipoRules.Filtro.FUERA_DE_RUTA).map { it.activityId })
        assertEquals(TrasladosEquipoRules.Estado.POR_SALIR, TrasladosEquipoRules.Estado.de("desconocido"))
    }

    @Test
    fun datoDePasoYVistaNormalizada() {
        assertEquals("3 paradas · 12 min", TrasladosEquipoRules.datoDePaso(TrasladoPasoDto(minutos = 12, metros = 4000, paradas = 3)))
        assertEquals("4 min · 300 m", TrasladosEquipoRules.datoDePaso(TrasladoPasoDto(minutos = 4, metros = 300)))
        assertEquals("traslados", CoreActivityRules.normalizeVista("Traslados"))
    }
}
