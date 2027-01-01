package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Inicio v2: lo que se aprueba deslizando, la frase del día, las cifras con comparación y los accesos rápidos. */
class InicioV2RulesTest {

    private fun espera(origen: InicioV2Rules.Origen = InicioV2Rules.Origen.WORKFLOW, centavos: Long?, id: Long? = 1L) =
        InicioV2Rules.Espera("c", origen, "Gasto 1", "x", centavos, aprobacionId = id)

    @Test
    fun soloSeDeslizaBajoCincoMilConImporteConocido() {
        assertTrue(espera(centavos = 4_999_99).sePuedeDeslizar)
        assertTrue(espera(centavos = 1_000_00).sePuedeDeslizar)
        assertFalse("5,000 exactos ya van por la hoja", espera(centavos = 5_000_00).sePuedeDeslizar)
        assertFalse(espera(centavos = 150_000_00).sePuedeDeslizar)
        assertFalse("sin importe, siempre la hoja", espera(centavos = null).sePuedeDeslizar)
        assertFalse(espera(origen = InicioV2Rules.Origen.PAGOS, centavos = 100_00, id = null).sePuedeDeslizar)
        assertFalse(espera(origen = InicioV2Rules.Origen.EVIDENCIAS, centavos = null, id = null).sePuedeDeslizar)
        assertEquals(5_000, InicioV2Rules.UMBRAL_DESLIZAR_CENTAVOS / 100)
        assertEquals(5_000L, InicioV2Rules.PLAZO_DESHACER_MS)
    }

    @Test
    fun loQueCubresPorOtraPersonaNoSeDeslizaSinVerDeQuienEs() {
        val propia = InicioV2Rules.Espera("c", InicioV2Rules.Origen.WORKFLOW, "Viático 311", "x", 950_00, aprobacionId = 7L)
        assertTrue(propia.sePuedeDeslizar)
        val cubierta = propia.copy(cubresANombre = "Sofía")
        assertFalse("la hoja dice «Cubres a Sofía» antes de firmar", cubierta.sePuedeDeslizar)
    }

    @Test
    fun laFraseDelDia() {
        assertEquals("Nada espera tu aprobación", InicioV2Rules.resumenDelDia(emptyList()))
        assertEquals("1 aprobación espera", InicioV2Rules.resumenDelDia(listOf(espera(centavos = null))))
        assertEquals("2 aprobaciones esperan", InicioV2Rules.resumenDelDia(listOf(espera(centavos = 100_00), espera(centavos = null))))
        // Solo se suma si TODAS traen importe: una suma parcial sería una cifra falsa.
        assertEquals("2 aprobaciones esperan · $1,500.00", InicioV2Rules.resumenDelDia(listOf(espera(centavos = 1_000_00), espera(centavos = 500_00))))
    }

    @Test
    fun laFraseCuentaLoMismoQueElModuloAprobaciones() {
        val evidencias = espera(origen = InicioV2Rules.Origen.EVIDENCIAS, centavos = null, id = null)
        val frase = InicioV2Rules.resumenDelDia(listOf(espera(centavos = 1_000_00), espera(centavos = 500_00), evidencias))
        assertEquals("las evidencias por validar son otra fila, no una aprobación más", "2 aprobaciones esperan · $1,500.00", frase)
        assertEquals("Solo quedan evidencias y pagos por revisar", InicioV2Rules.resumenDelDia(listOf(evidencias)))
    }

    @Test
    fun lasComparaciones() {
        assertEquals("▲ 4 vs semana pasada", InicioV2Rules.comparar(86, 82)!!.texto)
        assertEquals(true, InicioV2Rules.comparar(86, 82)!!.sube)
        assertEquals("▼ 2 vs semana pasada", InicioV2Rules.comparar(80, 82)!!.texto)
        assertEquals(false, InicioV2Rules.comparar(80, 82)!!.sube)
        assertNull(InicioV2Rules.comparar(80, 80)!!.sube)
        assertNull(InicioV2Rules.comparar(80, 0)) // La semana pasada nadie midió: «▲ 80» no dice nada.
        assertNull("sin dato anterior no hay comparación", InicioV2Rules.comparar(80, null))
        assertEquals("▲ 12 % vs semana pasada", InicioV2Rules.compararPorcentaje(112.0, 100.0)!!.texto)
        assertNull(InicioV2Rules.compararPorcentaje(10.0, 0.0))
    }

