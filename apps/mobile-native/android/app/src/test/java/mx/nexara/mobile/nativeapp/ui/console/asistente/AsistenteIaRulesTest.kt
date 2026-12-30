package mx.nexara.mobile.nativeapp.ui.console.asistente

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaActividadDto
import mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Creacion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Asignar con IA y por voz»: la respuesta de la API, la propuesta editable, el cuerpo de `POST activities` y los gestos. */
class AsistenteIaRulesTest {

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private val json = """
        {
          "propuestas": [{
            "tipo": "servicio", "tipoEtiqueta": "Servicio", "razonTipo": "Es una visita a un cliente",
            "resumen": "Revisar las cámaras", "titulo": "Revisión de cámaras",
            "textoResponsable": "Diego", "responsable": {"id": 7, "nombre": "Diego Ramírez"},
            "responsableCandidatos": [], "textoCliente": "Santa Elena",
            "cliente": {"id": 12, "nombre": "Clínica Santa Elena"}, "clienteCandidatos": [],
            "agenda": {"dia": "2026-12-05", "hora": "09:00", "hasta": null, "horaDicha": true},
            "duracionMin": 120, "duracionOrigen": "estimada", "duracionDetalle": "Servicio típico: 2 h",
            "prioridad": "Alta", "complejidad": "estandar", "indicaciones": "Llevar escalera",
            "herramientas": [{"descripcion": "Escalera", "cantidad": 1}],
            "faltantes": [], "avisos": ["Revisa el horario"],
            "payload": {"responsableId": 7, "clientId": 12, "titulo": "Revisión de cámaras", "ticketType": "CORRECTIVO", "coreKind": "servicio", "tiempoEstimadoMin": 120}
          }],
          "aclaracion": null,
          "opciones": {"clientes": [{"id": 12, "nombre": "Clínica Santa Elena"}], "proyectos": []}
        }
    """.trimIndent()

    private fun propuesta(): AsistenteIaRules.Propuesta {
        val r = moshi.adapter(RespuestaAsistenteIaDto::class.java).fromJson(json)!!
        return AsistenteIaRules.aPropuesta(r.propuestas!!.first(), 0)
    }

    @Test
    fun laRespuestaDeLaApiSeLeeSinPerderCampos() {
        val r = moshi.adapter(RespuestaAsistenteIaDto::class.java).fromJson(json)!!
        assertEquals(1, r.propuestas!!.size)
        assertEquals("Clínica Santa Elena", r.opciones!!.clientes!!.first().nombre)
        val p = propuesta()
        assertEquals("servicio", p.tipo)
        assertEquals(7L, p.responsableId)
        assertEquals(12L, p.clienteId)
        assertEquals("2026-12-05", p.dia)
        assertEquals("09:00", p.hora)
        assertEquals(120, p.duracionMin)
        assertTrue(p.duracionOrigenEstimada)
        assertEquals("ESTANDAR", p.complejidad)
        assertEquals(listOf("Escalera"), p.herramientas)
        assertEquals("CORRECTIVO", p.subtipo)
    }

    @Test
    fun unCampoQueLaApiNoMandaNoTumbaLaPropuesta() {
        val vacia = moshi.adapter(PropuestaActividadDto::class.java).fromJson("{}")!!
        val p = AsistenteIaRules.aPropuesta(vacia, 3)
        assertEquals(3, p.indice)
        assertEquals("tarea", p.tipo)
        assertEquals("Media", p.prioridad)
        assertNull(p.responsableId)
        assertTrue(AsistenteIaRules.bloqueos(p).isNotEmpty())
    }

