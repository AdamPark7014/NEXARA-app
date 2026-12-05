package mx.nexara.mobile.nativeapp.data.contrato

import java.time.LocalDate
import kotlinx.coroutines.runBlocking
import mx.nexara.mobile.nativeapp.data.api.AprobacionesApi
import mx.nexara.mobile.nativeapp.data.api.ChatApi
import mx.nexara.mobile.nativeapp.data.api.CotizacionesApi
import mx.nexara.mobile.nativeapp.data.api.DelegacionesApi
import mx.nexara.mobile.nativeapp.data.api.MiFirmaApi
import mx.nexara.mobile.nativeapp.data.api.MiFirmaDto
import mx.nexara.mobile.nativeapp.data.api.PostChatMessageBody
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaBody
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaPartidaBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.chat.ChatRepository
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.data.console.DelegacionesRepository
import mx.nexara.mobile.nativeapp.data.console.MiFirmaRepository
import mx.nexara.mobile.nativeapp.ui.chat.NotaDeVozRules
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.AprobacionesRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.screens.DelegacionesRules
import mx.nexara.mobile.nativeapp.ui.console.screens.MiFirmaReglas
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Cada pieza de la API v2 contra el JSON que escribe el contrato (`C:\dev\datos\capataz\nexara-apps\direccion-v2\API-v2.md`): lo que la app MANDA (método,
 * ruta, consulta y cuerpo, letra por letra) y lo que LEE (cada campo del ejemplo del contrato), por el repositorio real y con el mismo Retrofit y Moshi de la
 * app. Los errores del servidor (400, 403, 409, 422) llegan a la persona con su mensaje, tal cual.
 */
class ApiV2ContratoTest {

    private val hoy = LocalDate.of(2026, 12, 4)

    // ── 1 · «Cuando no esté» ────────────────────────────────────────────────

    /** `Delegacion` del contrato §1. */
    private val delegacion = """
        {"id":101,"delegador":{"id":1,"nombre":"Luis"},"delegado":{"id":3,"nombre":"Sofía"},"desde":"2026-12-07","hasta":"2026-12-14",
         "motivo":"Viaje a Monterrey","estado":"programada","canceladaAt":null,"canceladaPorId":null,"creadaAt":"2026-12-04T18:00:00.000Z"}
    """.trimIndent()

    private fun delegaciones(f: ContratoFalso) = DelegacionesRepository(f.api(DelegacionesApi::class.java))

    @Test fun `crear manda el cuerpo del contrato y lee la Delegacion`() = runBlocking {
        val f = ContratoFalso().responde(delegacion, 201)
        val d = delegaciones(f).crear(3, "2026-12-07", "2026-12-14", "  Viaje a Monterrey ")
        val p = f.peticiones.single()
        assertEquals("POST", p.metodo)
        assertEquals("/api/workflow/delegaciones", p.ruta)
        assertEquals("""{"delegadoId":3,"desde":"2026-12-07","hasta":"2026-12-14","motivo":"Viaje a Monterrey"}""", p.cuerpo)
        assertEquals(101L, d.id)
        assertEquals("Luis", d.delegador?.nombre)
        assertEquals(3L, d.delegado?.id)
        assertEquals("programada", d.estado)
        assertNull(d.canceladaAt)
        assertNull(d.canceladaPorId)
        assertEquals("2026-12-04T18:00:00.000Z", d.creadaAt)
        assertEquals(DelegacionesRules.Estado.PROGRAMADA, DelegacionesRules.estadoDe(d))
    }

    @Test fun `mias lee dadas y recibidas y pide el historial solo si se pide`() = runBlocking {
        val cuerpo = """{"hoy":"2026-12-04","dadas":[$delegacion],"recibidas":[
            {"id":102,"delegador":{"id":2,"nombre":"Sofía"},"delegado":{"id":1,"nombre":"Luis"},"desde":"2026-12-04","hasta":"2026-12-10","motivo":"Visita a obra","estado":"vigente","canceladaAt":null,"canceladaPorId":null,"creadaAt":"2026-12-03T10:00:00.000Z"}]}"""
        val f = ContratoFalso().responde(cuerpo).responde(cuerpo)
        val repo = delegaciones(f)
        val r = repo.mias()
        repo.mias(historial = true)
        assertEquals("GET", f.peticiones[0].metodo)
        assertEquals("/api/workflow/delegaciones/mias", f.peticiones[0].ruta)
        assertNull(f.peticiones[0].consulta)
        assertEquals("historial=1", f.peticiones[1].consulta)
        assertEquals("2026-12-04", r.hoy)
        assertEquals(listOf(101L), r.dadas?.map { it.id })
        assertEquals(listOf(102L), r.recibidas?.map { it.id })
        // Lo que se pinta: lo que yo delegué y lo que me delegaron, con su periodo y su motivo.
        val dada = DelegacionesRules.lineaDada(r.dadas!!.single(), hoy)
        assertEquals("Sofía cubre tus aprobaciones", dada.titulo)
        assertEquals("7 – 14 dic · Viaje a Monterrey", dada.detalle)
        assertEquals("Cancelar", dada.accion)
        val recibida = DelegacionesRules.lineaRecibida(r.recibidas!!.single(), hoy)
        assertEquals("Cubres a Sofía", recibida.titulo)
        assertEquals("4 – 10 dic · Visita a obra", recibida.detalle)
        assertEquals("Devolver", recibida.accion)
    }