    @Test
    fun accesosRapidosSoloDeLoQueElRolAbre() {
        val tecnico = listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.VIATICOS)
        val disp = InicioV2Rules.accesosDisponibles(tecnico)
        assertTrue(disp.none { it == InicioV2Rules.Acceso.PEDIR_MATERIAL })
        assertTrue(disp.containsAll(listOf(InicioV2Rules.Acceso.PEDIR_HERRAMIENTA, InicioV2Rules.Acceso.REGISTRAR_VIATICO)))
        assertTrue(InicioV2Rules.accesosEfectivos(null, tecnico).size <= InicioV2Rules.MAX_ACCESOS)
        // Lo guardado que el rol ya no abre se cae solo; el orden elegido se respeta.
        val e = InicioV2Rules.accesosEfectivos(listOf("registrar-viatico", "pedir-material", "pedir-herramienta"), tecnico)
        assertEquals(listOf(InicioV2Rules.Acceso.REGISTRAR_VIATICO, InicioV2Rules.Acceso.PEDIR_HERRAMIENTA), e)
        assertTrue(InicioV2Rules.Acceso.entries.all { it.etiqueta.first().isUpperCase() })
    }

    @Test
    fun pedirMaterialSoloSaleSiElServidorLoDejaPedir() {
        val arquitecto = listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS)
        assertTrue(InicioV2Rules.Acceso.PEDIR_MATERIAL in InicioV2Rules.accesosDisponibles(arquitecto, puedePedirMaterial = true))
        assertEquals(listOf(InicioV2Rules.Acceso.PEDIR_HERRAMIENTA), InicioV2Rules.accesosDisponibles(arquitecto, puedePedirMaterial = false))
        // Aunque lo haya elegido antes, se cae solo.
        assertEquals(
            listOf(InicioV2Rules.Acceso.PEDIR_HERRAMIENTA),
            InicioV2Rules.accesosEfectivos(listOf("pedir-material", "pedir-herramienta"), arquitecto, puedePedirMaterial = false),
        )
    }

    @Test
    fun enOficinaLosAccesosSonDeOficina() {
        val conta = listOf(CoreExtraModule.VIATICOS, CoreExtraModule.GASTOS, CoreExtraModule.FACTURAS, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS)
        assertEquals(
            listOf(InicioV2Rules.Acceso.FACTURAR, InicioV2Rules.Acceso.REGISTRAR_GASTO, InicioV2Rules.Acceso.REGISTRAR_VIATICO, InicioV2Rules.Acceso.PEDIR_HERRAMIENTA),
            InicioV2Rules.accesosEfectivos(null, conta),
        )
        // Ver Facturación no es poder facturar.
        assertTrue(InicioV2Rules.Acceso.FACTURAR !in InicioV2Rules.accesosDisponibles(conta, puedeFacturar = false))
    }

    @Test
    fun laContadoraYElArquitectoNoTraenLosAccesosDeVentas() {
        val conta = listOf(CoreExtraModule.VIATICOS, CoreExtraModule.GASTOS, CoreExtraModule.FACTURAS, CoreExtraModule.COTIZACIONES, CoreExtraModule.VEHICULOS)
        assertEquals(
            listOf(InicioV2Rules.Acceso.FACTURAR, InicioV2Rules.Acceso.DEPOSITAR_VIATICOS, InicioV2Rules.Acceso.REGISTRAR_GASTO, InicioV2Rules.Acceso.REGISTRAR_VIATICO),
            InicioV2Rules.accesosEfectivos(null, conta, puesto = InicioV2Rules.Puesto.CONTADORA),
        )
        assertEquals(InicioV2Rules.Acceso.COTIZAR, InicioV2Rules.accesosEfectivos(null, conta).first())
        val obra = listOf(CoreExtraModule.COTIZACIONES, CoreExtraModule.VIATICOS, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS)
        assertEquals(
            listOf(InicioV2Rules.Acceso.PEDIR_HERRAMIENTA, InicioV2Rules.Acceso.REGISTRAR_VIATICO, InicioV2Rules.Acceso.SACAR_VEHICULO, InicioV2Rules.Acceso.CARGAR_GASOLINA),
            InicioV2Rules.accesosEfectivos(null, obra, puesto = InicioV2Rules.Puesto.OBRA),
        )
        // Cotizar no se le quita: sigue en «Editar».
        assertTrue(InicioV2Rules.Acceso.COTIZAR in InicioV2Rules.accesosDisponibles(obra, puesto = InicioV2Rules.Puesto.OBRA))
    }

    @Test
    fun aQuienAtiendeViaticosYVehiculosLeSalePrimeroLoQueAtiende() {
        val liz = listOf(CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS, CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS)
        assertEquals(
            listOf(InicioV2Rules.Acceso.DEPOSITAR_VIATICOS, InicioV2Rules.Acceso.VER_VEHICULOS, InicioV2Rules.Acceso.PEDIR_MATERIAL, InicioV2Rules.Acceso.REGISTRAR_VIATICO),
            InicioV2Rules.accesosEfectivos(null, liz, puesto = InicioV2Rules.Puesto.GESTORA),
        )
        assertTrue(InicioV2Rules.accesosDisponibles(liz).none { it == InicioV2Rules.Acceso.DEPOSITAR_VIATICOS || it == InicioV2Rules.Acceso.VER_VEHICULOS })
        // Recursos Humanos: la nómina y su gente antes que pedir una herramienta.
        assertEquals(
            listOf(InicioV2Rules.Acceso.REVISAR_NOMINA, InicioV2Rules.Acceso.VER_PERSONAL, InicioV2Rules.Acceso.PEDIR_HERRAMIENTA),
            InicioV2Rules.accesosEfectivos(null, listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.PAGOS_EMPLEADOS, CoreExtraModule.USUARIOS)),
        )
        assertEquals(
            listOf(InicioV2Rules.Acceso.VER_ASISTENCIA, InicioV2Rules.Acceso.VER_INCIDENCIAS, InicioV2Rules.Acceso.REVISAR_NOMINA, InicioV2Rules.Acceso.VER_PERSONAL),
            InicioV2Rules.accesosEfectivos(null, listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.PAGOS_EMPLEADOS, CoreExtraModule.USUARIOS), puesto = InicioV2Rules.Puesto.RH),
        )
    }

    @Test
    fun soporteDisenoYAlmacenAbrenPrimeroLoQueAtienden() {
        val extras = listOf(CoreExtraModule.SERVICIOS, CoreExtraModule.PROYECTOS, CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS)
        fun primero(p: InicioV2Rules.Puesto) = InicioV2Rules.accesosEfectivos(null, extras, puesto = p).first()
        assertEquals(InicioV2Rules.Acceso.VER_TICKETS, primero(InicioV2Rules.Puesto.SOPORTE))
        assertEquals(InicioV2Rules.Acceso.VER_PROYECTOS, primero(InicioV2Rules.Puesto.DISENO))
        assertEquals(InicioV2Rules.Acceso.VER_ALMACEN, primero(InicioV2Rules.Puesto.ALMACEN))
        // Quien lleva el almacén no se pide material a sí mismo.
        assertTrue(InicioV2Rules.Acceso.PEDIR_MATERIAL !in InicioV2Rules.accesosEfectivos(null, extras, puesto = InicioV2Rules.Puesto.ALMACEN))
        val deOtros = listOf(InicioV2Rules.Acceso.VER_TICKETS, InicioV2Rules.Acceso.VER_PROYECTOS, InicioV2Rules.Acceso.VER_ALMACEN)
        assertTrue(InicioV2Rules.accesosDisponibles(extras).none { it in deOtros })
    }

    @Test
    fun laJornadaEnUnaLinea() {
        assertEquals("En jornada desde 08:52" to "GPS activo", InicioV2Rules.filaJornada(true, "08:52", null, true))
        assertEquals("En jornada desde 08:52" to "GPS apagado", InicioV2Rules.filaJornada(true, "08:52", null, false))
        // «—» es el guion de «sin dato»: no se pinta como si fuera una hora.
        assertEquals("En jornada" to "GPS activo", InicioV2Rules.filaJornada(true, "—", null, true))
        assertEquals("Jornada completada" to "08:52 a 17:30", InicioV2Rules.filaJornada(false, "08:52", "17:30", false))
        assertEquals("Jornada completada" to "Entrada y salida registradas", InicioV2Rules.filaJornada(false, "08:52", null, false))
    }

    @Test
    fun elMiniReproductorSoloFueraDeInicioYDelDetalle() {
        assertTrue(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", hayEnCurso = true, enDetalle = false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/inicio", "console/inicio", true, false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", false, false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", true, true))
        assertFalse(InicioV2Rules.mostrarMiniReproductor(null, "console/inicio", true, false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", true, false, setOf("console/chat")))
        assertTrue(InicioV2Rules.mostrarMiniReproductor("console/more", "console/inicio", true, false, setOf("console/chat")))
    }

    // ── «Deshacer» de 5 s: lo aprobado deslizando no sale hasta que pasa el plazo ──

    @Test
    fun loDeslizadoSoloSaleSiNoSeDeshace() {
        var salio = 0
        var deshecho = 0
        Deshacer.ofrecerLocal("Aprobaste Gasto 1", null, alDeshacer = { deshecho++ }, alVencer = { salio++ })
        val oferta = Deshacer.oferta.value!!
        assertEquals(Deshacer.TIPO_LOCAL, oferta.tipo)
        assertEquals(0, salio)
        Deshacer.vencer(oferta)
        assertEquals(1, salio)
        Deshacer.vencer(oferta) // ya no está: no se manda dos veces
        assertEquals(1, salio)
        assertEquals(0, deshecho)
        assertNull(Deshacer.oferta.value)
    }

    @Test
    fun unaOfertaNuevaVenceLaAnteriorQueQuedaHecha() {
        var primera = 0
        var segunda = 0
        Deshacer.ofrecerLocal("Aprobaste A", null, alDeshacer = {}, alVencer = { primera++ })
        Deshacer.ofrecerLocal("Aprobaste B", null, alDeshacer = {}, alVencer = { segunda++ })
        assertEquals(1, primera)
        assertEquals(0, segunda)
        Deshacer.oferta.value?.let { Deshacer.descartar(it.clave) }
    }

    // ── Filas de «Esperan tu aprobación» y equipo por excepción (pase de pulido del 04-12) ──

    @Test
    fun loQueLlevaEsperandoSeDiceCortoParaLaColumnaDerecha() {
        assertNull(InicioV2Rules.esperaCorta(null))
        assertEquals("ahora", InicioV2Rules.esperaCorta(0))
        assertEquals("hace 5 h", InicioV2Rules.esperaCorta(5))
        assertEquals("hace 1 día", InicioV2Rules.esperaCorta(30))
        assertEquals("hace 3 días", InicioV2Rules.esperaCorta(24 * 3 + 2))
    }

    @Test
    fun cadaCosaQueSeAutorizaTieneSuClase() {
        assertEquals(InicioV2Rules.Clase.GASTO, InicioV2Rules.claseDe("Gasto"))
        assertEquals(InicioV2Rules.Clase.VIATICO, InicioV2Rules.claseDe("Viático"))
        assertEquals(InicioV2Rules.Clase.COMPRA, InicioV2Rules.claseDe("Orden de compra"))
        assertEquals(InicioV2Rules.Clase.COTIZACION, InicioV2Rules.claseDe("Cotización"))
        assertEquals(InicioV2Rules.Clase.GENERAL, InicioV2Rules.claseDe("Contratación"))
        assertEquals(InicioV2Rules.Clase.GENERAL, InicioV2Rules.claseDe(null))
    }

    @Test
    fun elMotivoDelEquipoSeDiceUnaSolaVez() {
        val atrasada = InicioV2Rules.MotivoExcepcion.ATRASADA
        assertEquals("Atrasada · 45 min", InicioV2Rules.detalleExcepcion(atrasada, "Atrasada · 45 min"))
        assertEquals("Atrasada · 45 min", InicioV2Rules.detalleExcepcion(atrasada, "45 min"))
        assertEquals("Atrasada", InicioV2Rules.detalleExcepcion(atrasada, null))
        assertEquals("Atrasada", InicioV2Rules.detalleExcepcion(atrasada, "Atrasada"))
        // Una palabra completa, no un pedazo: «Sin actividad» no se come «Sin actividades terminadas».
        val sin = InicioV2Rules.MotivoExcepcion.SIN_ACTIVIDAD
        assertEquals("Sin actividad · Sin actividades terminadas hoy", InicioV2Rules.detalleExcepcion(sin, "Sin actividades terminadas hoy"))
        assertEquals("Sin actividad · desde las 10:10", InicioV2Rules.detalleExcepcion(sin, "Sin actividad · desde las 10:10"))
    }

    // ── Equipo por excepción: los mismos casos que InicioV2RulesTests de iOS ──

    private val ahoraEquipo = java.time.Instant.parse("2026-12-04T15:41:00Z")

    private fun persona(id: Long, status: String, entrada: String?, idle: String? = null) =
        mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto(id = id, nombre = "Persona $id", status = status, entradaHoyAtJson = entrada, idleSinceAt = idle)

    @Test
    fun elEquipoPorExcepcionDiceCuantoLlevaSinActividad() {
        val equipo = InicioV2Rules.equipoPorExcepcion(
            listOf(
                persona(2, "sin_actividad", "2026-12-04T14:46:00Z", idle = "2026-12-04T14:21:00Z"),
                persona(3, "sin_actividad", null),
                persona(4, "activo", "2026-12-04T14:47:00Z"),
            ),
            ahoraEquipo,
        )
        assertEquals(listOf(2L), InicioV2Rules.filasIndividuales(equipo).map { it.persona.id })
        assertEquals("Sin actividad · 1 h 20 min", equipo.excepciones.first().let { InicioV2Rules.detalleExcepcion(it.motivo, it.detalle) })
        assertEquals(listOf(3L), InicioV2Rules.sinEntrada(equipo).map { it.id })
        assertEquals(listOf(4L), equipo.vanBien.map { it.id })
        assertEquals("6 sin actividades atrasadas", InicioV2Rules.textoVanBien(6))
        assertEquals("1 sin actividades atrasadas", InicioV2Rules.textoVanBien(1))
        assertEquals("1 sin entrada", InicioV2Rules.textoSinEntrada(1))
        assertEquals("Nadie atrasado ni sin actividad", InicioV2Rules.encabezadoEquipo(equipo.copy(excepciones = emptyList())))
        assertEquals("Nadie en jornada ahora", InicioV2Rules.encabezadoEquipo(InicioV2Rules.EquipoExcepcion(emptyList(), emptyList(), 17)))
    }

    @Test
    fun enDiaDeDescansoNadieSaleSinEntrada() {
        val equipo = InicioV2Rules.equipoPorExcepcion(
            listOf(persona(3, "sin_actividad", null), persona(4, "activo", "2026-12-04T14:47:00Z")),
            ahoraEquipo,
            descanso = true,
        )
        assertTrue(equipo.excepciones.isEmpty())
        assertEquals(listOf(4L), equipo.vanBien.map { it.id })
        // 20-12-2026 23:03 en México fue domingo; el viernes 4 no.
        assertTrue(InicioV2Rules.esDiaDeDescanso(java.time.Instant.parse("2026-12-21T05:03:00Z")))
        assertFalse(InicioV2Rules.esDiaDeDescanso(ahoraEquipo))
    }

    @Test
    fun lasEvidenciasQueRevisaOtroJefeNoTeEsperan() {
        fun revision(id: Long, paraTi: Boolean?) =
            mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto(activityId = id, paraTi = paraTi)
        assertTrue(InicioV2Rules.esperas(null, listOf(revision(1, false)), null, ahoraEquipo).isEmpty())
        // Una API vieja (sin el dato) las sigue contando.
        val esperas = InicioV2Rules.esperas(null, listOf(revision(1, false), revision(2, true), revision(3, null)), null, ahoraEquipo)
        assertEquals("Evidencias por aprobar · 2", esperas.single().titulo)
    }
}
