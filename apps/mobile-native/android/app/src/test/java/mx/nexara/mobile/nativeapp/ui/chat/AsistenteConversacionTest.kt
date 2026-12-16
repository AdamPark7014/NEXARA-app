package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatMensajeAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatRespuestaAsistenteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La conversación privada con el asistente, renglón por renglón (misma lógica que `AsistenteChat.tsx` de la web). */
class AsistenteConversacionTest {

    private fun guardado(id: Long, rol: String, texto: String, canalId: Long? = null) =
        ChatMensajeAsistenteDto(id = id, rol = rol, texto = texto, fuente = if (rol == "asistente") "codigo" else null, canalId = canalId, createdAt = "2026-12-16T10:00:0${id % 10}.000Z")

    private val guardados = listOf(
        guardado(11, "persona", "¿Qué tengo pendiente hoy?"),
        guardado(12, "asistente", "Tienes 2 actividades."),
    )

    @Test
    fun `lo guardado llega en orden, con quien lo dijo y una clave estable`() {
        val turnos = AsistenteConversacion.deGuardados(guardados + guardado(13, "persona", "@asistente hola", canalId = 4))
        assertEquals(listOf("g-11", "g-12", "g-13"), turnos.map { it.clave })
        assertEquals(listOf(true, false, true), turnos.map { it.mio })
        assertEquals("codigo", turnos[1].fuente)
        assertEquals(4L, turnos[2].canalId)
        assertNull(turnos[1].vivo)
    }

    @Test
    fun `los anteriores se agregan arriba y no se repiten`() {
        val actuales = AsistenteConversacion.deGuardados(guardados)
        val viejos = listOf(guardado(9, "persona", "hola"), guardado(10, "asistente", "Hola."), guardado(11, "persona", "¿Qué tengo pendiente hoy?"))
        val todo = AsistenteConversacion.conAnteriores(actuales, viejos)
        assertEquals(listOf("g-9", "g-10", "g-11", "g-12"), todo.map { it.clave })
    }

    @Test
    fun `el mas viejo guardado es desde donde se piden los anteriores`() {
        assertNull(AsistenteConversacion.masViejoGuardado(emptyList()))
        val turnos = AsistenteConversacion.conPregunta(AsistenteConversacion.deGuardados(guardados), "l-1", "otra", "2026-12-16T10:05:00.000Z")
        assertEquals(11L, AsistenteConversacion.masViejoGuardado(turnos))
        // Solo con lo de esta sesión (sin id) no hay desde dónde pedir.
        assertNull(AsistenteConversacion.masViejoGuardado(AsistenteConversacion.conPregunta(emptyList(), "l-1", "hola", "2026-12-16T10:05:00.000Z")))
    }

    @Test
    fun `la pregunta se ve en cuanto se manda y la respuesta llega con lo suyo`() {
        val conPregunta = AsistenteConversacion.conPregunta(emptyList(), "l-1", "  Asígnale a Luis revisar cámaras  ", "2026-12-16T10:05:00.000Z")
        assertEquals("Asígnale a Luis revisar cámaras", conPregunta.single().texto)
        assertTrue(conPregunta.single().mio)

        val r = ChatRespuestaAsistenteDto(fuente = "ia", texto = "Listo, revisa la propuesta.", sugerencias = listOf("Mis pendientes de hoy"), id = 40, base = "datos")
        val conRespuesta = AsistenteConversacion.conRespuesta(conPregunta, "l-2", r, "2026-12-16T10:05:03.000Z")
        assertEquals(2, conRespuesta.size)
        val respuesta = conRespuesta.last()
        assertEquals(false, respuesta.mio)
        assertEquals(40L, respuesta.id)
        assertEquals("Listo, revisa la propuesta.", respuesta.texto)
        assertEquals("ia", respuesta.fuente)
        assertEquals(r, respuesta.vivo)
    }

