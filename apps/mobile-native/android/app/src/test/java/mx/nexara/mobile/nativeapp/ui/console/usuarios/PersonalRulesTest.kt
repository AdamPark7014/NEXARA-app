package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.EmpleadoRefDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaPersonalDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Altas, bajas, incidencias, medidas y cargos (24-12-2026). Mismos casos que iOS `PersonalRulesTests`. */
class PersonalRulesTest {
    @Test
    fun `el dia inicial es hoy solo en su semana`() {
        fun dia(semana: String, hoy: String) = PersonalRules.diaInicial(LocalDate.parse(semana), LocalDate.parse(hoy)).toString()
        assertEquals("2026-12-24", dia("2026-12-21", "2026-12-24"))
        assertEquals("2026-12-14", dia("2026-12-14", "2026-12-24"))
        assertEquals("2026-12-27", dia("2026-12-21", "2026-12-27"))
    }

    @Test
    fun `el numero quita pesos y comas`() {
        assertEquals("1250.5", PersonalRules.numero("$1,250.5"))
        assertEquals("2", PersonalRules.numero(" 2 "))
        assertNull(PersonalRules.numero("-5"))
        assertNull(PersonalRules.numero("1.234"))
        assertNull(PersonalRules.numero(""))
    }

    @Test
    fun `la incidencia dice que falta`() {
        assertEquals("Elige a la persona", PersonalRules.faltaIncidencia(null, "Llegó tarde", "", ""))
        assertEquals("Escribe el concepto", PersonalRules.faltaIncidencia(1, " a ", "", ""))
        assertEquals("Revisa el monto", PersonalRules.faltaIncidencia(1, "Llegó tarde", "mil", ""))
        assertNull(PersonalRules.faltaIncidencia(1, "Llegó tarde", "", "2"))
    }

    @Test
    fun `los totales son por persona y sin lo cancelado`() {
        fun r(id: Long, nombre: String, tipo: String, estado: String = "REGISTRADA") =
            IncidenciaPersonalDto(id = id, userId = 7, tipo = tipo, estado = estado, user = EmpleadoRefDto(7, nombre))
        val t = PersonalRules.totales(
            listOf(r(1, "Omar", "RETARDO"), r(2, "Ana", "BONO"), r(3, "Omar", "BONO"), r(4, "Omar", "RETARDO"), r(5, "Ana", "FALTA_JUSTIFICADA", "CANCELADA")),
        )
        assertEquals(listOf("Ana" to "Bono × 1", "Omar" to "Retardo × 2 · Bono × 1"), t)
    }

    @Test
    fun `los pasos de una medida`() {
        assertEquals("NOTIFICADA", PersonalRules.siguiente("BORRADOR", "AMONESTACION_VERBAL", null)?.estado)
        assertEquals(true, PersonalRules.siguiente("NOTIFICADA", "SUSPENSION", null)?.pideHoja)
        assertNull(PersonalRules.siguiente("BORRADOR", "SUSPENSION", "Falta el reglamento"))
        assertNull(PersonalRules.siguiente("CERRADA", "SUSPENSION", null))
        assertTrue(PersonalRules.puedeAnularse("FIRMADA"))
        assertFalse(PersonalRules.puedeAnularse("ANULADA"))
        assertFalse(PersonalRules.puedeAnularse("CERRADA"))
    }

    @Test
    fun `el cargo pide todo lo de la ley`() {
        fun falta(centavos: Long?, evidencia: Boolean, descargo: String = "Se cayó") =
            PersonalRules.faltaCargo(1, centavos, "Se perdió un taladro", 3, descargo, evidencia)
        assertEquals("Escribe el monto", falta(0, true))
        assertEquals("Agrega la foto o el PDF", falta(100, false))
        assertEquals("Escribe lo que dice la persona", falta(100, true, " "))
        assertNull(falta(100, true))
    }

