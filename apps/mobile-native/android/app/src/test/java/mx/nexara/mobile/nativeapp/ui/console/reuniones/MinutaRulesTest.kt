package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.AcuerdoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.NotaAcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.NotaTemaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NotasTramoDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaMinutaDto
import mx.nexara.mobile.nativeapp.data.api.RiesgoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.TemaMinutaDto
import mx.nexara.mobile.nativeapp.data.api.TextoParteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MinutaRulesTest {
    private val minuta = MinutaDto(
        resumenEjecutivo = " Se revisó el avance. ",
        loMasImportante = listOf("Entrega el viernes", " "),
        temas = listOf(
            TemaMinutaDto(titulo = "Cámaras", resumen = "Faltan 4", puntos = listOf("Pedir material", "Agendar visita"), conclusion = "Se pide hoy"),
            TemaMinutaDto(titulo = "Cobranza"),
        ),
        decisiones = listOf("Se compra el lunes"),
        acuerdos = listOf(
            AcuerdoMinutaDto(descripcion = "Enviar la cotización", responsable = ReferenciaMinutaDto(7, "Luis"), fechaCompromiso = "2026-12-24", prioridad = "alta"),
            AcuerdoMinutaDto(descripcion = "Llamar al proveedor", textoResponsable = " el de compras ", responsableCandidatos = listOf(ReferenciaMinutaDto(9, "Compras 1")), prioridad = "urgente"),
            AcuerdoMinutaDto(descripcion = "   "),
        ),
        pendientes = listOf("Revisar contrato"),
        riesgos = listOf(RiesgoMinutaDto("Retraso del proveedor", "Segundo proveedor"), RiesgoMinutaDto("Lluvia", null), RiesgoMinutaDto(" ", "x")),
        lecciones = listOf("Pedir con anticipación", ""),
    )

    @Test
    fun `la IA propone acuerdos marcados y lecciones y riesgos sin marcar`() {
        val p = MinutaRules.propuestasDe(minuta)
        assertEquals(listOf("ACUERDO", "ACUERDO", "LECCION", "RIESGO", "RIESGO"), p.map { it.tipo })
        assertEquals(listOf(true, true, false, false, false), p.map { it.incluir })
        assertEquals(7L, p[0].responsableId)
        assertEquals("alta", p[0].prioridad)
        assertEquals("2026-12-24", p[0].fechaCompromiso)
        assertTrue(p[0].crearActividad)
        // Prioridad desconocida → media; al responsable se le deja elegir entre los candidatos.
        assertEquals("media", p[1].prioridad)
        assertEquals("el de compras", p[1].textoResponsable)
        assertEquals(1, p[1].candidatos.size)
        assertEquals("Retraso del proveedor (mitigación: Segundo proveedor)", p[3].descripcion)
        assertEquals("Lluvia", p[4].descripcion)
    }

    @Test
    fun `un acuerdo sin responsable no se guarda y se avisa cuantos faltan`() {
        val p = MinutaRules.propuestasDe(minuta)
        assertFalse(p[0].faltaResponsable)
        assertTrue(p[1].faltaResponsable)
        assertEquals("Falta elegir al responsable de 1 acuerdo.", MinutaRules.avisoFaltantes(p))
        assertEquals("Falta elegir al responsable de 2 acuerdos.", MinutaRules.avisoFaltantes(listOf(p[1], p[1])))
        assertNull(MinutaRules.avisoFaltantes(listOf(p[0])))
        assertEquals(listOf("Enviar la cotización"), MinutaRules.cuerposParaGuardar(p).map { it.descripcion })
        // Elegido el responsable, entra.
        val resuelta = p.toMutableList().also { it[1] = it[1].copy(responsableId = 9) }
        assertEquals(2, MinutaRules.cuerposParaGuardar(resuelta).size)
        assertNull(MinutaRules.avisoFaltantes(resuelta))
    }

    @Test
    fun `lecciones y riesgos van sin responsable ni actividad`() {
        val p = MinutaRules.propuestasDe(minuta).map { it.copy(incluir = true, responsableId = if (it.tipo == "ACUERDO") 7 else 3, crearActividad = true, fechaCompromiso = "2026-12-30") }
        val cuerpos = MinutaRules.cuerposParaGuardar(p)
        assertEquals(5, cuerpos.size)
        cuerpos.filter { it.tipo != "ACUERDO" }.forEach {
            assertNull(it.responsableId)
            assertNull(it.fechaCompromiso)
            assertFalse(it.crearActividad)
        }
        assertTrue(cuerpos.filter { it.tipo == "ACUERDO" }.all { it.responsableId == 7L && it.crearActividad })
    }

    @Test
    fun `el boton de guardar dice cuantos acuerdos y actividades`() {
        val p = MinutaRules.propuestasDe(minuta).map { it.copy(responsableId = it.responsableId ?: 9) }
        assertEquals("Guardar 2 y crear 2 actividades", MinutaRules.textoGuardar(p))
        assertEquals("Guardar 1 y crear 1 actividad", MinutaRules.textoGuardar(p.take(1)))
        assertEquals("Guardar 1", MinutaRules.textoGuardar(p.take(1).map { it.copy(crearActividad = false) }))
        assertEquals("Guardar", MinutaRules.textoGuardar(p.map { it.copy(incluir = false) }))
    }

    @Test
    fun `un acuerdo a mano pide texto y responsable pero una leccion no`() {
        assertEquals("Escribe qué se acordó.", MinutaRules.errorDeAcuerdoManual("ACUERDO", "  ", 3))
        assertEquals("Un acuerdo necesita responsable.", MinutaRules.errorDeAcuerdoManual("ACUERDO", "Comprar", null))
        assertNull(MinutaRules.errorDeAcuerdoManual("ACUERDO", "Comprar", 3))
        assertNull(MinutaRules.errorDeAcuerdoManual("LECCION", "Pedir antes", null))
        assertNotNull(MinutaRules.errorDeAcuerdoManual("RIESGO", "x".repeat(4001), null))
        val a = MinutaRules.cuerpoDeAcuerdoManual("ACUERDO", " Comprar ", 3, "2026-12-24", true)
        assertEquals("Comprar", a.descripcion)
        assertEquals(3L, a.responsableId)
        assertEquals("2026-12-24", a.fechaCompromiso)
        assertEquals(true, a.crearActividad)
        val l = MinutaRules.cuerpoDeAcuerdoManual("LECCION", "Pedir antes", 3, "2026-12-24", true)
        assertNull(l.responsableId)
        assertNull(l.fechaCompromiso)
        assertEquals(false, l.crearActividad)
        assertNull(MinutaRules.cuerpoDeAcuerdoManual("ACUERDO", "Comprar", 3, "", true).fechaCompromiso)
        assertEquals(false, MinutaRules.cuerpoDeAcuerdoManual("ACUERDO", "Comprar", null, "", true).crearActividad)
    }

    @Test
    fun `los puntos de la minuta se editan un renglon por elemento`() {
        assertEquals("a\nb", MinutaRules.aRenglones(listOf("a", "b")))
        assertEquals("", MinutaRules.aRenglones(null))
        assertEquals(listOf("a", "b"), MinutaRules.deRenglones(" a \n\n  \n b\n"))
    }

    @Test
    fun `corregir la minuta conserva la forma y exige resumen y titulos`() {
        val original = MinutaRules.editableDe(minuta)
        assertEquals(2, original.temas.size)
        assertEquals("Pedir material\nAgendar visita", original.temas[0].puntos)
        assertFalse(MinutaRules.hayCambios(original, MinutaRules.editableDe(minuta)))
        assertTrue(MinutaRules.hayCambios(original, original.copy(resumen = "Otro")))
        assertNull(MinutaRules.errorDeEdicion(original))
        assertEquals("El resumen no puede quedar vacío.", MinutaRules.errorDeEdicion(original.copy(resumen = "  ")))
        assertEquals("Cada tema necesita su título.", MinutaRules.errorDeEdicion(original.copy(temas = listOf(original.temas[0].copy(titulo = "")))))
        val cuerpo = MinutaRules.cuerpoDeEdicion(original.copy(decisiones = "Una\n\n Dos "))
        assertEquals("Se revisó el avance.", cuerpo.resumenEjecutivo)
        assertEquals(listOf("Entrega el viernes"), cuerpo.loMasImportante)
        assertEquals(listOf("Una", "Dos"), cuerpo.decisiones)
        assertEquals(listOf("Pedir material", "Agendar visita"), cuerpo.temas[0].puntos)
        assertEquals(2, cuerpo.temas.size)
    }

    private fun tramo(desde: Int, vararg decisiones: String, acuerdo: NotaAcuerdoDto? = null, tema: String? = null) = NotasGuardadasDto(
        desde = desde,
        notas = NotasTramoDto(
            decisiones = decisiones.toList(),
            acuerdos = listOfNotNull(acuerdo),
            temas = listOfNotNull(tema?.let { NotaTemaDto(it, null) }),
        ),
    )

    @Test
    fun `las notas nuevas reemplazan desde el tramo que crecio`() {
        val previas = listOf(tramo(0, "uno"), tramo(1, "dos"))
        val nuevas = listOf(tramo(1, "dos y más"), tramo(2, "tres"))
        val r = MinutaRules.juntarNotas(previas, nuevas, desde = 1)
        assertEquals(listOf(0, 1, 2), r.map { it.desde })
        assertEquals("dos y más", r[1].notas?.decisiones?.single())
        assertEquals(2, MinutaRules.juntarNotas(previas, emptyList(), desde = 2).size)
        assertEquals(4, MinutaRules.juntarNotas(previas, nuevas, desde = 99).size) // desde fuera de rango se acota al largo
    }

    @Test
    fun `el texto transcrito se une por numero de parte y sin repetir`() {
        val a = listOf(TextoParteDto(1, 0, 20_000, "hola"), TextoParteDto(2, 20_000, 20_000, "mundo"))
        val b = listOf(TextoParteDto(2, 20_000, 20_000, "mundo!"), TextoParteDto(3, 40_000, 20_000, "fin"), TextoParteDto(null, null, null, "sin número"))
        val r = MinutaRules.juntarTextos(a, b)
        assertEquals(listOf(1, 2, 3), r.map { it.parte })
        assertEquals("mundo!", r[1].texto)
        assertEquals(3, MinutaRules.textoDesde(r))
        assertEquals(0, MinutaRules.textoDesde(emptyList()))
    }

    @Test
    fun `las notas en vivo ponen lo mas reciente primero y no repiten`() {
        val notas = listOf(
            tramo(0, "Se compra el lunes", tema = "Cámaras"),
            tramo(1, "Se compra el lunes", "Se firma el jueves", acuerdo = NotaAcuerdoDto("Enviar la cotización", "Luis", null, null)),
        )
        val r = MinutaRules.renglonesEnVivo(notas)
        assertEquals("Decisión: Se compra el lunes", r.first())
        assertTrue(r.contains("Acuerdo: Enviar la cotización (Luis)"))
        assertTrue(r.contains("Tema: Cámaras"))
        assertEquals(r.size, r.toSet().size)
        assertEquals(2, MinutaRules.renglonesEnVivo(notas, tope = 2).size)
        assertTrue(MinutaRules.renglonesEnVivo(listOf(tramo(0, " ", ""))).isEmpty())
    }

    @Test
    fun `las duraciones se leen en palabras y el cronometro en digitos`() {
        assertEquals("45 s", MinutaRules.duracionLegible(45_000))
        assertEquals("12 min", MinutaRules.duracionLegible(12 * 60_000L + 30_000))
        assertEquals("1 h 05 min", MinutaRules.duracionLegible(65 * 60_000L))
        assertEquals("0 s", MinutaRules.duracionLegible(null))
        assertEquals("00:00", MinutaRules.cronometro(0))
        assertEquals("05:07", MinutaRules.cronometro(307_000))
        assertEquals("1:05:07", MinutaRules.cronometro(3_907_000))
        assertEquals("00:00", MinutaRules.cronometro(-4_000))
    }

    @Test
    fun `la transcripcion pegada necesita quince palabras`() {
        assertEquals(0, MinutaRules.contarPalabras("   "))
        assertEquals(3, MinutaRules.contarPalabras(" uno  dos\ntres "))
        val corto = "uno dos tres"
        assertTrue(MinutaRules.errorDeTexto(corto).orEmpty().contains("llevas 3"))
        assertNull(MinutaRules.errorDeTexto(List(15) { "palabra$it" }.joinToString(" ")))
        assertNotNull(MinutaRules.errorDeTexto(List(14) { "palabra$it" }.joinToString(" ")))
    }
}
