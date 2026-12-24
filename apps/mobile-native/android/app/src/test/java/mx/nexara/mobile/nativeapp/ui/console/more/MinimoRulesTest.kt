package mx.nexara.mobile.nativeapp.ui.console.more

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `MinimoReglasTests.swift`. */
class MinimoRulesTest {
    @Test
    fun `lee cantidades de cero o mas`() {
        assertEquals(12.0, MinimoRules.leer(" 12 ")!!, 0.0)
        assertEquals(2.5, MinimoRules.leer("2,5")!!, 0.0)
        assertEquals(0.0, MinimoRules.leer("0")!!, 0.0)
        assertNull(MinimoRules.leer(""))
        assertNull(MinimoRules.leer("-1"))
        assertNull(MinimoRules.leer("doce"))
    }

    @Test
    fun `empieza en lo que ya tiene`() {
        assertEquals("5", MinimoRules.inicial(5.0))
        assertEquals("2.5", MinimoRules.inicial(2.5))
        assertEquals("", MinimoRules.inicial(0.0))
        assertEquals("", MinimoRules.inicial(null))
    }

    @Test
    fun `el aviso dice que quedo`() {
        assertEquals("«Cable» avisa cuando queden 5 o menos.", MinimoRules.aviso("Cable", 5.0))
        assertEquals("«Cable» ya no avisa por mínimo.", MinimoRules.aviso("Cable", 0.0))
    }

    @Test
    fun `solo ofrece reemplazar cuando el producto ya tenia otro codigo`() {
        assertEquals(true, MinimoRules.pideReemplazo(409, "El producto ya tiene el código 1: si cambió de empaque, confirma que quieres reemplazarlo."))
        assertEquals(false, MinimoRules.pideReemplazo(409, "El código 1 ya es de «Cable» (clave C-1)"))
        assertEquals(false, MinimoRules.pideReemplazo(400, "reemplazarlo"))
        assertEquals(false, MinimoRules.pideReemplazo(null, null))
    }
}
