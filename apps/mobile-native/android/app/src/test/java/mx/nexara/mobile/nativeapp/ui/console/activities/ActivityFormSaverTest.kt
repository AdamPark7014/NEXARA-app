package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.runtime.saveable.SaverScope
import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: lo escrito en el alta de actividad sobrevive a que Android mate la app. */
class ActivityFormSaverTest {
    private val permitido = SaverScope { true }

    private fun ida(form: CoreActivityKinds.FormState): CoreActivityKinds.FormState? = with(ActivityFormSaver.saver) {
        val guardado = permitido.save(form)
        assertNotNull(guardado)
        restore(guardado!!)
    }

    @Test
    fun unFormularioLlenoVuelveIgual() {
        val form = CoreActivityKinds.FormState(
            titulo = "Instalar 4 cámaras en sucursal",
            indicaciones = "Llevar escalera",
            prioridad = "ALTA",
            responsableId = 12L,
            tiempoEstimadoMin = "90",
            tiempoMaximoMin = "120",
            fecha = "2026-12-21",
            hora = "09:30",
            horaCompromiso = "17:00",
            complejidad = "ESTANDAR",
            complejidadSugerida = "COMPLEJA",
            clientId = 5L,
            projectId = 77L,
            ticketType = "CORRECTIVO",
            ticketTypeCustom = "Otro: revisión de DVR",
            workType = "PREVENTIVE_INVENTORY",
            projectMode = "SIN_PROYECTO",
            evidencePhotoRequired = 6,
            coreKind = "SERVICIO",
            assignmentCharge = "DESPACHO",
            tipoClave = "soporte.visita",
            branchName = "Sucursal Centro",
            branchNumber = "14",
            branchCity = "Puebla",
            branchState = "Puebla",
            branchAddress = "5 de Mayo 100",
            cotizacionId = 301L,
        )
        assertEquals(form, ida(form))
    }

    @Test
    fun unFormularioRecienAbiertoVuelveIgual() {
        val form = CoreActivityKinds.FormState()
        assertEquals(form, ida(form))
    }

    @Test
    fun losIdsSeLeenComoNumeroAunqueElBundleLosEntregueComoInt() {
        // Un Bundle puede devolver un Int donde se guardó un Long que cabe en 32 bits: se lee como número, no se pierde.
        val restaurado = with(ActivityFormSaver.saver) {
            val guardado = permitido.save(CoreActivityKinds.FormState(projectId = 77L, clientId = 5L))!!
            @Suppress("UNCHECKED_CAST")
            val comoInt = (guardado as List<Any?>).map { if (it is Long) it.toInt() else it }
            restore(comoInt)
        }
        assertEquals(77L, restaurado?.projectId)
        assertEquals(5L, restaurado?.clientId)
    }

    @Test
    fun elGuardadoCubreTodosLosCamposDelFormulario() {
        val campos = CoreActivityKinds.FormState::class.java.declaredFields.count { !Modifier.isStatic(it.modifiers) }
        assertEquals(
            "FormState tiene campos que ActivityFormSaver no guarda: agrégalos al saver (y súbelos aquí) o se perderán al matar la app",
            campos,
            ActivityFormSaver.CAMPOS_GUARDADOS,
        )
    }

    @Test
    fun laLlaveDelPanelNoCambiaMientrasElCatalogoCarga() {
        // Con el tipo ya cargado manda su clave; sin él (app recién restaurada) la clave que se guardó; sin ninguna, el tipo Core.
        assertEquals("soporte.visita", ActivityFormSaver.clavePanel("soporte.visita", "soporte.visita", "SERVICIO"))
        assertEquals("soporte.visita", ActivityFormSaver.clavePanel(null, "soporte.visita", "SERVICIO"))
        assertEquals("SERVICIO", ActivityFormSaver.clavePanel(null, null, "SERVICIO"))
    }
}
