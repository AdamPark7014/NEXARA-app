package mx.nexara.mobile.nativeapp.ui.console.asistente

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Escribe el atajo» (20-12-2026): lo que se le manda a la IA, cómo se lee su respuesta («Entendí: …»), qué impide aplicarla
 * y el texto de «Aplicar». La IA solo propone; crear es el toque de «Aplicar».
 */
class AtajoIaRulesTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val hoy = LocalDate.of(2026, 12, 20)
    private val persona = PersonaAsignableDto(id = 7, nombre = "Diego Ramírez", email = "diego@nexara.com.mx", horaEntrada = "08:00")

    private fun respuesta(propuesta: String): AsistenteIaRules.Propuesta {
        val json = """{"propuestas": [$propuesta], "aclaracion": null, "opciones": {"clientes": [], "proyectos": []}}"""
        val r = moshi.adapter(RespuestaAsistenteIaDto::class.java).fromJson(json)!!
        return AsistenteIaRules.aPropuesta(r.propuestas!!.first(), 0)
    }

    /** Instalación de 6 cámaras en Toks, para el lunes 21, con proyecto: lista para aplicar. */
    private val completa = """
        {"tipo": "obra", "titulo": "Instalación de 6 cámaras", "responsable": {"id": 3, "nombre": "Otra Persona"},
         "textoResponsable": "Otra", "cliente": {"id": 12, "nombre": "Toks Angelópolis"}, "proyecto": {"id": 90, "nombre": "CCTV Toks"},
         "agenda": {"dia": "2026-12-21", "hora": "09:00", "hasta": "2026-12-21", "horaDicha": true},
         "duracionMin": 240, "duracionOrigen": "dicha", "prioridad": "Media", "faltantes": [], "avisos": [],
         "payload": {"responsableId": 3, "clientId": 12, "projectId": 90, "titulo": "Instalación de 6 cámaras", "coreKind": "obra", "tiempoEstimadoMin": 240}}
    """.trimIndent()

    @Test
    fun laIaRecibeElNombreDeQuienSeLaAsignas() {
        assertEquals(
            "Que Diego Ramírez: instalación de 6 cámaras en Toks el lunes",
            AtajoIaRules.textoParaPersona("Diego Ramírez", "  instalación de 6 cámaras   en Toks el lunes "),
        )
        assertNull(AtajoIaRules.textoParaPersona(null, "algo"))
        assertNull(AtajoIaRules.textoParaPersona("  ", "algo"))
        assertNull(AtajoIaRules.textoParaPersona("Diego", "   "))
        // La petición nunca pasa de lo que acepta la API (2 000 caracteres).
        assertEquals(2000, AtajoIaRules.textoParaPersona("Diego", "x".repeat(5000))!!.length)
    }

    @Test
    fun dicePrimeroQuienFaltaYLuegoQueEsCorto() {
        assertEquals(AtajoIaRules.MENSAJE_SIN_PERSONA, AtajoIaRules.faltaParaInterpretar(false, "instalación de 6 cámaras"))
        assertEquals(AtajoIaRules.MENSAJE_ATAJO_CORTO, AtajoIaRules.faltaParaInterpretar(true, "  cam "))
        assertNull(AtajoIaRules.faltaParaInterpretar(true, "instalación de 6 cámaras en Toks el lunes"))
        assertEquals(6, AtajoIaRules.MIN_LARGO)
        assertEquals(600, AtajoIaRules.MAX_LARGO)
    }

    @Test
    fun todoSaleANombreDeLaPersonaElegida() {
        val p = AtajoIaRules.conPersona(respuesta(completa), persona)
        assertEquals(7L, p.responsableId)
        assertEquals("Diego Ramírez", p.responsableNombre)
        assertNull(p.textoResponsable)
        // La hora dicha se respeta; si nadie dijo hora, manda la entrada de la persona al crear.
        assertEquals("09:00", p.hora)
        val sinHora = respuesta(completa.replace("\"horaDicha\": true", "\"horaDicha\": false"))
        assertNull(AtajoIaRules.conPersona(sinHora, persona).hora)
        // El cuerpo final de «crear» lleva a la persona, no a la que la IA creyó oír.
        val cuerpo = AsistenteIaRules.payloadFinal(p, "08:00")
        assertEquals(7L, cuerpo["responsableId"])
    }

    @Test
    fun unaPropuestaCompletaSeAplicaSinRevision() {
        val p = AtajoIaRules.conPersona(respuesta(completa), persona)
        assertTrue(AtajoIaRules.motivos(p, listOf("obra", "tarea")).isEmpty())
        assertTrue(AtajoIaRules.lista(AtajoIaRules.motivos(p, null)))
    }

    @Test
    fun loQueNecesitaRevisionNoSeCreaAqui() {
        val base = AtajoIaRules.conPersona(respuesta(completa), persona)
        // La persona no puede recibir ese tipo.
        assertTrue(AtajoIaRules.motivos(base, listOf("tarea")).any { it.contains("no puede recibir") })
        // Falta el proyecto de una obra.
        assertTrue(AtajoIaRules.motivos(base.copy(proyectoId = null, proyectoNombre = null), null).any { it.contains("proyecto") })
        // Una duda abierta.
        assertTrue(AtajoIaRules.motivos(base.copy(duda = "¿De qué es el curso?"), null).any { it.contains("¿De qué es el curso?") })
        // Lo que la IA dijo que faltaba (sin repetir la «aclaración», que ya es la duda).
        val faltan = AtajoIaRules.motivos(base.copy(faltantes = listOf("aclaración", " el día ")), null)
        assertTrue(faltan.contains("el día"))
        assertFalse(faltan.contains("aclaración"))
        // Un cliente que no está dado de alta.
        val nuevo = AtajoIaRules.motivos(base.copy(clienteNuevo = "Tienda Nueva", clienteId = null, clienteNombre = null), null)
        assertTrue(nuevo.contains("Falta dar de alta al cliente «Tienda Nueva»."))
    }

    @Test
    fun unServicioConClienteNuevoNoRepiteElAviso() {
        val servicio = respuesta(
            """{"tipo": "servicio", "titulo": "Revisión de cámaras", "clienteNuevo": "Tienda Nueva",
                "agenda": {"dia": "2026-12-21", "hora": "09:00", "horaDicha": true}, "duracionMin": 60,
                "payload": {"responsableId": 7, "titulo": "Revisión de cámaras", "coreKind": "servicio", "tiempoEstimadoMin": 60}}""",
        )
        val m = AtajoIaRules.motivos(AtajoIaRules.conPersona(servicio, persona), null).filter { it.contains("«Tienda Nueva»") }
        assertEquals(1, m.size)
    }

    @Test
    fun variosDiasSeRepartenEnAsignarConIa() {
        val varios = respuesta(completa.replace("\"hasta\": \"2026-12-21\"", "\"hasta\": \"2026-12-23\""))
        assertTrue(AtajoIaRules.variosDias(varios))
        assertTrue(AtajoIaRules.motivos(AtajoIaRules.conPersona(varios, persona), null).any { it.contains("varios días") })
        // El mismo día (o sin «hasta») es un solo día.
        assertFalse(AtajoIaRules.variosDias(respuesta(completa)))
        assertFalse(AtajoIaRules.variosDias(respuesta(completa.replace("\"hasta\": \"2026-12-21\"", "\"hasta\": null"))))
    }

    @Test
    fun entendiDiceQueSeraYCuando() {
        val p = AtajoIaRules.conPersona(respuesta(completa), persona)
        val (titulo, detalle) = AtajoIaRules.lineaEntendida(p, hoy)
        assertEquals("Instalación de 6 cámaras", titulo)
        assertEquals("Diego Ramírez · Obra · Proyectos · «CCTV Toks» · Mañana, 09:00 · 4 h", detalle)
        // Sin título no queda una línea vacía.
        assertEquals("Actividad sin título", AtajoIaRules.lineaEntendida(p.copy(titulo = ""), hoy).first)
    }

    @Test
    fun elBotonCuentaBien() {
        assertEquals("Aplicar", AtajoIaRules.etiquetaAplicar(1, false))
        assertEquals("Aplicar 3 actividades", AtajoIaRules.etiquetaAplicar(3, false))
        assertEquals("Reintentar", AtajoIaRules.etiquetaAplicar(2, true))
        assertNull(AtajoIaRules.avisoDeRevision(0))
        assertEquals("Otra necesita revisión y no se crea aquí.", AtajoIaRules.avisoDeRevision(1))
        assertEquals("2 necesitan revisión y no se crean aquí.", AtajoIaRules.avisoDeRevision(2))
        assertEquals("Listo: 1 actividad para Diego.", AtajoIaRules.listo(1, "Diego"))
        assertEquals("Listo: 3 actividades.", AtajoIaRules.listo(3, null))
    }
}