    @Test fun `cancelar es un POST sin cuerpo a la ruta del contrato`() = runBlocking {
        val cancelada = delegacion.replace("\"programada\"", "\"cancelada\"").replace("\"canceladaAt\":null", "\"canceladaAt\":\"2026-12-04T19:00:00.000Z\"")
        val f = ContratoFalso().responde(cancelada, 201)
        val d = delegaciones(f).cancelar(101)
        val p = f.peticiones.single()
        assertEquals("POST", p.metodo)
        assertEquals("/api/workflow/delegaciones/101/cancelar", p.ruta)
        assertEquals("", p.cuerpo)
        assertEquals(DelegacionesRules.Estado.CANCELADA, DelegacionesRules.estadoDe(d))
        assertNull(DelegacionesRules.lineaDada(d, hoy).accion)
    }

    @Test fun `el selector de personas es el endpoint de candidatos y la busqueda filtra por nombre`() = runBlocking {
        val f = ContratoFalso().responde("""[{"id":3,"nombre":"Sofía Navarro"},{"id":8,"nombre":"Diego Ramírez"},{"id":9,"nombre":null}]""")
        val gente = delegaciones(f).personas("  sof ")
        val p = f.peticiones.single()
        assertEquals("GET", p.metodo)
        assertEquals("/api/workflow/delegaciones/candidatos", p.ruta)
        assertEquals("la búsqueda es local: el servidor no recibe consulta", "", p.consulta.orEmpty())
        assertEquals(listOf("Sofía Navarro"), gente.map { it.nombre })
    }

    @Test fun `los errores del servidor llegan tal cual (400 403 409 422)`() = runBlocking {
        val mensajes = listOf(
            400 to "Una delegación dura máximo 90 días; renuévala al terminar.",
            403 to "Solo quien aprueba puede delegar sus aprobaciones.",
            409 to "Ya tienes una delegación del 07-12-2026 al 14-12-2026. Cancélala o elige otras fechas.",
            422 to "Sofía no tiene permiso para aprobar; elige a alguien que sí pueda decidir aprobaciones.",
        )
        for ((codigo, mensaje) in mensajes) {
            val f = ContratoFalso().responde("""{"statusCode":$codigo,"message":"$mensaje","error":"x"}""", codigo)
            val e = runCatching { delegaciones(f).crear(3, "2026-12-07", "2026-12-14", "Viaje") }.exceptionOrNull()
            assertNotNull("sin error para $codigo", e)
            assertEquals(mensaje, e!!.toUserMessage("No se pudo guardar la delegación"))
        }
    }

    @Test fun `quien puede delegar es quien puede decidir aprobaciones`() {
        fun u(vararg permisos: String, cliente: Boolean = false, rol: String? = null) = mx.nexara.mobile.nativeapp.data.SessionUser(
            id = 1, nombre = "Valeria", email = "valeria@ejemplo.test", role = "CEO", department = "Dirección", token = "t",
            permissions = permisos.toList(), isClient = cliente, roleKey = rol,
        )
        assertTrue(DelegacionesRules.puedeDelegar(u("workflow.view")))
        assertTrue(DelegacionesRules.puedeDelegar(u("WORKFLOW.MANAGE")))
        assertTrue(DelegacionesRules.puedeDelegar(u(rol = "ceo")))
        assertFalse(DelegacionesRules.puedeDelegar(u("cotizaciones.access")))
        assertFalse(DelegacionesRules.puedeDelegar(u("workflow.view", cliente = true)))
        assertFalse(DelegacionesRules.puedeDelegar(null))
    }

    @Test fun `el formulario pide persona, dos dias y motivo antes de mandarse`() {
        assertEquals("Elige quién aprueba por ti", DelegacionesRules.faltante(null, "2026-12-07", "2026-12-14", "Viaje"))
        assertEquals("Elige desde qué día", DelegacionesRules.faltante(3, "", "2026-12-14", "Viaje"))
        assertEquals("Elige hasta qué día", DelegacionesRules.faltante(3, "2026-12-07", "", "Viaje"))
        assertEquals("Escribe el motivo (mínimo 3 letras)", DelegacionesRules.faltante(3, "2026-12-07", "2026-12-14", " ab "))
        assertNull(DelegacionesRules.faltante(3, "2026-12-07", "2026-12-14", "Viaje"))
        assertEquals(300, DelegacionesRules.motivoAcotado("x".repeat(400)).length)
        assertEquals("4 dic", DelegacionesRules.periodo("2026-12-04", "2026-12-04", hoy))
        assertEquals("28 dic – 3 ene 2027", DelegacionesRules.periodo("2026-12-28", "2027-01-03", hoy))
    }

