package mx.nexara.mobile.nativeapp.ui.console.ventas

import mx.nexara.mobile.nativeapp.access.CoreKeys
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaVentaDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.PuedesMandarDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoDto
import mx.nexara.mobile.nativeapp.ui.console.ConsoleRoutes
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Ventas (9.1, 9.2) y los prospectos de Operativo (5.4): lo que se pinta y lo que se puede hacer, como en la web. */
class VentasRulesTest {
    private val cliente = ClienteReconocidoDto(vertiente = "proyecto", id = 7, nombre = "IPADE", por = "correo")
    private val servicio = ClienteReconocidoDto(vertiente = "servicio", id = 9, nombre = "TaskUs", por = "dominio")

    private fun prospecto(
        estado: String = "NURTURING",
        tomadoPor: PersonaVentaDto? = PersonaVentaDto(1, "Ana"),
        mio: Boolean = true,
        yaEsCliente: List<ClienteReconocidoDto> = emptyList(),
    ) = ProspectoDto(id = 5, nombre = "Ana Ruiz", empresa = "TaskUs", estado = estado, tomadoPor = tomadoPor, mio = mio, yaEsCliente = yaEsCliente)

    @Test
    fun `lo que nadie lleva solo se toma`() {
        val a = VentasRules.acciones(prospecto(estado = "NEW", tomadoPor = null, mio = false), veEquipo = false, puedes = null)
        assertTrue(a.tomar)
        assertFalse(a.convertir)
        assertFalse(a.perder)
    }

    @Test
    fun `lo mio se convierte, se pierde y se manda solo a donde mi puesto puede`() {
        val p = prospecto(yaEsCliente = listOf(cliente, servicio))
        val a = VentasRules.acciones(p, veEquipo = false, puedes = PuedesMandarDto(proyecto = true, servicio = false))
        assertTrue(a.convertir)
        assertTrue(a.agendar)
        assertTrue(a.perder)
        assertEquals(listOf(cliente), a.mandar)
        assertNull(a.loLleva)
        assertEquals("Mandar a proyecto de IPADE", VentasRules.textoMandar(cliente))
    }

    @Test
    fun `lo de otro vendedor solo dice quien lo lleva, salvo a quien ve al equipo`() {
        val ajeno = prospecto(tomadoPor = PersonaVentaDto(2, "Iván"), mio = false)
        val vendedor = VentasRules.acciones(ajeno, veEquipo = false, puedes = null)
        assertFalse(vendedor.alguna)
        assertEquals("Iván", vendedor.loLleva)
        val coordinacion = VentasRules.acciones(ajeno, veEquipo = true, puedes = null)
        assertTrue(coordinacion.convertir)
        assertEquals("Iván", coordinacion.loLleva)
    }

    @Test
    fun `un perdido se reabre y un convertido ya no tiene botones`() {
        assertTrue(VentasRules.acciones(prospecto(estado = "LOST"), false, null).reabrir)
        assertFalse(VentasRules.acciones(prospecto(estado = "CONVERTED"), false, null).alguna)
    }

    @Test
    fun `sin duenio solo en prospectos y equipo solo a quien lo ve`() {
        assertEquals(
            listOf(VentasRules.Vista.MIOS, VentasRules.Vista.SIN_DUENO),
            VentasRules.vistas(VentasRules.Seccion.PROSPECTOS, veEquipo = false),
        )
        assertEquals(
            listOf(VentasRules.Vista.MIOS, VentasRules.Vista.EQUIPO),
            VentasRules.vistas(VentasRules.Seccion.EMBUDO, veEquipo = true),
        )
        assertEquals(VentasRules.Vista.MIOS, VentasRules.vistaDelEmbudo(VentasRules.Vista.SIN_DUENO))
    }

    @Test
    fun `el alta pide lo mismo que el servidor y con sus palabras`() {
        assertEquals("Escribe el nombre de la persona o de la empresa.", VentasRules.faltaEnProspecto(" ", "", "5512345678", ""))
        assertEquals("Deja un teléfono o un correo para poder buscarlo.", VentasRules.faltaEnProspecto("Ana", "", "", ""))
        assertEquals("El correo no se ve bien escrito.", VentasRules.faltaEnProspecto("Ana", "", "", "ana@correo"))
        assertEquals("El teléfono lleva al menos 7 dígitos.", VentasRules.faltaEnProspecto("Ana", "", "55-12", ""))
        assertNull(VentasRules.faltaEnProspecto("", "TaskUs", "", "compras@taskus.com"))
    }

