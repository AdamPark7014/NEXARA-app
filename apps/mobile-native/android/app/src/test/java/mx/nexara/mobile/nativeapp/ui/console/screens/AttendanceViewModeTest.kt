package mx.nexara.mobile.nativeapp.ui.console.screens

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Espejo de `getAttendanceViewMode` en `apps/web/lib/section-views.ts`: quién
 * administra asistencia y quién checa.
 */
class AttendanceViewModeTest {

    private fun mode(
        email: String? = "alguien@nexara.com.mx",
        roleKey: String? = null,
        orgRoleKey: String? = null,
        isSuperAdmin: Boolean = false,
    ) = attendanceViewMode(email, roleKey, orgRoleKey, isSuperAdmin)

    @Test
    fun `direccion administra pero no checa`() {
        // Christian aparecía con botones de Entrada/Salida que la web no le da.
        assertEquals(AttendanceViewMode.MANAGE, mode(email = "gerencia@nexara.com.mx", isSuperAdmin = true))
        assertEquals(AttendanceViewMode.MANAGE, mode(roleKey = "ceo"))
        assertEquals(AttendanceViewMode.MANAGE_REGISTER, mode(roleKey = "dir_operaciones"))
        assertFalse(mode(roleKey = "ceo").canRegisterSelf)
        assertTrue(mode(roleKey = "ceo").canManageTeam)
    }

    @Test
    fun `super admin solo administra`() {
        val m = mode(email = "developer@nexara.com.mx", isSuperAdmin = true)
        assertEquals(AttendanceViewMode.MANAGE, m)
        assertFalse(m.canRegisterSelf)
    }

    @Test
    fun `claudia administra igual que christian, sin ser super admin`() {
        // Owner rule: Claudia (tester) tiene EXACTAMENTE los permisos de Christian.
        val m = mode(email = "claudia.bernal@nexara.com.mx", isSuperAdmin = false)
        assertEquals(AttendanceViewMode.MANAGE, m)
        assertFalse(m.canRegisterSelf)
    }

    @Test
    fun `tere rh administra sin checador`() {
        val m = mode(roleKey = "rh")
        assertEquals(AttendanceViewMode.MANAGE, m)
        assertFalse(m.canRegisterSelf)
        assertTrue(m.canManageTeam)
    }

    @Test
    fun `liz es externa y administra sin checador`() {
        val m = mode(email = "lizeth.antonio@nexara.com.mx", roleKey = "coord_admin")
        assertEquals(AttendanceViewMode.MANAGE, m)
        assertFalse(m.canRegisterSelf)
        assertTrue(m.canManageTeam)
    }

    @Test
    fun `coordinadores administran y checan`() {
        listOf("dir_admin", "coord_admin", "coord_operaciones", "ing_soporte")
            .forEach { key ->
                val m = mode(roleKey = key)
                assertEquals("rol $key", AttendanceViewMode.MANAGE_REGISTER, m)
                assertTrue("rol $key checa", m.canRegisterSelf)
                assertTrue("rol $key ve equipo", m.canManageTeam)
            }
    }

    @Test
    fun `campo solo checa`() {
        val m = mode(roleKey = "ing_campo")
        assertEquals(AttendanceViewMode.REGISTER, m)
        assertTrue(m.canRegisterSelf)
        assertFalse(m.canManageTeam)
    }

    /** Adam, 29-12-2026: «Solo la suya». */
    @Test
    fun `el arquitecto solo ve la suya`() {
        assertEquals(AttendanceViewMode.REGISTER, mode(roleKey = "arquitecto"))
    }

    @Test
    fun `sin rol se asume campo`() {
        assertEquals(AttendanceViewMode.REGISTER, mode(roleKey = null, orgRoleKey = null))
    }

    @Test
    fun `orgRoleKey sirve de respaldo`() {
        assertEquals(AttendanceViewMode.MANAGE_REGISTER, mode(roleKey = null, orgRoleKey = "coord_operaciones"))
    }

    @Test
    fun `solo direccion y plataforma consultan la empresa entera`() {
        // El fallo real: cualquier attendance.manage veía a toda la empresa.
        assertNull(attendanceScopeParamFor("gerencia@nexara.com.mx", "ceo", isSuperAdmin = true))
        assertNull(attendanceScopeParamFor("developer@nexara.com.mx", null, isSuperAdmin = true))
        // Claudia (tester) ve la empresa completa como Christian, sin ser super admin.
        assertNull(attendanceScopeParamFor("claudia.bernal@nexara.com.mx", null, isSuperAdmin = false))
        assertEquals("subtree", attendanceScopeParamFor("rh@nexara.com.mx", "rh", isSuperAdmin = false))
        assertEquals(
            "subtree",
            attendanceScopeParamFor("coord@nexara.com.mx", "coord_operaciones", isSuperAdmin = false),
        )
    }

    @Test
    fun `la trayectoria del equipo es solo de direccion`() {
        // Contrato A: el GPS del equipo dejó de ser cosa de `gps.manage`.
        assertTrue(attendanceCanSeeTrajectory("gerencia@nexara.com.mx"))
        assertTrue(attendanceCanSeeTrajectory("claudia.bernal@nexara.com.mx"))
        assertFalse(attendanceCanSeeTrajectory("coord@nexara.com.mx"))
        assertFalse(attendanceCanSeeTrajectory("rh@nexara.com.mx"))
        assertFalse(attendanceCanSeeTrajectory("developer@nexara.com.mx"))
        assertFalse(attendanceCanSeeTrajectory(null as String?))
    }

    @Test
    fun `Tere (RH) ve donde esta cada quien y su recorrido`() {
        val tere = mx.nexara.mobile.nativeapp.data.SessionUser(
            id = 23,
            nombre = "Tere",
            email = "tere.garcia@nexara.com.mx",
            role = "Recursos Humanos",
            department = "",
            token = "t",
            roleKey = "rh",
        )
        assertTrue(attendanceCanSeeTrajectory(tere))
        // Luis y David, a su gente: a quién exactamente lo recorta el servidor.
        assertTrue(attendanceCanSeeTrajectory(tere.copy(email = "luis@nexara.com.mx", roleKey = "dir_operaciones")))
        assertTrue(attendanceCanSeeTrajectory(tere.copy(email = "david@nexara.com.mx", roleKey = "coord_operaciones")))
        assertFalse(attendanceCanSeeTrajectory(tere.copy(email = "liz@nexara.com.mx", roleKey = "coord_admin")))
    }

    private fun attendanceScopeParamFor(email: String?, roleKey: String?, isSuperAdmin: Boolean): String? =
        if (attendanceIsCompanyWideViewer(email, roleKey, isSuperAdmin)) null else "subtree"
}
