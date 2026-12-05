package mx.nexara.mobile.nativeapp.data.console

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.DineroDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * La fila de dinero del Inicio del director. Lo que no puede fallar: que **sin permiso no salga**, que el JSON real de
 * `armarDinero` (importes como número, con campos que la app no declara) se lea sin perder un centavo y que una cifra
 * que no se entiende no se pinte como cero.
 */
class DineroInicioRulesTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private fun usuario(vararg permisos: String, superadmin: Boolean = false, cliente: Boolean = false, sucursal: Boolean = false) = SessionUser(
        id = 1, nombre = "Valeria", email = "valeria@ejemplo.test", role = "CEO", department = "Dirección", token = "t",
        permissions = permisos.toList(), isSuperAdmin = superadmin, isClient = cliente, isBranchUser = sucursal,
    )

    /** Forma real de `armarDinero` (apps/api/src/accounting/dinero/dinero.ts), con el flujo a 13 semanas recortado. */
    private val respuesta = """
        {"hoy":"2026-12-04","caja":{"total":1250000.5,"cuentas":[{"id":1,"nombre":"BBVA","saldo":1000000.25,"moneda":"MXN"},{"id":2,"nombre":"Santander","saldo":250000.25,"moneda":"MXN"}]},
         "porCobrar":297134,"porPagar":{"proveedores":12000,"nomina":0,"gastos":3200.25,"viaticos":950,"total":16150.25},
         "capitalDeTrabajo":1531984.25,
         "flujo13":[{"desde":"2026-11-30","hasta":"2026-12-06","entra":100,"sale":50,"neto":50,"acumulado":1250050.5}],
         "alerta":"La caja no alcanza la semana del 2026-12-14"}
    """.trimIndent()

    private fun dto(json: String = respuesta) = moshi.adapter(DineroDto::class.java).fromJson(json)!!

    // ── Permisos ────────────────────────────────────────────────────────────

    @Test fun `con cualquiera de los tres permisos de contabilidad se ve`() {
        assertTrue(DineroInicioRules.puedeVer(usuario("contabilidad.view")))
        assertTrue(DineroInicioRules.puedeVer(usuario("contabilidad.manage")))
        assertTrue(DineroInicioRules.puedeVer(usuario("accounting.view")))
        assertTrue(DineroInicioRules.puedeVer(usuario("otra.cosa", "ACCOUNTING.VIEW")))
    }

    @Test fun `sin permiso no sale, ni a cliente, sucursal o sesion vacia`() {
        assertFalse(DineroInicioRules.puedeVer(null))
        assertFalse(DineroInicioRules.puedeVer(usuario()))
        assertFalse(DineroInicioRules.puedeVer(usuario("workflow.view", "cotizaciones.access")))
        assertFalse(DineroInicioRules.puedeVer(usuario("contabilidad.view", cliente = true)))
        assertFalse(DineroInicioRules.puedeVer(usuario("contabilidad.view", sucursal = true)))
    }

    @Test fun `el superadmin pasa el guard del servidor aunque no liste el permiso`() {
        assertTrue(DineroInicioRules.puedeVer(usuario(superadmin = true)))
    }

    // ── Importes ────────────────────────────────────────────────────────────

    @Test fun `los importes se leen en centavos exactos, enteros o con decimales`() {
        assertEquals(29_713_400L, DineroInicioRules.centavos("297134"))
        assertEquals(125_000_050L, DineroInicioRules.centavos("1250000.5"))
        assertEquals(1_615_025L, DineroInicioRules.centavos(" 16150.25 "))
        assertEquals(-120_000L, DineroInicioRules.centavos("-1200"))
        assertEquals(0L, DineroInicioRules.centavos("0"))
    }

    @Test fun `un importe que no se entiende es null, no cero`() {
        assertNull(DineroInicioRules.centavos(null))
        assertNull(DineroInicioRules.centavos(""))
        assertNull(DineroInicioRules.centavos("abc"))
    }

    // ── La respuesta real ───────────────────────────────────────────────────

    @Test fun `el JSON de armarDinero se lee completo y se ignora lo que la fila no pinta`() {
        val r = DineroInicioRules.resumen(dto())!!
        assertEquals(125_000_050L, r.cajaCentavos)
        assertEquals(29_713_400L, r.porCobrarCentavos)
        assertEquals(1_615_025L, r.porPagarCentavos)
        assertEquals(2, r.cuentas)
        assertEquals("La caja no alcanza la semana del 2026-12-14", r.alerta)
    }

    @Test fun `lo por pagar se explica de mayor a menor y sin los ceros`() {
        val r = DineroInicioRules.resumen(dto())!!
        assertEquals(listOf("Proveedores", "Gastos", "Viáticos"), r.componentesPorPagar)
        assertEquals("proveedores, gastos y 1 más", DineroInicioRules.textoPorPagar(r.componentesPorPagar))
        assertEquals("nómina", DineroInicioRules.textoPorPagar(listOf("Nómina")))
        assertEquals("nómina y gastos", DineroInicioRules.textoPorPagar(listOf("Nómina", "Gastos")))
        assertEquals("nada pendiente", DineroInicioRules.textoPorPagar(emptyList()))
    }

    @Test fun `sin alerta del servidor no se inventa una`() {
        val r = DineroInicioRules.resumen(dto(respuesta.replace(Regex(""""alerta":"[^"]*""""), """"alerta":null""")))!!
        assertNull(r.alerta)
    }

    @Test fun `una respuesta sin ninguna de las tres cifras no pinta fila`() {
        assertNull(DineroInicioRules.resumen(null))
        assertNull(DineroInicioRules.resumen(dto("""{"hoy":"2026-12-04"}""")))
    }

    @Test fun `con una sola cifra la fila se arma y las demas quedan en cero`() {
        val r = DineroInicioRules.resumen(dto("""{"porCobrar":500}"""))!!
        assertEquals(50_000L, r.porCobrarCentavos)
        assertEquals(0L, r.cajaCentavos)
        assertEquals(0, r.cuentas)
    }

    // ── Formato ─────────────────────────────────────────────────────────────

    @Test fun `el dinero del Inicio usa el formato unico de la app, con centavos y sin M ni k`() {
        assertEquals("$297,134.00", DineroInicioRules.monto(29_713_400L))
        assertEquals("$999,999.99", DineroInicioRules.monto(99_999_999L))
        assertEquals("$1,000,000.00", DineroInicioRules.monto(100_000_000L))
        assertEquals("$1,250,000.50", DineroInicioRules.monto(125_000_050L))
        assertEquals("$12,500,000.00", DineroInicioRules.monto(1_250_000_000L))
        assertEquals("$0.00", DineroInicioRules.monto(0L))
        assertEquals("-$12,300.00", DineroInicioRules.monto(-1_230_000L))
    }

    @Test fun `la alerta cambia la fecha ISO por dia y mes y respeta lo que no es fecha`() {
        assertEquals("La caja no alcanza la semana del 14 dic", DineroInicioRules.alertaLegible("La caja no alcanza la semana del 2026-12-14"))
        assertEquals("La caja no alcanza la semana del 2 ene", DineroInicioRules.alertaLegible("La caja no alcanza la semana del 2027-01-02"))
        assertEquals("Sin fecha", DineroInicioRules.alertaLegible("Sin fecha"))
        assertEquals("fecha rara 2026-13-45", DineroInicioRules.alertaLegible("fecha rara 2026-13-45"))
        assertNull(DineroInicioRules.alertaLegible(null))
        assertNull(DineroInicioRules.alertaLegible("  "))
    }

    @Test fun `las cuentas en singular y plural`() {
        assertEquals("sin cuentas", DineroInicioRules.textoCuentas(0))
        assertEquals("1 cuenta", DineroInicioRules.textoCuentas(1))
        assertEquals("3 cuentas", DineroInicioRules.textoCuentas(3))
    }
}