    // ── 2 · «Tu firma» ──────────────────────────────────────────────────────

    /** Ejemplo del contrato §2 (una semana en ceros y otra con decisiones; los totales con la misma forma). */
    private val firma = """
        {"desde":"2026-10-12","hasta":"2026-12-06","fuentes":["workflow"],"truncado":false,
         "semanas":[
          {"semana":"2026-11-23","hasta":"2026-11-29","aprobadas":0,"rechazadas":0,"montoAprobado":0,"montoRechazado":0,"sinMonto":0,"otraMoneda":0,"enNombreDe":0,"personasDestrabadas":0,"esperaPromedioHoras":null},
          {"semana":"2026-11-30","hasta":"2026-12-06","aprobadas":12,"rechazadas":2,"montoAprobado":184500.50,"montoRechazado":9300.00,"sinMonto":3,"otraMoneda":0,"enNombreDe":4,"personasDestrabadas":7,"esperaPromedioHoras":5.2}],
         "totales":{"aprobadas":12,"rechazadas":2,"montoAprobado":184500.50,"montoRechazado":9300.00,"sinMonto":3,"otraMoneda":0,"enNombreDe":4,"personasDestrabadas":7,"esperaPromedioHoras":5.2}}
    """.trimIndent()

    @Test fun `mi-firma pide el rango y lee cada campo del contrato`() = runBlocking {
        val f = ContratoFalso().responde(firma)
        val dto = MiFirmaRepository(f.api(MiFirmaApi::class.java)).resumen("2026-10-12", "2026-12-06")
        val p = f.peticiones.single()
        assertEquals("GET", p.metodo)
        assertEquals("/api/workflow/mi-firma", p.ruta)
        assertEquals("desde=2026-10-12&hasta=2026-12-06", p.consulta)
        assertEquals(listOf("workflow"), dto.fuentes)
        assertEquals(false, dto.truncado)
        val s = dto.semanas!![1]
        assertEquals("2026-11-30", s.semana)
        assertEquals(12, s.aprobadas)
        assertEquals(2, s.rechazadas)
        // Moshi lee el número tal como viaja (el contrato lo escribe con dos decimales): se interpreta con centavosDe, sin pasar por Double.
        assertEquals("184500.50", s.montoAprobado)
        assertEquals("9300.00", s.montoRechazado)
        assertEquals(3, s.sinMonto)
        assertEquals(4, s.enNombreDe)
        assertEquals(7, s.personasDestrabadas)
        assertEquals(5.2, s.esperaPromedioHoras!!, 0.0001)
        assertNull(dto.semanas!![0].esperaPromedioHoras)
        assertEquals(12, dto.totales?.aprobadas)
    }

    @Test fun `la tarjeta Tus aprobaciones dice lo que conto el servidor`() = runBlocking {
        val f = ContratoFalso().responde(firma)
        val dto = MiFirmaRepository(f.api(MiFirmaApi::class.java)).resumen()
        assertEquals("/api/workflow/mi-firma", f.peticiones.single().ruta)
        assertNull(f.peticiones.single().consulta)
        val v = MiFirmaReglas.vista(dto, hoy)!!
        assertEquals("Esta semana destrabaste a 7 personas.", v.titular)
        assertEquals(
            listOf(
                "Aprobaste 12 · Rechazaste 2",
                "Montos en MXN: \$184,500.50 aprobados, \$9,300.00 rechazados",
                "4 en nombre de quien delegó",
                "Respondes en 5 h 12 min, en promedio",
            ),
            v.detalle,
        )
        assertEquals(listOf("23 nov", "30 nov"), v.barras.map { it.letra })
        assertEquals(listOf(0, 14), v.barras.map { it.valor })
        assertEquals(listOf("—", "14"), v.barras.map { it.etiqueta })
        assertEquals(listOf(false, true), v.barras.map { it.esHoy })
        assertEquals("Solo cuenta lo que decides en el flujo de aprobaciones.", v.pie)
        assertFalse(v.sinDecisiones)
    }

    @Test fun `sin decisiones la tarjeta lo dice y no inventa nada`() {
        val vacio = ContratoFalso().moshi.adapter(MiFirmaDto::class.java)
            .fromJson("""{"desde":"2026-10-26","hasta":"2026-12-06","fuentes":["workflow"],"truncado":true,"semanas":[{"semana":"2026-11-30","aprobadas":0,"rechazadas":0}]}""")!!
        val v = MiFirmaReglas.vista(vacio, hoy)!!
        assertEquals("Aún no decides nada esta semana.", v.titular)
        assertTrue(v.detalle.isEmpty())
        assertTrue(v.sinDecisiones)
        assertEquals("Solo cuenta lo que decides en el flujo de aprobaciones. Se muestran las decisiones más recientes.", v.pie)
        assertNull(MiFirmaReglas.vista(null, hoy))
        assertEquals("2026-10-26" to "2026-12-04", MiFirmaReglas.rango(hoy))
    }

