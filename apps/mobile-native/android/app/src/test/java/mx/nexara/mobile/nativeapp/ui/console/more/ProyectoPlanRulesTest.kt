package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ActividadDelDisenoDto
import mx.nexara.mobile.nativeapp.data.api.FechaEsperadaDto
import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.PartidaDeLaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.PasoFlujoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaDelRepartoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoCompletitudDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoFaltanteDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDelPlanDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Reestructura 3.1, 3.5, 3.9, 3.11 y 3.16 en la ficha del proyecto: mismos textos que la web y que iOS. */
class ProyectoPlanRulesTest {

    @Test
    fun `fecha esperada en una frase`() {
        assertNull(ProyectoPlanRules.textoFechaEsperada(null))
        assertEquals(
            "Fecha esperada: 3 feb 2027, 4 días después del fin planeado. Hoy hay 2 de las 3 personas del plan.",
            ProyectoPlanRules.textoFechaEsperada(
                FechaEsperadaDto(estado = "SE_ALARGA", fecha = "2027-02-03", diferenciaDias = 4, personas = 2, personasDelPlan = 3),
            ),
        )
        assertEquals(
            "Fecha esperada: 20 dic 2026, 1 día antes del fin planeado.",
            ProyectoPlanRules.textoFechaEsperada(
                FechaEsperadaDto(estado = "SE_ACORTA", fecha = "2026-12-20", diferenciaDias = -1, personas = 3, personasDelPlan = 3),
            ),
        )
        assertEquals(
            "Las horas del plan ya están trabajadas.",
            ProyectoPlanRules.textoFechaEsperada(FechaEsperadaDto(estado = "SIN_PENDIENTE")),
        )
    }

    @Test
    fun `cada quien ve sus horas y sus partidas por dia`() {
        val r = RepartoDelPlanDto(
            origen = "PAREJO", dias = 4, completo = false,
            personas = listOf(
                PersonaDelRepartoDto(
                    userId = 1, nombre = "Ana", horas = 30.0, horasPorDia = 7.5, pasaLaJornada = false,
                    partidas = listOf(
                        PartidaDeLaPersonaDto("Cámaras", 8.0, 16.0, 2.0),
                        PartidaDeLaPersonaDto("Cableado", 0.0, 0.0, 0.0),
                    ),
                ),
                PersonaDelRepartoDto(
                    userId = 2, nombre = "Beto", horas = 38.0, horasPorDia = 9.5, pasaLaJornada = true,
                    partidas = listOf(PartidaDeLaPersonaDto("Cámaras", 12.5, 25.0, null)),
                ),
                PersonaDelRepartoDto(userId = 3, nombre = "Sin nada", horas = 0.0, partidas = emptyList()),
            ),
        )
        val visibles = ProyectoPlanRules.repartoVisible(r, yo = 2)
        assertEquals(listOf(2L, 1L), visibles.map { it.userId })
        assertEquals("30 h en total · 7,5 h por día", ProyectoPlanRules.horasDe(visibles[1]))
        assertEquals("Cámaras: 8 (2 por día)", ProyectoPlanRules.partidasDe(visibles[1]))
        assertEquals("Cámaras: 12,5", ProyectoPlanRules.partidasDe(visibles[0]))
        assertEquals(
            "Para acabar en 4 días de trabajo. Repartido parejo. Falta repartir parte del plan.",
            ProyectoPlanRules.pieDelReparto(r),
        )
        assertEquals(
            "Ajustado por quien lleva el proyecto.",
            ProyectoPlanRules.pieDelReparto(RepartoDelPlanDto(origen = "AJUSTADO", dias = 0, completo = true)),
        )
    }

    @Test
    fun `el flujo sin los pasos que no aplican`() {
        val pasos = ProyectoPlanRules.pasosDelFlujo(
            FlujoProyectoDto(
                pasos = listOf(
                    PasoFlujoDto("prospecto", "Prospecto", "no_aplica", "Se abrió sin prospecto"),
                    PasoFlujoDto("cotizacion", "Cotización", "hecho", "NEX-LJ-0007"),
                    PasoFlujoDto("planos", "Planos", "actual", "Falta subir los planos"),
                    PasoFlujoDto("cierre", "Cierre", "pendiente", "Acta de entrega"),
                ),
            ),
        )
        assertEquals(listOf("Cotización", "Planos", "Cierre"), pasos.map { it.etiqueta })
        assertEquals(
            listOf(
                ProyectoDetalleRules.EstadoPaso.HECHO,
                ProyectoDetalleRules.EstadoPaso.ACTUAL,
                ProyectoDetalleRules.EstadoPaso.PENDIENTE,
            ),
            pasos.map { it.estado },
        )
        assertEquals(emptyList<Any>(), ProyectoPlanRules.pasosDelFlujo(null))
    }

    @Test
    fun `la actividad de la que sale un diseno`() {
        assertEquals(
            "Actividad: Armar planos (En Proceso) · 3,5 h de 2 h planeadas",
            ProyectoPlanRules.fraseActividadDelDiseno(ActividadDelDisenoDto(1, "Armar planos", "En Proceso", 2.0, 3.5)),
        )
        assertEquals(
            "Actividad: Armar planos (Pendiente) · 1 h planeada",
            ProyectoPlanRules.fraseActividadDelDiseno(ActividadDelDisenoDto(1, "Armar planos", "Pendiente", 1.0, 0.0)),
        )
        assertNull(ProyectoPlanRules.fraseActividadDelDiseno(null))
    }

    @Test
    fun `los pendientes de la API mandan, con el equipo y su papel`() {
        val p = ProyectoDetalleDto(
            status = "PLANNED",
            resumen = ProyectoResumenSaludDto(
                completitud = ProyectoCompletitudDto(
                    faltantes = listOf(
                        ProyectoFaltanteDto("equipo_con_papel", "Equipo con su papel", "Di qué hará cada quien"),
                        ProyectoFaltanteDto("fecha_fin", "Fecha de fin", "Pon la fecha"),
                        ProyectoFaltanteDto("fecha_fin", "Fecha de fin", "Otra vez"),
                    ),
                ),
            ),
        )
        val f = ProyectoPlanRules.faltantes(p)
        assertEquals(listOf("Equipo con su papel", "Fecha de fin"), f.map { it.etiqueta })
        assertEquals(ProyectoDetalleRules.Seccion.EQUIPO, f[0].seccion)
        // API vieja: la regla local de siempre.
        assertEquals(ProyectoDetalleRules.faltantes(p.copy(resumen = null)), ProyectoPlanRules.faltantes(p.copy(resumen = null)))
    }
}
