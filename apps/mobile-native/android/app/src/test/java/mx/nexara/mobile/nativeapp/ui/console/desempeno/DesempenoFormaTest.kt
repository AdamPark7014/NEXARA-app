package mx.nexara.mobile.nativeapp.ui.console.desempeno

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.DesempenoActividadDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.FormaActividadDto
import mx.nexara.mobile.nativeapp.data.api.HerramientaTardeDto
import mx.nexara.mobile.nativeapp.data.api.ResumenFormaDto
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Periodo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Gemelo de `DesempenoFormaTests.swift`: mismos casos. */
class DesempenoFormaTest {
    private val f = DesempenoForma
    private val semana = DesempenoRules.Rango(LocalDate.parse("2026-12-14"), LocalDate.parse("2026-12-20"))

    private fun act(id: Long, dia: String, forma: String, vararg motivos: String, detalle: String? = null, resultado: String = "EN_TIEMPO") =
        DesempenoActividadDto(
            id = id, folio = "AN-$id", titulo = "Act $id", dia = dia, resultado = resultado, desviacionPct = 28.0,
            forma = FormaActividadDto(forma = forma, motivos = motivos.toList(), detalle = detalle),
        )

    @Test
    fun `la fila dice cuanto hizo y como`() {
        val forma = ResumenFormaDto(total = 8, hechas = 7, enFormaPct = 88, evidenciaPct = 92, estrellas = 4.5, noCumplidas = 1)
        assertEquals("7 de 8 hechas · 88 % en tiempo y forma", f.hechas(forma))
        assertEquals("1 hecha", f.hechas(ResumenFormaDto(total = 1, hechas = 1)))
        assertNull(f.hechas(null))
        assertNull(f.hechas(ResumenFormaDto()))
        val fila = DesempenoFilaDto(persona = DesempenoPersonaDto(1), forma = forma, cambio = 6.0)
        assertEquals("Evidencia 92 % · 4.5 estrellas · +6 contra el anterior", f.apoyo(fila))
        assertEquals("−3 contra el anterior", f.apoyo(fila.copy(forma = null, cambio = -3.0)))
        assertEquals("Igual que el anterior", f.apoyo(fila.copy(forma = null, cambio = 0.0)))
        assertNull(f.apoyo(fila.copy(forma = null, cambio = null)))
    }

    @Test
    fun `la semana dia por dia sin fin de semana vacio`() {
        val acts = listOf(act(1, "2026-12-17", "cumplida"), act(2, "2026-12-17", "observada", "tarde"), act(3, "2026-12-19", "no_cumplida", "cierre"))
        val cols = f.columnas(Periodo.SEMANA, semana, acts)
        assertEquals(listOf("L", "M", "M", "J", "V", "S"), cols.map { it.corta })
        assertEquals("jueves 17: 1 en tiempo y forma, 1 con falta", cols[3].lectura)
        assertEquals("sábado 19: 1 no cumplida", cols[5].lectura)
        assertEquals("lunes 14: sin actividades", cols[0].lectura)
    }

    @Test
    fun `el mes va por semanas`() {
        val mes = DesempenoRules.Rango(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"))
        val cols = f.columnas(Periodo.MES, mes, listOf(act(1, "2026-12-31", "cumplida")))
        assertEquals(listOf("1", "7", "14", "21", "28"), cols.map { it.corta })
        assertEquals(1, cols.last().cumplidas)
    }

    @Test
    fun `lo que bajo la semana va de mas a menos`() {
        val motivos = f.motivos(
            listOf(
                act(1, "2026-12-17", "observada", "tarde", detalle = "2 h después"),
                act(2, "2026-12-15", "no_cumplida", "cierre"),
                act(3, "2026-12-18", "no_cumplida", "cierre", resultado = "BAJO"),
                act(4, "2026-12-16", "no_cumplida", "registrada", detalle = "Falta de material"),
            ),
        )
        assertEquals(listOf("cierre", "registrada", "tarde", "despues"), motivos.map { it.clave })
        assertEquals("Se cerraron solas al terminar la jornada", motivos[0].titulo)
        assertEquals("Martes y viernes", motivos[0].detalle)
        assertEquals("Miércoles · Falta de material", motivos[1].detalle)
        assertEquals("AN-1 · jue 17 dic · 2 h después", f.lineaDeMotivo(motivos[2], motivos[2].actividades[0]))
        assertEquals("AN-3 · vie 18 dic · 28 % más", f.lineaDeMotivo(motivos[3], motivos[3].actividades[0]))
        assertEquals("10 dic y 17 dic", f.motivos(listOf(act(1, "2026-12-10", "x", "tarde"), act(2, "2026-12-17", "x", "tarde")))[0].detalle)
    }

    @Test
    fun `faltas y herramientas en palabras`() {
        assertEquals("Entregada tarde · Sin evidencia completa", f.faltas(act(1, "2026-12-17", "observada", "tarde", "evidencia")))
        assertNull(f.faltas(act(1, "2026-12-17", "no_cumplida", "cierre")))
        assertEquals("1 día y sigue afuera", f.lineaDeHerramienta(HerramientaTardeDto(id = 1, dias = 1, devuelta = false)))
        assertEquals("3 días después de su fecha", f.lineaDeHerramienta(HerramientaTardeDto(id = 1, dias = 3, devuelta = true)))
        assertEquals("Qué te bajó la semana", f.tituloDeMotivos(Periodo.SEMANA, soyYo = true))
        assertEquals("Qué le bajó el mes", f.tituloDeMotivos(Periodo.MES, soyYo = false))
    }

    @Test
    fun `lo que espera revision se cuenta aparte`() {
        val acts = listOf(
            DesempenoActividadDto(id = 1, estatus = "Por Validar"),
            DesempenoActividadDto(id = 2, estatus = "Finalizada"),
            DesempenoActividadDto(id = 3),
        )
        assertEquals(1, DesempenoForma.porRevisar(acts))
        assertEquals(0, DesempenoForma.porRevisar(null))
        assertEquals("entregadas a tiempo", DesempenoForma.rotuloEnForma(1))
        assertEquals("en tiempo y forma", DesempenoForma.rotuloEnForma(0))
        val dia = f.columnas(Periodo.SEMANA, semana, listOf(act(1, "2026-12-17", "cumplida").copy(estatus = "Por Validar")))[3]
        assertEquals(0, dia.cumplidas)
        assertEquals("jueves 17: 1 por revisar", dia.lectura)
    }

    @Test
    fun `con pocas actividades se dice cuantas y no un porcentaje`() {
        assertEquals("3 de 3", DesempenoForma.enFormaTexto(ResumenFormaDto(total = 3, hechas = 3, enForma = 3, enFormaPct = 100)))
        assertEquals(DesempenoForma.pct(80), DesempenoForma.enFormaTexto(ResumenFormaDto(total = 5, hechas = 5, enForma = 4, enFormaPct = 80)))
        assertEquals(DesempenoForma.pct(null), DesempenoForma.enFormaTexto(ResumenFormaDto()))
    }
}
