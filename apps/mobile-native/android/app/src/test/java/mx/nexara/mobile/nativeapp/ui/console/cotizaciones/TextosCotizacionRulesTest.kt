package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionItemGuardadoDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionRedactadaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionVersionDto
import mx.nexara.mobile.nativeapp.data.api.ObjetivoRedactadoDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaCompletaDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaContenidoDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaPartidaDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.TextosCotizacionRules.Bloque
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.TextosCotizacionRules.Textos
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Los textos de la propuesta y las plantillas (espejo de `TextosCotizacionRulesTests.swift`). */
class TextosCotizacionRulesTest {
    private val hoy = LocalDate.of(2026, 12, 24)
    private val modelo = "Entrada.\n\nBeneficios:\n1. Uno\n2. Dos\n\nCierre:\nFin."
    private val paquete = Bloque("paquete:bala", "Cámara bala", parametros = mapOf("n" to 8.0))
    private val borrador = Borrador(cliente = Cliente(5, "Bodega Norte"), partidas = listOf(Partida(1, "Cámara", precioCentavos = 10_000)))

    @Test
    fun `el objetivo se lee por partes y se vuelve a escribir igual`() {
        val t = TextosCotizacionRules.leerObjetivo(modelo)
        assertEquals(Textos("Entrada.", "Uno\nDos", "Fin."), t)
        assertEquals(modelo, TextosCotizacionRules.escribirObjetivo(t))
        assertEquals("", TextosCotizacionRules.escribirObjetivo(Textos()))
    }

    @Test
    fun `lee objetivos viejos escritos a mano`() {
        assertEquals(Textos("Solo esto.\n\nY esto."), TextosCotizacionRules.leerObjetivo("Solo esto.\r\n\r\n\r\nY esto."))
        val t = TextosCotizacionRules.leerObjetivo("Entrada\n1) Uno que\nsigue\n- Dos\n\nCon esto termina")
        assertEquals(Textos("Entrada", "Uno que sigue\nDos", "Con esto termina"), t)
        assertEquals("Conclusión cuenta como cierre", "Listo", TextosCotizacionRules.leerObjetivo("Hola\nConclusión:\nListo").cierre)
    }

    @Test
    fun `los apartados van y vuelven con sus parametros y sin los vacios`() {
        val crudos = listOf(
            mapOf("clave" to "libre-1", "titulo" to " Uno ", "texto" to null, "vinetas" to listOf("a", " ", "b"), "parametros" to mapOf("n" to 2.0)),
            mapOf("titulo" to "", "texto" to "", "vinetas" to "x\ny"),
        )
        val b = TextosCotizacionRules.leerBloques(crudos)
        assertEquals(listOf("libre-1", "libre-2"), b.map { it.clave })
        assertEquals("x\ny", b[1].vinetas)
        val api = TextosCotizacionRules.bloquesParaApi(b + Bloque("libre-9", "  "))
        assertEquals(2, api.size)
        assertEquals(mapOf("clave" to "libre-1", "titulo" to "Uno", "texto" to "", "vinetas" to listOf("a", "b"), "parametros" to mapOf("n" to 2.0)), api[0])
    }

    @Test
    fun `agregar cambiar y quitar un apartado`() {
        val uno = TextosCotizacionRules.conBloqueNuevo(Textos(bloques = listOf(Bloque("libre-2"))))
        assertEquals(listOf("libre-2", "libre-3"), uno.bloques.map { it.clave })
        val dos = TextosCotizacionRules.conBloque(uno, Bloque("libre-3", "Pruebas"))
        assertEquals("Pruebas", dos.bloques[1].titulo)
        assertEquals(listOf("libre-3"), TextosCotizacionRules.sinBloque(dos, "libre-2").bloques.map { it.clave })
    }

    @Test
    fun `el resumen dice si hay textos y lo de un paquete no cuenta`() {
        assertEquals("Sin escribir: el PDF lleva el texto general", TextosCotizacionRules.resumen(Textos(bloques = listOf(paquete))))
        assertEquals("Alcance ejecutivo y 1 apartado", TextosCotizacionRules.resumen(Textos(intro = "x", bloques = listOf(Bloque("a", "T")))))
        assertEquals("2 apartados", TextosCotizacionRules.resumen(Textos(bloques = listOf(Bloque("a", "T"), Bloque("b", "T")))))
    }

