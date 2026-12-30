package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.data.SessionUser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Quién es quién: Adam (04-11-2026) quiere que al CEO no le salga para escanear, que Iván dé de alta
 * y que la gente solo pida. Si esto se equivoca, cada pantalla enseña lo de otra persona.
 */
class PorRolTest {

    private fun persona(
        email: String = "alguien@nexara.com.mx",
        roleKey: String? = "ing_campo",
        role: String = "",
        permisos: List<String> = emptyList(),
        isSuperAdmin: Boolean = false,
    ) = SessionUser(
        id = 1L,
        nombre = "Prueba",
        email = email,
        role = role,
        department = "",
        token = "t",
        permissions = permisos,
        isSuperAdmin = isSuperAdmin,
        roleKey = roleKey,
    )

    private val ivan = persona(
        email = "administracion.ventas@nexara.com.mx",
        permisos = listOf("tools.manage", "stock.manage", "vehicles.inventory"),
    )
    private val ceo = persona(roleKey = "ceo", permisos = listOf("tools.manage", "stock.manage", "vehicles.inventory", "vehicles.create"))
    private val personal = persona(permisos = listOf("tools.view", "tools.request"))

    @Test
    fun `direccion es el rol CEO, Christian, Claudia y el super admin`() {
        assertTrue(PorRol.esDireccion(ceo))
        assertTrue(PorRol.esDireccion(persona(email = "gerencia@nexara.com.mx", roleKey = null)))
        assertTrue(PorRol.esDireccion(persona(email = "claudia.bernal@nexara.com.mx", roleKey = null)))
        assertTrue(PorRol.esDireccion(persona(roleKey = null, isSuperAdmin = true)))
        // Una sesión vieja sin clave de rol, pero con el nombre visible.
        assertTrue(PorRol.esDireccion(persona(roleKey = null, role = "CEO")))
        assertFalse(PorRol.esDireccion(ivan))
        assertFalse(PorRol.esDireccion(personal))
        assertFalse(PorRol.esDireccion(null))
    }

    @Test
    fun `ivan administra almacen y herramientas, y las unidades las dan de alta la gestora y direccion`() {
        assertTrue(PorRol.administraHerramientas(ivan))
        assertTrue(PorRol.operaAlmacen(ivan))
        assertFalse(PorRol.daDeAltaUnidades(ivan))

        assertFalse(PorRol.administraHerramientas(ceo))
        assertFalse(PorRol.operaAlmacen(ceo))
        assertTrue(PorRol.daDeAltaUnidades(ceo))
        assertTrue(PorRol.daDeAltaUnidades(persona(roleKey = null, isSuperAdmin = true)))

        assertFalse(PorRol.administraHerramientas(personal))
        assertFalse(PorRol.operaAlmacen(personal))
        assertFalse(PorRol.daDeAltaUnidades(personal))
        assertFalse(PorRol.administraHerramientas(null))
    }

    @Test
    fun `nivel alto opera almacen y herramientas y es el unico que borra para siempre`() {
        val christian = persona(email = "gerencia@nexara.com.mx", roleKey = "ceo")
        val getzy = persona(email = "Getzemani.DelValle@nexara.com.mx", roleKey = "ceo")
        val adam = persona(email = "developer@nexara.com.mx", roleKey = null, isSuperAdmin = true)
        val claudia = persona(email = "claudia.bernal@nexara.com.mx", roleKey = "ceo", permisos = listOf("stock.manage"))
        listOf(christian, getzy, adam).forEach {
            assertTrue(PorRol.puedeBorrarDefinitivo(it))
            assertTrue(PorRol.operaAlmacen(it))
            assertTrue(PorRol.administraHerramientas(it))
            assertFalse(PorRol.direccionQueConsulta(it))
        }
        // Iván registra entradas y salidas, pero no borra; Claudia (tester) solo consulta.
        assertFalse(PorRol.puedeBorrarDefinitivo(ivan))
        assertFalse(PorRol.puedeBorrarDefinitivo(claudia))
        assertFalse(PorRol.operaAlmacen(claudia))
        assertTrue(PorRol.direccionQueConsulta(claudia))
        assertFalse(PorRol.puedeBorrarDefinitivo(ceo))
        assertFalse(PorRol.puedeBorrarDefinitivo(null))
        assertEquals(
            "Escanea, da de alta y registra entradas y salidas.",
            PorRol.resumen(CoreExtraModule.ALMACEN, christian),
        )
    }

