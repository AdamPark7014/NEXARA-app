package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.JsonDataException
import com.squareup.moshi.JsonEncodingException
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.ExpedienteCampoDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteHistorialDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * El contrato de `GET expediente/:tipo/:id` y de `POST …/notas`, leído con el mismo Moshi que
 * usa la app. El JSON de arriba es el que devuelve la API para la actividad de la muestra.
 */
class HistorialContratoTest {

    private val moshi: Moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private fun leer(json: String): Historial =
        HistorialContrato.leer(moshi.adapter(ExpedienteHistorialDto::class.java).fromJson(json)!!)

    private val seisEntradas = """
        {"tipo":"Activity","registroId":5,"puedeComentar":true,"entradas":[
          {"id":106,"at":"2026-11-28T22:12:00.000Z","clase":"cambio","origen":"web","autor":{"id":8,"nombre":"Luis García"},"titulo":"cambió la entrega","campos":[{"campo":"fechaMaxima","etiqueta":"Entrega","antes":"sáb 28 nov, 6:00 p.m.","despues":"lun 30 nov, 6:00 p.m."}],"nota":null,"motor":null},
          {"id":105,"at":"2026-11-28T16:07:00.000Z","clase":"cambio","origen":"app","autor":{"id":5,"nombre":"Marco Antonio Rosales"},"titulo":"la empezó","campos":[{"campo":"estatus","etiqueta":"Estado","antes":"Asignada","despues":"En proceso"}],"nota":null,"motor":null},
          {"id":104,"at":"2026-11-28T15:40:00.000Z","clase":"comentario","origen":"app","autor":{"id":5,"nombre":"Marco Antonio Rosales"},"titulo":"comentó","campos":[],"nota":"Faltan 6 de las 14 cámaras.","motor":null},
          {"id":103,"at":"2026-11-27T14:31:00.000Z","clase":"cambio","origen":"regla","autor":null,"titulo":"la reasignó sola","campos":[{"campo":"responsableId","etiqueta":"La lleva","antes":"Rubén Ortega","despues":"Marco Antonio Rosales"}],"nota":"El responsable anterior se dio de baja.","motor":"R7"},
          {"id":102,"at":"2026-11-27T14:02:00.000Z","clase":"cambio","origen":"web","autor":{"id":8,"nombre":"Luis García"},"titulo":"cambió dos datos","campos":[{"campo":"tiempoEstimadoMin","etiqueta":"Tiempo","antes":"5 h","despues":"7 h"},{"campo":"complejidad","etiqueta":"Complejidad","antes":"Media","despues":"Alta"}],"nota":null,"motor":null},
          {"id":101,"at":"2026-11-26T23:48:00.000Z","clase":"alta","origen":"web","autor":{"id":8,"nombre":"Luis García"},"titulo":"la creó","campos":[],"nota":null,"motor":null}
        ]}
    """.trimIndent()

    // ── La respuesta de la muestra ──────────────────────────────────────────

    @Test
    fun leeLasSeisEntradasDeLaMuestra() {
        val h = leer(seisEntradas)
        assertEquals("Activity", h.tipo)
        assertEquals(5L, h.registroId)
        assertTrue(h.puedeComentar)
        assertEquals(listOf(106L, 105L, 104L, 103L, 102L, 101L), h.entradas.map { it.id })
    }

    @Test
    fun unCambioTraeSusCamposConAntesYDespues() {
        val e = leer(seisEntradas).entradas.first { it.id == 106L }
        assertEquals(ClaseEntrada.CAMBIO, e.clase)
        assertEquals(OrigenEntrada.WEB, e.origen)
        assertEquals("Luis García", e.autorNombre)
        assertEquals(8L, e.autorId)
        assertEquals("cambió la entrega", e.titulo)
        assertEquals(Instant.parse("2026-11-28T22:12:00Z"), e.instante)
        assertEquals(listOf(CampoHistorial("Entrega", "sáb 28 nov, 6:00 p.m.", "lun 30 nov, 6:00 p.m.")), e.campos)
        assertNull(e.nota)
        assertNull(e.motor)
    }

    @Test
    fun dosCamposEnUnaMismaEntrada() {
        val e = leer(seisEntradas).entradas.first { it.id == 102L }
        assertEquals(listOf("Tiempo", "Complejidad"), e.campos.map { it.etiqueta })
        assertEquals("cambió dos datos", e.titulo)
    }

