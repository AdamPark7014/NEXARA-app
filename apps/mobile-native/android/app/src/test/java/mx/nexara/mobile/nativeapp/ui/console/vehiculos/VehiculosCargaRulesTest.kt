package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Los mismos casos que `VehiculosCargaReglasTests.swift`. */
class VehiculosCargaRulesTest {
    @Test
    fun `a quien no revisa le basta la lista`() {
        assertFalse(VehiculosCargaRules.pintaTodo(listaLeida = false, revisa = false, loDemasLeido = false, esperaVencida = false))
        assertTrue(VehiculosCargaRules.pintaTodo(listaLeida = true, revisa = false, loDemasLeido = false, esperaVencida = false))
    }

    @Test
    fun `quien revisa espera cada lectura`() {
        assertFalse(VehiculosCargaRules.pintaTodo(listaLeida = true, revisa = true, loDemasLeido = false, esperaVencida = false))
        assertFalse(VehiculosCargaRules.pintaTodo(listaLeida = false, revisa = true, loDemasLeido = true, esperaVencida = false))
        assertTrue(VehiculosCargaRules.pintaTodo(listaLeida = true, revisa = true, loDemasLeido = true, esperaVencida = false))
    }

    @Test
    fun `la espera tiene tope pero nunca se pinta sin la lista`() {
        assertTrue(VehiculosCargaRules.pintaTodo(listaLeida = true, revisa = true, loDemasLeido = false, esperaVencida = true))
        assertFalse(VehiculosCargaRules.pintaTodo(listaLeida = false, revisa = true, loDemasLeido = false, esperaVencida = true))
    }
}
