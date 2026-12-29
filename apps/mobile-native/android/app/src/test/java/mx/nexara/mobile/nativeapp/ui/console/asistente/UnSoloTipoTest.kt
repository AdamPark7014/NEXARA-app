package mx.nexara.mobile.nativeapp.ui.console.asistente

import mx.nexara.mobile.nativeapp.data.api.AltasDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoOpcionDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.TipoUnicoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.GrupoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TipoActividadDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TiposActividadRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Adam, 27-12-2026: «sigue dejándote elegir». El área va fija y lo que no se puede crear se solicita. */
class UnSoloTipoTest {
    private val sinPermiso = AltasDto(cliente = false, proyecto = false, a = mapOf("proyectos" to ReferenciaDto(8, "David Mora")))
    private val junta = TipoActividadDto(clave = "proyectos.junta", area = "proyectos", nombre = "Junta con el cliente", coreKind = "tarea", ticketType = "OTRO", ticketTypeCustom = "Junta")

    private fun guarderia() = AsistenteIaRules.aPropuesta(
        PropuestaActividadDto(
            tipo = "obra", titulo = "Instalar cámaras en guardería", tipoClave = "proyectos.instalacion", tipoNombre = "Proyectos · Instalación",
            tipoUnico = TipoUnicoDto("proyectos.instalacion", "Instalación", "proyectos", "Proyectos"),
            clienteNuevo = "Guardería Arcoíris", proyectoNuevo = "Instalación de cámaras Guardería Arcoíris",
            responsable = ReferenciaDto(9, "Héctor Zamudio"), duracionMin = 300.0,
            agenda = mx.nexara.mobile.nativeapp.data.api.AgendaDto(dia = "2026-12-29", hora = "10:00"),
            payload = mapOf("titulo" to "Instalar cámaras en guardería", "coreKind" to "obra", "activityType" to "CLIENT", "ticketType" to "INSTALACION", "tipoClave" to "proyectos.instalacion", "responsableId" to 9.0),
        ),
        0,
    )