    @Test
    fun `oportunidad y motivo`() {
        assertEquals("Escribe de qué es la oportunidad.", VentasRules.faltaEnOportunidad(" ", "100"))
        assertEquals("Escribe el monto con números, por ejemplo 12500.", VentasRules.faltaEnOportunidad("CCTV", "-5"))
        assertNull(VentasRules.faltaEnOportunidad("CCTV", ""))
        assertEquals(125000.5, VentasRules.monto("$125,000.50")!!, 0.001)
        assertEquals("Di por qué se perdió: sirve para vender mejor.", VentasRules.faltaEnMotivo("  "))
        assertEquals("Escribe el nombre del proyecto.", VentasRules.faltaEnMandar("proyecto", ""))
        assertEquals("Escribe qué pide el cliente.", VentasRules.faltaEnMandar("servicio", ""))
    }

    @Test
    fun `textos de la fila`() {
        assertEquals("Sitio web", VentasRules.etiquetaOrigen("contacto-web"))
        assertEquals("Redes sociales", VentasRules.etiquetaOrigen("redes"))
        assertEquals("Sin origen", VentasRules.etiquetaOrigen(null))
        assertEquals("En seguimiento", VentasRules.etiquetaEstado("NURTURING"))
        assertEquals(NxTone.Danger, VentasRules.tonoEstado("LOST"))
        assertEquals("Ana Ruiz · TaskUs", VentasRules.quienEs(prospecto()))
        assertEquals("ana@x.mx", VentasRules.quienEs(ProspectoDto(id = 1, correo = "ana@x.mx")))
        // Escribió a las 21:00 de México del 15, que en UTC ya es 16.
        assertEquals("15 dic", VentasRules.diaCorto("2026-12-16T03:00:00.000Z"))
        assertEquals("mismo correo", VentasRules.razonEnPalabras("correo"))
    }

    @Test
    fun `el titulo sugerido es la primera frase sin cortar palabras`() {
        assertEquals("Necesito cotizar 12 cámaras para la bodega", VentasRules.tituloSugerido("Necesito cotizar 12 cámaras para la bodega. Es urgente."))
        assertEquals("", VentasRules.tituloSugerido(null))
        val largo = "Queremos " + "renovar todo el sistema de videovigilancia ".repeat(4)
        val t = VentasRules.tituloSugerido(largo)
        assertTrue(t.length <= 80)
        assertFalse(t.endsWith(" "))
        assertTrue(largo.startsWith(t))
    }

    @Test
    fun `el cierre dice si ya se paso`() {
        assertEquals("Cierra 20 ene" to false, VentasRules.textoCierre("2027-01-20T12:00:00.000Z", "2026-12-16"))
        assertEquals("Debió cerrar 10 dic" to true, VentasRules.textoCierre("2026-12-10T12:00:00.000Z", "2026-12-16"))
        assertEquals("Sin fecha de cierre" to false, VentasRules.textoCierre(null, "2026-12-16"))
        assertEquals("$12,500", VentasRules.pesos(12499.6))
        assertEquals("1 oportunidad abierta", VentasRules.oportunidades(1))
    }

    @Test
    fun `el monto guardado se corrige sin signos ni comas`() {
        assertEquals("12500", VentasRules.montoEditable(12_500.0))
        assertEquals("1234.5", VentasRules.montoEditable(1_234.5))
        assertEquals("", VentasRules.montoEditable(0.0))
        assertEquals("", VentasRules.montoEditable(null))
    }

    @Test
    fun `cuando toca se cuenta en dias de Mexico`() {
        fun toca(dia: String) = VentasRules.cuandoToca(dia, "2026-12-24")?.first
        assertEquals("hoy", toca("2026-12-24"))
        assertEquals("mañana", toca("2026-12-25"))
        assertEquals("ayer", toca("2026-12-23"))
        assertEquals("hace 6 días", toca("2026-12-18"))
        assertEquals("lun 28", toca("2026-12-28"))
        assertEquals("4 ene", toca("2027-01-04"))
        assertNull(toca("mañana"))
    }

