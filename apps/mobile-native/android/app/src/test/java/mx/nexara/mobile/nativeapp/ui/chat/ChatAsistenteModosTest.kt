package mx.nexara.mobile.nativeapp.ui.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Chat privado y `@asistente` en grupos (16-12-2026): misma regla que `send` de `WorkspaceChat.tsx` y que
 * `refrescarEstadoAsistente` (un API anterior no trae `grupos` y entonces queda lo de siempre).
 */
class ChatAsistenteModosTest {

    private val todo = EstadoAsistente(privado = true, grupos = true, ia = true, tope = 20, restantes = 20)
    private val soloPrivado = todo.copy(grupos = false)

    @Test
    fun `sin grupos en el estado es un API anterior y no se sabe nada`() {
        assertNull(ChatAsistente.estadoDe(privado = null, grupos = null, ia = true, tope = 0, restantes = 0))
        assertNull(ChatAsistente.estadoDe(privado = true, grupos = null, ia = true, tope = 20, restantes = 3))
    }

    @Test
    fun `el estado llega con lo que esta encendido y nunca con cupos negativos`() {
        assertEquals(
            EstadoAsistente(privado = true, grupos = false, ia = false, tope = 20, restantes = 0),
            ChatAsistente.estadoDe(privado = true, grupos = false, ia = false, tope = 20, restantes = -2),
        )
        assertEquals(
            EstadoAsistente(privado = false, grupos = true, ia = true, tope = 20, restantes = 7),
            ChatAsistente.estadoDe(privado = null, grupos = true, ia = true, tope = 20, restantes = 7),
        )
    }