    // ── 3 · Cotización ──────────────────────────────────────────────────────

    private fun cotizaciones(f: ContratoFalso) = CotizacionesRepository(f.api(CotizacionesApi::class.java), f.api(CotizacionesApi::class.java))

    @Test fun `valores-por-omision lee el contrato y la app los usa al guardar`() = runBlocking {
        val f = ContratoFalso().responde("""{ "marginPercent": 20, "depositPercent": 50, "validityDays": 15, "taxPercent": 16, "conIva": true, "currency": "MXN" }""")
        val dto = cotizaciones(f).valoresPorOmision()
        assertEquals("GET", f.peticiones.single().metodo)
        assertEquals("/api/cotizaciones/valores-por-omision", f.peticiones.single().ruta)
        assertEquals(NuevaCotizacionRules.Valores.RESPALDO, NuevaCotizacionRules.valoresDe(dto))
        // Otros valores de la empresa cambian lo que se manda al guardar.
        val otros = NuevaCotizacionRules.valoresDe(dto.copy(marginPercent = 25.5, depositPercent = 30, validityDays = 30))
        assertEquals(25.5, otros.margenPct, 0.0)
        assertEquals(30, otros.anticipoPct)
        assertEquals(30L, otros.vigenciaDias)
        // Fuera de rango o sin dato: el valor de siempre.
        assertEquals(NuevaCotizacionRules.Valores.RESPALDO, NuevaCotizacionRules.valoresDe(null))
        assertEquals(20.0, NuevaCotizacionRules.valoresDe(dto.copy(marginPercent = 5000.0)).margenPct, 0.0)
        assertEquals(50, NuevaCotizacionRules.valoresDe(dto.copy(depositPercent = 150)).anticipoPct)
    }

    @Test fun `vista-previa manda las partidas del contrato y lee todos los totales`() = runBlocking {
        val f = ContratoFalso().responde(
            """{"conIva":true,"subtotal":2000,"discountTotal":0,"taxTotal":320,"iepsTotal":0,"retentionTotal":0,"baseConImpuestos":2320,"marginPercent":20,"marginAmount":464,
                "total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392,"items":[{"unitPrice":1000,"lineTotal":2320}]}""",
        )
        val cuerpo = VistaPreviaBody(
            items = listOf(VistaPreviaPartidaBody(qty = 2, unitPrice = 1000.0, discount = 0, tax = 16)),
            marginPercent = 20.0,
            depositPercent = 50,
            conIva = true,
        )
        val r = cotizaciones(f).vistaPrevia(cuerpo)
        val p = f.peticiones.single()
        assertEquals("POST", p.metodo)
        assertEquals("/api/cotizaciones/vista-previa", p.ruta)
        assertEquals("""{"items":[{"qty":2,"unitPrice":1000.0,"discount":0,"tax":16}],"marginPercent":20.0,"depositPercent":50,"conIva":true}""", p.cuerpo)
        assertEquals(true, r.conIva)
        assertEquals("2000", r.subtotal)
        assertEquals("320", r.taxTotal)
        assertEquals("2320", r.baseConImpuestos)
        assertEquals("464", r.marginAmount)
        assertEquals("2784", r.total)
        assertEquals(50, r.depositPercent)
        assertEquals("1392", r.depositAmount)
        assertEquals("1392", r.balanceAmount)
        assertEquals("1000", r.items!!.single().unitPrice)
        assertEquals("2320", r.items!!.single().lineTotal)
        // Los renglones que se pintan son exactamente los del servidor: nada se suma en el teléfono.
        val filas = NuevaCotizacionRules.filasDeTotales(r)!!
        assertEquals(
            listOf("Subtotal" to 200000L, "IVA 16 %" to 32000L, "Margen 20 %" to 46400L, "Total" to 278400L, "Anticipo 50 %" to 139200L),
            filas.map { it.etiqueta to it.centavos },
        )
        assertEquals(listOf(false, false, false, true, false), filas.map { it.destacada })
    }

