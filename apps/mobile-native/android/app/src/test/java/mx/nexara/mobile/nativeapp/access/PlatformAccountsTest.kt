package mx.nexara.mobile.nativeapp.access

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Owner rule (Adam): Claudia (tester) debe tener EXACTAMENTE los mismos
 * permisos que Christian (CEO) sin aparecer como empleada; developer@,
 * gerencia@, claudia.bernal@ y play.review@ nunca son "empleados" en listas
 * de equipo / asignar / asistencia.
 */
class PlatformAccountsTest {

    @Test
    fun claudiaIsCeoEquivalentJustLikeChristian() {
        assertTrue(PlatformAccounts.isCeoEquivalentEmail("gerencia@nexara.com.mx"))
        assertTrue(PlatformAccounts.isCeoEquivalentEmail(" Claudia.Bernal@Nexara.com.mx "))
        assertFalse(PlatformAccounts.isCeoEquivalentEmail("developer@nexara.com.mx"))
        assertFalse(PlatformAccounts.isCeoEquivalentEmail("play.review@nexara.com.mx"))
        assertFalse(PlatformAccounts.isCeoEquivalentEmail("joan.sanchez@nexara.com.mx"))
    }

    @Test
    fun nonEmployeeAccountsAreNeverListedAsStaff() {
        assertTrue(PlatformAccounts.isNonEmployeeEmail("gerencia@nexara.com.mx"))
        assertTrue(PlatformAccounts.isNonEmployeeEmail("getzemani.delvalle@nexara.com.mx"))
        assertTrue(PlatformAccounts.isNonEmployeeEmail("developer@nexara.com.mx"))
        assertTrue(PlatformAccounts.isNonEmployeeEmail("claudia.bernal@nexara.com.mx"))
        assertTrue(PlatformAccounts.isNonEmployeeEmail("play.review@nexara.com.mx"))
        assertFalse(PlatformAccounts.isNonEmployeeEmail("joan.sanchez@nexara.com.mx"))
        assertFalse(PlatformAccounts.isNonEmployeeEmail("tere.garcia@nexara.com.mx"))
        assertFalse(PlatformAccounts.isNonEmployeeEmail(null))
    }

    @Test
    fun sinActividadesCubreDireccionYRh() {
        assertTrue(PlatformAccounts.sinActividades("gerencia@nexara.com.mx", "ceo"))
        assertTrue(PlatformAccounts.sinActividades("getzemani.delvalle@nexara.com.mx", "ceo"))
        assertTrue(PlatformAccounts.sinActividades("tere.garcia@nexara.com.mx", "rh"))
        assertFalse(PlatformAccounts.sinActividades("direccion.operaciones@nexara.com.mx", "dir_operaciones"))
        // Liz es externa (Adam, 17-12-2026); otro coord_admin sí lleva actividades.
        assertTrue(PlatformAccounts.sinActividades("lizeth.antonio@nexara.com.mx", "coord_admin"))
        assertTrue(PlatformAccounts.sinActividades(" Lizeth.Antonio@nexara.com.mx ", "coord_admin"))
        assertFalse(PlatformAccounts.sinActividades("otra.coordinadora@nexara.com.mx", "coord_admin"))
    }

    @Test
    fun claudiaGetsAllClientSectorsLikeTheCeo() {
        assertEquals(
            ClientSectors.forEmail("gerencia@nexara.com.mx"),
            ClientSectors.forEmail("claudia.bernal@nexara.com.mx"),
        )
        assertTrue(ClientSectors.forEmail("claudia.bernal@nexara.com.mx").containsAll(ClientSector.entries))
    }
}
