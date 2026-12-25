package mx.nexara.mobile.nativeapp.ui.servicioportal

import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.CajaClienteDto
import mx.nexara.mobile.nativeapp.data.api.CajaPortalVistaDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.CajaSucursalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalEventoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalSucursalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalTicketDto
import mx.nexara.mobile.nativeapp.data.session.SessionRefreshPolicy
import mx.nexara.mobile.nativeapp.data.session.SessionRefreshPolicy.On401
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServicioPortalRulesTest {
    private fun sesion(rol: String) = SessionUser(id = 1, nombre = "x", email = "a@b.mx", role = rol, department = "", token = "t", isClient = true)

    @Test
    fun `reconoce la sesion del portal de servicio y no la del portal viejo`() {
        assertTrue(ServicioPortalRules.esSesion(sesion(ServicioPortalRules.ROL_CLIENTE)))
        assertTrue(ServicioPortalRules.esSucursal(sesion(ServicioPortalRules.ROL_SUCURSAL)))
        assertFalse(ServicioPortalRules.esSesion(sesion("CLIENT_PORTAL")))
        assertFalse(ServicioPortalRules.esSesion(null))
    }

    @Test
    fun `estados en palabras del cliente`() {
        assertEquals("Recibido", ServicioPortalRules.estado("ABIERTO"))
        assertEquals("Resuelto · falta tu visto bueno", ServicioPortalRules.estado("RESUELTO"))
        assertEquals("En revisión", ServicioPortalRules.estado("RARO"))
        assertEquals("Llegó el técnico", ServicioPortalRules.evento("ENTRADA"))
        assertEquals("Actualización", ServicioPortalRules.evento("OTRO_EVENTO"))
        assertEquals("Punto de venta", ServicioPortalRules.categoria("POS"))
        assertEquals("Prioridad normal", ServicioPortalRules.prioridad("NORMAL"))
    }

    @Test
    fun `seguimiento sin fotos y detalle solo del cliente o la resolucion`() {
        val ev = listOf(
            ServicioPortalEventoDto("LEVANTADO", "interno"),
            ServicioPortalEventoDto("FOTO_ANTES", null),
            ServicioPortalEventoDto("RESUELTO", "Se cambió la fuente"),
            ServicioPortalEventoDto("REABIERTO_CLIENTE", "Sigue sin prender"),
        )
        val s = ServicioPortalRules.seguimiento(ev)
        assertEquals(3, s.size)
        assertNull(ServicioPortalRules.detalleVisible(s[0]))
        assertEquals("Se cambió la fuente", ServicioPortalRules.detalleVisible(s[1]))
        assertEquals("Sigue sin prender", ServicioPortalRules.detalleVisible(s[2]))
    }

    @Test
    fun `aviso de visto bueno pendiente`() {
        val filas = listOf(ServicioPortalTicketDto(1, estado = "RESUELTO"), ServicioPortalTicketDto(2, estado = "RESUELTO"), ServicioPortalTicketDto(3, estado = "ABIERTO"))
        assertEquals("2 tickets esperan tu visto bueno.", ServicioPortalRules.avisoPorRevisar(ServicioPortalRules.porRevisar(filas)))
        assertEquals("Un ticket espera tu visto bueno.", ServicioPortalRules.avisoPorRevisar(1))
        assertNull(ServicioPortalRules.avisoPorRevisar(0))
    }

    @Test
    fun `la cuenta con sucursales elige sucursal, la sucursal no`() {
        val sucs = listOf(ServicioPortalSucursalDto(5, "Centro", "S01"))
        assertTrue(ServicioPortalRules.pideSucursal(esSucursal = false, sucursales = sucs))
        assertFalse(ServicioPortalRules.pideSucursal(esSucursal = true, sucursales = sucs))
        assertFalse(ServicioPortalRules.puedeLevantar("No prende", pideSucursal = true, sucursalId = null))
        assertTrue(ServicioPortalRules.puedeLevantar("No prende", pideSucursal = true, sucursalId = 5))
        assertFalse(ServicioPortalRules.puedeLevantar("  ", pideSucursal = false, sucursalId = null))
        assertEquals("S01 · Centro, Puebla", ServicioPortalRules.sucursalLarga(ServicioPortalSucursalDto(5, "Centro", "S01", "Puebla")))
    }

    @Test
    fun `juntar mensajes no repite y queda en orden`() {
        val a = listOf(ServicioPortalMensajeDto(1), ServicioPortalMensajeDto(3))
        val r = ServicioPortalRules.juntar(a, listOf(ServicioPortalMensajeDto(3), ServicioPortalMensajeDto(2)))
        assertEquals(listOf(1L, 2L, 3L), r.map { it.id })
    }

    @Test
    fun `carriles y vista previa`() {
        val cuenta = ServicioPortalCarrilDto(10, "cliente", "Cliente directo")
        val suc = ServicioPortalCarrilDto(11, "sucursal:5", "S01 Centro")
        val ms = listOf(ServicioPortalMensajeDto(1, carrilId = 11, deNexara = true, cuerpo = "Vamos en camino"))
        assertEquals("Tu cuenta", ServicioPortalRules.nombreCarril(cuenta))
        assertEquals("Tu cuenta con NEXARA", ServicioPortalRules.tituloCarril(cuenta))
        assertEquals("Lo general de tu cuenta", ServicioPortalRules.vistaPrevia(cuenta, ms))
        assertEquals("NEXARA: Vamos en camino", ServicioPortalRules.vistaPrevia(suc, ms))
        assertEquals(1, ServicioPortalRules.delCarril(ms, 11).size)
        assertTrue(ServicioPortalRules.delCarril(ms, null).isEmpty())
    }

    @Test
    fun `caja agrupa generales y sucursales activas con contrasenas`() {
        val v = CajaPortalVistaDto(
            configurada = true,
            cliente = CajaClienteDto(1, "Grupo Tusa", listOf(CajaSecretoDto(1, etiqueta = "Router"))),
            sucursales = listOf(
                CajaSucursalDto(5, "S01", "Centro", activa = true, secretos = listOf(CajaSecretoDto(2, etiqueta = "DVR"))),
                CajaSucursalDto(6, "S02", "Norte", activa = false, secretos = listOf(CajaSecretoDto(3))),
                CajaSucursalDto(7, "S03", "Sur", activa = true, secretos = emptyList()),
            ),
        )
        val g = ServicioPortalRules.gruposCaja(v)
        assertEquals(listOf("Generales de Grupo Tusa", "S01 · Centro"), g.map { it.titulo })
        assertFalse(ServicioPortalRules.faltaConfigurar(v, esSucursal = false))
        assertTrue(ServicioPortalRules.faltaConfigurar(v.copy(configurada = false), esSucursal = false))
        assertFalse(ServicioPortalRules.faltaConfigurar(v.copy(configurada = false), esSucursal = true))
        assertEquals("Tu contraseña de entrada", ServicioPortalRules.etiquetaContrasena(true))
        assertEquals("4:05", ServicioPortalRules.restante(245_000, 0))
    }

    @Test
    fun `un 401 del portal de servicio fuera de sus rutas no cierra la sesion`() {
        fun d(path: String) = SessionRefreshPolicy.decideOn401(path, "T", false, "T", storedIsPortal = true, storedIsServicioPortal = true)
        assertEquals(On401.PassThrough, d("/api/devices/push-token"))
        assertEquals(On401.NotifyExpired, d("/api/servicios/portal/tickets"))
        assertEquals(On401.NotifyExpired, d("/api/servicios/portal/caja"))
        // Abrir la caja o ver una contraseña: el 401 es «contraseña incorrecta» o «se cerró la caja».
        assertEquals(On401.PassThrough, d("/api/servicios/portal/caja/abrir"))
        assertEquals(On401.PassThrough, d("/api/servicios/portal/caja/secretos/9/ver"))
        assertEquals(On401.PassThrough, d("/api/servicios/portal/entrar"))
    }

    @Test
    fun `la contrasena de la caja se pone aqui y dice que le falta`() {
        assertEquals("Escribe tu contraseña de entrada.", ServicioPortalRules.faltaParaConfigurar("", "Segura2026x", "Segura2026x", "a@b.mx"))
        assertEquals("La contraseña de la caja lleva al menos 10 caracteres.", ServicioPortalRules.faltaParaConfigurar("entrada1", "corta1", "corta1", "a@b.mx"))
        assertEquals("Usa letras y números.", ServicioPortalRules.faltaParaConfigurar("entrada1", "solamenteletras", "solamenteletras", "a@b.mx"))
        assertEquals("Usa una distinta a la de entrar al portal.", ServicioPortalRules.faltaParaConfigurar("Segura2026x", "Segura2026x", "Segura2026x", "a@b.mx"))
        assertEquals("Las dos contraseñas nuevas no son iguales.", ServicioPortalRules.faltaParaConfigurar("entrada1", "Segura2026x", "otra", "a@b.mx"))
        assertEquals("Escribe el correo donde quieres recuperarla.", ServicioPortalRules.faltaParaConfigurar("entrada1", "Segura2026x", "Segura2026x", "sin arroba"))
        assertEquals(null, ServicioPortalRules.faltaParaConfigurar("entrada1", "Segura2026x", "Segura2026x", " a@b.mx "))
    }
}