    @Test fun `vista-previa manda el marginMode elegido y lee marginMode y marginSubtotalAmount`() = runBlocking {
        // 2 × $1,000 con margen de 20 % ANTES del IVA: subtotal 2,400 (con margen), IVA 384, total 2,784 (el mismo que después del IVA).
        val f = ContratoFalso().responde(
            """{"conIva":true,"marginMode":"ANTES_IVA","subtotal":2400,"discountTotal":0,"taxTotal":384,"iepsTotal":0,"retentionTotal":0,"baseConImpuestos":2320,
                "marginPercent":20,"marginAmount":464,"marginSubtotalAmount":400,"total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392,
                "items":[{"unitPrice":1000,"lineTotal":1160}]}""",
        )
        val cuerpo = VistaPreviaBody(
            items = listOf(VistaPreviaPartidaBody(qty = 2, unitPrice = 1000.0, discount = 0, tax = 16)),
            marginPercent = 20.0,
            depositPercent = 50,
            conIva = true,
            marginMode = "ANTES_IVA",
        )
        val r = cotizaciones(f).vistaPrevia(cuerpo)
        assertEquals(
            """{"items":[{"qty":2,"unitPrice":1000.0,"discount":0,"tax":16}],"marginPercent":20.0,"depositPercent":50,"conIva":true,"marginMode":"ANTES_IVA"}""",
            f.peticiones.single().cuerpo,
        )
        assertEquals("ANTES_IVA", r.marginMode)
        assertEquals("400", r.marginSubtotalAmount)
        assertEquals("2400", r.subtotal)
        assertEquals("384", r.taxTotal)
        assertEquals("464", r.marginAmount)
        assertEquals("2784", r.total)
        // El desglose es el del servidor y la suma da el total: sin renglón «Margen», con la nota «Incluye margen».
        val filas = NuevaCotizacionRules.filasDeTotales(r)!!
        assertEquals(
            listOf(
                "Subtotal (con margen 20 %)" to 240000L,
                "IVA 16 %" to 38400L,
                "Total" to 278400L,
                "Anticipo 50 %" to 139200L,
                "Incluye margen 20 %" to 40000L,
            ),
            filas.map { it.etiqueta to it.centavos },
        )
        assertEquals(listOf(false, false, true, false, false), filas.map { it.destacada })
        assertEquals(listOf(false, false, false, false, true), filas.map { it.tenue })
    }

    @Test fun `una API vieja sin marginMode en la vista previa se lee como despues del IVA y no truena`() = runBlocking {
        val f = ContratoFalso().responde(
            """{"conIva":true,"subtotal":2000,"discountTotal":0,"taxTotal":320,"iepsTotal":0,"retentionTotal":0,"baseConImpuestos":2320,"marginPercent":20,"marginAmount":464,
                "total":2784,"depositPercent":50,"depositAmount":1392,"balanceAmount":1392}""",
        )
        val r = cotizaciones(f).vistaPrevia(VistaPreviaBody(items = listOf(VistaPreviaPartidaBody(qty = 2, unitPrice = 1000.0, tax = 16)), marginPercent = 20.0))
        // Sin el campo no viaja nada nuevo y lo que vuelve se pinta como siempre.
        assertFalse(f.peticiones.single().cuerpo.contains("marginMode"))
        assertNull(r.marginMode)
        assertNull(r.marginSubtotalAmount)
        assertEquals(
            listOf("Subtotal" to 200000L, "IVA 16 %" to 32000L, "Margen 20 %" to 46400L, "Total" to 278400L, "Anticipo 50 %" to 139200L),
            NuevaCotizacionRules.filasDeTotales(r)!!.map { it.etiqueta to it.centavos },
        )
    }

    @Test fun `valores-por-omision trae marginMode y la app lo usa, y sin el campo no sugiere nada`() = runBlocking {
        val nueva = cotizaciones(
            ContratoFalso().responde("""{ "marginPercent": 20, "marginMode": "ANTES_IVA", "depositPercent": 50, "validityDays": 15, "taxPercent": 16, "conIva": true, "currency": "MXN" }"""),
        ).valoresPorOmision()
        assertEquals("ANTES_IVA", nueva.marginMode)
        assertEquals(
            "ANTES_IVA",
            NuevaCotizacionRules.cuerpoVistaPrevia(
                NuevaCotizacionRules.Borrador(partidas = listOf(NuevaCotizacionRules.Partida(1, "Cámara", precioCentavos = 100_000))),
                NuevaCotizacionRules.valoresDe(nueva),
            )!!.marginMode,
        )
        // API vieja: el mismo contrato de antes (la prueba de arriba) y el campo queda sin definir.
        val vieja = cotizaciones(
            ContratoFalso().responde("""{ "marginPercent": 20, "depositPercent": 50, "validityDays": 15, "taxPercent": 16, "conIva": true, "currency": "MXN" }"""),
        ).valoresPorOmision()
        assertNull(vieja.marginMode)
        assertNull(NuevaCotizacionRules.valoresDe(vieja).modoMargen)
    }