    @Test fun `con permiso se asigna y la API abre el cliente y el proyecto`() {
        val p = guarderia()
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(p, altas = AltasDto()))
        assertNull(AsistenteIaRules.solicitud(p, AltasDto()))
        assertEquals("Asignar", AsistenteIaRules.etiquetaCrear(p, AltasDto()))
        val out = AsistenteIaRules.payloadFinal(p)
        assertEquals("Guardería Arcoíris", out["clienteNuevo"])
        assertEquals("Instalación de cámaras Guardería Arcoíris", out["proyectoNuevo"])
        assertEquals("proyectos.instalacion", out["tipoClave"])
        assertFalse("clientId" in out)
        assertEquals("Proyectos · «Instalación de cámaras Guardería Arcoíris» (proyecto nuevo)", AsistenteIaRules.quedaEn(p))
        assertEquals("Proyectos · «Instalación de cámaras Guardería Arcoíris» (por autorizar)", AsistenteIaRules.quedaEn(p, porAutorizar = true))
    }

    @Test fun `con varias el boton de todas dice Solicitar solo si ninguna se crea`() {
        val dos = listOf(guarderia(), guarderia().copy(indice = 1, responsableNombre = "Bruno Alcázar"))
        fun boton(lista: List<AsistenteIaRules.Propuesta>, altas: AltasDto) =
            AsistenteIaRules.etiquetaCrearTodas(AsistenteIaRules.resumenCrear(lista, { null }, altas = altas))
        assertEquals("Solicitar 2 a David Mora", boton(dos, sinPermiso))
        assertEquals("Asignar 2", boton(dos, AltasDto()))
        val existente = AsistenteIaRules.conProyectoElegido(AsistenteIaRules.conCliente(dos[1], ReferenciaDto(1, "Alameda")), ProyectoOpcionDto(30, "CCTV Alameda", 1))
        assertEquals("Asignar 2", boton(listOf(dos[0], existente), sinPermiso))
    }

    @Test fun `la duracion que trae la propuesta siempre se puede elegir`() {
        assertTrue(420 in AsistenteIaRules.duracionesPara(420))
        assertEquals(AsistenteIaRules.duracionesPara(420), AsistenteIaRules.duracionesPara(420).sorted())
        assertEquals(AsistenteIaRules.DURACIONES_MIN, AsistenteIaRules.duracionesPara(60))
        assertEquals(AsistenteIaRules.DURACIONES_MIN, AsistenteIaRules.duracionesPara(null))
    }

    @Test fun `sin permiso se solicita a quien le toca y viaja el equipo`() {
        val p = guarderia()
        assertEquals("Solicitar a David Mora", AsistenteIaRules.etiquetaCrear(p, sinPermiso))
        assertEquals(emptyList<String>(), AsistenteIaRules.bloqueos(p, altas = sinPermiso))
        val extras = AsistenteIaRules.extrasDeSolicitud(p, AsistenteIaRules.payloadFinal(p), null)
        assertEquals(listOf(mapOf("userId" to 9L, "rol" to "LEAD", "horasPlan" to 5.0)), extras["equipo"])
        // Si nadie puede, no se deja pasar.
        assertTrue(AsistenteIaRules.bloqueos(p, altas = sinPermiso.copy(a = emptyMap())).single().startsWith("No puedes crear clientes"))
        // Con un cliente y un proyecto que ya existen no se pide nada.
        val existente = AsistenteIaRules.conProyectoElegido(AsistenteIaRules.conCliente(p, ReferenciaDto(1, "Alameda")), ProyectoOpcionDto(30, "CCTV Alameda", 1))
        assertNull(AsistenteIaRules.solicitud(existente, sinPermiso))
        assertFalse("proyectoNuevo" in AsistenteIaRules.payloadFinal(existente))
        assertFalse("clienteNuevo" in AsistenteIaRules.payloadFinal(existente))
    }

    @Test fun `el tipo solo cambia dentro de su area`() {
        val p = AsistenteIaRules.conTipoDelArea(guarderia(), junta)
        assertEquals("Proyectos · Junta con el cliente", AsistenteIaRules.tipoNombreVigente(p))
        val out = AsistenteIaRules.payloadFinal(p)
        assertEquals(listOf("proyectos.junta", "tarea", "INTERNAL", "Junta"), listOf(out["tipoClave"], out["coreKind"], out["activityType"], out["ticketTypeCustom"]))
        assertTrue(AsistenteIaRules.llevaProyecto(p))
        assertEquals(guarderia(), AsistenteIaRules.conTipoDelArea(guarderia(), junta.copy(area = "servicios")))
        // La respuesta siguiente de la IA conserva lo elegido a mano.
        assertEquals("proyectos.junta", AsistenteIaRules.reemplazar(listOf(p), listOf(guarderia())).single().unico?.clave)
    }

    @Test fun `la lista del area sale agrupada y con lo que esa persona recibe`() {
        val catalogo = CatalogoTiposDto(
            grupos = listOf(GrupoTiposDto("administrativo", "Administrativo"), GrupoTiposDto("campo", "De campo")),
            tipos = listOf(
                TipoActividadDto(clave = "operativo.almacen", area = "operativo", nombre = "Almacén", coreKind = "tarea", grupo = "campo"),
                TipoActividadDto(clave = "operativo.oficina", area = "operativo", nombre = "Oficina", coreKind = "administrativa", grupo = "administrativo"),
                junta,
            ),
        )
        assertEquals(listOf("Administrativo · Oficina", "De campo · Almacén"), TiposActividadRules.delArea(catalogo, "operativo", null, "operativo.almacen").map { it.second })
        assertEquals(listOf("De campo · Almacén"), TiposActividadRules.delArea(catalogo, "operativo", listOf("servicio"), "operativo.almacen").map { it.second })
    }

    @Test fun `operativo es interno y los clientes son los del area`() {
        val interna = guarderia().copy(unico = TipoUnicoDto("operativo.almacen", "Almacén", "operativo", "Operativo"), clienteNuevo = null, proyectoNuevo = null)
        assertTrue(AsistenteIaRules.esInterna(interna))
        assertFalse(AsistenteIaRules.muestraProyecto(interna, emptyList()))
        val clientes = listOf(ReferenciaDto(1, "Alameda", listOf("PROYECTO")), ReferenciaDto(2, "Mirador", listOf("CORPORATIVO")))
        assertEquals(listOf(1L), AsistenteIaRules.clientesPara(guarderia().copy(proyectoNuevo = null), clientes).map { it.id })
        assertEquals(2, AsistenteIaRules.clientesPara(guarderia(), clientes).size)
    }

    @Test fun `un cliente nuevo se puede escribir y quita el que habia`() {
        val p = AsistenteIaRules.conClienteNuevo(AsistenteIaRules.conCliente(guarderia(), ReferenciaDto(1, "Alameda")), "  Kínder   Sol ")
        assertEquals("Kínder Sol", p.clienteNuevo)
        assertNull(p.clienteId)
        assertEquals("Kínder Sol", AsistenteIaRules.payloadFinal(p)["clienteNuevo"])
    }
}