    @Test
    fun `solo la respuesta mas reciente conserva sus sugerencias`() {
        val r1 = ChatRespuestaAsistenteDto(texto = "Uno", sugerencias = listOf("a", "b"))
        val r2 = ChatRespuestaAsistenteDto(texto = "Dos", sugerencias = listOf("c"))
        var turnos = AsistenteConversacion.conPregunta(emptyList(), "l-1", "p1", "t")
        turnos = AsistenteConversacion.conRespuesta(turnos, "l-2", r1, "t")
        turnos = AsistenteConversacion.conPregunta(turnos, "l-3", "p2", "t")
        turnos = AsistenteConversacion.conRespuesta(turnos, "l-4", r2, "t")
        assertEquals(emptyList<String>(), turnos[1].vivo!!.sugerencias)
        assertEquals(listOf("c"), turnos[3].vivo!!.sugerencias)
    }

    @Test
    fun `una pregunta que fallo se queda a la vista con su error y al reintentar se le quita`() {
        var turnos = AsistenteConversacion.conPregunta(emptyList(), "l-1", "¿Quién está en jornada?", "t")
        turnos = AsistenteConversacion.conError(turnos, "l-1", "Sin conexión.")
        assertEquals("Sin conexión.", turnos.single().error)
        assertEquals("¿Quién está en jornada?", turnos.single().texto)
        turnos = AsistenteConversacion.sinError(turnos, "l-1")
        assertNull(turnos.single().error)
        assertEquals(1, turnos.size)
    }

    @Test
    fun `la presencia dice como esta el asistente`() {
        assertEquals(EstadoPresencia.REPOSO, AsistenteConversacion.presencia(esperando = false, hablo = false, escribiendo = false))
        assertEquals(EstadoPresencia.ATENTO, AsistenteConversacion.presencia(esperando = false, hablo = false, escribiendo = true))
        assertEquals(EstadoPresencia.HABLANDO, AsistenteConversacion.presencia(esperando = false, hablo = true, escribiendo = true))
        assertEquals(EstadoPresencia.PENSANDO, AsistenteConversacion.presencia(esperando = true, hablo = true, escribiendo = true))
    }

    @Test
    fun `el ultimo renglon del asistente es el que lleva su presencia`() {
        assertNull(AsistenteConversacion.ultimoDelAsistente(emptyList()))
        val turnos = AsistenteConversacion.conPregunta(AsistenteConversacion.deGuardados(guardados), "l-1", "otra", "t")
        assertEquals("g-12", AsistenteConversacion.ultimoDelAsistente(turnos))
    }

    @Test
    fun `al volver a abrir manda lo guardado y lo recien contestado conserva sus propuestas`() {
        var turnos = AsistenteConversacion.conPregunta(emptyList(), "l-1", "asígnale a Luis revisar cámaras", "t")
        val r = ChatRespuestaAsistenteDto(texto = "Te propongo esto.", id = 31, sugerencias = listOf("a"))
        turnos = AsistenteConversacion.conRespuesta(turnos, "r-l-1", r, "t")

        val recargado = AsistenteConversacion.alRecargar(
            turnos,
            listOf(guardado(30, "persona", "asígnale a Luis revisar cámaras"), guardado(31, "asistente", "Te propongo esto.")),
        )

        assertEquals(listOf("g-30", "g-31"), recargado.map { it.clave })
        assertNull(recargado[0].vivo)
        assertEquals(listOf("a"), recargado[1].vivo!!.sugerencias)
    }

    @Test
    fun `los dias se separan una sola vez y en orden`() {
        val turnos = listOf(
            TurnoPrivado("g-1", 1, true, "a", "2026-12-15T18:00:00.000Z"),
            TurnoPrivado("g-2", 2, false, "b", "2026-12-15T18:00:05.000Z"),
            TurnoPrivado("g-3", 3, true, "c", "2026-12-16T09:00:00.000Z"),
        )
        val filas = AsistenteConversacion.conDias(turnos) { it.take(10) }
        assertEquals(
            listOf("dia:2026-12-15", "g-1", "g-2", "dia:2026-12-16", "g-3"),
            filas.map { f -> f.dia?.let { "dia:$it" } ?: f.turno!!.clave },
        )
    }

    @Test
    fun `una respuesta sin texto no cuenta como respuesta`() {
        assertTrue(AsistenteConversacion.sirve(ChatRespuestaAsistenteDto(texto = "Listo.")))
        assertEquals(false, AsistenteConversacion.sirve(ChatRespuestaAsistenteDto(texto = "  ")))
        assertEquals(false, AsistenteConversacion.sirve(null))
    }
}