    @Test fun `la vista previa y el guardado mandan las MISMAS partidas`() {
        val borrador = NuevaCotizacionRules.Borrador(
            cliente = NuevaCotizacionRules.Cliente(id = 7, nombre = "Clínica Santa Elena"),
            partidas = listOf(
                NuevaCotizacionRules.Partida(clave = 1, nombre = "Cámara IP 4 MP", cantidad = 2, precioCentavos = 148_050, costoCentavos = 99_000),
                NuevaCotizacionRules.Partida(clave = 2, nombre = "Cable UTP", cantidad = 5, precioCentavos = 1_250),
            ),
        )
        val valores = NuevaCotizacionRules.Valores(margenPct = 22.5, anticipoPct = 40, vigenciaDias = 30, ivaPct = 16, conIva = true, moneda = "MXN")
        val previa = NuevaCotizacionRules.cuerpoVistaPrevia(borrador, valores)!!
        val guardado = NuevaCotizacionRules.cuerpo(borrador, hoy, valores)
        assertEquals(
            guardado.items.map { listOf(it.qty, it.unitPrice, it.unitCost, it.discount, it.tax) },
            previa.items.map { listOf(it.qty, it.unitPrice, it.unitCost, it.discount, it.tax) },
        )
        assertEquals(guardado.marginPercent, previa.marginPercent)
        assertEquals(guardado.depositPercent, previa.depositPercent)
        assertEquals(guardado.conIva, previa.conIva)
        assertEquals("2027-01-03", guardado.validUntil)
        assertEquals(22.5, guardado.marginPercent!!, 0.0)
        assertEquals(40, guardado.depositPercent)
        assertNull(NuevaCotizacionRules.cuerpoVistaPrevia(NuevaCotizacionRules.Borrador(), valores))
    }

    @Test fun `sin descuento ni margen no salen renglones en cero y un error no inventa un total`() {
        val dto = ContratoFalso().moshi.adapter(VistaPreviaDto::class.java)
            .fromJson("""{"conIva":false,"subtotal":1000,"discountTotal":0,"taxTotal":0,"marginAmount":0,"total":1000,"depositPercent":0,"depositAmount":0,"balanceAmount":1000}""")!!
        assertEquals(listOf("Subtotal", "Total"), NuevaCotizacionRules.filasDeTotales(dto)!!.map { it.etiqueta })
        assertNull(NuevaCotizacionRules.filasDeTotales(dto.copy(total = null)))
        assertNull(NuevaCotizacionRules.filasDeTotales(null))
    }

    @Test fun `un 400 de la vista previa llega con su mensaje`() = runBlocking {
        val f = ContratoFalso().responde("""{"statusCode":400,"message":"Máximo 400 partidas","error":"Bad Request"}""", 400)
        val e = runCatching { cotizaciones(f).vistaPrevia(VistaPreviaBody(items = emptyList())) }.exceptionOrNull()
        assertEquals("Máximo 400 partidas", e!!.toUserMessage("No se pudo calcular el total"))
    }

    // ── 1b · Aprobaciones: «Cubres a …» y «en nombre de» ────────────────────

    /** `my-pending` con lo nuevo del contrato §1.4 (`delegadoDe`) y el `resumen` que ya mandaba el servidor. */
    private val pendientes = """
        [{"id":55,"stepId":9,"status":"PENDING","comments":null,"createdAt":"2026-12-04T15:00:00.000Z",
          "step":{"id":9,"stepNumber":2,"name":"Autorización Dirección","approverRole":{"nombre":"CEO"}},
          "instance":{"id":31,"entityId":10,"entityType":"COTIZACION","currentStep":2,"isComplete":false,"isCancelled":false,
            "workflow":{"name":"Autorización por monto","entityType":"COTIZACION","steps":[{"id":8,"stepNumber":1,"name":"Revisión","approverUser":{"id":3,"nombre":"Sofía"}},{"id":9,"stepNumber":2,"name":"Autorización Dirección","approverRole":{"nombre":"CEO"}}]},
            "startedBy":{"id":14,"nombre":"Mariana López","role":{"nombre":"Ventas"}},
            "approvals":[{"id":54,"stepId":8,"status":"APPROVED","decidedBy":{"id":3,"nombre":"Sofía"},"enNombreDeId":1,"delegacionId":101,"enNombreDe":{"id":1,"nombre":"Luis"}},
                         {"id":55,"stepId":9,"status":"PENDING","decidedBy":null,"enNombreDeId":null,"delegacionId":null,"enNombreDe":null}]},
          "resumen":{"titulo":"Cotización NEX-0010","detalle":"Clínica Santa Elena · Cableado de nodos","monto":51063.2,"moneda":"MXN"},
          "delegadoDe":{"id":1,"nombre":"Luis","delegacionId":101,"hasta":"2026-12-14"}},
         {"id":56,"stepId":9,"status":"PENDING","createdAt":"2026-12-04T16:00:00.000Z","instance":{"id":32,"entityId":482,"entityType":"EXPENSE"},
          "resumen":{"titulo":"Gasolina Frontier","detalle":"Combustible","monto":1840,"moneda":"MXN"},"delegadoDe":null}]
    """.trimIndent()

