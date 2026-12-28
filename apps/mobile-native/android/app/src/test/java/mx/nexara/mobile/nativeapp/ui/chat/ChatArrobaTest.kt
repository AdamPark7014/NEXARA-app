package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatMencionableDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ChatArrobaTest {
    private val gente = listOf(
        ChatMencionableDto(1, "Ana López", "Diseño"),
        ChatMencionableDto(2, "Íñigo Ruiz", enGrupo = false),
        ChatMencionableDto(3, "Luis Andrade", "Campo"),
    )

    private fun nombres(q: String, nexi: Boolean = true) = ChatArroba.sugerencias(q, gente, nexi).map { it.nombre }

    @Test
    fun conLaArrobaSolaSalenTodosYNexiArriba() {
        assertEquals(listOf("Nexi", "Ana López", "Luis Andrade", "Íñigo Ruiz"), nombres(""))
        assertEquals(listOf("Ana López", "Luis Andrade", "Íñigo Ruiz"), nombres("", nexi = false))
    }

    @Test
    fun buscaPorCualquierNombreYSinAcentos() {
        assertEquals(listOf("Ana López", "Luis Andrade"), nombres("an"))
        assertEquals(listOf("Íñigo Ruiz"), nombres("inigo"))
        assertEquals(listOf("Nexi"), nombres("ia"))
    }

    @Test
    fun sabeCuandoSeEstaEscribiendoUnaArroba() {
        assertEquals("", ChatArroba.consulta("@", 1)?.texto)
        assertEquals("lu", ChatArroba.consulta("hola @lu", 8)?.texto)
        assertNull(ChatArroba.consulta("ana@nexara.com", 14))
        assertNull(ChatArroba.consulta("hola", 4))
        assertNull(ChatArroba.consulta("", 0))
        val ana = ChatMencionesBorrador.Mencion("@Ana López", "[@Ana López](user:1)")
        assertNull(ChatArroba.consulta("@Ana López hola", 15, listOf(ana)))
    }

    @Test
    fun alElegirCambiaSoloLoQueSeIbaEscribiendo() {
        val texto = "dile a @lu que venga"
        val c = ChatArroba.consulta(texto, 10)!!
        val (nuevo, cursor) = ChatArroba.poner(texto, c, ChatArroba.sugerencias("lu", gente, true).first())
        assertEquals("dile a @Luis Andrade que venga", nuevo)
        assertEquals("dile a @Luis Andrade ".length, cursor)
        assertEquals("[@Nexi](user:0)", ChatArroba.NEXI.mencion.token)
    }

    @Test
    fun elBotonPoneLaArrobaSeparada() {
        assertEquals("hola @" to 6, ChatArroba.empezar("hola", 4))
        assertEquals("@" to 1, ChatArroba.empezar("", 0))
    }

    @Test
    fun nexiNoTieneFicha() {
        assertNull(ChatArroba.idDePersona("user:0"))
        assertEquals(7L, ChatArroba.idDePersona("user:7"))
        assertNull(ChatArroba.idDePersona("/erp/actividades/7"))
    }
}
