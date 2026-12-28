package mx.nexara.mobile.nativeapp.ui.chat

import org.junit.Assert.assertEquals
import org.junit.Test

class ChatMencionesBorradorTest {

    @Test
    fun elBorradorEnsenaSoloElNombre() {
        val (texto, m) = ChatMencionesBorrador.agregar("Hola", "[@Ana López](user:3)")
        assertEquals("Hola @Ana López ", texto)
        assertEquals("@Ana López", m.visible)
        assertEquals("AN-0015 · Cámaras", ChatMencionesBorrador.visible("[AN-0015 · Cámaras](/erp/actividades/20)"))
    }

    @Test
    fun alEnviarVaElCodigoEnSuLugar() {
        val (t1, a) = ChatMencionesBorrador.agregar("", "[@Ana](user:3)")
        val (t2, b) = ChatMencionesBorrador.agregar(t1 + "revisa", "[AN-1 · Rack](/erp/actividades/9)")
        assertEquals(
            "[@Ana](user:3) revisa [AN-1 · Rack](/erp/actividades/9) porfa",
            ChatMencionesBorrador.aMarkdown(t2 + "porfa", listOf(a, b)),
        )
    }

    @Test
    fun siSeBorroLaMencionSeMandaComoTexto() {
        val m = ChatMencionesBorrador.Mencion("@Ana", "[@Ana](user:3)")
        assertEquals("hola a todos", ChatMencionesBorrador.aMarkdown("hola a todos", listOf(m)))
        assertEquals("sin menciones", ChatMencionesBorrador.aMarkdown("sin menciones", emptyList()))
    }

    @Test
    fun dosVecesLaMismaPersona() {
        val m = ChatMencionesBorrador.Mencion("@Ana", "[@Ana](user:3)")
        assertEquals("[@Ana](user:3) y [@Ana](user:3)", ChatMencionesBorrador.aMarkdown("@Ana y @Ana", listOf(m, m)))
    }

    /** Con la @ a media frase, la segunda mención puede quedar antes que la primera en el texto. */
    @Test
    fun enCualquierOrdenCadaQuienLlevaSuCodigo() {
        val ana = ChatMencionesBorrador.Mencion("@Ana", "[@Ana](user:3)")
        val luis = ChatMencionesBorrador.Mencion("@Luis", "[@Luis](user:5)")
        assertEquals("[@Luis](user:5) y [@Ana](user:3)", ChatMencionesBorrador.aMarkdown("@Luis y @Ana", listOf(ana, luis)))
    }
}