    private fun aprobaciones(f: ContratoFalso) = AprobacionesRepository(f.api(AprobacionesApi::class.java))

    @Test fun `my-pending trae delegadoDe y la tarjeta dice Cubres a Luis hasta el 14 dic`() = runBlocking {
        val f = ContratoFalso().responde(pendientes)
        val lista = aprobaciones(f).pendientes()
        assertEquals("/api/workflow/my-pending", f.peticiones.single().ruta)
        assertEquals(101L, lista[0].delegadoDe?.delegacionId)
        assertEquals("2026-12-14", lista[0].delegadoDe?.hasta)
        assertNull(lista[1].delegadoDe)
        val ahora = java.time.Instant.parse("2026-12-04T15:41:00Z")
        val a = AprobacionesRules.aPendiente(lista[0], ahora)
        assertEquals("Cubres a Luis · hasta el 14 dic", a.cubresA)
        assertEquals("Luis", a.cubresANombre)
        // El folio y el importe vienen del resumen del servidor.
        assertEquals("Cotización NEX-0010", a.titulo)
        assertEquals("Clínica Santa Elena · Cableado de nodos", a.detalle)
        assertEquals("\$51,063.20", a.importe)
        assertEquals(5_106_320L, a.importeCentavos)
        val b = AprobacionesRules.aPendiente(lista[1], ahora)
        assertNull(b.cubresA)
        assertEquals("Gasto 482", b.titulo)
        assertEquals("Gasolina Frontier · Combustible", b.detalle)
        assertEquals("\$1,840.00", b.importe)
    }

    @Test fun `la cadena dice quien aprobo en nombre de quien`() = runBlocking {
        val f = ContratoFalso().responde(pendientes)
        val a = AprobacionesRules.aPendiente(aprobaciones(f).pendientes()[0], java.time.Instant.parse("2026-12-04T15:41:00Z"))
        val primero = a.cadena.first()
        assertEquals("Sofía", primero.decidioNombre)
        assertEquals("Luis", primero.enNombreDe)
        assertEquals("aprobó Sofía en nombre de Luis", AprobacionesRules.quienDecidio(true, primero.decidioNombre, primero.enNombreDe))
        assertEquals("aprobó Sofía", AprobacionesRules.quienDecidio(true, "Sofía", null))
        assertEquals("rechazado", AprobacionesRules.quienDecidio(false, null, null))
        assertNull(a.cadena.last().enNombreDe)
    }

    @Test fun `decide con enNombreDe lo dice y sin delegacion queda como siempre`() = runBlocking {
        val f = ContratoFalso()
            .responde("""{"decided":true,"complete":false,"nextStep":3,"enNombreDe":{"id":1,"nombre":"Luis"}}""")
            .responde("""{"decided":true,"complete":true}""")
        val repo = aprobaciones(f)
        val r1 = repo.decidir(55, aprobar = true)
        assertEquals("POST", f.peticiones[0].metodo)
        assertEquals("/api/workflow/approvals/55/decide", f.peticiones[0].ruta)
        assertEquals("""{"decision":"APPROVED"}""", f.peticiones[0].cuerpo)
        assertEquals("Luis", r1.enNombreDe?.nombre)
        assertEquals("Aprobada en nombre de Luis: pasa al paso 3.", AprobacionesRules.mensajeDeDecision(true, r1))
        val r2 = repo.decidir(56, aprobar = true)
        assertNull(r2.enNombreDe)
        assertEquals("Aprobada: el flujo queda cerrado.", AprobacionesRules.mensajeDeDecision(true, r2))
    }

    @Test fun `los errores de decidir por delegacion llegan tal cual`() = runBlocking {
        val textos = listOf(
            403 to "No puedes aprobar en nombre de Luis algo que Luis mismo solicitó.",
            403 to "La delegación ya no está vigente.",
            400 to "Esta aprobación ya fue decidida",
        )
        for ((codigo, mensaje) in textos) {
            val f = ContratoFalso().responde("""{"statusCode":$codigo,"message":"$mensaje","error":"x"}""", codigo)
            val e = runCatching { aprobaciones(f).decidir(55, true) }.exceptionOrNull()
            assertEquals(mensaje, e!!.toUserMessage())
        }
    }

    // ── 4 · Nota de voz ─────────────────────────────────────────────────────