    @Test
    fun unComentarioLlevaSuTextoEnLaNota() {
        val e = leer(seisEntradas).entradas.first { it.id == 104L }
        assertEquals(ClaseEntrada.COMENTARIO, e.clase)
        assertEquals("Faltan 6 de las 14 cámaras.", e.nota)
        assertTrue(e.campos.isEmpty())
    }

    @Test
    fun loAutomaticoNoTraeAutorYSiMotor() {
        val e = leer(seisEntradas).entradas.first { it.id == 103L }
        assertEquals(OrigenEntrada.REGLA, e.origen)
        assertNull(e.autorNombre)
        assertNull(e.autorId)
        assertFalse(e.hayAutor)
        assertEquals("R7", e.motor)
        assertEquals("El responsable anterior se dio de baja.", e.nota)
    }

    @Test
    fun elAltaNoTraeCamposNiNota() {
        val e = leer(seisEntradas).entradas.first { it.id == 101L }
        assertEquals(ClaseEntrada.ALTA, e.clase)
        assertTrue(e.campos.isEmpty())
        assertNull(e.nota)
    }

    @Test
    fun laRespuestaDeUnaNotaNuevaTieneLaMismaForma() {
        val json = """{"id":1001,"at":"2026-11-28T23:00:00.000Z","clase":"comentario","origen":"web","autor":{"id":5,"nombre":"Marco Antonio Rosales"},"titulo":"comentó","campos":[],"nota":"Llegan el lunes.","motor":null}"""
        val dto = moshi.adapter(ExpedienteEntradaDto::class.java).fromJson(json)!!
        val e = HistorialContrato.entrada(dto)
        assertEquals(1001L, e.id)
        assertEquals(ClaseEntrada.COMENTARIO, e.clase)
        assertEquals("Llegan el lunes.", e.nota)
        assertEquals(5L, e.autorId)
        assertEquals(Instant.parse("2026-11-28T23:00:00Z"), e.instante)
    }

    // ── Versión vieja contra API nueva, y al revés ──────────────────────────

    @Test
    fun ignoraLosCamposQueNoConoce() {
        val h = leer(
            """{"tipo":"Activity","registroId":5,"puedeComentar":false,"version":3,"entradas":[
                {"id":1,"at":"2026-11-28T10:00:00Z","clase":"cambio","origen":"web","autor":{"id":1,"nombre":"Ana","avatar":"x.png"},
                 "titulo":"cambió algo","campos":[{"campo":"a","etiqueta":"A","antes":"1","despues":"2","tipoDeDato":"numero"}],
                 "nota":null,"motor":null,"deshacible":true}]}""",
        )
        assertEquals(1, h.entradas.size)
        assertEquals(listOf(CampoHistorial("A", "1", "2")), h.entradas[0].campos)
        assertFalse(h.puedeComentar)
    }

    @Test
    fun unaRespuestaSinEntradasNiBanderasNoTumbaNada() {
        val h = leer("{}")
        assertTrue(h.entradas.isEmpty())
        assertFalse(h.puedeComentar)
        assertNull(h.tipo)
        assertNull(h.registroId)
    }

    @Test
    fun sinLaBanderaPuedeComentarNoSePuedeComentar() {
        assertFalse(leer("""{"entradas":[]}""").puedeComentar)
    }

    @Test
    fun unaClaseOUnOrigenNuevosNoRompen() {
        val e = HistorialContrato.entrada(
            ExpedienteEntradaDto(id = 7, at = "2026-11-28T10:00:00Z", clase = "deshecho", origen = "robot", titulo = "hizo algo"),
        )
        assertEquals(ClaseEntrada.OTRA, e.clase)
        assertEquals(OrigenEntrada.OTRO, e.origen)
        // Y una clase desconocida cuenta como cambio para el filtro.
        assertEquals(listOf(e), HistorialRules.filtrar(listOf(e), FiltroHistorial.CAMBIOS))
    }

    @Test
    fun claseYOrigenNoDistinguenMayusculasNiEspacios() {
        assertEquals(ClaseEntrada.COMENTARIO, HistorialContrato.clase(" Comentario "))
        assertEquals(OrigenEntrada.REGLA, HistorialContrato.origen("REGLA"))
        assertEquals(ClaseEntrada.OTRA, HistorialContrato.clase(null))
        assertEquals(OrigenEntrada.OTRO, HistorialContrato.origen(null))
    }