    @Test
    fun `alta y edicion`() {
        fun falta(correo: String? = "ana@ejemplo.mx", telefono: String = "222 123 4567", rol: String? = "tecnico", contrasena: String? = "Prueba2345") =
            PersonalRules.faltaPersona("Ana Ruiz", correo, telefono, true, rol, contrasena)
        assertNull(falta())
        assertEquals("Escribe un correo válido", falta(correo = "ana@ejemplo"))
        assertEquals("Escribe el teléfono", falta(telefono = ""))
        assertEquals("El teléfono lleva 10 dígitos", falta(telefono = "12345"))
        assertEquals("Elige el tipo de usuario", falta(rol = null))
        assertEquals("La contraseña lleva 8 caracteres, con letras y números", falta(contrasena = "solo-letras"))
        assertNull(falta(correo = null, rol = null, contrasena = null))
    }

    @Test
    fun `la contrasena generada cumple y no se repite`() {
        val varias = List(50) { PersonalRules.generarContrasena() }
        assertTrue(varias.all { it.length == 14 && PersonalRules.contrasenaValida(it) && it.none { c -> c in "0O1lI" } })
        assertEquals(50, varias.toSet().size)
    }

    @Test
    fun `una baja ya autorizada pide explicacion`() {
        assertNull(PersonalRules.faltaBaja(false, ""))
        assertNotNull(PersonalRules.faltaBaja(true, "sí"))
        assertNull(PersonalRules.faltaBaja(true, "Lo autorizó dirección hoy"))
    }

    @Test
    fun `los nombres son legibles`() {
        assertEquals("En prenómina", PersonalRules.estado("EN_COBRO"))
        assertEquals("Algo nuevo", PersonalRules.estado("ALGO_NUEVO"))
        assertEquals("Suspensión", PersonalRules.etiqueta(PersonalRules.MEDIDAS, "SUSPENSION"))
    }

    // ── Qué puede ver (25-12-2026) ────────────────────────────────────────────

    private val tiposConPartes = listOf(
        mx.nexara.mobile.nativeapp.data.api.TipoPersonaDto("arquitecto", "Arquitecto", listOf("erp-proyectos", "erp-videovigilancia")),
        mx.nexara.mobile.nativeapp.data.api.TipoPersonaDto("ing_campo", "Instalador", listOf("erp-vehiculos")),
    )

    @Test
    fun `al cambiar de tipo se olvida lo que el nuevo no trae`() {
        val ocultas = listOf("erp-videovigilancia", "erp-vehiculos")
        assertEquals(listOf("erp-videovigilancia"), PersonalRules.soloDelTipo(tiposConPartes, "arquitecto", ocultas))
        assertEquals(listOf("erp-vehiculos"), PersonalRules.soloDelTipo(tiposConPartes, "ing_campo", ocultas))
        assertEquals(emptyList<String>(), PersonalRules.soloDelTipo(tiposConPartes, null, ocultas))
    }

    @Test
    fun `cada interruptor quita o regresa una parte, sin repetirla`() {
        assertEquals(listOf("a", "b"), PersonalRules.conParte(listOf("a"), "b", ve = false))
        assertEquals(listOf("a", "b"), PersonalRules.conParte(listOf("a", "b"), "b", ve = false))
        assertEquals(listOf("a"), PersonalRules.conParte(listOf("a", "b"), "b", ve = true))
        assertEquals("Todo lo de su puesto", PersonalRules.cuantoVe(14, 0))
        assertEquals("13 de 14", PersonalRules.cuantoVe(14, 1))
    }

    @Test
    fun `la lista vacia viaja como ninguna, porque los campos vacios no se mandan`() {
        assertEquals("ninguna", PersonalRules.ocultasParaApi(emptyList()))
        assertEquals("a,b", PersonalRules.ocultasParaApi(listOf("a", "b")))
    }

    @Test
    fun `un pedido vacio no se manda y uno largo se corta`() {
        assertEquals(null, PersonalRules.pedidoDePerfil("  a "))
        assertEquals("un arquitecto", PersonalRules.pedidoDePerfil(" un arquitecto "))
        assertEquals(PersonalRules.MAX_PEDIDO, PersonalRules.pedidoDePerfil("a".repeat(5_000))?.length)
    }
}