    @Test fun `subir una nota manda duracionMs como campo de texto y lee la respuesta`() = runBlocking {
        val f = ContratoFalso().responde(
            """{ "url": "/uploads/chat/1733300000000-ab12cd-nota-de-voz-1733300000000-7s.m4a", "name": "nota-de-voz-1733300000000-7s.m4a", "mime": "audio/mp4", "size": 48213, "duracionMs": 7300 }""",
        )
        val archivo = MultipartBody.Part.createFormData("file", "nota-de-voz-1733300000000-7s.m4a", "audio".toByteArray().toRequestBody("audio/mp4".toMediaType()))
        val r = f.api(ChatApi::class.java).uploadAttachment(archivo, ChatRepository.parteDeDuracion(7300))
        val p = f.peticiones.single()
        assertEquals("POST", p.metodo)
        assertEquals("/api/chat/upload", p.ruta)
        assertTrue(p.tipo!!.startsWith("multipart/form-data"))
        assertTrue(p.cuerpo.contains("name=\"file\"; filename=\"nota-de-voz-1733300000000-7s.m4a\""))
        assertTrue(Regex("""name="duracionMs"\r?\n(Content-[^\r\n]*\r?\n)*\r?\n7300\r?\n""").containsMatchIn(p.cuerpo))
        assertEquals(7300L, r.duracionMs)
        assertEquals("audio/mp4", r.mime)
        assertEquals(48213L, r.size)
        assertEquals("nota-de-voz-1733300000000-7s.m4a", r.name)
    }

    @Test fun `sin duracion valida no viaja ningun campo`() = runBlocking {
        assertNull(ChatRepository.parteDeDuracion(null))
        assertNull(ChatRepository.parteDeDuracion(0))
        assertNull(ChatRepository.parteDeDuracion(-5))
        assertNull(ChatRepository.parteDeDuracion(3_600_001))
        assertNotNull(ChatRepository.parteDeDuracion(3_600_000))
        val f = ContratoFalso().responde("""{"url":"/uploads/chat/x.pdf","name":"x.pdf","mime":"application/pdf","size":10,"duracionMs":null}""")
        val archivo = MultipartBody.Part.createFormData("file", "x.pdf", "x".toByteArray().toRequestBody("application/pdf".toMediaType()))
        val r = f.api(ChatApi::class.java).uploadAttachment(archivo)
        assertFalse(f.peticiones.single().cuerpo.contains("duracionMs"))
        assertNull(r.duracionMs)
    }

    @Test fun `el mensaje manda duracionMs y cada mensaje la trae`() = runBlocking {
        val mensaje = """{"id":9,"channelId":2,"authorId":4,"body":"Archivo: nota-de-voz-1733300000000-7s.m4a","attachmentUrl":"/uploads/chat/n.m4a","attachmentName":"nota-de-voz-1733300000000-7s.m4a","createdAt":"2026-12-04T15:00:00.000Z","duracionMs":7300}"""
        val lista = """{"messages":[$mensaje,{"id":8,"channelId":2,"authorId":4,"body":"hola","createdAt":"2026-12-04T14:00:00.000Z","duracionMs":null},{"id":7,"channelId":2,"authorId":4,"body":"Archivo: nota-de-voz-1-23s.m4a","attachmentName":"nota-de-voz-1-23s.m4a","createdAt":"2026-12-03T14:00:00.000Z"}],"hasMore":false}"""
        val f = ContratoFalso().responde(mensaje, 201).responde(lista)
        val api = f.api(ChatApi::class.java)
        val creado = api.postMessage(2, PostChatMessageBody(body = "", attachmentUrl = "/uploads/chat/n.m4a", attachmentName = "nota-de-voz-1733300000000-7s.m4a", duracionMs = 7300))
        assertEquals("/api/chat/channels/2/messages", f.peticiones[0].ruta)
        assertTrue(f.peticiones[0].cuerpo.contains("\"duracionMs\":7300"))
        assertEquals(7300L, creado.duracionMs)
        val mensajes = api.listMessages(2).messages
        // Lee la duración del servidor; las viejas sin dato siguen leyéndola del nombre; lo que no es audio no trae nada.
        assertEquals(7300L, NotaDeVozRules.duracionDe(mensajes[0].duracionMs, mensajes[0].attachmentName))
        assertNull(mensajes[1].duracionMs)
        assertNull(NotaDeVozRules.duracionDe(mensajes[1].duracionMs, mensajes[1].attachmentName))
        assertNull(mensajes[2].duracionMs)
        assertEquals(23_000L, NotaDeVozRules.duracionDe(mensajes[2].duracionMs, mensajes[2].attachmentName))
    }

    @Test fun `la duracion del servidor manda sobre el nombre y una invalida cae al nombre`() {
        assertEquals(7300L, NotaDeVozRules.duracionDe(7300, "nota-de-voz-1-23s.m4a"))
        assertEquals(23_000L, NotaDeVozRules.duracionDe(null, "nota-de-voz-1-23s.m4a"))
        assertEquals(23_000L, NotaDeVozRules.duracionDe(0, "nota-de-voz-1-23s.m4a"))
        assertEquals(23_000L, NotaDeVozRules.duracionDe(9_999_999, "nota-de-voz-1-23s.m4a"))
        assertNull(NotaDeVozRules.duracionDe(null, "nota-de-voz-1.m4a"))
        assertNull(NotaDeVozRules.duracionDe(null, null))
    }
}