    @Test
    fun unaEntradaSinIdSeConservaConUnIdPropioNegativo() {
        val h = HistorialContrato.leer(
            ExpedienteHistorialDto(
                entradas = listOf(
                    ExpedienteEntradaDto(at = "2026-11-28T10:00:00Z", titulo = "a"),
                    ExpedienteEntradaDto(at = "2026-11-28T11:00:00Z", titulo = "b"),
                ),
            ),
        )
        assertEquals(2, h.entradas.size)
        assertTrue(h.entradas.all { it.id < 0 })
        assertEquals(2, h.entradas.map { it.id }.distinct().size)
    }

    @Test
    fun unTituloEnBlancoCaeEnUnaFraseSegunLaClase() {
        fun titulo(clase: String) = HistorialContrato.entrada(ExpedienteEntradaDto(id = 1, clase = clase, titulo = "  ")).titulo
        assertEquals("comentó", titulo("comentario"))
        assertEquals("hizo un cambio", titulo("cambio"))
        assertEquals("dejó un aviso", titulo("sistema"))
        assertEquals("creó el registro", titulo("alta"))
    }

    @Test
    fun unCampoSinNadaQueEnseñarSeDescarta() {
        val e = HistorialContrato.entrada(
            ExpedienteEntradaDto(
                id = 1,
                campos = listOf(
                    ExpedienteCampoDto(),
                    ExpedienteCampoDto(campo = "x", antes = null, despues = "5"),
                ),
            ),
        )
        // El primero no trae nada; el segundo usa el nombre técnico como etiqueta.
        assertEquals(listOf(CampoHistorial("x", null, "5")), e.campos)
    }

    @Test
    fun textosEnBlancoSonSinDato() {
        val e = HistorialContrato.entrada(
            ExpedienteEntradaDto(
                id = 1,
                nota = "   ",
                motor = "",
                campos = listOf(
                    ExpedienteCampoDto(campo = "p", etiqueta = "Prioridad", antes = "", despues = " Alta "),
                ),
            ),
        )
        assertNull(e.nota)
        assertNull(e.motor)
        assertEquals(CampoHistorial("Prioridad", null, "Alta"), e.campos.single())
    }

    // ── Fechas ──────────────────────────────────────────────────────────────

    @Test
    fun laFechaAceptaZuluYDesfase() {
        assertEquals(Instant.parse("2026-11-28T22:12:00Z"), HistorialContrato.instante("2026-11-28T22:12:00.000Z"))
        assertEquals(Instant.parse("2026-11-28T22:12:00Z"), HistorialContrato.instante("2026-11-28T16:12:00-06:00"))
    }

    @Test
    fun unaFechaIlegibleDaNuloYLaEntradaSeConserva() {
        assertNull(HistorialContrato.instante("ayer"))
        assertNull(HistorialContrato.instante(null))
        assertNull(HistorialContrato.instante("  "))
        val e = HistorialContrato.entrada(ExpedienteEntradaDto(id = 3, at = "no es fecha", titulo = "x"))
        assertNull(e.instante)
        assertEquals(3L, e.id)
    }

    // ── Respuestas que no son una entrada ───────────────────────────────────

    @Test
    fun laRespuestaDeLaColaOfflineNoSePareceAUnaEntrada() {
        // Si alguna vez una nota se encolara, el cuerpo sería este: sin `id`, la pantalla lo nota.
        val dto = moshi.adapter(ExpedienteEntradaDto::class.java).fromJson("""{"queued":true,"offline":true}""")!!
        assertNull(dto.id)
    }

    @Test
    fun unTipoMalDeUnCampoEsUnErrorDeFormatoYNoUnaCaidaDeRed() {
        val adapter = moshi.adapter(ExpedienteHistorialDto::class.java)
        assertThrows(JsonDataException::class.java) { adapter.fromJson("""{"registroId":"cinco"}""") }
        assertThrows(JsonEncodingException::class.java) { adapter.fromJson("{no es json") }
        assertEquals(TipoFallo.FORMATO, HistorialFallos.clasificar(JsonDataException("x")).tipo)
        val sintaxis = runCatching { adapter.fromJson("{no es json") }.exceptionOrNull()
        assertNotNull(sintaxis)
        assertEquals(TipoFallo.FORMATO, HistorialFallos.clasificar(sintaxis!!).tipo)
    }
}