    @Test
    fun `el seguimiento dice que y cuando`() {
        // Las 20:00 de México ya son otro día en UTC.
        fun texto(tipo: String, dia: String) =
            VentasRules.textoSeguimiento(SeguimientoDto(1, tipo, VentasRules.instante(dia, "20:00")), "2026-12-24")?.first
        assertEquals("Llamar hoy", texto("llamada", "2026-12-24"))
        assertEquals("Seguir mañana", texto("otro", "2026-12-25"))
        assertEquals("Venció ayer", texto("visita", "2026-12-23"))
        assertNull(VentasRules.textoSeguimiento(null, "2026-12-24"))
        assertEquals("2026-12-26T12:00:00-06:00", VentasRules.instante("2026-12-26", ""))
        assertEquals("2027-01-04", VentasRules.diaEn(7, "2026-12-28"))
        assertEquals("Ese día ya pasó.", VentasRules.faltaEnDia("2026-12-23", "2026-12-24"))
        assertNull(VentasRules.faltaEnDia("2026-12-24", "2026-12-24"))
    }

    @Test
    fun `lo de hoy dice la hora de Mexico`() {
        val ahora = java.time.Instant.parse("2026-12-24T19:00:00Z")
        assertEquals("Hoy 12:00" to NxTone.Warning, VentasRules.textoVence("2026-12-24T18:00:00.000Z", ahora))
        assertEquals("Hoy 18:30" to NxTone.Info, VentasRules.textoVence("2026-12-25T00:30:00.000Z", ahora))
        assertEquals("Venció ayer" to NxTone.Danger, VentasRules.textoVence("2026-12-23T18:00:00.000Z", ahora))
        assertNull(VentasRules.textoVence("", ahora))
    }

    @Test
    fun `al mandar el aviso dice que se abrio`() {
        assertEquals("Proyecto abierto para IPADE.", VentasRules.avisoMandado("proyecto", "IPADE", null))
        assertEquals("Ticket SV-0042 levantado para TaskUs.", VentasRules.avisoMandado("servicio", "TaskUs", "SV-0042"))
        assertEquals("Ticket levantado para TaskUs.", VentasRules.avisoMandado("servicio", "TaskUs", null))
    }

    @Test
    fun `los vacios son los de la web`() {
        val v = VentasRules.vacio(VentasRules.Seccion.PROSPECTOS, VentasRules.Estado.ABIERTOS, VentasRules.Vista.SIN_DUENO, buscando = false)
        assertEquals("Nada sin dueño", v.titulo)
        assertEquals("Nada con esa búsqueda", VentasRules.vacio(VentasRules.Seccion.PROSPECTOS, VentasRules.Estado.PERDIDOS, VentasRules.Vista.MIOS, true).titulo)
        assertEquals("Sin oportunidades abiertas", VentasRules.vacio(VentasRules.Seccion.EMBUDO, VentasRules.Estado.ABIERTOS, VentasRules.Vista.MIOS, false).titulo)
    }

    @Test
    fun `Ventas entra al menu con la clave de la navegacion y tiene pantalla propia`() {
        assertEquals("erp-ventas", CoreKeys.VENTAS)
        assertEquals(CoreExtraModule.VENTAS, CoreExtraModule.fromKey("erp-ventas"))
        assertEquals(ConsoleRoutes.Ventas, ConsoleRoutes.forExtra(CoreExtraModule.VENTAS))
        assertTrue(ConsoleRoutes.tienePantallaNativa(CoreExtraModule.VENTAS))
        // Operativo suma su pastilla de prospectos (5.4).
        assertTrue(OperativoRules.Vista.PROSPECTOS in OperativoRules.Vista.entries)
    }

    @Test
    fun `quien tiene erp-ventas en su navegacion ve Ventas y quien no, no`() {
        val vende = SessionUser(
            id = 3L,
            nombre = "X",
            email = "x@nexara.com.mx",
            role = "",
            department = "",
            token = "t",
            roleKey = "ing_campo",
            navModuleKeys = listOf("activities", "erp-ventas"),
        )
        val noVende = vende.copy(navModuleKeys = listOf("activities"))
        assertTrue(CoreExtraModule.VENTAS in mx.nexara.mobile.nativeapp.ui.console.CoreMenu.extraModulesFor(vende))
        assertFalse(CoreExtraModule.VENTAS in mx.nexara.mobile.nativeapp.ui.console.CoreMenu.extraModulesFor(noVende))
    }
}
