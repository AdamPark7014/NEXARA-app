package mx.nexara.mobile.nativeapp.ui.console.servicios

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioRefDto
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticosDto
import mx.nexara.mobile.nativeapp.ui.console.servicios.ServiciosGestionRules.Paso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemela de `ServiciosGestionRulesTests.swift`: mismos casos, mismos textos que la web. */
class ServiciosGestionRulesTest {
    private val r = ServiciosGestionRules
    /** Jueves 24 de diciembre de 2026, 12:00 en México. */
    private val ahora = Instant.parse("2026-12-24T18:00:00Z")

    @Test
    fun `el plazo dice primero lo que urge`() {
        fun p(estado: String, limite: String?, vencido: Boolean = false) = r.plazo(estado, limite, vencido, ahora)
        assertEquals("Va tarde 2 h" to NxTone.Danger, p("ASIGNADO", "2026-12-24T15:50:00Z", true))
        assertEquals("Va tarde", p("ASIGNADO", "2026-12-24T17:30:00Z", true)?.first)
        assertEquals("Sin asignar" to NxTone.Warning, p("ABIERTO", "2026-12-24T19:00:00Z"))
        assertEquals("Vence en 30 min", p("ASIGNADO", "2026-12-24T18:30:00Z")?.first)
        assertEquals("Vence en 4 h", p("EN_SITIO", "2026-12-24T22:00:00Z")?.first)
        assertEquals("Vence hoy 19:00", p("ASIGNADO", "2026-12-25T01:00:00Z")?.first)
        assertEquals("Vence mañana", p("ASIGNADO", "2026-12-25T18:00:00Z")?.first)
        assertEquals("Vence lun 28", p("ASIGNADO", "2026-12-28T18:00:00Z")?.first)
        assertEquals("Espera visto bueno", p("RESUELTO", null)?.first)
        assertNull(p("ASIGNADO", null))
    }

    @Test
    fun `cada estado ofrece solo sus pasos y al tecnico ninguno`() {
        fun pasos(estado: String, gestiona: Boolean = true) = r.pasos(ServicioTicketDto(id = 1, estado = estado, puedeGestionar = gestiona))
        assertEquals(setOf(Paso.ASIGNAR, Paso.CANCELAR), pasos("ABIERTO"))
        assertEquals(setOf(Paso.ASIGNAR, Paso.CANCELAR), pasos("ASIGNADO"))
        assertEquals(emptySet<Paso>(), pasos("EN_SITIO"))
        assertEquals(setOf(Paso.CERRAR, Paso.REABRIR), pasos("RESUELTO"))
        assertEquals(setOf(Paso.REABRIR), pasos("CERRADO"))
        assertEquals(emptySet<Paso>(), pasos("CANCELADO"))
        assertEquals(emptySet<Paso>(), pasos("ABIERTO", gestiona = false))
    }

    @Test
    fun `quien lo atendio no da su propio visto bueno`() {
        assertTrue(r.notaDeCierre(ServicioTicketDto(id = 1, puedeCerrar = false)).startsWith("Tú lo atendiste"))
        assertTrue(r.notaDeCierre(ServicioTicketDto(id = 1, puedeCerrar = true)).startsWith("También lo puede cerrar el cliente"))
    }

    @Test
    fun `las cifras filtran la lista que cuentan`() {
        val tarde = ServicioTicketFilaDto(id = 1, estado = "ASIGNADO", vencido = true, limite = "2026-12-24T10:00:00Z")
        val hoy = ServicioTicketFilaDto(id = 2, estado = "EN_SITIO", limite = "2026-12-24T23:00:00Z")
        assertTrue(r.cumple(ServiciosGestionRules.Cifra.VENCIDOS, tarde, ahora))
        assertFalse(r.cumple(ServiciosGestionRules.Cifra.VENCEN_HOY, tarde, ahora))
        assertTrue(r.cumple(ServiciosGestionRules.Cifra.VENCEN_HOY, hoy, ahora))
        assertTrue(r.cumple(ServiciosGestionRules.Cifra.EN_SITIO, hoy, ahora))
    }

