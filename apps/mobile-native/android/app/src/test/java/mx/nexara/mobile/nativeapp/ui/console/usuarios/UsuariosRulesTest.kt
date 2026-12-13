package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto
import mx.nexara.mobile.nativeapp.data.api.UsuarioRefDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Usuarios en el teléfono: los cuatro focos de `/erp/users`, la búsqueda y el último acceso en palabras. */
class UsuariosRulesTest {
    // 13-12-2026 18:00 en México.
    private val ahora = Instant.parse("2026-12-14T00:00:00Z")

    private fun cuenta(
        id: Long,
        nombre: String = "Persona $id",
        activa: Boolean = true,
        ultimo: String? = null,
        bloqueo: String? = null,
        riesgo: String? = "low",
        puesto: String? = null,
        area: String? = null,
    ) = UsuarioCuentaDto(
        id = id,
        nombre = nombre,
        email = "p$id@ejemplo.test",
        isActive = activa,
        role = puesto?.let { UsuarioRefDto(1, it) },
        department = area?.let { UsuarioRefDto(2, it) },
        lastLoginAt = ultimo,
        lockedUntil = bloqueo,
        riskLevel = riesgo,
    )

    @Test
    fun losFocosFiltranComoLaWeb() {
        val nunca = cuenta(1)
        val inactivaNunca = cuenta(2, activa = false)
        val vieja = cuenta(3, ultimo = "2026-10-01T15:00:00Z")
        val reciente = cuenta(4, ultimo = "2026-12-12T15:00:00Z")
        val bloqueada = cuenta(5, ultimo = "2026-12-13T15:00:00Z", bloqueo = "2026-12-14T01:00:00Z")
        val bloqueoVencido = cuenta(6, ultimo = "2026-12-13T15:00:00Z", bloqueo = "2026-12-13T01:00:00Z")
        val riesgosa = cuenta(7, ultimo = "2026-12-13T15:00:00Z", riesgo = "high")
        val todas = listOf(nunca, inactivaNunca, vieja, reciente, bloqueada, bloqueoVencido, riesgosa)

        val c = UsuariosRules.conteos(todas, ahora)
        assertEquals(7, c[UsuariosRules.Foco.TODAS])
        // La inactiva que nunca entró no cuenta: la web pide activa.
        assertEquals(1, c[UsuariosRules.Foco.NUNCA])
        assertEquals(1, c[UsuariosRules.Foco.SIN_30])
        // El bloqueo que ya pasó no cuenta.
        assertEquals(1, c[UsuariosRules.Foco.BLOQUEADAS])
        assertEquals(1, c[UsuariosRules.Foco.RIESGO_ALTO])

        assertEquals(UsuariosRules.Estado.BLOQUEADA, UsuariosRules.estado(bloqueada, ahora))
        assertEquals(UsuariosRules.Estado.ACTIVA, UsuariosRules.estado(bloqueoVencido, ahora))
        assertEquals(UsuariosRules.Estado.INACTIVA, UsuariosRules.estado(inactivaNunca, ahora))
    }

    @Test
    fun laBusquedaVaSinAcentosYElOrdenPorNombre() {
        val lista = listOf(
            cuenta(1, nombre = "Teresa Ruiz", puesto = "Recursos humanos", area = "Administración"),
            cuenta(2, nombre = "Álvaro Pérez", puesto = "Ingeniero de campo", area = "Operación"),
            cuenta(3, nombre = "Luis Gómez", puesto = "Coordinador", area = "Operación"),
        )
        assertEquals(listOf(2L, 3L, 1L), UsuariosRules.aplicar(lista, UsuariosRules.Foco.TODAS, "", ahora).map { it.id })
        assertEquals(listOf(2L), UsuariosRules.aplicar(lista, UsuariosRules.Foco.TODAS, "alvaro", ahora).map { it.id })
        assertEquals(listOf(1L), UsuariosRules.aplicar(lista, UsuariosRules.Foco.TODAS, "administracion", ahora).map { it.id })
        assertEquals(listOf(2L, 3L), UsuariosRules.aplicar(lista, UsuariosRules.Foco.TODAS, "OPERACIÓN", ahora).map { it.id })
        assertTrue(UsuariosRules.coincide(lista[0], "p1@ejemplo"))
        assertFalse(UsuariosRules.coincide(lista[0], "zzz"))
        assertEquals("Recursos humanos · Administración", UsuariosRules.subtitulo(lista[0]))
    }

    @Test
    fun elUltimoAccesoSeDiceEnPalabras() {
        assertEquals("Nunca ha entrado", UsuariosRules.ultimoAcceso(cuenta(1), ahora))
        assertEquals("Entró hoy", UsuariosRules.ultimoAcceso(cuenta(1, ultimo = "2026-12-13T15:00:00Z"), ahora))
        assertEquals("Entró ayer", UsuariosRules.ultimoAcceso(cuenta(1, ultimo = "2026-12-12T15:00:00Z"), ahora))
        assertEquals("Entró hace 3 días", UsuariosRules.ultimoAcceso(cuenta(1, ultimo = "2026-12-10T15:00:00Z"), ahora))
        assertTrue(UsuariosRules.ultimoAcceso(cuenta(1, ultimo = "2026-11-03T15:00:00Z"), ahora).startsWith("Entró el 3 "))
        assertTrue(UsuariosRules.ultimoAcceso(cuenta(1, ultimo = "2025-11-03T15:00:00Z"), ahora).endsWith("2025"))
        assertEquals("Alto", UsuariosRules.riesgo("high"))
        assertEquals("Bajo", UsuariosRules.riesgo(null))
        assertEquals("Bloqueada hasta las 19:00", UsuariosRules.bloqueadaHasta(cuenta(1, bloqueo = "2026-12-14T01:00:00Z"), ahora))
        assertNull(UsuariosRules.bloqueadaHasta(cuenta(1, bloqueo = "2026-12-13T01:00:00Z"), ahora))
    }
}
