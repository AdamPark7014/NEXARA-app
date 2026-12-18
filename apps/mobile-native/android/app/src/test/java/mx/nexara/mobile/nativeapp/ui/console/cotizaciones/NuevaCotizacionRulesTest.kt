package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto
import mx.nexara.mobile.nativeapp.data.api.CrearCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Nueva cotización» desde el teléfono. Lo que no puede fallar: que el cuerpo que viaja a `POST cotizaciones` sea el que la API entiende
 * (tipos de cada campo, valores por omisión de la web), que la búsqueda de clientes ignore acentos, que el dinero se cuente en centavos
 * y que no se pueda guardar sin cliente ni partidas.
 */
class NuevaCotizacionRulesTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private val padron = listOf(
        CotizacionClienteDto(id = 1, name = "Clínica Santa Elena", legalName = "Servicios Médicos Santa Elena SA de CV", billingEmail = "pagos@santaelena.test", billingPhone = "222 555 0101", status = "Activo"),
        CotizacionClienteDto(id = 2, name = "Hotel Casa Azul", legalName = null, status = "Activo"),
        CotizacionClienteDto(id = 3, name = "Corporativo Atlixco", status = "Activo"),
        CotizacionClienteDto(id = 4, name = "Bodega Vieja", status = "Inactivo"),
        CotizacionClienteDto(id = 5, name = "Álvaro Obregón Residencial", status = null),
    )

    // ── Clientes ────────────────────────────────────────────────────────────

    @Test fun `la busqueda de clientes ignora acentos, mayusculas y busca tambien en la razon social`() {
        assertEquals(listOf(1L), NuevaCotizacionRules.filtrarClientes(padron, "clinica").map { it.id })
        assertEquals(listOf(1L), NuevaCotizacionRules.filtrarClientes(padron, "SERVICIOS medicos").map { it.id })
        assertEquals(listOf(5L), NuevaCotizacionRules.filtrarClientes(padron, "alvaro").map { it.id })
        assertEquals(emptyList<Long>(), NuevaCotizacionRules.filtrarClientes(padron, "zzz").map { it.id })
    }

    @Test fun `sin texto salen los activos por orden alfabetico y los inactivos nunca`() {
        val ids = NuevaCotizacionRules.filtrarClientes(padron, "").map { it.id }
        assertEquals(listOf(5L, 1L, 3L, 2L), ids)
        assertFalse(4L in ids)
        assertEquals(2, NuevaCotizacionRules.filtrarClientes(padron, "", max = 2).size)
    }

    @Test fun `solo el nombre se ofrece con 2 letras o mas y si no existe exacto`() {
        assertTrue(NuevaCotizacionRules.puedeUsarSoloNombre("Taller Nuevo", padron))
        assertFalse(NuevaCotizacionRules.puedeUsarSoloNombre("T", padron))
        assertFalse(NuevaCotizacionRules.puedeUsarSoloNombre("  ", padron))
        assertFalse(NuevaCotizacionRules.puedeUsarSoloNombre("hotel casa azul", padron))
        val c = NuevaCotizacionRules.clienteSoloNombre("  Taller   Nuevo ")
        assertEquals("Taller Nuevo", c.nombre)
        assertTrue(c.sinAlta)
        assertNull(c.id)
    }

    @Test fun `el cliente del padron trae su razon social, correo y telefono`() {
        val c = NuevaCotizacionRules.clienteDe(padron[0])
        assertEquals(1L, c.id)
        assertFalse(c.sinAlta)
        assertEquals("Servicios Médicos Santa Elena SA de CV", c.razonSocial)
        assertEquals("pagos@santaelena.test", c.correo)
        assertEquals("222 555 0101", c.telefono)
        assertEquals("Cliente #9", NuevaCotizacionRules.clienteDe(CotizacionClienteDto(id = 9, name = "  ")).nombre)
    }

    @Test fun `un correo mal escrito del padron no viaja porque la API lo rechazaria`() {
        assertEquals("pagos@santaelena.test", NuevaCotizacionRules.clienteDe(padron[0]).correo)
        assertNull(NuevaCotizacionRules.clienteDe(padron[0].copy(billingEmail = "pagos@santaelena")).correo)
        assertNull(NuevaCotizacionRules.clienteDe(padron[0].copy(billingEmail = "no es correo")).correo)
        assertNull(NuevaCotizacionRules.clienteDe(padron[0].copy(billingEmail = "  ")).correo)
    }

    // ── Partidas ────────────────────────────────────────────────────────────

    /** Forma real de una sugerencia de `GET cotizaciones/partidas-frecuentes` (importes como número, con campos que la app no declara). */
    private val frecuente: PartidaFrecuenteDto = moshi.adapter(PartidaFrecuenteDto::class.java).fromJson(
        """{"name":"Cámara IP bala 4 MP","description":"Exterior IP67","brand":"Hikvision","model":"DS-2CD2043","unit":"Pieza","unitCost":820.5,"unitPrice":1499,"imagenUrl":null,"grupo":"EQUIPOS","veces":7,"ultimaVez":"2026-11-20T10:00:00.000Z","costoDeHoy":{"costo":900}}""",
    )!!

    @Test fun `una partida frecuente conserva nombre, marca, modelo, unidad y precio de la ultima vez en centavos`() {
        val p = NuevaCotizacionRules.partidaDeFrecuente(frecuente, clave = 3)
        assertEquals("Cámara IP bala 4 MP", p.nombre)
        assertEquals("Hikvision", p.marca)
        assertEquals("DS-2CD2043", p.modelo)
        assertEquals("Pieza", p.unidad)
        assertEquals(149_900L, p.precioCentavos)
        assertEquals(82_050L, p.costoCentavos)
        assertEquals(7, p.veces)
        assertEquals(1, p.cantidad)
    }

    @Test fun `una partida a mano exige nombre, cantidad entera positiva y precio valido`() {
        val ok = NuevaCotizacionRules.partidaManual(1, "  Cable   UTP cat 6 ", "10", "1,234.50")
        assertNotNull(ok)
        assertEquals("Cable UTP cat 6", ok!!.nombre)
        assertEquals(10, ok.cantidad)
        assertEquals(123_450L, ok.precioCentavos)
        assertEquals(1_234_500L, ok.importeCentavos)
        assertNull(NuevaCotizacionRules.partidaManual(1, "  ", "1", "10"))
        assertNull(NuevaCotizacionRules.partidaManual(1, "X", "0", "10"))
        assertNull(NuevaCotizacionRules.partidaManual(1, "X", "1.5", "10"))
        assertNull(NuevaCotizacionRules.partidaManual(1, "X", "100000", "10"))
        assertNull(NuevaCotizacionRules.partidaManual(1, "X", "1", "abc"))
        assertNull(NuevaCotizacionRules.partidaManual(1, "X", "1", "10.999"))
    }

    @Test fun `cantidades, quitar y la clave siguiente`() {
        val a = Partida(1, "A", cantidad = 2, precioCentavos = 1_000)
        val b = Partida(2, "B", cantidad = 1, precioCentavos = 2_500)
        val ps = listOf(a, b)
        assertEquals(listOf(5, 1), NuevaCotizacionRules.conCantidad(ps, 1, 5).map { it.cantidad })
        assertEquals(1, NuevaCotizacionRules.conCantidad(ps, 1, 0).first().cantidad)
        assertEquals(NuevaCotizacionRules.MAX_CANTIDAD, NuevaCotizacionRules.conCantidad(ps, 1, 10_000_000).first().cantidad)
        assertEquals(listOf(2L), NuevaCotizacionRules.sinPartida(ps, 1).map { it.clave })
        assertEquals(3L, NuevaCotizacionRules.siguienteClave(ps))
        assertEquals(1L, NuevaCotizacionRules.siguienteClave(emptyList()))
        // El subtotal es cantidad × precio, en centavos y sin pasar por Double.
        assertEquals(4_500L, NuevaCotizacionRules.subtotalCentavos(ps))
        assertEquals("1 partida", NuevaCotizacionRules.textoPartidas(1))
        assertEquals("3 partidas", NuevaCotizacionRules.textoPartidas(3))
    }

    // ── Guardar ─────────────────────────────────────────────────────────────

    @Test fun `no se puede guardar sin cliente ni sin partidas y la frase dice que falta`() {
        val ps = listOf(Partida(1, "A", precioCentavos = 100))
        assertEquals("Elige el cliente", NuevaCotizacionRules.faltante(Borrador()))
        assertEquals("Elige el cliente", NuevaCotizacionRules.faltante(Borrador(partidas = ps)))
        assertEquals("Agrega al menos una partida", NuevaCotizacionRules.faltante(Borrador(cliente = Cliente(1, "X"))))
        assertEquals("Hay una partida sin nombre", NuevaCotizacionRules.faltante(Borrador(cliente = Cliente(1, "X"), partidas = listOf(Partida(1, " ")))))
        assertNull(NuevaCotizacionRules.faltante(Borrador(cliente = Cliente(1, "X"), partidas = ps)))
        assertTrue(NuevaCotizacionRules.puedeGuardar(Borrador(cliente = Cliente(1, "X"), partidas = ps)))
        assertFalse(NuevaCotizacionRules.puedeGuardar(Borrador()))
    }

    @Test fun `el boton dice cuando ademas se pide revision`() {
        assertEquals("Guardar borrador", NuevaCotizacionRules.textoBoton(Borrador()))
        assertEquals("Guardar y pedir revisión", NuevaCotizacionRules.textoBoton(Borrador(revisorId = 7)))
    }

    private val hoy = LocalDate.of(2026, 12, 4)

    @Test fun `el cuerpo lleva los valores por omision de la web y las partidas con los tipos que pide la API`() {
        val b = Borrador(
            cliente = NuevaCotizacionRules.clienteDe(padron[0]),
            proyecto = "  CCTV recepción ",
            partidas = listOf(
                NuevaCotizacionRules.partidaDeFrecuente(frecuente, 1).copy(cantidad = 6),
                NuevaCotizacionRules.partidaManual(2, "Mano de obra", "1", "2500")!!,
            ),
        )
        val cuerpo = NuevaCotizacionRules.cuerpo(b, hoy)
        assertEquals("COMERCIAL", cuerpo.segmento)
        assertEquals(1L, cuerpo.salesClientId)
        assertNull(cuerpo.clienteSinAlta)
        assertEquals("Clínica Santa Elena", cuerpo.clientName)
        assertEquals("CCTV recepción", cuerpo.projectName)
        assertEquals("2026-12-04", cuerpo.issueDate)
        assertEquals("2026-12-19", cuerpo.validUntil)
        assertEquals(50, cuerpo.depositPercent)
        assertEquals(20.0, cuerpo.marginPercent!!, 0.0)
        assertEquals("MXN", cuerpo.currency)
        assertEquals(true, cuerpo.conIva)
        assertEquals(2, cuerpo.items.size)
        val p = cuerpo.items[0]
        assertEquals(6, p.qty)
        assertEquals(1499.0, p.unitPrice, 0.0)
        assertEquals(820.5, p.unitCost!!, 0.0)
        assertEquals(0, p.discount)
        assertEquals(16, p.tax)
        assertEquals("Hikvision", p.brand)
        assertNull(cuerpo.items[1].unitCost)
        assertEquals(2500.0, cuerpo.items[1].unitPrice, 0.0)
    }

    @Test fun `un cliente sin dar de alta viaja como texto y marcado, sin id`() {
        val b = Borrador(cliente = NuevaCotizacionRules.clienteSoloNombre("Taller Nuevo"), partidas = listOf(Partida(1, "A", precioCentavos = 100)))
        val cuerpo = NuevaCotizacionRules.cuerpo(b, hoy)
        assertNull(cuerpo.salesClientId)
        assertEquals(true, cuerpo.clienteSinAlta)
        assertEquals("Taller Nuevo", cuerpo.clientName)
    }

    @Test fun `el JSON que sale omite lo que no se mando y respeta los nombres de la API`() {
        val b = Borrador(cliente = Cliente(2, "Hotel Casa Azul"), partidas = listOf(Partida(1, "Cámara", cantidad = 2, precioCentavos = 150_000)))
        val json = moshi.adapter(CrearCotizacionBody::class.java).toJson(NuevaCotizacionRules.cuerpo(b, hoy))
        assertTrue(json, json.contains("\"salesClientId\":2"))
        assertTrue(json, json.contains("\"qty\":2"))
        assertTrue(json, json.contains("\"unitPrice\":1500.0"))
        assertTrue(json, json.contains("\"items\":["))
        // Lo nulo no viaja: la API lo toma como «no mandado» y aplica sus propios valores.
        assertFalse(json, json.contains("clienteSinAlta"))
        assertFalse(json, json.contains("projectName"))
        assertFalse(json, json.contains("unitCost"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun `armar el cuerpo sin cliente es un error de programacion, no un envio a medias`() {
        NuevaCotizacionRules.cuerpo(Borrador(), hoy)
    }

    @Test fun `normalizar quita acentos, baja a minusculas y junta espacios`() {
        assertEquals("camara ip 4 mp", NuevaCotizacionRules.normalizar("  Cámara   IP 4 MP "))
        assertEquals("", NuevaCotizacionRules.normalizar(null))
    }

    @Test fun `centavos del servidor sin perder un centavo`() {
        assertEquals(149_900L, NuevaCotizacionRules.centavosDe("1499"))
        assertEquals(82_050L, NuevaCotizacionRules.centavosDe("820.5"))
        assertNull(NuevaCotizacionRules.centavosDe(null))
        assertNull(NuevaCotizacionRules.centavosDe("n/a"))
    }

    @Test
    fun elNombreDeUnClienteNuevoSeLimpiaYPideDosLetras() {
        assertEquals("Taller Mecánico Reyes", NuevaCotizacionRules.nombreDeCliente("  Taller   Mecánico  Reyes "))
        assertNull(NuevaCotizacionRules.nombreDeCliente(" a "))
        assertNull(NuevaCotizacionRules.nombreDeCliente("   "))
    }

    @Test
    fun elAltaDeUnClienteValidaLoQueSeEscribePeroPideSoloElNombre() {
        assertNull(NuevaCotizacionRules.problemaDeAltaDeCliente("Taller Reyes", "", ""))
        assertNull(NuevaCotizacionRules.problemaDeAltaDeCliente("Taller Reyes", "compras@tallerreyes.test", "222 555 0142"))
        assertEquals("Escribe el nombre (mínimo 2 letras)", NuevaCotizacionRules.problemaDeAltaDeCliente(" ", "", ""))
        assertEquals("Revisa el correo: parece incompleto", NuevaCotizacionRules.problemaDeAltaDeCliente("Taller Reyes", "compras@", ""))
        assertEquals("Revisa el teléfono: faltan dígitos", NuevaCotizacionRules.problemaDeAltaDeCliente("Taller Reyes", "", "555"))
        assertEquals("compras@tallerreyes.test", NuevaCotizacionRules.correoDeCliente(" compras@tallerreyes.test "))
        assertNull(NuevaCotizacionRules.telefonoDeCliente("abc 12345678"))
    }

    @org.junit.Test
    fun `la razon social no repite el nombre del cliente`() {
        assertEquals("SAPI", NuevaCotizacionRules.razonSocialVisible("Parque Industrial San José", "Parque Industrial San José SAPI"))
        assertEquals("S.A. de C.V.", NuevaCotizacionRules.razonSocialVisible("Taller Reyes", "Taller Reyes, S.A. de C.V."))
        assertNull(NuevaCotizacionRules.razonSocialVisible("Hotel Casa Azul", "hotel casa azul"))
        assertNull(NuevaCotizacionRules.razonSocialVisible("Hotel Casa Azul", " "))
        assertEquals("Servicios Hoteleros del Centro SA", NuevaCotizacionRules.razonSocialVisible("Hotel Casa Azul", "Servicios Hoteleros del Centro SA"))
    }

    // Adam, 18-12-2026: «para hacer una cotización se debe de iniciar la actividad de la cotización».
    @Test
    fun laCotizacionViajaConSuActividadYLaActividadNuevaEsComercial() {
        val b = Borrador(cliente = Cliente(id = 5, nombre = "IPADE"), activityId = 77)
        assertEquals(77L, NuevaCotizacionRules.cuerpo(b, LocalDate.of(2026, 12, 18)).activityId)
        assertEquals("Cotización cámaras para IPADE", NuevaCotizacionRules.tituloActividad(" cámaras para IPADE "))
        assertEquals("Cotización CCTV Tox", NuevaCotizacionRules.tituloActividad("Cotización CCTV Tox"))
        assertFalse(NuevaCotizacionRules.puedeCrearActividad("cct"))
        val a = NuevaCotizacionRules.cuerpoActividad("cámaras para IPADE", "2026-12-18T18:00:00Z")
        assertEquals("comercial", a["coreKind"])
        assertEquals("Cotización cámaras para IPADE", a["titulo"])
    }
}