    @Test
    fun `buscar ignora acentos y acepta palabras sueltas`() {
        val t = ServicioTicketFilaDto(id = 1, folio = "TUS-0012", titulo = "Cámara caída", cliente = ServicioRefDto(nombre = "Task US"))
        assertEquals(1, r.buscar(listOf(t), "camara task").size)
        assertEquals(1, r.buscar(listOf(t), "").size)
        assertEquals(0, r.buscar(listOf(t), "router").size)
        assertEquals("2 sucursales · 1 abierto", r.resumen(ServicioClienteDePanelDto(id = 1, sucursales = 2, abiertos = 1)))
    }

    @Test
    fun `sucursales por numero, nombre o ciudad y la exacta primero`() {
        fun suc(id: Long, clave: String, nombre: String, ciudad: String = "CDMX") = ServicioSucursalFichaDto(id = id, clave = clave, nombre = nombre, ciudad = ciudad)
        val lista = listOf(suc(1, "1229", "Norte"), suc(2, "4100", "Estación Sur"), suc(3, "229", "Jardines"), suc(4, "902", "Mercado", "Iztacalco"))
        fun ids(q: String) = r.buscarSucursales(lista, q).map { it.id }
        assertEquals(listOf(3L, 1L), ids("229"))
        assertEquals(listOf(2L), ids("estacion"))
        assertEquals(listOf(4L), ids("mercado 902"))
        assertEquals(listOf(4L), ids("iztacalco"))
        assertEquals(4, ids(" ").size)
        assertEquals(emptyList<Long>(), ids("nada"))
        assertEquals("229 · Jardines", r.nombre(lista[2]))
    }

    @Test
    fun `los terminados empiezan por lo que espera visto bueno`() {
        val lista = listOf(
            ServicioTicketFilaDto(id = 1, estado = "CANCELADO", creado = "2026-12-23"),
            ServicioTicketFilaDto(id = 2, estado = "CERRADO", creado = "2026-12-20"),
            ServicioTicketFilaDto(id = 3, estado = "CERRADO", creado = "2026-12-22"),
            ServicioTicketFilaDto(id = 4, estado = "RESUELTO", creado = "2026-12-01"),
        )
        assertEquals(listOf(4L, 3L, 2L, 1L), r.ordenarTerminados(lista).map { it.id })
    }

    @Test
    fun `el prefijo se sugiere igual que en el servidor`() {
        assertEquals("TUS", r.prefijoSugerido("TASK US"))
        assertEquals("IPA", r.prefijoSugerido("IPADE"))
        assertEquals("GMN", r.prefijoSugerido("Grupo Médico del Norte"))
        assertEquals("", r.prefijoSugerido("  "))
        assertEquals("AB12", r.limpiarPrefijo("ab-12 "))
    }

    @Test
    fun `el cliente pide nombre y prefijo y manda vacio lo que se borro`() {
        assertEquals("Escribe el nombre del cliente.", r.falta(ServiciosGestionRules.ClienteForm()))
        val f = ServiciosGestionRules.ClienteForm(nombre = " Task US ")
        assertNull(r.falta(f))
        assertEquals("Revisa el correo del contacto.", r.falta(f.copy(contactoCorreo = "ana@")))
        val cuerpo = r.cuerpo(f)
        assertEquals("Task US", cuerpo.nombre)
        assertEquals("TUS", cuerpo.prefijo)
        assertEquals("", cuerpo.encargadoId)
        assertEquals("", cuerpo.rfc)
    }

    @Test
    fun `el acceso pide correo y contrasena con letras y numeros`() {
        assertEquals("Escribe un correo válido.", r.faltaAcceso("ana", "valor-de-prueba-1"))
        assertEquals("La contraseña lleva al menos 10 caracteres.", r.faltaAcceso("ana@ejemplo.com", "prueba1"))
        assertEquals("La contraseña lleva letras y números.", r.faltaAcceso("ana@ejemplo.com", "solo-letras-aqui"))
        assertNull(r.faltaAcceso("ana@ejemplo.com", "valor-de-prueba-1"))
        assertEquals("Sin acceso al portal", r.estadoDeAcceso(null, ahora))
    }

