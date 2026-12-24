package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.AcuerdoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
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
    fun `un acuerdo sin responsable no se guarda`() {
        val p = MinutaRules.propuestasDe(minuta)
        assertFalse(p[0].faltaResponsable)
        assertTrue(p[1].faltaResponsable)
        assertEquals(listOf("Enviar la cotización"), MinutaRules.cuerposParaGuardar(p).map { it.descripcion })
        // Elegido el responsable, entra.
        val resuelta = p.toMutableList().also { it[1] = it[1].copy(responsableId = 9) }
        assertEquals(2, MinutaRules.cuerposParaGuardar(resuelta).size)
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
        assertEquals("Escríbelo para guardarlo.", MinutaRules.errorDeAcuerdoManual("LECCION", "", null))
        assertEquals("Un acuerdo necesita a alguien a cargo.", MinutaRules.errorDeAcuerdoManual("ACUERDO", "Comprar", null))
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
    fun `antes de aprobar dice que falta y en cual acuerdo`() {
        val p = MinutaRules.propuestasDe(minuta)
        assertEquals(1 to "Falta a quién le toca este acuerdo. Asígnalo o quítalo.", MinutaRules.loQueFalta(p))
        val completa = p.map { if (it.faltaResponsable) it.copy(responsableId = 9) else it }
        assertNull(MinutaRules.loQueFalta(completa))
        // Uno agregado a mano y dejado en blanco tampoco se reparte.
        assertEquals(completa.size to "Hay un acuerdo sin texto. Escríbelo o quítalo.", MinutaRules.loQueFalta(completa + MinutaRules.acuerdoAMano("Bodega").copy(responsableId = 9)))
        // Quitado, ya no estorba.
        assertNull(MinutaRules.loQueFalta(p.mapIndexed { i, x -> if (i == 1) x.copy(incluir = false) else x }))
        // Una lección en blanco no se manda, pero no detiene.
        assertNull(MinutaRules.loQueFalta(listOf(MinutaRules.Propuesta(incluir = true, tipo = "LECCION", descripcion = ""))))
    }

    @Test
    fun `un acuerdo a mano nace marcado, con actividad y en el asunto que se esta viendo`() {
        val a = MinutaRules.acuerdoAMano("Bodega")
        assertTrue(a.incluir && a.crearActividad && a.tipo == "ACUERDO" && a.asunto == "Bodega")
        val m = MinutaDto(acuerdos = listOf(AcuerdoMinutaDto(descripcion = "Pedir la fibra", asunto = "Bodega")))
        assertEquals("Bodega", MinutaRules.propuestasDe(m).single().asunto)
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

    // ── Un acuerdo del borrador, en su renglón ──

    @Test fun `el renglon dice quien, para cuando y si urge`() {
        val p = MinutaRules.Propuesta(incluir = true, tipo = "ACUERDO", descripcion = "Pedir el rack", responsableId = 7, fechaCompromiso = "2026-12-18", prioridad = "alta")
        assertEquals("David · vie 18 dic · prioridad alta", MinutaRules.lineaDe(p, "David Salas"))
        assertEquals("David · sin fecha", MinutaRules.lineaDe(p.copy(fechaCompromiso = "", prioridad = "media"), "David Salas"))
        assertEquals(null, MinutaRules.lineaDe(p.copy(responsableId = null), null))
    }

    @Test fun `entre quienes dudo la IA van primero, sin quien ya se eligio`() {
        val p = MinutaRules.Propuesta(
            incluir = true, tipo = "ACUERDO", descripcion = "x", responsableId = 2,
            candidatos = listOf(ReferenciaMinutaDto(2, "Luis Vega"), ReferenciaMinutaDto(9, "Luis Ruiz"), ReferenciaMinutaDto(null, "Luis")),
        )
        assertEquals(setOf(9L), MinutaRules.quiza(p))
        assertEquals("En la reunión dijeron «Luis»", MinutaRules.loQueDijeron(p.copy(responsableId = null, textoResponsable = "Luis")))
        assertEquals(null, MinutaRules.loQueDijeron(p.copy(textoResponsable = "Luis")))
    }

    // ── Corregir uno guardado ──

    @Test fun `corregir un acuerdo cambia a quien le toca y el dia, y una leccion solo su texto`() {
        assertEquals(EditarAcuerdoRequest(descripcion = "Pedir el rack", responsableId = 7, fechaCompromiso = "2026-12-20"), MinutaRules.cuerpoDeCorreccion("ACUERDO", " Pedir el rack ", 7, "2026-12-20"))
        assertEquals(EditarAcuerdoRequest(descripcion = "Pedir el rack", responsableId = 7), MinutaRules.cuerpoDeCorreccion("ACUERDO", "Pedir el rack", 7, ""))
        assertEquals(EditarAcuerdoRequest(descripcion = "Medir antes"), MinutaRules.cuerpoDeCorreccion("LECCION", "Medir antes", 7, "2026-12-20"))
    }

    // ── Notas por tramo ──

    @Test fun `cada tramo dice de que minuto a cual y que se oyo`() {
        val tramos = MinutaRules.tramos(
            listOf(
                NotasGuardadasDto(
                    desde = 1, hasta = 4, inicioMs = 0, finMs = 240_000,
                    notas = NotasTramoDto(
                        temas = listOf(NotaTemaDto("Rack del MDF", listOf("Falta espacio", " "))),
                        decisiones = listOf("Va en el cuarto nuevo"),
                        acuerdos = listOf(NotaAcuerdoDto("Pedir el rack", "David", "2026-12-18", "alta"), NotaAcuerdoDto("Medir el cuarto")),
                        pendientes = listOf("Confirmar el horario"),
                        riesgos = listOf("Que llegue tarde"),
                    ),
                ),
                NotasGuardadasDto(desde = 5, hasta = 8, notas = NotasTramoDto()),
            ),
        )
        assertEquals("0 s a 4 min", tramos[0].rango)
        assertEquals(listOf("Rack del MDF" to listOf("Falta espacio")), tramos[0].temas)
        assertEquals(
            listOf(
                MinutaRules.Marca("Decisión", "Va en el cuarto nuevo", null),
                MinutaRules.Marca("Acuerdo", "Pedir el rack", "David · vie 18 dic · prioridad alta"),
                MinutaRules.Marca("Acuerdo", "Medir el cuarto", "sin responsable"),
                MinutaRules.Marca("Pendiente", "Confirmar el horario", null),
                MinutaRules.Marca("Riesgo", "Que llegue tarde", null),
            ),
            tramos[0].marcas,
        )
        assertFalse(tramos[0].vacio)
        // Sin horas (minuta con texto pegado) se dice qué partes son; sin nada de trabajo, se dice.
        assertEquals("Parte 5 a 8", tramos[1].rango)
        assertTrue(tramos[1].vacio)
    }
}
