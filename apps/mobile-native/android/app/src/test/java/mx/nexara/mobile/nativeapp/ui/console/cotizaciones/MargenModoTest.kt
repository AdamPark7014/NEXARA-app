package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CrearCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.ValoresPorOmisionDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaBody
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.FilaTotal
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * El margen general antes o después del IVA (decisión de Adam, 05-12-2026): el selector de «Nueva cotización», lo que viaja a la API, cómo se leen las
 * respuestas nuevas y las viejas (sin `marginMode`) y qué renglones muestra el desglose en cada modo. La app no calcula nada: todo importe sale de la API.
 */
class MargenModoTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val hoy = LocalDate.of(2026, 12, 5)

    private val borrador = Borrador(
        cliente = Cliente(7, "Clínica Santa Elena"),
        partidas = listOf(Partida(1, "Cámara IP 4 MP", cantidad = 2, precioCentavos = 100_000)),
    )

    // ── El modo y sus textos ────────────────────────────────────────────────

    @Test fun `los textos del selector son los de Adam y las claves las de la API`() {
        assertEquals(listOf("Margen antes del IVA", "Margen después del IVA"), MargenModo.entries.map { it.etiqueta })
        assertEquals(listOf("ANTES_IVA", "DESPUES_IVA"), MargenModo.entries.map { it.clave })
        // Por omisión, antes del IVA: así nace una cotización nueva.
        assertEquals(MargenModo.ANTES_IVA, MargenModo.NUEVA)
    }

    @Test fun `una cotizacion guardada sin marginMode o con otra cosa se trata como despues del IVA`() {
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.deApi(null))
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.deApi(""))
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.deApi("antes_iva"))
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.deApi("OTRO"))
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.deApi("DESPUES_IVA"))
        assertEquals(MargenModo.ANTES_IVA, MargenModo.deApi("ANTES_IVA"))
        // La ficha lo lee igual.
        assertEquals(MargenModo.DESPUES_IVA, CotizacionesRules.modoMargen(CotizacionDetalleDto()))
        assertEquals(MargenModo.ANTES_IVA, CotizacionesRules.modoMargen(CotizacionDetalleDto(marginMode = "ANTES_IVA")))
        // valores-por-omision: solo lo reconocible cuenta como sugerencia.
        assertNull(MargenModo.conocido(null))
        assertNull(MargenModo.conocido("OTRO"))
        assertEquals(MargenModo.DESPUES_IVA, MargenModo.conocido("DESPUES_IVA"))
    }

    // ── El selector y lo que se manda ───────────────────────────────────────

    @Test fun `sin elegir rige lo que sugiere la API y, sin eso, antes del IVA`() {
        assertEquals(MargenModo.ANTES_IVA, NuevaCotizacionRules.modoDe(borrador))
        val sugiere = NuevaCotizacionRules.valoresDe(ValoresPorOmisionDto(marginMode = "DESPUES_IVA"))
        assertEquals(MargenModo.DESPUES_IVA, sugiere.modoMargen)
        assertEquals(MargenModo.DESPUES_IVA, NuevaCotizacionRules.modoDe(borrador, sugiere))
        // Lo que elige quien cotiza manda sobre lo que sugiere la API.
        val elegido = borrador.copy(modoMargen = MargenModo.ANTES_IVA)
        assertEquals(MargenModo.ANTES_IVA, NuevaCotizacionRules.modoDe(elegido, sugiere))
    }

    @Test fun `el selector cambia el modo y un segundo toque sobre el mismo no hace nada`() {
        val cambiado = NuevaCotizacionRules.conModoMargen(borrador, MargenModo.DESPUES_IVA)
        assertNotNull(cambiado)
        assertEquals(MargenModo.DESPUES_IVA, cambiado!!.modoMargen)
        assertEquals(MargenModo.DESPUES_IVA, NuevaCotizacionRules.modoDe(cambiado))
        // Doble toque: ya rige ese modo, no hay cambio y por tanto no se pide otro cálculo.
        assertNull(NuevaCotizacionRules.conModoMargen(cambiado, MargenModo.DESPUES_IVA))
        // Elegir el que ya rige por omisión tampoco cambia nada.
        assertNull(NuevaCotizacionRules.conModoMargen(borrador, MargenModo.ANTES_IVA))
        // Y se puede volver.
        assertEquals(MargenModo.ANTES_IVA, NuevaCotizacionRules.conModoMargen(cambiado, MargenModo.ANTES_IVA)!!.modoMargen)
        // Las partidas y el cliente no se tocan.
        assertEquals(borrador.partidas, cambiado.partidas)
        assertEquals(borrador.cliente, cambiado.cliente)
    }

    @Test fun `el modo elegido viaja en la vista previa y al guardar, igual en las dos`() {
        val despues = NuevaCotizacionRules.conModoMargen(borrador, MargenModo.DESPUES_IVA)!!
        assertEquals("DESPUES_IVA", NuevaCotizacionRules.cuerpoVistaPrevia(despues)!!.marginMode)
        assertEquals("DESPUES_IVA", NuevaCotizacionRules.cuerpo(despues, hoy).marginMode)
        val antes = NuevaCotizacionRules.conModoMargen(despues, MargenModo.ANTES_IVA)!!
        assertEquals("ANTES_IVA", NuevaCotizacionRules.cuerpoVistaPrevia(antes)!!.marginMode)
        assertEquals("ANTES_IVA", NuevaCotizacionRules.cuerpo(antes, hoy).marginMode)
        // Lo que sugirió la API viaja explícito aunque nadie toque el selector.
        val valores = NuevaCotizacionRules.valoresDe(ValoresPorOmisionDto(marginMode = "ANTES_IVA"))
        assertEquals("ANTES_IVA", NuevaCotizacionRules.cuerpoVistaPrevia(borrador, valores)!!.marginMode)
        assertEquals("ANTES_IVA", NuevaCotizacionRules.cuerpo(borrador, hoy, valores).marginMode)
        // Sin partidas no hay vista previa, con o sin modo elegido.
        assertNull(NuevaCotizacionRules.cuerpoVistaPrevia(Borrador(modoMargen = MargenModo.DESPUES_IVA)))
    }

    @Test fun `sin que nadie lo diga el campo no viaja y una API vieja no se entera`() {
        val previa = NuevaCotizacionRules.cuerpoVistaPrevia(borrador)!!
        val guardado = NuevaCotizacionRules.cuerpo(borrador, hoy)
        assertNull(previa.marginMode)
        assertNull(guardado.marginMode)
        assertFalse(moshi.adapter(VistaPreviaBody::class.java).toJson(previa).contains("marginMode"))
        assertFalse(moshi.adapter(CrearCotizacionBody::class.java).toJson(guardado).contains("marginMode"))
        // Y cuando sí viaja, con el nombre de la API y como texto.
        val conModo = NuevaCotizacionRules.cuerpo(borrador.copy(modoMargen = MargenModo.DESPUES_IVA), hoy)
        assertTrue(moshi.adapter(CrearCotizacionBody::class.java).toJson(conModo).contains("\"marginMode\":\"DESPUES_IVA\""))
        val conModoPrevia = NuevaCotizacionRules.cuerpoVistaPrevia(borrador.copy(modoMargen = MargenModo.ANTES_IVA))!!
        assertTrue(moshi.adapter(VistaPreviaBody::class.java).toJson(conModoPrevia).contains("\"marginMode\":\"ANTES_IVA\""))
    }

    // ── Lo que contesta la API ──────────────────────────────────────────────

    private val vistaPrevia = moshi.adapter(VistaPreviaDto::class.java)

    /** 2 × $1,000 con margen de 20 % ANTES del IVA: subtotal 2,400 (con margen), IVA 384 sobre eso, total 2,784 (el mismo que después del IVA). */
    private val respuestaAntes = """{"conIva":true,"marginMode":"ANTES_IVA","subtotal":2400,"discountTotal":0,"taxTotal":384,"iepsTotal":0,"retentionTotal":0,
        "baseConImpuestos":2320,"marginPercent":20,"marginAmount":464,"marginSubtotalAmount":400,"total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392}"""

    /** Lo mismo DESPUÉS del IVA: subtotal 2,000 e IVA 320 sin margen, y el margen (464) se suma al final. */
    private val respuestaDespues = """{"conIva":true,"marginMode":"DESPUES_IVA","subtotal":2000,"discountTotal":0,"taxTotal":320,"iepsTotal":0,"retentionTotal":0,
        "baseConImpuestos":2320,"marginPercent":20,"marginAmount":464,"marginSubtotalAmount":0,"total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392}"""

    /** Una API vieja: sin `marginMode` ni `marginSubtotalAmount`. */
    private val respuestaVieja = """{"conIva":true,"subtotal":2000,"discountTotal":0,"taxTotal":320,"iepsTotal":0,"retentionTotal":0,
        "baseConImpuestos":2320,"marginPercent":20,"marginAmount":464,"total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392}"""

    @Test fun `la vista previa decodifica los campos nuevos y tambien una respuesta vieja sin ellos`() {
        val nueva = vistaPrevia.fromJson(respuestaAntes)!!
        assertEquals("ANTES_IVA", nueva.marginMode)
        assertEquals("400", nueva.marginSubtotalAmount)
        assertEquals("2784", nueva.total)
        // Conserva todo lo que ya traía.
        assertEquals("2400", nueva.subtotal)
        assertEquals("384", nueva.taxTotal)
        assertEquals("464", nueva.marginAmount)
        assertEquals("20", nueva.marginPercent)
        val vieja = vistaPrevia.fromJson(respuestaVieja)!!
        assertNull(vieja.marginMode)
        assertNull(vieja.marginSubtotalAmount)
        assertEquals("2784", vieja.total)
        // Y un cuerpo vacío no truena: todo es opcional.
        assertNull(vistaPrevia.fromJson("{}")!!.marginMode)
        assertEquals(
            MargenModo.ANTES_IVA,
            moshi.adapter(ValoresPorOmisionDto::class.java).fromJson("""{"marginPercent":20,"marginMode":"ANTES_IVA","depositPercent":50}""")!!.let { MargenModo.conocido(it.marginMode) },
        )
        assertNull(moshi.adapter(ValoresPorOmisionDto::class.java).fromJson("""{"marginPercent":20,"depositPercent":50}""")!!.marginMode)
    }

    // ── El desglose de la pantalla Nueva cotización ─────────────────────────

    @Test fun `antes del IVA el desglose no trae renglon de margen y lo dice en una nota tenue`() {
        val filas = NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaAntes))!!
        assertEquals(
            listOf(
                FilaTotal("Subtotal (con margen 20 %)", 240_000L),
                FilaTotal("IVA 16 %", 38_400L),
                FilaTotal("Total", 278_400L, destacada = true),
                FilaTotal("Anticipo 50 %", 139_200L),
                FilaTotal("Incluye margen 20 %", 40_000L, tenue = true),
            ),
            filas,
        )
        // Nunca «subtotal + IVA + margen»: no hay un renglón «Margen» que sumar.
        assertTrue(filas.none { it.etiqueta == "Margen 20 %" || it.etiqueta == "Margen" })
        // Lo que se suma (todo menos la nota) es exactamente el total que mandó la API.
        val suma = filas.filterNot { it.destacada || it.tenue || it.etiqueta.startsWith("Anticipo") }.sumOf { it.centavos }
        assertEquals(filas.first { it.destacada }.centavos, suma)
    }

    @Test fun `despues del IVA el desglose es el de siempre con su renglon Margen`() {
        val filas = NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaDespues))!!
        assertEquals(
            listOf(
                FilaTotal("Subtotal", 200_000L),
                FilaTotal("IVA 16 %", 32_000L),
                FilaTotal("Margen 20 %", 46_400L),
                FilaTotal("Total", 278_400L, destacada = true),
                FilaTotal("Anticipo 50 %", 139_200L),
            ),
            filas,
        )
        assertTrue(filas.none { it.tenue })
        // El total es el mismo en los dos modos.
        assertEquals(
            NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaAntes))!!.first { it.destacada }.centavos,
            filas.first { it.destacada }.centavos,
        )
    }

    @Test fun `una respuesta vieja sin marginMode se pinta igual que despues del IVA`() {
        assertEquals(
            NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaDespues)),
            NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaVieja)),
        )
    }

    @Test fun `antes del IVA descuento, IEPS y retenciones salen solo si valen algo y restan donde toca`() {
        val r = vistaPrevia.fromJson(
            """{"conIva":true,"marginMode":"ANTES_IVA","subtotal":2400,"discountTotal":100,"taxTotal":368,"iepsTotal":50,"retentionTotal":10,"marginPercent":20,
                "marginAmount":464,"marginSubtotalAmount":400,"total":2708,"depositPercent":0,"depositAmount":0,"balanceAmount":2708}""",
        )
        val filas = NuevaCotizacionRules.filasDeTotales(r)!!
        assertEquals(
            listOf(
                "Subtotal (con margen 20 %)" to 240_000L,
                "Descuento" to -10_000L,
                "IVA 16 %" to 36_800L,
                "IEPS" to 5_000L,
                "Retenciones" to -1_000L,
                "Total" to 270_800L,
                "Incluye margen 20 %" to 40_000L,
            ),
            filas.map { it.etiqueta to it.centavos },
        )
        assertEquals(filas.first { it.destacada }.centavos, filas.filterNot { it.destacada || it.tenue }.sumOf { it.centavos })
    }

    @Test fun `antes del IVA sin margen el subtotal va sin parentesis ni nota`() {
        val r = vistaPrevia.fromJson(
            """{"conIva":true,"marginMode":"ANTES_IVA","subtotal":2000,"discountTotal":0,"taxTotal":320,"marginAmount":0,"marginSubtotalAmount":0,"total":2320,
                "depositPercent":0,"depositAmount":0,"balanceAmount":2320}""",
        )
        assertEquals(listOf("Subtotal", "IVA 16 %", "Total"), NuevaCotizacionRules.filasDeTotales(r)!!.map { it.etiqueta })
    }

    @Test fun `sin total no se pinta una cuenta a medias en ningun modo`() {
        assertNull(NuevaCotizacionRules.filasDeTotales(vistaPrevia.fromJson(respuestaAntes)!!.copy(total = null)))
        assertNull(NuevaCotizacionRules.filasDeTotales(null))
    }

    // ── El desglose de la ficha de una cotización guardada ──────────────────

    private val detalle = moshi.adapter(CotizacionDetalleDto::class.java)

    @Test fun `la ficha antes del IVA muestra subtotal con margen e impuestos sin renglon de margen`() {
        val d = detalle.fromJson(
            """{"id":10,"marginMode":"ANTES_IVA","marginPercent":20,"subtotal":2400,"discountTotal":0,"taxTotal":384,"iepsTotal":0,"retentionTotal":0,"total":2784,"conIva":true}""",
        )!!
        assertEquals(
            listOf("Subtotal (con margen 20 %)" to "\$2,400.00", "Impuestos" to "\$384.00"),
            CotizacionesRules.renglonesDeImportes(d).map { it.etiqueta to it.valor },
        )
        // Subtotal + impuestos = total: el «Ajuste» que usa el modo de siempre no aparece.
        assertNull(CotizacionesRules.ajusteCentavos(d))
    }

    @Test fun `la ficha antes del IVA con descuento y retencion los resta y no los llama margen`() {
        val d = CotizacionDetalleDto(
            marginMode = "ANTES_IVA", marginPercent = "20", subtotal = "2400", discountTotal = "100", taxTotal = "368", iepsTotal = "50", retentionTotal = "10", total = "2708",
        )
        assertEquals(
            listOf(
                "Subtotal (con margen 20 %)" to "\$2,400.00",
                "Descuento" to "-\$100.00",
                "Impuestos" to "\$368.00",
                "IEPS" to "\$50.00",
                "Retenciones" to "-\$10.00",
            ),
            CotizacionesRules.renglonesDeImportes(d).map { it.etiqueta to it.valor },
        )
    }

    @Test fun `la ficha antes del IVA sin margen o sin IVA no inventa nada`() {
        val sinMargen = CotizacionDetalleDto(marginMode = "ANTES_IVA", marginPercent = "0", subtotal = "2000", taxTotal = "320", total = "2320")
        assertEquals("Subtotal", CotizacionesRules.renglonesDeImportes(sinMargen).first().etiqueta)
        val sinIva = CotizacionDetalleDto(marginMode = "ANTES_IVA", marginPercent = "20", subtotal = "2400", taxTotal = "0", total = "2400", conIva = false)
        assertEquals(
            listOf("Subtotal (con margen 20 %)" to "\$2,400.00", "Impuestos" to "Sin IVA (sin factura)"),
            CotizacionesRules.renglonesDeImportes(sinIva).map { it.etiqueta to it.valor },
        )
    }

    @Test fun `la ficha sin marginMode se ve como siempre, con su renglon Margen que cierra la cuenta`() {
        val d = detalle.fromJson("""{"id":11,"marginPercent":20,"subtotal":2000,"taxTotal":320,"total":2784,"conIva":true}""")!!
        assertNull(d.marginMode)
        assertEquals(
            listOf("Subtotal" to "\$2,000.00", "Impuestos" to "\$320.00", "Margen 20 %" to "\$464.00"),
            CotizacionesRules.renglonesDeImportes(d).map { it.etiqueta to it.valor },
        )
        // Cotización de antes, sin porcentaje: el sobrante se llama «Ajuste», como hoy.
        val sinPct = CotizacionDetalleDto(subtotal = "100", taxTotal = "16", total = "139.2")
        assertEquals("Ajuste", CotizacionesRules.renglonesDeImportes(sinPct).last().etiqueta)
        // Y con DESPUES_IVA explícito, lo mismo que sin el campo.
        assertEquals(CotizacionesRules.renglonesDeImportes(d), CotizacionesRules.renglonesDeImportes(d.copy(marginMode = "DESPUES_IVA")))
    }
}