    @Test
    fun unaPropuestaCompletaPuedeCrearse() {
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(propuesta()))
    }

    @Test
    fun elCuerpoFinalUsaLoQueSeCorrigio_yLaHoraDeMexicoEsUtc() {
        val p = propuesta().copy(titulo = "  Revisar cámaras de la entrada ", duracionMin = 90, motivoCambioTiempo = "Solo son dos cámaras en el lobby", dia = "2026-12-05", hora = "09:00")
        val body = AsistenteIaRules.payloadFinal(p)
        assertEquals("Revisar cámaras de la entrada", body["titulo"])
        assertEquals(90, body["tiempoEstimadoMin"])
        assertEquals("Solo son dos cámaras en el lobby", body["estandarCambiadoMotivo"])
        assertEquals(7L, body["responsableId"])
        assertEquals("servicio", body["coreKind"])
        assertEquals("INTERNAL", body["activityType"])
        assertEquals("CORRECTIVO", body["ticketType"])
        // 09:00 en México (UTC−6, sin horario de verano) = 15:00 UTC.
        assertEquals("2026-12-05T15:00:00.000Z", body["fechaInicio"])
        assertEquals(body["fechaInicio"], body["fechaMaxima"])
        assertEquals("ESTANDAR", body["complejidad"])
    }

    @Test
    fun cambiarElTipoReiniciaElSubtipoYMapeaCoincideConElFormulario() {
        val tarea = AsistenteIaRules.conTipo(propuesta(), "tarea")
        assertNull(tarea.subtipo)
        assertTrue(AsistenteIaRules.bloqueos(tarea).contains("Elige qué tarea es."))
        val ok = tarea.copy(subtipo = "Instalación")
        assertEquals("Instalación", AsistenteIaRules.payloadFinal(ok)["ticketTypeCustom"])
        assertEquals("OTRO", AsistenteIaRules.payloadFinal(ok)["ticketType"])
        val obra = AsistenteIaRules.conTipo(propuesta(), "obra")
        assertEquals("CLIENT", AsistenteIaRules.payloadFinal(obra)["activityType"])
        assertEquals("INSTALACION", AsistenteIaRules.payloadFinal(obra)["ticketType"])
        assertTrue(AsistenteIaRules.bloqueos(obra).any { it.startsWith("Elige el proyecto") })
        assertEquals("COMERCIAL", AsistenteIaRules.payloadFinal(AsistenteIaRules.conTipo(propuesta(), "comercial"))["ticketTypeCustom"])
    }

    @Test
    fun losBloqueosDicenQueFalta() {
        val p = propuesta().copy(responsableId = null, clienteId = null, titulo = " ", duracionMin = null, dia = null)
        val b = AsistenteIaRules.bloqueos(p)
        assertTrue(b.contains("Elige a quién se le asigna."))
        assertTrue(b.contains("Un servicio necesita un cliente registrado."))
        assertTrue(b.contains("Indica el día del servicio."))
        assertTrue(b.contains("Indica cuánto tiempo toma."))
        assertTrue(b.contains("Escribe el título."))
    }

    @Test
    fun cambiarUnTiempoEstimadoPideMotivo() {
        val p = propuesta().copy(duracionMin = 60)
        assertTrue(AsistenteIaRules.pideMotivoDeTiempo(p))
        assertTrue(AsistenteIaRules.bloqueos(p).contains("Indica por qué cambias el tiempo estimado."))
        assertFalse(AsistenteIaRules.bloqueos(p.copy(motivoCambioTiempo = "Es solo una revisión rápida")).any { it.startsWith("Indica por qué") })
        assertFalse(AsistenteIaRules.pideMotivoDeTiempo(propuesta()))
    }

    @Test
    fun elTiempoNoPasaDeDoceHoras() {
        assertEquals(720, AsistenteIaRules.payloadFinal(propuesta().copy(duracionMin = 900))["tiempoEstimadoMin"])
    }

    @Test
    fun esaPersonaNoPuedeRecibirEseTipo() {
        val p = propuesta()
        assertTrue(AsistenteIaRules.bloqueos(p, permitidos = listOf("tarea")).any { it.startsWith("Esa persona no puede recibir") })
        assertFalse(AsistenteIaRules.bloqueos(p, permitidos = listOf("tarea", "servicio")).any { it.startsWith("Esa persona") })
    }

    @Test
    fun elCuandoSeDiceEnPalabras() {
        val hoy = LocalDate.of(2026, 12, 4)
        assertEquals("Hoy, 09:00", AsistenteIaRules.textoCuando("2026-12-04", "09:00", hoy))
        assertEquals("Mañana, 16:30", AsistenteIaRules.textoCuando("2026-12-05", "16:30", hoy))
        assertEquals("lun 7 dic", AsistenteIaRules.textoCuando("2026-12-07", null, hoy))
        assertEquals("Sin día", AsistenteIaRules.textoCuando(null, null, hoy))
        assertEquals("1 h 30 min", AsistenteIaRules.textoDuracion(90))
        assertEquals("2 h", AsistenteIaRules.textoDuracion(120))
        assertEquals("45 min", AsistenteIaRules.textoDuracion(45))
    }

    // ── Voz ────────────────────────────────────────────────────────────────

    @Test
    fun elGestoDelMicrofono() {
        assertEquals(AsistenteIaRules.GestoMicrofono.MANTENER, AsistenteIaRules.gestoDeMicrofono(5f, -10f))
        assertEquals(AsistenteIaRules.GestoMicrofono.BLOQUEAR, AsistenteIaRules.gestoDeMicrofono(5f, -90f))
        assertEquals(AsistenteIaRules.GestoMicrofono.CANCELAR, AsistenteIaRules.gestoDeMicrofono(-90f, -10f))
        // Diagonal: gana el eje que más se movió.
        assertEquals(AsistenteIaRules.GestoMicrofono.BLOQUEAR, AsistenteIaRules.gestoDeMicrofono(-80f, -120f))
    }

    @Test
    fun lasOndasSeNormalizanYNuncaDesaparecen() {
        assertEquals(0.06f, AsistenteIaRules.nivelDeOnda(0), 0.0001f)
        assertEquals(1f, AsistenteIaRules.nivelDeOnda(40_000), 0.0001f)
        assertTrue(AsistenteIaRules.nivelDeOnda(8_000) in 0.3f..0.8f)
    }

    @Test
    fun elTemporizadorYElMinimoDeGrabacion() {
        assertEquals("0:07", AsistenteIaRules.temporizador(7_400))
        assertEquals("1:32", AsistenteIaRules.temporizador(92_000))
        assertFalse(AsistenteIaRules.grabacionUtil(300))
        assertTrue(AsistenteIaRules.grabacionUtil(AsistenteIaRules.MIN_GRABACION_MS))
    }

    @Test
    fun elAudioSoloSeGuardaSiMandarloOtraVezPuedeServir() {
        listOf(500, 502, 503, 504, 408, 429).forEach { assertTrue("$it", AsistenteIaRules.sirveOtroIntento(it)) }
        listOf(400, 401, 403, 413, 415).forEach { assertFalse("$it", AsistenteIaRules.sirveOtroIntento(it)) }
    }

    @Test
    fun elDictadoSeSumaAlTextoYNoLoBorra() {
        assertEquals("Asigna a Diego", AsistenteIaRules.unirDictado("", "Asigna a Diego"))
        assertEquals("Hola mundo", AsistenteIaRules.unirDictado("Hola ", " mundo"))
        assertEquals("Hola", AsistenteIaRules.unirDictado("Hola", " "))
        assertNull(AsistenteIaRules.textoParaInterpretar("  a "))
        assertEquals("a quién y cuándo", AsistenteIaRules.textoParaInterpretar("  a   quién  y cuándo "))
    }

    @Test
    fun losMensajesDeErrorEstanEnEspanolYLaApiManda() {
        assertEquals("Servicio en mantenimiento.", AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_IA, "Servicio en mantenimiento."))
        assertTrue(AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_IA).contains("formulario normal"))
        assertTrue(AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_MICROFONO).contains("Ajustes"))
        assertTrue(AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_CONEXION).contains("Sin conexión"))
    }

    // ── Repositorio ─────────────────────────────────────────────────────────

    @Test
    fun elIdCreadoSeLeeDelPrimerNivel() {
        assertEquals(123L, AsistenteIaRepository.idCreado("""{"id":123,"anNumber":"AN-1"}"""))
        assertEquals(5L, AsistenteIaRepository.idCreado("""{"anNumber":"AN-1","id":5}"""))
        assertNull(AsistenteIaRepository.idCreado("""{"queued":true}"""))
        assertNull(AsistenteIaRepository.idCreado("""{"userId":9}"""))
        assertNull(AsistenteIaRepository.idCreado("no es json"))
    }

    @Test
    fun laCreacionTerminaEnCreadaOEnCola() {
        assertTrue(propuesta().copy(creacion = Creacion.Creada(1)).yaCreada)
        assertTrue(propuesta().copy(creacion = Creacion.EnCola).yaCreada)
        assertFalse(propuesta().copy(creacion = Creacion.Fallo("x")).yaCreada)
        assertEquals(3, AsistenteIaRules.ejemplos(paraMi = false).size)
        assertEquals(2, AsistenteIaRules.ejemplos(paraMi = true).size)
    }

    @Test
    fun unaActividadAmbiguaNoSeCreaHastaAclararla() {
        val dto = moshi.adapter(PropuestaActividadDto::class.java)
            .fromJson("""{"tipo":"tarea","titulo":"Tomar curso","duda":"¿De qué es el curso y para qué?","payload":{"responsableId":7,"tiempoEstimadoMin":60,"ticketTypeCustom":"Capacitación"}}""")!!
        val p = AsistenteIaRules.aPropuesta(dto, 0)
        assertEquals("¿De qué es el curso y para qué?", AsistenteIaRules.dudaPendiente(p))
        assertTrue(AsistenteIaRules.bloqueos(p, paraMi = true).first().startsWith("Antes de crearla"))
        // Reescribir el título con lo que falta cierra la pregunta; un título igual de corto no.
        assertNotNull(AsistenteIaRules.dudaPendiente(p.copy(titulo = "Curso")))
        assertNull(AsistenteIaRules.dudaPendiente(p.copy(titulo = "Tomar curso de Hik-Connect para soporte")))
        // Sin duda (API anterior o actividad clara) no cambia nada.
        assertNull(AsistenteIaRules.dudaPendiente(propuesta()))
    }

    @Test
    fun laRespuestaALaDudaSeVuelveAInterpretarConElEncargo() {
        val p = propuesta().copy(titulo = "Tomar curso", responsableNombre = "Diana", clienteNombre = "IPADE", duda = "¿De qué es el curso?")
        assertEquals("Que Diana: Tomar curso de IPADE — de Hik-Connect para soporte", AsistenteIaRules.textoAclarado(p, " de Hik-Connect para soporte "))
        // Autoasignación: sin la persona; el cliente no se repite si ya va en el título.
        assertEquals("Curso IPADE — de cámaras", AsistenteIaRules.textoAclarado(p.copy(titulo = "Curso IPADE"), "de cámaras", paraMi = true))
        // Mientras se reinterpreta no se puede crear.
        assertTrue("Entendiendo tu respuesta…" in AsistenteIaRules.bloqueos(p.copy(aclarando = true), paraMi = true))
    }

    @Test
    fun diceEnCualDeLasCuatroAreasQueda() {
        val dto = moshi.adapter(PropuestaActividadDto::class.java)
            .fromJson("""{"tipo":"tarea","titulo":"Levantamiento en Catastro de Cholula","clienteComercial":{"id":40,"nombre":"Catastro Municipal"},"destino":"COMERCIAL","avisos":["Falta claridad: ¿de qué?"],"faltantes":["aclaración","fecha"],"payload":{"responsableId":7}}""")!!
        val p = AsistenteIaRules.aPropuesta(dto, 0)
        assertEquals("Comercial · «Catastro Municipal»", AsistenteIaRules.quedaEn(p))
        assertEquals(40L, AsistenteIaRules.ligaComercial(p))
        assertEquals(listOf("fecha"), AsistenteIaRules.avisosVisibles(p))
        val servicio = p.copy(clienteId = 9, clienteNombre = "IPADE")
        assertEquals("Servicios · «IPADE»", AsistenteIaRules.quedaEn(servicio))
        // El cliente de un proyecto no se anuncia en Servicios (Adam, 22-12-2026).
        assertEquals("Proyectos · «IPADE»", AsistenteIaRules.quedaEn(servicio.copy(payload = servicio.payload + ("tipoClave" to "proyectos.documentacion"))))
        assertNull(AsistenteIaRules.ligaComercial(servicio))
        assertEquals("Proyectos · «CCTV IPADE»", AsistenteIaRules.quedaEn(servicio.copy(proyectoId = 3, proyectoNombre = "CCTV IPADE")))
        assertEquals("Operativo", AsistenteIaRules.quedaEn(p.copy(clienteComercial = null)))
    }

    @Test
    fun laIaArmaElEquipoGuardaHerramientasYRespetaElCompromiso() {
        val dto = moshi.adapter(PropuestaActividadDto::class.java).fromJson(
            """{"tipo":"servicio","titulo":"Correctivo","agenda":{"dia":"2026-12-21","hora":"09:00","compromiso":"14:00"},
               "ayudantes":[{"id":9,"nombre":"Ana"},{"id":7,"nombre":"Diego"}],
               "herramientas":[{"descripcion":"Escalera","cantidad":2}],
               "camposEvidencia":[{"nombre":"Cámara 1","momentos":["ANTES","DESPUES"]}],
               "payload":{"responsableId":7,"tiempoEstimadoMin":90}}""")!!
        val p = AsistenteIaRules.aPropuesta(dto, 0)
        val pasos = AsistenteIaRules.pasosEquipo(p, p.payload, null)
        assertEquals(listOf(7L to "LEAD", 9L to "TECNICO"), pasos.map { it.userId to it.rol })
        assertEquals(1.5, pasos.first().horasPlan, 0.0)
        assertEquals("Escalera", p.herramientasRef.single().descripcion)
        assertEquals("Cámara 1", p.camposEvidencia.single().nombre)
        val cuerpo = AsistenteIaRules.payloadFinal(p, null)
        assertTrue((cuerpo["fechaEntregaEsperada"] as String) > (cuerpo["fechaInicio"] as String))
        // Un motivo largo no pasa de 300 (el tope de la API).
        val largo = p.copy(duracionOrigenEstimada = true, duracionMin = 200, duracionOriginalMin = 90, motivoCambioTiempo = "x".repeat(400))
        assertEquals(300, (AsistenteIaRules.payloadFinal(largo, null)["estandarCambiadoMotivo"] as String).length)
    }

    @Test
    fun quienReparteTambienSePuedeAsignarLoSuyo() {
        val bruno = PersonaAsignableDto(id = 5, nombre = "Bruno Lara")
        val yo = PersonaAsignableDto(id = 61, nombre = "Marcela Tovar", horaEntrada = "10:00")
        assertEquals(listOf(5L, 61L), AsistenteIaRules.conQuienEscribe(listOf(bruno), yo).map { it.id })
        // Ya estaba: una sola vez y con la hora que mandó la API.
        val repetida = AsistenteIaRules.conQuienEscribe(listOf(yo.copy(horaEntrada = null), bruno), yo)
        assertEquals(listOf(5L, 61L), repetida.map { it.id })
        assertEquals("10:00", repetida.last().horaEntrada)
        // Con una API anterior no llega quién escribe: la lista queda igual.
        assertEquals(listOf(bruno), AsistenteIaRules.conQuienEscribe(listOf(bruno), null))
    }

    @Test
    fun siFallaLaConexionSeVuelveAPreguntarCadaVezMasEspaciado() {
        val esperas = (0..5).map { AsistenteIaRules.esperaDeReintento(it) }
        assertEquals(esperas.sorted(), esperas)
        assertEquals(2_000L, esperas.first())
        assertEquals(60_000L, esperas.last())
    }

    @Test
    fun `la sucursal se elige con su numero`() {
        val tienda = mx.nexara.mobile.nativeapp.data.api.SucursalOpcionDto(id = 1L, nombre = "Lago Azul", clientId = 75L, branchNumber = "611")
        assertEquals("Lago Azul · 611", AsistenteIaRules.nombreConNumero(tienda))
        assertEquals("Lago Azul", AsistenteIaRules.nombreConNumero(tienda.copy(branchNumber = " ")))
        val p = propuesta()
        assertEquals("Lago Azul · 611", AsistenteIaRules.textoLugar(p.copy(lugar = "Lago Azul", sucursalElegida = tienda)))
        assertEquals("Bodega 3", AsistenteIaRules.textoLugar(p.copy(lugar = "Bodega 3", sucursalElegida = null, payload = p.payload + ("branchNumber" to "611"))))
    }
}