    @Test
    fun `con un API anterior arroba asistente en general se pregunta sin publicar`() {
        assertEquals(
            DestinoMensaje.PREGUNTAR_SIN_PUBLICAR,
            ChatAsistente.destino("@asistente mis pendientes", "general", null, false, estado = null),
        )
        assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("@asistente hola", "operaciones", null, false, estado = null))
    }

    @Test
    fun `con los grupos encendidos el mensaje se publica en cualquier canal y luego se pregunta`() {
        for (canal in listOf("general", "operaciones", "servicio-4", null)) {
            assertEquals(
                DestinoMensaje.PUBLICAR_Y_PREGUNTAR,
                ChatAsistente.destino("Oye @asistente, ¿quién está en jornada?", canal, null, false, todo),
            )
        }
        assertEquals(
            DestinoMensaje.PUBLICAR_Y_PREGUNTAR,
            ChatAsistente.destino("[@Asistente](user:0) ¿cómo subo evidencias?", "operaciones", null, false, todo),
        )
    }

    @Test
    fun `con los grupos apagados la mencion es un mensaje como cualquiera, tambien en general`() {
        assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("@asistente hola", "general", null, false, soloPrivado))
        assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("@asistente hola", "operaciones", null, false, soloPrivado))
    }

    @Test
    fun `una respuesta de hilo, un adjunto o un texto sin mencion nunca van al asistente`() {
        for (estado in listOf(null, todo, soloPrivado)) {
            assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("@asistente hola", "general", 15L, false, estado))
            assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("@asistente hola", "general", null, true, estado))
            assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("hola equipo", "general", null, false, estado))
            assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("escribe a soporte@asistente.mx", "general", null, false, estado))
            assertEquals(DestinoMensaje.PUBLICAR, ChatAsistente.destino("   ", "general", null, false, estado))
        }
    }

    @Test
    fun `donde se le puede arrobar`() {
        assertTrue(ChatAsistente.sePuedeArrobar("general", estado = null))
        assertFalse(ChatAsistente.sePuedeArrobar("operaciones", estado = null))
        assertTrue(ChatAsistente.sePuedeArrobar("operaciones", todo))
        assertFalse(ChatAsistente.sePuedeArrobar("general", soloPrivado))
    }

    @Test
    fun `de donde salio la respuesta, con las mismas palabras que la web`() {
        assertEquals("Respondido con datos de NEXARA", ChatAsistente.fuenteEnPalabras("codigo", null))
        assertEquals("Respondido con datos de NEXARA", ChatAsistente.fuenteEnPalabras(null, "empresa"))
        assertEquals("Respondido con IA", ChatAsistente.fuenteEnPalabras("ia", null))
        assertEquals("Respondido con IA, con los textos de la empresa", ChatAsistente.fuenteEnPalabras("ia", "empresa"))
        assertEquals("Respondido con IA, con la guía de la plataforma", ChatAsistente.fuenteEnPalabras("ia", "plataforma"))
        assertEquals("Respondido con IA, con tus datos de NEXARA", ChatAsistente.fuenteEnPalabras("ia", "datos"))
        assertEquals("Respondido con IA, con conocimiento general del oficio", ChatAsistente.fuenteEnPalabras("ia", "oficio"))
    }

    @Test
    fun `el aviso de cupo solo aparece cuando hay algo que decir`() {
        assertNull(ChatAsistente.notaDeCupo(null))
        assertNull(ChatAsistente.notaDeCupo(todo))
        assertNull(ChatAsistente.notaDeCupo(todo.copy(restantes = 4)))
        assertEquals(
            "Te quedan 3 preguntas abiertas hoy. Lo que está en la plataforma no cuenta.",
            ChatAsistente.notaDeCupo(todo.copy(restantes = 3)),
        )
        assertEquals(
            "Te queda 1 pregunta abierta hoy. Lo que está en la plataforma no cuenta.",
            ChatAsistente.notaDeCupo(todo.copy(restantes = 1)),
        )
        assertTrue(ChatAsistente.notaDeCupo(todo.copy(restantes = 0))!!.startsWith("Hoy ya usaste tus 20 preguntas abiertas."))
        assertTrue(ChatAsistente.notaDeCupo(todo.copy(ia = false))!!.startsWith("Por ahora contesto solo con lo que está en la plataforma"))
    }

    @Test
    fun `la fila fijada del asistente sale con el chat privado encendido y sin nada que la esconda`() {
        assertFalse(ChatAsistente.filaFijada(null, "", sinFiltro = true))
        assertFalse(ChatAsistente.filaFijada(soloPrivado.copy(privado = false), "", sinFiltro = true))
        assertTrue(ChatAsistente.filaFijada(soloPrivado, "", sinFiltro = true))
        assertTrue(ChatAsistente.filaFijada(todo, "  asis ", sinFiltro = true))
        assertTrue(ChatAsistente.filaFijada(todo, "NEXARA", sinFiltro = true))
        assertFalse(ChatAsistente.filaFijada(todo, "almacén", sinFiltro = true))
        // Con «No leídos» o «Fijados» elegido la lista es solo de conversaciones con gente.
        assertFalse(ChatAsistente.filaFijada(todo, "", sinFiltro = false))
    }

    @Test
    fun `el panel sale donde ya hay turnos y la pista del redactor donde se le puede arrobar`() {
        assertEquals("Escribe o pregunta a @asistente…", ChatAsistente.placeholderDelCanal("general", null))
        assertEquals("Escribe un mensaje…", ChatAsistente.placeholderDelCanal("ventas", null))
        assertEquals("Escribe o pregunta a @asistente…", ChatAsistente.placeholderDelCanal("ventas", todo))
        assertEquals("Escribe un mensaje…", ChatAsistente.placeholderDelCanal("general", soloPrivado))
    }

    @Test
    fun `una respuesta publicada en el grupo dice quien la pidio y que la ve todo el grupo`() {
        assertEquals(null, ChatAsistente.pieDePedido(null, null, yoId = 7))
        assertEquals("Lo pediste tú · lo ve todo el grupo", ChatAsistente.pieDePedido(7, "Dana Ruiz", yoId = 7))
        assertEquals("Lo pidió Dana Ruiz · lo ve todo el grupo", ChatAsistente.pieDePedido(9, " Dana Ruiz ", yoId = 7))
        // Sin el nombre (cuenta dada de baja) no queda un hueco a media frase.
        assertEquals("Lo pidió alguien del grupo · lo ve todo el grupo", ChatAsistente.pieDePedido(9, "  ", yoId = 7))
    }

    @Test
    fun `las preguntas para empezar y el saludo son los del perfil que manda el API`() {
        val delCeo = ChatAsistente.estadoDe(
            privado = true,
            grupos = true,
            ia = true,
            tope = 20,
            restantes = 20,
            paraEmpezar = listOf("¿Quién está en jornada?", " ", "¿Cómo reviso evidencias?"),
            bienvenida = "  Pregúntame quién está en jornada.  ",
        )
        assertEquals(listOf("¿Quién está en jornada?", "¿Cómo reviso evidencias?"), ChatAsistente.preguntasParaEmpezar(delCeo))
        assertEquals("Pregúntame quién está en jornada.", ChatAsistente.textoDeBienvenida(delCeo))
    }

    @Test
    fun `un API anterior o una lista vacia dejan las preguntas y el saludo de siempre`() {
        assertEquals(ChatAsistente.PARA_EMPEZAR, ChatAsistente.preguntasParaEmpezar(null))
        assertEquals(ChatAsistente.PARA_EMPEZAR, ChatAsistente.preguntasParaEmpezar(todo))
        assertEquals(ChatAsistente.BIENVENIDA_TEXTO, ChatAsistente.textoDeBienvenida(todo.copy(bienvenida = " ")))
        val muchas = ChatAsistente.estadoDe(true, true, true, 20, 20, paraEmpezar = List(6) { "Pregunta $it" }, bienvenida = null)
        assertEquals(4, ChatAsistente.preguntasParaEmpezar(muchas).size)
    }
}