    @Test
    fun `lo redactado reemplaza los textos respeta el titulo y el paquete y se deshace`() {
        val antes = borrador.copy(
            proyecto = "Mi título",
            textos = Textos(intro = "Mío", bloques = listOf(Bloque("libre-1", "Mío"), paquete)),
            opciones = mapOf("secciones" to mapOf("objetivo" to false, "firma" to true), "carta" to "x"),
        )
        val r = CotizacionRedactadaDto(
            "ia", "Otro", ObjetivoRedactadoDto("Entrada", listOf("Uno", "Dos"), "Fin"),
            listOf(mapOf("clave" to "ia:x", "titulo" to "T", "texto" to "t", "vinetas" to emptyList<String>())),
        )
        val n = TextosCotizacionRules.conRedaccion(antes, r)
        assertEquals("Mi título", n.proyecto)
        assertEquals("Uno\nDos", n.textos.beneficios)
        assertEquals(listOf("ia:x", "paquete:bala"), n.textos.bloques.map { it.clave })
        assertEquals(mapOf("objetivo" to true, "firma" to true, "alcance" to true), n.opciones!!["secciones"])
        assertEquals("x", n.opciones!!["carta"])
        assertEquals(antes, TextosCotizacionRules.deshacer(n, antes))
        assertEquals("Otro", TextosCotizacionRules.conRedaccion(borrador, r).proyecto)
        assertNull("sin opciones rigen las de siempre", TextosCotizacionRules.conRedaccion(borrador, r).opciones)
    }

    private val plantilla = PlantillaCompletaDto(
        3, "CCTV",
        PlantillaContenidoDto(
            segmento = "RESIDENCIAL", projectName = "Nave", scope = "", objetivo = modelo, note = "Garantía:\nUn año", depositPercent = 60.0, currency = "MXN",
            alcanceBloques = listOf(mapOf("clave" to "libre-1", "titulo" to "Uno")), opciones = mapOf("carta" to "x"),
            items = listOf(PlantillaPartidaDto("NVR", unit = "Pieza", qty = 2.0, unitPrice = 99.99, discount = 5.0, tax = 16.0, grupo = "EQUIPOS", imagenUrl = "/i.png"), PlantillaPartidaDto(" ")),
        ),
    )

    @Test
    fun `una plantilla llena todo menos el cliente y viaja al guardar`() {
        val b = TextosCotizacionRules.conPlantilla(borrador, plantilla)
        assertEquals("Bodega Norte", b.cliente?.nombre)
        assertEquals(1, b.partidas.size)
        assertEquals(9_999L, b.partidas[0].precioCentavos)
        val c = NuevaCotizacionRules.cuerpo(b, hoy)
        assertEquals("RESIDENCIAL", c.segmento)
        assertEquals("Nave", c.projectName)
        assertEquals(60, c.depositPercent)
        assertEquals(modelo, c.objetivo)
        assertEquals("Garantía:\nUn año", c.note)
        assertNull(c.scope)
        assertEquals(1, c.alcanceBloques?.size)
        assertEquals(mapOf("carta" to "x"), c.opciones)
        assertEquals("EQUIPOS", c.items[0].grupo)
        assertEquals("/i.png", c.items[0].imagenUrl)
        assertEquals(5, c.items[0].discount)
    }

    @Test
    fun `sin plantilla ni textos el cuerpo es el de siempre`() {
        val c = NuevaCotizacionRules.cuerpo(borrador, hoy)
        assertEquals(NuevaCotizacionRules.SEGMENTO, c.segmento)
        assertNull(c.objetivo)
        assertNull(c.alcanceBloques)
        assertNull(c.opciones)
        assertNull(c.note)
    }

    @Test
    fun `una plantilla sin partidas conserva las mias`() {
        val sin = plantilla.copy(contenido = plantilla.contenido!!.copy(items = emptyList(), projectName = ""))
        val b = TextosCotizacionRules.conPlantilla(borrador.copy(proyecto = "Mío"), sin)
        assertEquals("Cámara", b.partidas[0].nombre)
        assertEquals("Mío", b.proyecto)
        assertNull(TextosCotizacionRules.problemaDePlantilla(sin))
        assertNotNull(TextosCotizacionRules.problemaDePlantilla(PlantillaCompletaDto(1)))
    }