    @Test
    fun `corregir unidades no es darlas de alta`() {
        val operaciones = persona(permisos = listOf("vehicles.inventory", "tools.inventory"))
        assertFalse(PorRol.daDeAltaUnidades(operaciones))
        assertTrue(PorRol.daDeAltaUnidades(persona(permisos = listOf("vehicles.create"))))
        assertFalse(PorRol.operaAlmacen(operaciones))
        assertFalse(PorRol.administraHerramientas(operaciones))
    }

    @Test
    fun `cada permiso cuenta por si solo`() {
        val soloHerramientas = persona(permisos = listOf(" TOOLS.MANAGE "))
        assertTrue(PorRol.administraHerramientas(soloHerramientas))
        assertFalse(PorRol.operaAlmacen(soloHerramientas))
        assertFalse(PorRol.daDeAltaUnidades(soloHerramientas))
    }

    @Test
    fun `a direccion el menu no le dice que solicite nada`() {
        val herramientas = PorRol.resumen(CoreExtraModule.HERRAMIENTAS, ceo)
        val vehiculos = PorRol.resumen(CoreExtraModule.VEHICULOS, ceo)
        assertFalse(herramientas.contains("Solicita"))
        assertFalse(vehiculos.contains("Solicita"))
        assertFalse(herramientas.contains("kit"))
        assertTrue(herramientas.contains("Préstamos de toda la empresa"))
        assertTrue(vehiculos.contains("por aprobar"))
    }

    @Test
    fun `el menu dice lo que cada quien hace`() {
        assertTrue(PorRol.resumen(CoreExtraModule.HERRAMIENTAS, ivan).contains("Aprueba"))
        assertTrue(PorRol.resumen(CoreExtraModule.HERRAMIENTAS, personal).contains("Pide préstamo"))

        assertTrue(PorRol.resumen(CoreExtraModule.ALMACEN, ceo).contains("quién movió"))
        assertTrue(PorRol.resumen(CoreExtraModule.ALMACEN, ivan).contains("Escanea"))
        assertTrue(PorRol.resumen(CoreExtraModule.ALMACEN, personal).contains("Consulta"))

        val gestora = persona(roleKey = "coord_admin", permisos = listOf("vehicles.inventory", "vehicles.create"))
        assertTrue(PorRol.resumen(CoreExtraModule.VEHICULOS, gestora).contains("da de alta"))
        assertFalse(PorRol.resumen(CoreExtraModule.VEHICULOS, ivan).contains("da de alta"))
        assertTrue(PorRol.resumen(CoreExtraModule.VEHICULOS, personal).contains("Saca"))

        assertTrue(PorRol.resumen(CoreExtraModule.VIATICOS, ceo).contains("Aprueba"))
        assertTrue(PorRol.resumen(CoreExtraModule.VIATICOS, personal).contains("Pide"))
        assertTrue(PorRol.resumen(CoreExtraModule.COTIZACIONES, ceo).contains("apruébalas"))
        assertFalse(PorRol.resumen(CoreExtraModule.COTIZACIONES, personal).contains("apruébalas"))
    }

    @Test
    fun `ningun renglon del menu se queda sin texto`() {
        for (modulo in CoreExtraModule.entries) {
            for (quien in listOf(ceo, ivan, personal)) {
                assertTrue(modulo.name, PorRol.resumen(modulo, quien).isNotBlank())
            }
            // Antes de leer la sesión sale el texto de siempre.
            assertEquals(modulo.summary, PorRol.resumen(modulo, null))
        }
    }

    @Test
    fun `soporte, diseno y quien lleva el almacen tienen su propio puesto`() {
        val puesto = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto.entries.associateBy { it.name }
        assertEquals(puesto["SOPORTE"], PorRol.puestoDeAccesos(persona(roleKey = "enc_soporte", permisos = emptyList())))
        assertEquals(puesto["DISENO"], PorRol.puestoDeAccesos(persona(roleKey = "lider_diseno", permisos = emptyList())))
        assertEquals(puesto["ALMACEN"], PorRol.puestoDeAccesos(persona(roleKey = "ing_campo", permisos = listOf("stock.manage"))))
        assertEquals(puesto["POR_MODULOS"], PorRol.puestoDeAccesos(persona(roleKey = "ing_campo", permisos = emptyList())))
    }
}
