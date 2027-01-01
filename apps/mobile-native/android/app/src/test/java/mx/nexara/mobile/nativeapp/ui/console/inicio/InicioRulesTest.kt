package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityRefDto
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesUx
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.AccionKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class InicioRulesTest {

    private fun act(
        id: Long,
        estatus: String? = "Pendiente",
        evidenceStatus: String? = null,
        inicioRealAt: String? = null,
        enCurso: Boolean? = null,
        enPausa: Boolean? = null,
        pausaTipo: String? = null,
        pausadaPor: MyActivityRefDto? = null,
        aceptacion: String? = "PENDIENTE",
        semaforo: String? = null,
        titulo: String? = "Actividad $id",
        coreKind: String? = "tarea",
        cliente: String? = null,
        proyecto: String? = null,
        minutosPlan: Double? = null,
    ) = MyActivityItemDto(
        id = id,
        titulo = titulo,
        estatus = estatus,
        evidenceStatus = evidenceStatus,
        inicioRealAt = inicioRealAt,
        enCurso = enCurso,
        enPausa = enPausa,
        pausaTipo = pausaTipo,
        pausadaPor = pausadaPor,
        aceptacion = aceptacion,
        semaforo = semaforo,
        coreKind = coreKind,
        cliente = cliente,
        proyecto = proyecto,
        minutosPlan = minutosPlan,
    )

    @Test
    fun `la tarjeta dice de quien es y para cuando y ensena como llegar antes de empezar`() {
        val ahora = java.time.Instant.parse("2026-12-29T17:00:00Z")
        val obra = act(1, cliente = "Colegio Montebello").copy(anNumber = "AN-0156", fechaMaxima = "2026-12-29T23:00:00Z")
        assertEquals("Colegio Montebello · entrega hoy 17:00", InicioRules.dondeYCuando(obra, ahora))
        assertEquals("Entrega hoy 17:00", InicioRules.dondeYCuando(obra.copy(cliente = null), ahora))
        assertEquals("AN-0156", InicioRules.dondeYCuando(obra.copy(cliente = null, fechaMaxima = null), ahora))
        val iniciar = InicioRules.Accion(AccionKind.INICIAR, "Iniciar", tab = null)
        assertTrue(InicioRules.comoLlegarALaVista(obra, iniciar, conPunto = false))
        assertEquals(false, InicioRules.comoLlegarALaVista(obra.copy(deEscritorio = true), iniciar, conPunto = false))
        assertEquals(false, InicioRules.comoLlegarALaVista(obra.copy(cliente = null), iniciar, conPunto = false))
    }

    @Test
    fun laDeAhoraEsLaQueTieneElRelojCorriendo() {
        val open = listOf(act(1), act(2, enCurso = true, estatus = "En Proceso"), act(3))
        assertEquals(2L, InicioRules.actividadActual(open)?.id)
        assertEquals(listOf(1L, 3L), InicioRules.siguientes(open, open[1]).map { it.id })
    }

    @Test
    fun enPausaGanaSobreLaEmpezadaYSobreLaPrimera() {
        val open = listOf(act(1, inicioRealAt = "2026-10-02T09:00:00Z"), act(2, enPausa = true, estatus = "En Proceso"))
        assertEquals(2L, InicioRules.actividadActual(open)?.id)
    }

    @Test
    fun sinNadaEmpezadoEsLaPrimeraDeLaCola() {
        val open = listOf(act(7), act(8))
        assertEquals(7L, InicioRules.actividadActual(open)?.id)
        assertNull(InicioRules.actividadActual(emptyList()))
    }

    @Test
    fun laYaEnviadaDejaElLugarALaQueSigue() {
        val enviada = act(1, evidenceStatus = "COMPLETED", inicioRealAt = "2026-12-25T15:00:00Z")
        val open = listOf(enviada, act(2), act(3))
        assertEquals(2L, InicioRules.actividadActual(open)?.id)
        assertEquals(listOf(3L), InicioRules.siguientes(open, open[1]).map { it.id })
        assertEquals(1L, InicioRules.actividadActual(listOf(enviada))?.id)
        val devuelta = act(1, evidenceStatus = "COMPLETED", inicioRealAt = "2026-12-25T15:00:00Z", estatus = "Rechazada")
        assertEquals(1L, InicioRules.actividadActual(listOf(devuelta, act(2)))?.id)
    }

    @Test
    fun siguientesSeTopanEnTres() {
        val open = (1L..6L).map { act(it) }
        val actual = InicioRules.actividadActual(open)
        val siguientes = InicioRules.siguientes(open, actual)
        assertEquals(listOf(2L, 3L, 4L), siguientes.map { it.id })
    }

    @Test
    fun accionSegunElEstado() {
        assertEquals(AccionKind.INICIAR, InicioRules.accion(act(1)).kind)
        assertTrue(InicioRules.accion(act(1)).marcaInicio)
        assertEquals(AccionKind.REANUDAR, InicioRules.accion(act(2, enPausa = true, estatus = "En Proceso")).kind)
        assertEquals("Reanudar", InicioRules.accion(act(2, enPausa = true, estatus = "En Proceso")).label)
        assertEquals(
            AccionKind.CONTINUAR,
            InicioRules.accion(act(3, estatus = "En Proceso", evidenceStatus = "EVIDENCE_PHOTOS", inicioRealAt = "x")).kind,
        )
        assertEquals(AccionKind.CORREGIR, InicioRules.accion(act(4, estatus = "Rechazada")).kind)
        assertEquals(AccionKind.VER, InicioRules.accion(act(5, estatus = "Por Validar")).kind)
    }

    @Test
    fun elRelojMandaSobreElEstatusEnElChip() {
        assertEquals("En pausa", InicioRules.estado(act(1, enPausa = true, estatus = "En Proceso")).label)
        assertEquals(InicioRules.Tono.WARNING, InicioRules.estado(act(1, enPausa = true, estatus = "En Proceso")).tono)
        assertEquals("En curso", InicioRules.estado(act(1, enCurso = true)).label)
        assertEquals("Por empezar", InicioRules.estado(act(1)).label)
        assertEquals(InicioRules.Tono.DANGER, InicioRules.estado(act(1, estatus = "Rechazada")).tono)
    }

    @Test
    fun avanceCuentaPasosDelTipo() {
        assertNull(InicioRules.avance(act(1)))
        assertEquals(1 to 4, InicioRules.avance(act(1, evidenceStatus = "EVIDENCE_PHOTOS")))
        assertEquals(5 to 5, InicioRules.avance(act(1, coreKind = "servicio", evidenceStatus = "COMPLETED")))
    }

    @Test
    fun avisoPorOrdenDeUrgencia() {
        val devuelta = act(1, estatus = "Rechazada", titulo = "Cámaras")
        val pausadaPorJefe = act(2, enPausa = true, estatus = "En Proceso", pausaTipo = "PAUSA", pausadaPor = MyActivityRefDto(99L, "Luis Pérez"))
        val atrasada = act(3, semaforo = "rojo")
        assertEquals(1L, InicioRules.aviso(listOf(atrasada, pausadaPorJefe, devuelta), miId = 5L)?.activityId)
        assertEquals(2L, InicioRules.aviso(listOf(atrasada, pausadaPorJefe), miId = 5L)?.activityId)
        assertEquals(3L, InicioRules.aviso(listOf(atrasada), miId = 5L)?.activityId)
        // La que va tarde es la «de ahora» si nada está empezado: el aviso la nombraba y arriba salía otra.
        assertEquals(3L, InicioRules.actividadActual(listOf(act(7), atrasada))?.id)
        // La que vence a las 16:45 va antes que la de las 18:15.
        val porVencer = act(8, semaforo = "amarillo")
        assertEquals(8L, InicioRules.actividadActual(listOf(act(7), porVencer))?.id)
        assertEquals(3L, InicioRules.actividadActual(listOf(porVencer, atrasada))?.id)
        // Pausada por mí mismo no es aviso.
        assertNull(InicioRules.aviso(listOf(act(4, enPausa = true, estatus = "En Proceso", pausaTipo = "PAUSA", pausadaPor = MyActivityRefDto(5L, "Yo"))), miId = 5L))
        assertNull(InicioRules.aviso(emptyList(), miId = 5L))
    }

    @Test
    fun jornadaYCifras() {
        assertEquals(InicioRules.Jornada.EN_JORNADA, InicioRules.jornada(abierta = true, hayEntrada = true, haySalida = false))
        assertEquals(InicioRules.Jornada.COMPLETADA, InicioRules.jornada(abierta = false, hayEntrada = true, haySalida = true))
        assertEquals(InicioRules.Jornada.SIN_ENTRADA, InicioRules.jornada(abierta = false, hayEntrada = false, haySalida = false))
        assertEquals("6 h 41 min", InicioRules.horasMinutos((6 * 60 + 41) * 60_000L))
        assertEquals("0 min", InicioRules.horasMinutos(-5))
    }

    @Test
    fun textosDeCabecera() {
        assertEquals("Hola, José", InicioRules.saludo("José Antonio Ramírez"))
        assertEquals("Hola", InicioRules.saludo("  "))
        assertEquals("Viernes 2 de octubre", InicioRules.fechaLarga(LocalDate.of(2026, 10, 2)))
    }

    @Test
    fun detalleDeSiguienteUsaLugarYPlan() {
        assertEquals("Farmacia San Rafael\n2 h", InicioRules.detalleSiguiente(act(1, cliente = "Farmacia San Rafael", minutosPlan = 120.0)))
        assertEquals("Tarea", InicioRules.detalleSiguiente(act(1)))
        assertEquals("Farmacia San Rafael · 2 h", InicioRules.detalleSinRepetir(act(1, cliente = "Farmacia San Rafael", minutosPlan = 120.0)))
        assertEquals("2 h", InicioRules.detalleSinRepetir(act(1, titulo = "Cámaras de Farmacia San Rafael", cliente = "Farmacia San Rafael", minutosPlan = 120.0)))
        assertEquals("Obra Norte", InicioRules.lugar(act(1, proyecto = "Obra Norte")))
    }

    @Test
    fun bandaOscuraDeLaActividadDeAhora() {
        val enCurso = act(1, enCurso = true, inicioRealAt = "2026-10-29T15:00:00Z").copy(anNumber = "AN-0418", minutosReales = 90.0)
        assertEquals("En curso · AN-0418", InicioRules.etiquetaBanda(enCurso))
        assertEquals("En pausa", InicioRules.etiquetaBanda(act(2, enPausa = true, inicioRealAt = "x")))
        assertEquals("Por iniciar", InicioRules.etiquetaBanda(act(3)))
        assertEquals("Sigue", InicioRules.etiquetaBanda(act(4, inicioRealAt = "2026-10-29T15:00:00Z")))

        // 90 min al consultar + 75 s desde entonces, con el reloj corriendo.
        assertEquals(5475L, InicioRules.segundosTrabajados(enCurso, cargadoMs = 1_000L, ahoraMs = 76_000L))
        assertEquals(5400L, InicioRules.segundosTrabajados(enCurso.copy(enCurso = false), 1_000L, 76_000L))
        assertNull(InicioRules.segundosTrabajados(act(3), 0L, 10_000L))
        assertEquals("1:31:15", InicioRules.reloj(5475L))
        assertEquals("0:00:09", InicioRules.reloj(9L))

        assertEquals(0.75f, InicioRules.avancePlan(act(5, minutosPlan = 120.0), 5400L))
        assertEquals(1f, InicioRules.avancePlan(act(5, minutosPlan = 60.0), 5400L))
        assertNull(InicioRules.avancePlan(act(5), 5400L))
    }

    @Test
    fun pieDeLaBandaConPlanYCompromiso() {
        val base = act(1, minutosPlan = 450.0).copy(
            fechaInicio = "2026-10-29T14:00:00.000Z",
            fechaMaxima = "2026-10-29T23:00:00.000Z",
        )
        assertEquals("Plan 7 h 30 min · entrega antes de las 17:00", InicioRules.pieBanda(base))
        assertEquals("Plan 7 h 30 min", InicioRules.pieBanda(base.copy(fechaMaxima = base.fechaInicio)))
        assertEquals(
            "Entrega antes de las 17:00",
            InicioRules.pieBanda(base.copy(minutosPlan = null)),
        )
        assertNull(InicioRules.pieBanda(act(2)))
    }

    @Test
    fun tiempoCorrido_diceMinutosYHorasSinSegundos() {
        assertEquals("0 min", InicioRules.tiempoCorrido(-5))
        assertEquals("36 min", InicioRules.tiempoCorrido(36 * 60 + 59))
        assertEquals("1 h 05 min", InicioRules.tiempoCorrido(65 * 60))
        assertEquals("2 h", InicioRules.tiempoCorrido(2 * 3600 + 30))
    }

    // ── «Terminar actividad» y «Registrar regreso» a la vista en la tarjeta «Ahora» ──

    @Test
    fun terminarAparte_apareceConLaCapturaEmpezadaYLaPrincipalEsOtra() {
        // Fotos en sitio y hoja de servicio: la principal sigue la captura, «Terminar» se ofrece aparte.
        assertTrue(InicioRules.terminarAparte(act(1, evidenceStatus = "EVIDENCE_PHOTOS", enCurso = true, estatus = "En Proceso")))
        assertTrue(InicioRules.terminarAparte(act(2, evidenceStatus = "SERVICE_SHEET_PDF", coreKind = "servicio", enCurso = true, estatus = "En Proceso")))
    }

    @Test
    fun terminarAparte_noSeRepiteNiAparecePrematuramente() {
        // Formulario y foto de salida: la principal YA es «Terminar actividad» (un solo primario por pantalla).
        assertEquals("Terminar actividad", InicioRules.accion(act(1, evidenceStatus = "SERVICE_SHEET_DATA", enCurso = true, estatus = "En Proceso")).label)
        assertEquals(false, InicioRules.terminarAparte(act(1, evidenceStatus = "SERVICE_SHEET_DATA", enCurso = true, estatus = "En Proceso")))
        assertEquals(false, InicioRules.terminarAparte(act(2, evidenceStatus = "EXIT_PHOTO", enCurso = true, estatus = "En Proceso")))
        // Antes de la foto de inicio no hay nada que terminar; con la evidencia completa tampoco (ya salió a revisión).
        assertEquals(false, InicioRules.terminarAparte(act(3, evidenceStatus = "ENTRY_PHOTO", enCurso = true, estatus = "En Proceso")))
        assertEquals(false, InicioRules.terminarAparte(act(4, evidenceStatus = "COMPLETED", estatus = "Por Validar")))
        // Sin empezar o en pausa: la principal es Iniciar o Reanudar.
        assertEquals(false, InicioRules.terminarAparte(act(5)))
        assertEquals(false, InicioRules.terminarAparte(act(6, evidenceStatus = "EVIDENCE_PHOTOS", enPausa = true, estatus = "En Proceso")))
    }

    @Test
    fun pasosQueFaltan_cuentanDesdeElPasoEnCursoSegunElTipo() {
        assertEquals(listOf("fotos en sitio", "formulario", "foto de salida"), InicioRules.pasosQueFaltan(act(1, evidenceStatus = "EVIDENCE_PHOTOS")))
        assertEquals(
            listOf("fotos en sitio", "hoja de servicio", "formulario", "foto de salida"),
            InicioRules.pasosQueFaltan(act(2, evidenceStatus = "EVIDENCE_PHOTOS", coreKind = "servicio")),
        )
        assertEquals(listOf("foto de salida"), InicioRules.pasosQueFaltan(act(3, evidenceStatus = "EXIT_PHOTO")))
        // Un estado que la app no conoce no inventa pasos.
        assertEquals(emptyList<String>(), InicioRules.pasosQueFaltan(act(4, evidenceStatus = "ENTRY_PHOTO_UPLOADED")))
        assertEquals(emptyList<String>(), InicioRules.pasosQueFaltan(act(5)))
    }

    @Test
    fun textoFaltan_singularPluralYVacio() {
        assertEquals("Falta foto de salida.", InicioRules.textoFaltan(listOf("foto de salida")))
        assertEquals("Faltan fotos en sitio y foto de salida.", InicioRules.textoFaltan(listOf("fotos en sitio", "foto de salida")))
        assertEquals("Faltan fotos en sitio, formulario y foto de salida.", InicioRules.textoFaltan(listOf("fotos en sitio", "formulario", "foto de salida")))
        assertNull(InicioRules.textoFaltan(emptyList()))
    }

    @Test
    fun conLaEvidenciaCompletaSeDiceQueYaSalioARevision() {
        val completa = InicioRules.accion(act(1, evidenceStatus = "COMPLETED", estatus = "Por Validar"))
        assertEquals(AccionKind.VER, completa.kind)
        assertEquals("Ya la mandaste a revisión. Te avisamos cuando tu jefe la valide.", InicioRules.notaAccion(completa))
        assertNull(InicioRules.notaAccion(InicioRules.accion(act(2, evidenceStatus = "EVIDENCE_PHOTOS", enCurso = true, estatus = "En Proceso"))))
    }

    private fun asignacion(devolucion: Boolean = true, actividadId: Long? = 1L, nombre: String? = "Nissan Frontier", placas: String? = "TXA-12-34") =
        mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto(
            id = 9,
            vehiculo = mx.nexara.mobile.nativeapp.data.api.VehiculoRefDto(id = 3, nombre = nombre, placas = placas),
            actividad = actividadId?.let { mx.nexara.mobile.nativeapp.data.api.ActividadDeViajeDto(id = it, titulo = "Cableado") },
            requiereDevolucion = devolucion,
        )

    @Test
    fun registrarRegreso_soloSiLaUnidadSigueFueraYEsDeEstaActividadODeInventario() {
        val ahora = act(1, enCurso = true, estatus = "En Proceso")
        assertTrue(InicioRules.regresoDeVehiculo(ahora, asignacion()))
        // Salida directa de inventario: sin actividad, la unidad es de quien la trae.
        assertTrue(InicioRules.regresoDeVehiculo(ahora, asignacion(actividadId = null)))
        // Cargada a OTRA actividad: el regreso se registra desde esa.
        assertEquals(false, InicioRules.regresoDeVehiculo(ahora, asignacion(actividadId = 77L)))
        // Ya regresó (la API ya no pide devolución) o no hay unidad.
        assertEquals(false, InicioRules.regresoDeVehiculo(ahora, asignacion(devolucion = false)))
        assertEquals(false, InicioRules.regresoDeVehiculo(ahora, null))
    }

    @Test
    fun unidadTexto_nombreYPlacasOUnaFraseNeutra() {
        assertEquals("Nissan Frontier · TXA-12-34", InicioRules.unidadTexto(asignacion()))
        assertEquals("Nissan Frontier", InicioRules.unidadTexto(asignacion(placas = " ")))
        assertEquals("la unidad", InicioRules.unidadTexto(asignacion(nombre = null, placas = null)))
    }

    @Test fun `de escritorio no se anuncia ninguna foto de inicio ni de salida`() {
        fun oficina(paso: String?) =
            act(1, estatus = "En Proceso", evidenceStatus = paso, enCurso = true, aceptacion = "ACEPTADA", inicioRealAt = "2026-12-04T15:00:00.000Z")
                .copy(deEscritorio = true)
        assertEquals("Continuar", InicioRules.accion(oficina(CoreActivityRules.STEP_ENTRY)).label)
        assertEquals("Adjuntar evidencia", InicioRules.accion(oficina(CoreActivityRules.STEP_PHOTOS)).label)
        assertEquals(
            listOf("empezar", "evidencia de lo que hiciste", "formulario", "terminar"),
            InicioRules.pasosQueFaltan(oficina(CoreActivityRules.STEP_ENTRY)),
        )
        val salida = oficina(CoreActivityRules.STEP_EXIT)
        assertEquals("Solo falta «Terminar», sin foto.", InicioRules.notaAccion(InicioRules.accion(salida), salida))
        val formulario = oficina(CoreActivityRules.STEP_DATA)
        assertEquals("Falta el formulario. Terminas sin foto.", InicioRules.notaAccion(InicioRules.accion(formulario), formulario))
        // Una actividad de campo (o una API vieja, sin el dato) sigue igual.
        val campo = salida.copy(deEscritorio = null)
        assertEquals("Te pide la foto final. No toca tu jornada.", InicioRules.notaAccion(InicioRules.accion(campo), campo))
    }

    // ── «Terminar actividad» apagado, con su motivo ──────────────────────────

    @Test fun `con la evidencia a medias terminar dice cuantos pasos faltan y cuales`() {
        val a = act(1, estatus = "En Proceso", evidenceStatus = CoreActivityRules.STEP_PHOTOS, enCurso = true)
        assertEquals("Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.", InicioRules.motivoNoTerminar(a))
        assertEquals("Evidencia 1 de 4", InicioRules.avance(a)!!.let { (hechos, total) -> "Evidencia $hechos de $total" })
    }

    @Test fun `con un solo paso pendiente el motivo va en singular de lista y sin motivo se habilita`() {
        val casi = act(1, estatus = "En Proceso", evidenceStatus = CoreActivityRules.STEP_EXIT, enCurso = true)
        assertEquals("Falta 1 de 4 pasos: foto de salida.", InicioRules.motivoNoTerminar(casi))
        // Sin saber en qué paso va, o con todo hecho, no se inventa un motivo.
        assertNull(InicioRules.motivoNoTerminar(act(1, estatus = "En Proceso", evidenceStatus = null)))
        assertNull(InicioRules.motivoNoTerminar(act(1, estatus = "En Proceso", evidenceStatus = CoreActivityRules.STEP_COMPLETED)))
    }

    @Test fun `la accion de seguir dice lo mismo en Inicio y en la lista de Actividades`() {
        listOf(CoreActivityRules.STEP_PHOTOS, CoreActivityRules.STEP_DATA, CoreActivityRules.STEP_EXIT, CoreActivityRules.STEP_PDF).forEach { paso ->
            val a = act(1, estatus = "En Proceso", evidenceStatus = paso, enCurso = true)
            assertEquals(paso, ActividadesUx.primaryAction(a).label, InicioRules.accion(a).label)
        }
        assertEquals("Tomar fotos", InicioRules.accion(act(1, estatus = "En Proceso", evidenceStatus = CoreActivityRules.STEP_PHOTOS, enCurso = true)).label)
    }
}