    @Test
    fun `los dias de la estancia cuentan el primero y el ultimo`() {
        val f = ServiciosGestionRules.EstanciaForm(desde = "2026-12-28", hasta = "2027-01-01", monto = "500", personas = setOf(1, 2))
        assertEquals("5 días · $2,500 por persona · $5,000 en total", r.cuenta(f))
        assertNull(r.falta(f))
        assertEquals(1000.0, r.porPersona(f.copy(semanal = true, hasta = "2027-01-04", monto = "500")), 0.0)
        assertEquals("La fecha final va después de la inicial.", r.falta(f.copy(hasta = "2026-12-20")))
        assertEquals("Elige quién va.", r.falta(f.copy(personas = emptySet())))
        assertEquals("28 dic al 1 ene", r.rango("2026-12-28T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))
    }

    @Test
    fun `el monto acepta comas y rechaza lo que no es dinero`() {
        assertEquals(1250.5, r.monto("$1,250.50")!!, 0.0)
        assertNull(r.monto("0"))
        assertNull(r.monto("NaN"))
        assertNotNull(r.faltaViatico("100001"))
        assertNull(r.faltaViatico("350"))
    }

    @Test
    fun `solo se borra un cliente sin historia`() {
        val vacio = ServicioClienteFichaDto(id = 1)
        val nada = ServicioViaticosDto(emptyList(), emptyList())
        assertTrue(r.sePuedeBorrar(vacio, nada))
        assertFalse(r.sePuedeBorrar(vacio, null))
        assertFalse(r.sePuedeBorrar(vacio.copy(tickets = mapOf("CERRADO" to 1)), nada))
        assertFalse(r.sePuedeBorrar(vacio, ServicioViaticosDto(listOf(ServicioViaticoDto(id = 1)), null)))
    }

    @Test
    fun `la historia y la sucursal se leen en palabras`() {
        assertEquals("Reasignado a Diego", r.evento("REASIGNADO", "Diego"))
        assertEquals("Salió del sitio", r.evento("SALIDA", "x"))
        assertEquals("Paso nuevo", r.evento("PASO_NUEVO", null))
        assertEquals("ayer 09:05", r.cuando("2026-12-23T15:05:00Z", ahora))
        assertEquals("Sin dirección", r.datos(ServicioSucursalFichaDto(id = 1, direccion = " ")))
        assertEquals("Reforma 1, Puebla", r.datos(ServicioSucursalFichaDto(id = 1, direccion = "Reforma 1", ciudad = "Puebla", estado = "PUEBLA")))
        assertEquals("Reforma 1, Apizaco, Tlaxcala", r.datos(ServicioSucursalFichaDto(id = 1, direccion = "Reforma 1", ciudad = "Apizaco", estado = "Tlaxcala")))
        assertEquals("Reforma 1, Puebla · Ana", r.datos(ServicioSucursalFichaDto(id = 1, direccion = "Reforma 1", ciudad = "Puebla", contactoNombre = "Ana")))
    }

    @Test
    fun `como llegar solo con calle`() {
        assertEquals("Reforma 1, Puebla", ServiciosGestionRules.paraMapa(ServicioSucursalFichaDto(id = 1, direccion = " Reforma 1 ", ciudad = "Puebla", estado = "")))
        assertEquals(null, ServiciosGestionRules.paraMapa(ServicioSucursalFichaDto(id = 1, direccion = " ", ciudad = "Puebla")))
    }

    @Test
    fun `todo viatico lleva la actividad a la que se carga`() {
        assertEquals("Elige la actividad a la que se carga.", ServiciosGestionRules.faltaActividad(0))
        assertEquals(null, ServiciosGestionRules.faltaActividad(1))
    }
}
