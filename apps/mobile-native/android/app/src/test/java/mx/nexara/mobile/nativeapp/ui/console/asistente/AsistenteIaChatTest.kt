package mx.nexara.mobile.nativeapp.ui.console.asistente

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.InterpretarRequest
import mx.nexara.mobile.nativeapp.data.api.MensajeChatIaDto
import mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Creacion
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Pregunta
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Asignar con IA» por chat (21-12-2026): lo que falta se pregunta, se contesta en la misma caja y las tarjetas se corrigen. */
class AsistenteIaChatTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** Dos personas, el mismo trabajo en un cliente de proyecto: falta saber de cuál proyecto es. */
    private fun tarjeta(id: Int, nombre: String, extra: String = "") = """
        {"tipo": "tarea", "tipoClave": "proyectos.instalacion", "tipoNombre": "Proyectos · Instalación", "sistema": "Cámaras (CCTV)",
         "titulo": "Instalar 24 cámaras", "responsable": {"id": $id, "nombre": "$nombre"}, "cliente": {"id": 12, "nombre": "Instituto Alameda"},
         "sucursal": {"id": 31, "nombre": "Campus Norte"},
         "traslado": {"lugar": "Campus Norte", "direccion": "Av. Las Torres 100", "lat": 19.1, "lng": -98.2, "minutos": 35},
         "agenda": {"dia": "2026-12-23", "hora": "09:00", "horaDicha": true}, "duracionMin": 480, "duracionOrigen": "dicha",
         "faltantes": ["proyecto"], $extra
         "payload": {"responsableId": $id, "clientId": 12, "titulo": "Instalar 24 cámaras", "coreKind": "tarea", "ticketType": "OTRO",
           "ticketTypeCustom": "Instalación", "tiempoEstimadoMin": 480, "tipoClave": "proyectos.instalacion", "sistema": "Cámaras (CCTV)",
           "branchName": "Campus Norte", "branchAddress": "Av. Las Torres 100", "branchCity": "Puebla",
           "destino": {"direccion": "Av. Las Torres 100", "lat": 19.1, "lng": -98.2}, "trasladoMin": 35, "trasladoModo": "AUTO"}}
    """.trimIndent()

    private val opciones = """
        {"recibe": {"7": ["tarea", "proyecto"], "8": ["tarea"]},
         "clientes": [{"id": 12, "nombre": "Instituto Alameda", "sectores": ["PROYECTO"]}, {"id": 13, "nombre": "Cafés Mirador", "sectores": ["CORPORATIVO"]}],
         "proyectos": [{"id": 90, "nombre": "CCTV", "clientId": 12, "clienteNombre": "Instituto Alameda"}, {"id": 91, "nombre": "Accesos", "clientId": 12}],
         "sucursales": [{"id": 31, "nombre": "Campus Norte", "clientId": 12, "address": "Av. Las Torres 100"},
           {"id": 32, "nombre": "Campus Sur", "clientId": 12, "branchNumber": "S-2", "city": "Atlixco", "state": "Puebla", "address": "Calle 5 200"},
           {"id": 40, "nombre": "Mirador Centro", "clientId": 13}]}
    """.trimIndent()

    private val deProyecto = """{"clave": "proyecto", "texto": "¿De qué proyecto de Instituto Alameda es: «CCTV» o «Accesos»?", "opciones": ["CCTV", "Accesos"], "obligatoria": true, "indices": [0, 1]}"""

    private fun leer(propuestas: List<String>, preguntas: String? = "[$deProyecto]"): RespuestaAsistenteIaDto = moshi.adapter(RespuestaAsistenteIaDto::class.java).fromJson(
        """{"propuestas": [${propuestas.joinToString(",")}], ${preguntas?.let { "\"preguntas\": $it," }.orEmpty()} "mensaje": null, "aclaracion": null, "opciones": $opciones}""",
    )!!

    private val r = leer(listOf(tarjeta(7, "Héctor Zamudio"), tarjeta(8, "Bruno Alcázar")))
    private val preguntas = AsistenteIaRules.aPreguntas(r.preguntas)
    private val dos = AsistenteIaRules.aPropuestas(r.propuestas, preguntas)
    private val clientes = r.opciones!!.clientes!!
    private val proyectos = r.opciones!!.proyectos!!
    private val sucursales = r.opciones!!.sucursales!!
    private fun <T> cuerpo(p: AsistenteIaRules.Propuesta, llave: String): T? {
        @Suppress("UNCHECKED_CAST")
        return AsistenteIaRules.payloadFinal(p)[llave] as T?
    }

    // ── Lectura ─────────────────────────────────────────────────────────────

    @Test
    fun laRespuestaNuevaSeLeeCompleta() {
        val p = dos.first()
        assertEquals("Proyectos · Instalación", AsistenteIaRules.tipoNombreVigente(p))
        assertEquals("Cámaras (CCTV)", p.sistema)
        assertEquals("Campus Norte", p.lugar)
        assertEquals("Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta", AsistenteIaRules.textoTraslado(p))
        assertEquals("S-2", sucursales[1].branchNumber)
        assertEquals(1, preguntas.size)
        assertEquals(preguntas, p.preguntas)
        // El renglón ya no dice «proyecto» a secas: lo dice la pregunta.
        assertEquals(emptyList<String>(), AsistenteIaRules.avisosVisibles(p))
    }

    @Test
    fun unaApiAnteriorSeLeeComoAntes() {
        val vieja = leer(listOf("""{"tipo": "tarea", "titulo": "Tomar curso", "duda": "¿De qué es el curso?", "payload": {"responsableId": 7, "tiempoEstimadoMin": 60}}"""), null)
        assertNull(vieja.preguntas)
        val p = AsistenteIaRules.aPropuestas(vieja.propuestas, AsistenteIaRules.aPreguntas(vieja.preguntas)).single()
        assertEquals("¿De qué es el curso?", AsistenteIaRules.dudaPendiente(p))
        assertNull(AsistenteIaRules.tipoNombreVigente(p))
        assertNull(AsistenteIaRules.textoTraslado(p))
        assertTrue(p.preguntas.isEmpty())
    }

    @Test
    fun laDudaQueYaVieneEnElChatNoSePideDosVeces() {
        val que = """[{"clave": "que", "texto": "¿De qué es el curso?", "opciones": [], "obligatoria": true, "indices": [0]}]"""
        val x = leer(listOf("""{"tipo": "tarea", "titulo": "Tomar curso", "duda": "¿De qué es el curso?", "payload": {"responsableId": 7, "tiempoEstimadoMin": 60, "ticketTypeCustom": "Capacitación"}}"""), que)
        val p = AsistenteIaRules.aPropuestas(x.propuestas, AsistenteIaRules.aPreguntas(x.preguntas)).single()
        assertNull(AsistenteIaRules.dudaPendiente(p))
        assertEquals(listOf("¿De qué es el curso?"), AsistenteIaRules.bloqueos(p))
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(p.copy(titulo = "Tomar curso de cámaras para soporte")))
    }

    @Test
    fun soloALaApiQueNoConoceElChatSeLeHablaSinEl() {
        assertTrue(AsistenteIaRepository.esApiSinChat(400, """{"message":["El campo «version» no se admite aquí"]}"""))
        assertTrue(AsistenteIaRepository.esApiSinChat(400, """{"message":["property conversacion should not exist"]}"""))
        assertFalse(AsistenteIaRepository.esApiSinChat(400, """{"message":"El pedido ya es muy largo: empieza uno nuevo."}"""))
        assertFalse(AsistenteIaRepository.esApiSinChat(403, "version no se admite"))
        assertFalse(AsistenteIaRepository.esApiSinChat(400, null))
        val a = moshi.adapter(InterpretarRequest::class.java)
        assertEquals("""{"texto":"hola"}""", a.toJson(InterpretarRequest("hola")))
        assertEquals(
            """{"texto":"CCTV","conversacion":[{"de":"persona","texto":"hola"}],"version":2}""",
            a.toJson(InterpretarRequest("CCTV", listOf(MensajeChatIaDto("persona", "hola")), 2)),
        )
    }

    // ── Conversación ────────────────────────────────────────────────────────

    @Test
    fun laConversacionGuardaLoDichoYLoPreguntado() {
        val c = AsistenteIaRules.conversacionTras(emptyList(), "que instalen 24 cámaras", null, preguntas)
        assertEquals(listOf("persona", "ia"), c.map { it.de })
        assertEquals(preguntas.single().texto, c.last().texto)
        assertEquals("Me falta esto", AsistenteIaRules.conversacionTras(c, "CCTV", "Me falta esto", preguntas).last().texto)
        // Sin preguntas solo queda lo que dijo la persona.
        assertEquals("persona", AsistenteIaRules.conversacionTras(c, "CCTV", null, emptyList()).last().de)
    }

    @Test
    fun laConversacionLargaConservaElPedidoOriginalYCabeEnLaApi() {
        val larga = List(40) { MensajeChatIaDto(if (it % 2 == 0) "persona" else "ia", "m$it") }
        val c = AsistenteIaRules.conversacionParaApi(larga)
        assertEquals(23, c.size)
        assertEquals("m0", c.first().texto)
        assertEquals("m39", c.last().texto)
        assertEquals(larga.take(5), AsistenteIaRules.conversacionParaApi(larga.take(5)))
    }

    @Test
    fun unaRespuestaCortaTambienVale() {
        assertEquals("sí", AsistenteIaRules.textoParaMandar(" sí ", respondiendo = true))
        assertNull(AsistenteIaRules.textoParaMandar("sí", respondiendo = false))
        assertNull(AsistenteIaRules.textoParaMandar(" \n ", respondiendo = true))
        assertEquals("CCTV. Sin traslado", AsistenteIaRules.textoDeRespuesta("CCTV\n\n  Sin   traslado"))
        assertEquals("¿Es hoy? No", AsistenteIaRules.textoDeRespuesta("¿Es hoy?\nNo"))
    }

    // ── Reemplazar ──────────────────────────────────────────────────────────

    @Test
    fun loCreadoSeQuedaYNoSeVuelveAProponer() {
        val creada = dos[0].copy(creacion = Creacion.Creada(501))
        val despues = AsistenteIaRules.reemplazar(listOf(creada, dos[1]), AsistenteIaRules.aPropuestas(r.propuestas))
        assertEquals(listOf(7L, 8L), despues.map { it.responsableId })
        assertEquals(Creacion.Creada(501), despues[0].creacion)
        // También si se creó con el título corregido a mano: la API regresa el de antes.
        val corregida = creada.copy(titulo = "Instalar cámaras del patio")
        assertEquals(2, AsistenteIaRules.reemplazar(listOf(corregida, dos[1]), AsistenteIaRules.aPropuestas(r.propuestas)).size)
        // En la cola sin señal o a medio crear, igual.
        assertEquals(2, AsistenteIaRules.reemplazar(listOf(dos[0].copy(creacion = Creacion.EnCola), dos[1].copy(creacion = Creacion.Creando)), AsistenteIaRules.aPropuestas(r.propuestas)).size)
        // Otro día sí es otra actividad.
        val otroDia = AsistenteIaRules.aPropuestas(leer(listOf(tarjeta(7, "Héctor Zamudio").replace("2026-12-23", "2026-12-24"))).propuestas)
        val con = AsistenteIaRules.reemplazar(listOf(creada), otroDia)
        assertEquals(listOf("2026-12-23", "2026-12-24"), con.map { it.dia })
        assertEquals(2, con.map { it.indice }.toSet().size)
    }

    @Test
    fun losAjustesAManoSeConservanSoloEnLaMismaActividad() {
        val ajustada = AsistenteIaRules.conLugar(dos[0], sucursales[1]).copy(prioridad = "Alta", hora = "07:30", titulo = "Instalar 24 cámaras en patio")
        val nuevas = AsistenteIaRules.aPropuestas(
            leer(listOf(tarjeta(7, "Héctor Zamudio").replace("\"duracionMin\": 480", "\"duracionMin\": 300"), tarjeta(9, "Olga Prado")), "[]").propuestas,
        )
        val (a, b) = AsistenteIaRules.reemplazar(listOf(ajustada, dos[1]), nuevas)
        assertEquals("Alta", a.prioridad)
        assertEquals("07:30", a.hora)
        assertEquals("Instalar 24 cámaras en patio", a.titulo)
        assertEquals("Campus Sur", a.lugar)
        assertEquals(dos[0].indice, a.indice)
        // Lo que no se tocó a mano sí se actualiza.
        assertEquals(300, a.duracionMin)
        assertTrue(a.preguntas.isEmpty())
        // La de otra persona llega limpia y la que ya no viene se va.
        assertEquals(9L, b.responsableId)
        assertEquals("Media", b.prioridad)
        assertFalse(b.indice in listOf(dos[0].indice, dos[1].indice))
    }

    @Test
    fun elProyectoElegidoAManoNoSobreviveAOtroCliente() {
        val conProyecto = AsistenteIaRules.conProyectoElegido(dos[0], proyectos[0])
        assertEquals(90L, AsistenteIaRules.reemplazar(listOf(conProyecto), AsistenteIaRules.aPropuestas(r.propuestas)).first().proyectoId)
        val otroCliente = tarjeta(7, "Héctor Zamudio").replace("\"id\": 12, \"nombre\": \"Instituto Alameda\"", "\"id\": 13, \"nombre\": \"Cafés Mirador\"").replace("\"clientId\": 12", "\"clientId\": 13")
        val p = AsistenteIaRules.reemplazar(listOf(conProyecto), AsistenteIaRules.aPropuestas(leer(listOf(otroCliente)).propuestas)).single()
        assertEquals(13L, p.clienteId)
        assertNull(p.proyectoId)
    }

    // ── Qué bloquea ─────────────────────────────────────────────────────────

    @Test
    fun laPreguntaObligatoriaBloqueaConSuTextoHastaResolverla() {
        val texto = preguntas.single().texto
        assertEquals(listOf(texto), AsistenteIaRules.bloqueos(dos[0]))
        assertEquals(1, AsistenteIaRules.preguntasAbiertas(preguntas, dos).size)
        // Elegir el proyecto en la tarjeta la destraba; en el chat sigue por la otra persona.
        val lista = AsistenteIaRules.conProyectoElegido(dos[0], proyectos[0])
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(lista))
        assertEquals(1, AsistenteIaRules.preguntasAbiertas(preguntas, listOf(lista, dos[1])).size)
        assertEquals(0, AsistenteIaRules.preguntasAbiertas(preguntas, listOf(lista, AsistenteIaRules.conProyectoElegido(dos[1], proyectos[1]))).size)
        // Lo ya creado no deja preguntas abiertas.
        assertEquals(0, AsistenteIaRules.preguntasAbiertas(preguntas, dos.map { it.copy(creacion = Creacion.Creada(1)) }).size)
    }

    @Test
    fun cadaPreguntaSeResuelveConSuCampoYNoSeRepiteLaFraseDeSiempre() {
        fun con(clave: String, p: AsistenteIaRules.Propuesta, obligatoria: Boolean = true) = p.copy(preguntas = listOf(Pregunta(clave, "¿$clave?", emptyList(), obligatoria, listOf(0))))
        val sinNada = dos[0].copy(responsableId = null, clienteId = null, tipo = "servicio", lugar = null)
        assertEquals("¿quien?", AsistenteIaRules.bloqueos(con("quien", sinNada)).first())
        assertFalse(AsistenteIaRules.bloqueos(con("quien", sinNada)).any { it.startsWith("Elige a quién") })
        assertFalse(AsistenteIaRules.bloqueos(con("cliente", sinNada)).any { it.startsWith("Un servicio necesita") })
        assertFalse("¿cliente?" in AsistenteIaRules.bloqueos(con("cliente", sinNada.copy(clienteId = 13))))
        assertTrue("¿lugar?" in AsistenteIaRules.bloqueos(con("lugar", sinNada)))
        assertFalse("¿lugar?" in AsistenteIaRules.bloqueos(AsistenteIaRules.conLugar(con("lugar", sinNada), null, "Bodega 3")))
        assertFalse("¿lugar?" in AsistenteIaRules.bloqueos(con("lugar", sinNada, obligatoria = false)))
        // El renglón vacío no manda a elegir lo que ya se pregunta arriba.
        assertEquals("Contéstalo arriba", AsistenteIaRules.porElegir(con("lugar", sinNada), "lugar"))
        assertEquals("Elegir…", AsistenteIaRules.porElegir(con("lugar", sinNada), "proyecto"))
        // Ni enseña como un hecho el cliente que todavía se pregunta.
        assertEquals("Contéstalo arriba", AsistenteIaRules.clientePorConfirmar(con("cliente", sinNada), "Sin cliente"))
        assertEquals("Guardería · por confirmar arriba", AsistenteIaRules.clientePorConfirmar(con("cliente", sinNada), "Guardería"))
        assertEquals("Guardería", AsistenteIaRules.clientePorConfirmar(con("lugar", sinNada), "Guardería"))
        assertEquals("Elegir…", AsistenteIaRules.porElegir(con("lugar", sinNada, obligatoria = false), "lugar"))
        // Para mí no se pregunta quién.
        assertFalse("¿quien?" in AsistenteIaRules.bloqueos(con("quien", sinNada), paraMi = true))
    }

    @Test
    fun loQueRecibeCadaQuienLoDiceLaApi() {
        val recibe = r.opciones!!.recibe
        val local = { listOf("tarea", "obra") }
        assertEquals(listOf("tarea", "proyecto"), AsistenteIaRules.tiposQueRecibe(recibe, 7, local))
        assertEquals(listOf("tarea", "obra"), AsistenteIaRules.tiposQueRecibe(recibe, 99, local))
        assertEquals(listOf("tarea", "obra"), AsistenteIaRules.tiposQueRecibe(null, 7, local))
        assertEquals(listOf("tarea", "obra"), AsistenteIaRules.tiposQueRecibe(recibe, null, local))
        // Los chips no ofrecen lo que quien asigna no puede crear, pero el tipo puesto siempre se ve.
        assertEquals(listOf("tarea", "proyecto"), AsistenteIaRules.tiposParaElegir(listOf("tarea", "obra"), listOf("tarea"), "proyecto"))
        assertEquals(listOf("tarea", "obra"), AsistenteIaRules.tiposParaElegir(listOf("tarea", "obra"), null, "tarea"))
    }

    // ── El cuerpo de crear ──────────────────────────────────────────────────

    /** La misma, ya con proyecto puesto por la API. */
    private val completa = AsistenteIaRules.aPropuestas(
        leer(listOf(tarjeta(7, "Héctor Zamudio", "\"proyecto\": {\"id\": 90, \"nombre\": \"CCTV\"},").replace("\"trasladoMin\"", "\"projectId\": 90, \"proyectoPropuestoId\": 90, \"trasladoMin\"")), "[]").propuestas,
    ).single()

    @Test
    fun sinTocarNadaElCuerpoConservaTodoLoDeLaApi() {
        val c = AsistenteIaRules.payloadFinal(completa)
        for (k in completa.payload.keys - setOf("tiempoEstimadoMin", "responsableId", "clientId", "projectId")) assertEquals(k, completa.payload[k], c[k])
        assertEquals("tarea", c["coreKind"])
        assertEquals(90L, c["projectId"])
        assertEquals("proyectos.instalacion", c["tipoClave"])
        assertEquals(35.0, c["trasladoMin"])
        assertEquals("AUTO", c["trasladoModo"])
        assertTrue("destino" in c)
        // Comercial y administrativa también conservan su proyecto.
        assertEquals(90L, cuerpo<Any>(AsistenteIaRules.conTipo(completa, "administrativa"), "projectId"))
    }

    @Test
    fun quitarOCambiarElProyecto() {
        val sin = AsistenteIaRules.payloadFinal(AsistenteIaRules.conProyectoElegido(completa, null))
        assertFalse("projectId" in sin || "proyectoPropuestoId" in sin)
        assertEquals("proyectos.instalacion", sin["tipoClave"])
        val otro = AsistenteIaRules.payloadFinal(AsistenteIaRules.conProyectoElegido(completa, proyectos[1]))
        assertEquals(91L, otro["projectId"])
        assertFalse("proyectoPropuestoId" in otro)
        // Sin cliente puesto, el proyecto trae el suyo.
        val huerfana = AsistenteIaRules.conProyectoElegido(completa.copy(clienteId = null, proyectoId = null), proyectos[0], clientes)
        assertEquals(12L, huerfana.clienteId)
        assertEquals("Instituto Alameda", huerfana.clienteNombre)
    }

    @Test
    fun cambiarElClienteQuitaLoQueEraDelAnterior() {
        val p = AsistenteIaRules.conCliente(completa, clientes[1])
        val c = AsistenteIaRules.payloadFinal(p)
        assertEquals(13L, c["clientId"])
        for (k in listOf("projectId", "proyectoPropuestoId", "tipoClave", "destino", "trasladoMin", "trasladoModo", "branchName", "branchAddress", "branchCity")) assertFalse(k, k in c)
        assertNull(AsistenteIaRules.tipoNombreVigente(p))
        assertNull(AsistenteIaRules.textoTraslado(p))
        // El mismo cliente no quita nada.
        assertEquals(90L, AsistenteIaRules.conCliente(completa, clientes[0]).proyectoId)
        // Un lugar escrito (no una sucursal) no era del cliente anterior: se queda.
        val libre = completa.copy(sucursalId = null, original = completa.original!!.copy(sucursalId = null))
        assertEquals("Campus Norte", cuerpo<Any>(AsistenteIaRules.conCliente(libre, clientes[1]), "branchName"))
    }

    @Test
    fun cambiarElTipoQuitaLaClavePeroNoElProyecto() {
        val p = AsistenteIaRules.conTipo(completa, "proyecto")
        assertFalse("tipoClave" in AsistenteIaRules.payloadFinal(p))
        assertEquals(90L, cuerpo<Any>(p, "projectId"))
        assertNull(AsistenteIaRules.tipoNombreVigente(p))
        // Cambiar qué tarea es también cambia el tipo; volver al propuesto lo recupera.
        assertFalse("tipoClave" in AsistenteIaRules.payloadFinal(completa.copy(subtipo = "Levantamiento")))
        assertEquals("proyectos.instalacion", cuerpo<Any>(AsistenteIaRules.conTipo(p, "tarea"), "tipoClave"))
    }

    @Test
    fun unProyectoConDetalleLoConserva() {
        val x = leer(listOf("""{"tipo": "proyecto", "titulo": "Levantamiento", "payload": {"coreKind": "proyecto", "ticketType": "OTRO", "ticketTypeCustom": "Levantamiento", "tipoClave": "proyectos.levantamiento"}}"""), "[]")
        val c = AsistenteIaRules.payloadFinal(AsistenteIaRules.aPropuestas(x.propuestas).single())
        assertEquals("Levantamiento", c["ticketTypeCustom"])
        assertEquals("OTRO", c["ticketType"])
        // «Otro: Traslado» es un subtipo de tarea válido.
        val y = leer(listOf("""{"tipo": "tarea", "titulo": "Traslado", "payload": {"ticketTypeCustom": "Otro: Traslado"}}"""), "[]")
        assertEquals("Otro: Traslado", AsistenteIaRules.aPropuestas(y.propuestas).single().subtipo)
    }

    @Test
    fun cambiarElLugar() {
        val sur = AsistenteIaRules.conLugar(completa, sucursales[1])
        val c = AsistenteIaRules.payloadFinal(sur)
        assertEquals("Campus Sur", c["branchName"])
        assertEquals("S-2", c["branchNumber"])
        assertEquals("Atlixco", c["branchCity"])
        assertEquals("Calle 5 200", c["branchAddress"])
        for (k in listOf("destino", "trasladoMin", "trasladoModo")) assertFalse(k, k in c)
        assertEquals("proyectos.instalacion", c["tipoClave"])
        val libre = AsistenteIaRules.payloadFinal(AsistenteIaRules.conLugar(completa, null, "  Bodega 3 "))
        assertEquals("Bodega 3", libre["branchName"])
        assertFalse("branchAddress" in libre)
        assertFalse("branchName" in AsistenteIaRules.payloadFinal(AsistenteIaRules.conLugar(completa, null)))
        // Elegir la misma no pierde el traslado.
        assertTrue("destino" in AsistenteIaRules.payloadFinal(AsistenteIaRules.conLugar(completa, sucursales[0])))
        // Sin cliente puesto, la sucursal trae el suyo.
        assertEquals(12L, AsistenteIaRules.conLugar(completa.copy(clienteId = null), sucursales[1], clientes = clientes).clienteId)
    }

    // ── Renglones y botón ───────────────────────────────────────────────────

    @Test
    fun losRenglonesSalenCuandoTocan() {
        assertEquals(listOf(90L, 91L), AsistenteIaRules.proyectosPara(completa, proyectos).map { it.id })
        assertTrue(AsistenteIaRules.muestraProyecto(completa, proyectos))
        val cafe = AsistenteIaRules.conCliente(completa, clientes[1])
        assertFalse(AsistenteIaRules.muestraProyecto(cafe, proyectos))
        assertTrue(AsistenteIaRules.muestraProyecto(AsistenteIaRules.conTipo(cafe, "obra"), proyectos))
        assertTrue(AsistenteIaRules.bloqueos(AsistenteIaRules.conTipo(cafe, "obra"), proyectos = proyectos).any { it.contains("formulario normal") })
        assertEquals("Elige el proyecto.", AsistenteIaRules.bloqueos(AsistenteIaRules.conTipo(cafe, "obra")).first())
        assertTrue(AsistenteIaRules.muestraLugar(cafe, sucursales))
        assertFalse(AsistenteIaRules.muestraLugar(completa.copy(clienteId = null, lugar = null, original = null), sucursales))
        // Quitar el lugar no esconde el renglón: se puede volver a poner.
        assertTrue(AsistenteIaRules.muestraLugar(AsistenteIaRules.conLugar(completa, null), emptyList()))
    }

    @Test
    fun elBotonCuentaLasListasYDiceQueLeFaltaACadaUna() {
        val todos = { _: AsistenteIaRules.Propuesta -> null }
        val ninguna = AsistenteIaRules.resumenCrear(dos, todos)
        assertEquals("Asignar 0 de 2", AsistenteIaRules.etiquetaCrearTodas(ninguna))
        assertTrue(ninguna.listas.isEmpty())
        // Lo mismo para las dos se dice una vez, sobre el botón apagado.
        assertEquals("Héctor Zamudio y Bruno Alcázar: ${preguntas.single().texto}", AsistenteIaRules.textoFaltan(ninguna))
        // Si la pregunta ya se ve arriba, no se repite; lo que no está arriba sí se dice.
        val arriba = listOf(preguntas.single().texto)
        assertEquals("Falta 1 dato: contéstalo arriba.", AsistenteIaRules.textoFaltan(ninguna, arriba))
        val mezcla = ninguna.copy(faltan = ninguna.faltan + ("Ana Ruiz" to "Elige el proyecto."))
        assertTrue("Ana Ruiz: Elige el proyecto." in AsistenteIaRules.textoFaltan(mezcla, arriba))
        val una = AsistenteIaRules.resumenCrear(listOf(AsistenteIaRules.conProyectoElegido(dos[0], proyectos[0]), dos[1]), todos)
        assertEquals("Asignar 1 de 2", AsistenteIaRules.etiquetaCrearTodas(una))
        assertEquals(listOf(0), una.listas)
        assertEquals(listOf("Bruno Alcázar" to preguntas.single().texto), una.faltan)
        val ambas = AsistenteIaRules.resumenCrear(dos.map { AsistenteIaRules.conProyectoElegido(it, proyectos[0]) }, todos)
        assertEquals("Asignar 2", AsistenteIaRules.etiquetaCrearTodas(ambas))
        // La ya creada no cuenta.
        val conCreada = AsistenteIaRules.resumenCrear(listOf(dos[0].copy(creacion = Creacion.Creada(1)), AsistenteIaRules.conProyectoElegido(dos[1], proyectos[0])), todos)
        assertEquals("Asignar 1", AsistenteIaRules.etiquetaCrearTodas(conCreada))
        // Dos de la misma persona se distinguen por el título.
        val misma = AsistenteIaRules.resumenCrear(listOf(dos[0], dos[0].copy(indice = 5, titulo = "Pruebas")), todos)
        assertEquals("Héctor Zamudio («Pruebas»)", misma.faltan[1].first)
        // Quien no puede recibir ese tipo se dice en su renglón.
        val noPuede = AsistenteIaRules.resumenCrear(listOf(completa), { listOf("proyecto") })
        assertTrue(noPuede.faltan.single().second.startsWith("Esa persona no puede recibir"))
    }

    @Test
    fun elAtajoTambienDiceLaPregunta() {
        val m = AtajoIaRules.motivos(dos[0], null)
        assertEquals(listOf(preguntas.single().texto), m)
    }
}
