package mx.nexara.mobile.nativeapp.security

import androidx.biometric.BiometricManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Activa huella o rostro» y el desbloqueo al volver (20-12-2026): las reglas de cuándo se enseña el paso y qué queda elegido,
 * el saludo y los métodos que pide el aviso del sistema. Sin Android. Espejo de `BiometriaOfertaReglasTests.swift` de iOS.
 */
class ActivaBiometriaReglasTest {

    // ── Cuándo se enseña el paso ────────────────────────────────────────────

    @Test
    fun primerInicioConBiometria_seEnsena() {
        assertTrue(ActivaBiometriaReglas.debeOfrecer(biometriaDisponible = true, yaSeOfrecio = false, yaEligio = false))
    }

    @Test
    fun sinBiometria_noSeEnsena_ni_conPinSolo() {
        assertFalse(ActivaBiometriaReglas.debeOfrecer(biometriaDisponible = false, yaSeOfrecio = false, yaEligio = false))
    }

    @Test
    fun unaSolaVez_siYaSeOfrecio_noVuelve() {
        assertFalse(ActivaBiometriaReglas.debeOfrecer(biometriaDisponible = true, yaSeOfrecio = true, yaEligio = false))
    }

    @Test
    fun siYaTocoElInterruptorDeBloqueo_seRespetaYNoSePregunta() {
        assertFalse(ActivaBiometriaReglas.debeOfrecer(biometriaDisponible = true, yaSeOfrecio = false, yaEligio = true))
    }

    @Test
    fun enModoMuestra_nuncaSeEnsena() {
        assertFalse(ActivaBiometriaReglas.debeOfrecer(true, yaSeOfrecio = false, yaEligio = false, esMuestra = true))
    }

    @Test
    fun tablaCompleta_soloUnaCombinacionLoEnsena() {
        val bools = listOf(false, true)
        var cuantas = 0
        for (bio in bools) for (visto in bools) for (eligio in bools) for (muestra in bools) {
            if (ActivaBiometriaReglas.debeOfrecer(bio, visto, eligio, muestra)) {
                cuantas++
                assertTrue(bio && !visto && !eligio && !muestra)
            }
        }
        assertEquals(1, cuantas)
    }

    // ── Qué queda elegido ───────────────────────────────────────────────────

    @Test
    fun activarEnciendeElBloqueo_ahoraNoLoApaga() {
        assertTrue(ActivaBiometriaReglas.bloqueoTrasElegir(activar = true))
        assertFalse(ActivaBiometriaReglas.bloqueoTrasElegir(activar = false))
    }

    // ── Saludo del desbloqueo ───────────────────────────────────────────────

    @Test
    fun primerNombre_tomaLaPrimeraPalabra() {
        assertEquals("Diego", ActivaBiometriaReglas.primerNombre("Diego Ramírez Soto"))
        assertEquals("Valeria", ActivaBiometriaReglas.primerNombre("  Valeria   Torres "))
        assertEquals("Ana", ActivaBiometriaReglas.primerNombre("Ana"))
    }

    @Test
    fun primerNombre_sinNombreUsaElCorreo_ySiNoHayNada_vacio() {
        assertEquals("diego.ramirez", ActivaBiometriaReglas.primerNombre("", "diego.ramirez@nexara.com.mx"))
        assertEquals("diego.ramirez", ActivaBiometriaReglas.primerNombre(null, " diego.ramirez@nexara.com.mx "))
        assertEquals("", ActivaBiometriaReglas.primerNombre(null, null))
        assertEquals("", ActivaBiometriaReglas.primerNombre("   ", ""))
    }

    @Test
    fun saludo_conNombreYSinNombre() {
        assertEquals("Hola de nuevo, Diego", ActivaBiometriaReglas.saludoDeDesbloqueo("Diego Ramírez Soto"))
        assertEquals("Hola de nuevo", ActivaBiometriaReglas.saludoDeDesbloqueo(null, null))
        assertEquals("Hola de nuevo, valeria", ActivaBiometriaReglas.saludoDeDesbloqueo("", "valeria@nexara.com.mx"))
    }

    // ── Textos en español sencillo ──────────────────────────────────────────

    @Test
    fun textosDelAviso_hablanDeHuellaORostro_yNoDeTecnicismos() {
        assertEquals("Activa huella o rostro", ActivaBiometriaReglas.TITULO_ACTIVAR)
        val todos = listOf(
            ActivaBiometriaReglas.TITULO_ACTIVAR,
            ActivaBiometriaReglas.SUBTITULO_ACTIVAR,
            ActivaBiometriaReglas.AVISO_NO_CONFIRMADO,
        )
        todos.forEach { texto ->
            assertFalse(texto, texto.contains("biometr", ignoreCase = true))
            assertFalse(texto, texto.contains("autentic", ignoreCase = true))
        }
        assertTrue(ActivaBiometriaReglas.AVISO_NO_CONFIRMADO.contains("Ahora no"))
    }

    // ── Métodos que acepta el aviso del sistema ─────────────────────────────

    @Test
    fun autenticadores_codigoSolo_desdeAndroid11() {
        val codigo = BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val mixto = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        // Android 11 (API 30) o más: directo al código del teléfono.
        assertEquals(codigo, AppLock.autenticadores(soloCodigo = true, sdk = 30))
        assertEquals(codigo, AppLock.autenticadores(soloCodigo = true, sdk = 35))
        // Antes de la 11 el sistema no admite «solo código»: el aviso de siempre (huella, rostro o código).
        assertEquals(mixto, AppLock.autenticadores(soloCodigo = true, sdk = 29))
        assertEquals(mixto, AppLock.autenticadores(soloCodigo = true, sdk = 24))
        // Desbloqueo normal: huella, rostro o código en todas las versiones.
        assertEquals(mixto, AppLock.autenticadores(soloCodigo = false, sdk = 35))
        assertEquals(mixto, AppLock.autenticadores(soloCodigo = false, sdk = 24))
    }
}