    @Test
    fun `una plantilla en dolares deja la cotizacion en dolares`() {
        val enDolares = plantilla.copy(contenido = plantilla.contenido!!.copy(currency = "USD"))
        assertNull(TextosCotizacionRules.problemaDePlantilla(enDolares))
        val b = TextosCotizacionRules.conPlantilla(borrador, enDolares)
        assertEquals("USD", NuevaCotizacionRules.cuerpo(b, hoy).currency)
        assertEquals(9_999L, b.partidas[0].precioCentavos)
        assertEquals("la de pesos regresa a pesos", "MXN", NuevaCotizacionRules.cuerpo(TextosCotizacionRules.conPlantilla(b, plantilla), hoy).currency)
        val sinPartidas = enDolares.copy(contenido = enDolares.contenido!!.copy(items = emptyList()))
        assertEquals("mis precios en pesos no se vuelven dólares", "MXN", NuevaCotizacionRules.cuerpo(TextosCotizacionRules.conPlantilla(borrador, sinPartidas), hoy).currency)
        assertEquals("USD", TextosCotizacionRules.conPlantilla(Borrador(), sinPartidas).moneda)
        assertEquals("Sin partidas · En dólares", TextosCotizacionRules.detalleDePlantilla(PlantillaCotizacionDto(1, currency = "USD")))
        assertEquals("Sin partidas", TextosCotizacionRules.detalleDePlantilla(PlantillaCotizacionDto(1)))
    }

    @Test
    fun `cambiar de moneda no toca precios ni condiciones y el tipo de cambio se guarda aparte`() {
        val r = NuevaCotizacionRules
        val b = r.conDolares(borrador.copy(opciones = mapOf("carta" to "x")), true)
        assertEquals(borrador.partidas, b.partidas)
        assertFalse(r.condicionesCambiadas(b))
        assertEquals("Cambiar la moneda no convierte los precios", r.textoDolares(b))
        assertNull(r.conDolares(b, false).moneda)
        val n = r.conTipoCambio(b, "  DOF  del día de pago ")
        assertEquals("DOF del día de pago", r.tipoCambio(n))
        assertEquals(mapOf("carta" to "x", "tipoCambioNota" to "DOF del día de pago"), r.cuerpo(n, hoy).opciones)
        assertEquals("sin cambio no inventa opciones", borrador, r.conTipoCambio(borrador, " "))
    }

    @Test
    fun `avisa que se reemplaza y rotula la plantilla`() {
        assertNull(TextosCotizacionRules.loQueReemplaza(Borrador(), true))
        assertNull(TextosCotizacionRules.loQueReemplaza(borrador, false))
        assertTrue(TextosCotizacionRules.loQueReemplaza(borrador, true)!!.contains("partidas"))
        assertTrue(TextosCotizacionRules.loQueReemplaza(borrador.copy(textos = Textos("x")), false)!!.contains("textos"))
        assertEquals("2 partidas · Nave", TextosCotizacionRules.detalleDePlantilla(PlantillaCotizacionDto(1, "a", true, 2, "Nave")))
        assertEquals("Sin partidas", TextosCotizacionRules.detalleDePlantilla(PlantillaCotizacionDto(1, "a", false, 0, " ")))
        assertEquals("Mi plantilla", TextosCotizacionRules.nombreDePlantilla("  Mi   plantilla "))
        assertNull(TextosCotizacionRules.nombreDePlantilla(" a "))
    }

    @Test
    fun `al editar solo viajan los textos que cambiaron`() {
        val d = CotizacionDetalleDto(
            id = 9, clientName = "Bodega", items = listOf(CotizacionItemGuardadoDto(id = 1, name = "Cámara", qty = "1", unitPrice = "100")),
            objetivo = "Entrada\n- suelto", alcanceBloques = listOf(mapOf("clave" to "libre-1", "titulo" to "Uno")), opciones = mapOf("carta" to "x"),
        )
        val o = EditarCotizacionRules.borradorDe(d)
        assertFalse(EditarCotizacionRules.hayCambios(o, o))
        val igual = EditarCotizacionRules.cuerpo(d, o, o.copy(proyecto = "Nuevo"), hoy)
        assertNull(igual.objetivo)
        assertNull(igual.alcanceBloques)
        assertNull(igual.opciones)
        val c = EditarCotizacionRules.cuerpo(d, o, o.copy(textos = Textos()), hoy)
        assertEquals("vaciarlo regresa al texto general", "", c.objetivo)
        assertEquals(emptyList<Any>(), c.alcanceBloques)
        assertNull(c.items)
    }

    @Test
    fun `las versiones dicen el total y quien la cambio`() {
        val v = CotizacionVersionDto(2, "Edición sobre Enviada", "2026-12-24T15:00:00Z", CotizacionPersonaDto(nombre = "Ana"), "NEX", "556.8")
        assertTrue(TextosCotizacionRules.tituloDeVersion(v).startsWith("Versión 2 · $556.80"))
        assertEquals("Edición sobre Enviada · 24 dic · Ana", TextosCotizacionRules.detalleDeVersion(v, "24 dic"))
    }
}
