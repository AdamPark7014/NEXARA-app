package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AccesoReunionDto
import mx.nexara.mobile.nativeapp.data.api.AcuerdoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.AsuntoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.MinutaParaLeerDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoRepartoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.TemaMinutaDto
import mx.nexara.mobile.nativeapp.ui.console.reuniones.PanelReunion.Accion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lo que se ve al abrir una reunión: su minuta, qué se puede hacer con ella y cómo salió el reparto. */
class PanelReunionTest {
    private val hoy = "2026-12-16"
    private val minuta = MinutaDto(
        resumenEjecutivo = "Va al 80 %",
        loMasImportante = listOf("El rack llega el lunes."),
        temas = listOf(TemaMinutaDto(titulo = "Rack", asunto = "Bodega", conclusion = "Se instala el martes"), TemaMinutaDto(titulo = "Fibra", asunto = "bodega")),
        acuerdos = listOf(AcuerdoMinutaDto(asunto = "Biblioteca")),
    )
    private val lista = PanelReunion.Contexto(conduce = true, estado = "REALIZADA", dia = hoy, hoy = hoy, minuta = true, existe = true, partes = 3)

    // ── Asuntos y puntos ──

    @Test fun `una minuta vieja saca los asuntos de sus temas, sin repetir`() {
        assertEquals(listOf("Bodega", "Biblioteca"), PanelReunion.asuntosDe(minuta).map { it.nombre })
        val nueva = minuta.copy(asuntos = listOf(AsuntoMinutaDto("Biblioteca", "Va bien", 12)))
        assertEquals(PanelReunion.Asunto("Biblioteca", "Va bien", 12), PanelReunion.asuntosDe(nueva).first())
        assertEquals(2, PanelReunion.asuntosDe(nueva).size)
    }

    @Test fun `con un asunto elegido solo se lee lo de ese`() {
        val con = minuta.copy(asuntos = listOf(AsuntoMinutaDto("Bodega", "Falta el rack", 8), AsuntoMinutaDto("Biblioteca")))
        assertEquals(listOf("Falta el rack", "Rack: Se instala el martes", "Fibra"), PanelReunion.puntos(con, "bodega"))
        assertEquals(listOf("El rack llega el lunes."), PanelReunion.puntos(con, null))
        assertEquals(listOf("Va al 80 %"), PanelReunion.puntos(con.copy(loMasImportante = null), null))
        // El asunto que se veía ya no existe: se lee todo.
        assertEquals(listOf("El rack llega el lunes."), PanelReunion.puntos(con, "Otra"))
    }

    // ── Escuchar ──

    @Test fun `lee el resumen, lo importante y los acuerdos con su dueno`() {
        assertEquals(
            "Avance. Va al 80 %. Lo más importante. El rack llega el lunes. Acuerdos. David: Mandar el plano. Pedir la fibra.",
            PanelReunion.guionDeVoz("Avance", minuta, listOf("Mandar el plano" to "David Morales", "Pedir la fibra" to null)),
        )
        assertEquals("Avance.", PanelReunion.guionDeVoz("Avance", MinutaDto(), emptyList()))
    }

    @Test fun `la voz lee frase por frase y parte las muy largas en un espacio`() {
        assertEquals(listOf("Uno.", "Dos."), PanelReunion.enFrases("Uno.  Dos."))
        val larga = List(60) { "palabra" }.joinToString(" ")
        val partes = PanelReunion.enFrases(larga, max = 100)
        assertTrue(partes.all { it.length <= 100 && !it.startsWith(" ") && !it.endsWith("palab") })
        assertEquals(larga, partes.joinToString(" "))
    }

    // ── Encabezado ──

    @Test fun `la linea dice cuando, cuanto, por donde y de donde salio la minuta`() {
        assertEquals(
            "Ayer 9:00 · 34 min · videollamada · transcrita en nuestro servidor",
            PanelReunion.linea("2026-12-15", "09:00", hoy, 34, "VIDEO", "transcripcion"),
        )
        assertEquals("Hoy · en persona · escrita con las notas", PanelReunion.linea(hoy, null, hoy, null, "PERSONA", "notas"))
        assertEquals("Hoy 16:00", PanelReunion.linea(hoy, "16:00", hoy, null, null, null))
    }

    @Test fun `la insignia de la minuta gana a la de la fila`() {
        assertEquals("Grabando", PanelReunion.insignia(lista.copy(enVivo = true)).texto)
        assertEquals("Repartiéndose", PanelReunion.insignia(lista.copy(repartiendo = true)).texto)
        assertEquals("Por aprobar", PanelReunion.insignia(lista).texto)
        assertEquals("Minuta lista", PanelReunion.insignia(lista.copy(aprobada = true, estadoMinuta = "APROBADA")).texto)
        assertEquals("Cancelada", PanelReunion.insignia(lista.copy(estado = "CANCELADA")).texto)
        assertEquals("Programada", PanelReunion.insignia(lista.copy(estado = "PROGRAMADA", minuta = false)).texto)
    }

    // ── Qué se le puede hacer ──

    @Test fun `con el borrador se puede reescribir y todavia no se manda por correo`() {
        assertEquals(listOf(Accion.PDF, Accion.EDITAR, Accion.TRANSCRIPCION, Accion.REESCRIBIR), PanelReunion.acciones(lista))
        assertEquals(
            listOf(Accion.PDF, Accion.EDITAR, Accion.CORREO, Accion.TRANSCRIPCION, Accion.NOTAS),
            PanelReunion.acciones(lista.copy(aprobada = true, tramos = 2)),
        )
    }

    @Test fun `borrar la grabacion es solo de quien puede borrar para siempre`() {
        assertTrue(Accion.BORRAR in PanelReunion.acciones(lista.copy(puedeBorrar = true)))
        assertTrue(Accion.BORRAR !in PanelReunion.acciones(lista.copy(puedeBorrar = true, repartiendo = true)))
        assertTrue(Accion.BORRAR !in PanelReunion.acciones(lista.copy(puedeBorrar = true, existe = false)))
    }

    @Test fun `una programada se cancela y si ya es el dia se marca como realizada`() {
        val p = lista.copy(estado = "PROGRAMADA", minuta = false, existe = false, partes = 0)
        assertEquals(listOf(Accion.PDF, Accion.EDITAR, Accion.REALIZADA, Accion.CANCELAR), PanelReunion.acciones(p))
        assertEquals(listOf(Accion.PDF, Accion.EDITAR, Accion.CANCELAR), PanelReunion.acciones(p.copy(dia = "2026-12-18")))
        assertEquals(listOf(Accion.PDF, Accion.EDITAR), PanelReunion.acciones(p.copy(enCurso = true)))
    }

    @Test fun `quien no conduce solo baja el PDF, y mientras se reparte nadie cambia nada`() {
        assertEquals(listOf(Accion.PDF), PanelReunion.acciones(lista.copy(conduce = false, existe = false)))
        assertEquals(listOf(Accion.PDF, Accion.TRANSCRIPCION), PanelReunion.acciones(lista.copy(repartiendo = true)))
        assertEquals(listOf(Accion.PDF, Accion.TRANSCRIPCION), PanelReunion.acciones(lista.copy(estado = "CANCELADA")))
    }

    @Test fun `el nombre del PDF cambia si todavia no hay minuta`() {
        assertEquals("Descargar PDF", PanelReunion.etiqueta(Accion.PDF, conMinuta = true))
        assertEquals("Descargar la hoja en PDF", PanelReunion.etiqueta(Accion.PDF, conMinuta = false))
    }

    // ── Aprobar y repartir ──

    @Test fun `la cuenta para deshacer dice cuanto queda`() {
        assertEquals("Se reparte en 10 segundos.", PanelReunion.textoReparto(10, tardada = false))
        assertEquals("Se reparte en 1 segundo.", PanelReunion.textoReparto(1, tardada = false))
        assertEquals("Repartiendo los acuerdos, las actividades y el correo.", PanelReunion.textoReparto(0, tardada = false))
        assertEquals("Sigue repartiéndose. Puedes ver otra cosa: aquí queda cómo salió.", PanelReunion.textoReparto(0, tardada = true))
    }

    @Test fun `dice como salio recien repartida`() {
        val at = "2026-12-16T18:00:00.000Z"
        val luego = Instant.parse("2026-12-16T18:03:00Z")
        val r = RepartoDto(correo = true, resultado = ResultadoRepartoDto(3, 2, 5, emptyList()), incompleto = false)
        assertEquals(
            PanelReunion.Aviso("Minuta repartida", "3 acuerdos guardados, 2 actividades creadas, correo a 5 personas.", NxTone.Success),
            PanelReunion.comoSalio(r, at, luego),
        )
        assertEquals(
            "1 acuerdo guardado, 1 actividad creada.",
            PanelReunion.comoSalio(r.copy(correo = false, resultado = ResultadoRepartoDto(1, 1, 0, null)), at, luego)?.texto,
        )
        // Ya es noticia vieja.
        assertNull(PanelReunion.comoSalio(r, at, Instant.parse("2026-12-16T18:30:00Z")))
        assertNull(PanelReunion.comoSalio(null, at, luego))
    }

    @Test fun `lo que no se pudo repartir se queda dicho aunque pase el tiempo`() {
        val r = RepartoDto(correo = false, resultado = ResultadoRepartoDto(2, 0, 0, listOf("La actividad de David")), incompleto = false)
        val a = PanelReunion.comoSalio(r, "2026-12-16T18:00:00Z", Instant.parse("2026-12-20T18:00:00Z"))
        assertEquals("Se repartió, con pendientes", a?.titulo)
        assertEquals("2 acuerdos guardados, 0 actividades creadas. No se pudo: La actividad de David.", a?.texto)
        assertEquals(NxTone.Warning, a?.tono)
    }

    @Test fun `si el servidor se corto a la mitad lo dice`() {
        val a = PanelReunion.comoSalio(RepartoDto(correo = true, resultado = null, incompleto = true), null, Instant.now())
        assertEquals("El reparto se cortó a la mitad", a?.titulo)
        assertEquals(NxTone.Warning, a?.tono)
    }

    @Test fun `quien la aprobo y cuando, en hora de Mexico`() {
        assertEquals("La aprobó Christian Pozo el 16 dic, 12:30", PanelReunion.quienAprobo("Christian Pozo", "2026-12-16T18:30:00.000Z"))
        assertEquals("Aprobada el 16 dic, 12:30", PanelReunion.quienAprobo(null, "2026-12-16T18:30:00.000Z"))
        assertNull(PanelReunion.quienAprobo("X", null))
    }

    // ── De lo que contesta el servidor a lo que se ve ──

    private val reunion = ReunionDetalleDto(id = 5, estado = "REALIZADA", fecha = "2026-12-16T00:00:00.000Z", duracionMin = 40, minuta = "POR_APROBAR", acceso = AccesoReunionDto(conducir = true))
    private val grabada = EstadoGrabacionDto(existe = true, estado = "LISTA", minuta = minuta, total = 4, listas = 4, totalNotas = 2, duracionMs = 34 * 60_000L + 20_000)

    private fun contexto(r: ReunionDetalleDto = reunion, g: EstadoGrabacionDto? = grabada, leer: MinutaParaLeerDto? = null, conduce: Boolean = true) =
        PanelReunion.contexto(r, g, leer, hoy, conduce = conduce, enVivo = false, puedeBorrar = false)

    @Test fun `quien conduce ve su borrador y lo aprueba`() {
        val c = contexto()
        assertTrue(c.porAprobar && c.existe && c.puedeTocar)
        assertEquals(4, c.partes)
        assertEquals(2, c.tramos)
        assertTrue(contexto(g = grabada.copy(repartirAt = "2026-12-16T18:00:00Z")).repartiendo)
        assertTrue(contexto(g = grabada.copy(acuerdosConfirmadosAt = "2026-12-16T18:00:00Z")).aprobada)
    }

    @Test fun `mientras se escribe o si fallo, todavia no hay minuta`() {
        assertNull(PanelReunion.minutaDe(grabada.copy(estado = "CONCLUYENDO"), null))
        assertNull(PanelReunion.minutaDe(grabada.copy(existe = false), null))
        assertEquals(minuta, PanelReunion.minutaDe(grabada, null))
    }

    @Test fun `al concluir, la insignia dice en que va la grabacion y no lo que traia la reunion al abrirla`() {
        val vieja = reunion.copy(minuta = "GRABANDO", enCurso = true, medio = "PERSONA")
        fun texto(g: EstadoGrabacionDto?, leer: MinutaParaLeerDto? = null, r: ReunionDetalleDto = vieja) = PanelReunion.insignia(contexto(r, g, leer)).texto
        assertEquals("Escribiendo la minuta", texto(grabada.copy(estado = "CONCLUYENDO", minuta = null)))
        assertEquals("Minuta con error", texto(grabada.copy(estado = "ERROR", minuta = null)))
        assertEquals("Escribiendo la minuta", texto(null, MinutaParaLeerDto(existe = true, estado = "CONCLUYENDO")))
        assertEquals("En curso", texto(grabada.copy(estado = "GRABANDO", minuta = null)))
        // La videollamada puede seguir abierta aunque ya no se grabe.
        assertEquals("En curso", texto(grabada.copy(estado = "CONCLUYENDO", minuta = null), r = vieja.copy(medio = "VIDEO")))
        assertEquals("Sin concluir", texto(null, r = reunion.copy(minuta = "SIN_CONCLUIR")))
    }

    @Test fun `quien no conduce la lee de su propia ruta`() {
        val leer = MinutaParaLeerDto(existe = true, estado = "LISTA", minuta = minuta, acuerdosConfirmadosAt = "2026-12-16T18:00:00Z")
        val c = contexto(g = null, leer = leer, conduce = false)
        assertTrue(c.minuta && c.aprobada && !c.porAprobar && !c.puedeTocar && !c.existe)
    }

    @Test fun `una respuesta sin acceso es de un servidor anterior`() {
        assertEquals(false, contexto(r = reunion.copy(acceso = null)).conMinuta)
        assertTrue(contexto().conMinuta)
    }

    @Test fun `la duracion es la de la grabacion y, sin ella, la de la reunion`() {
        assertEquals(34, PanelReunion.duracionMin(reunion, grabada))
        assertEquals(40, PanelReunion.duracionMin(reunion, null))
    }

    @Test fun `a quien solo lee se le dice en que va`() {
        fun dice(estado: String) = PanelReunion.textoParaLector(MinutaParaLeerDto(existe = true, estado = estado))
        assertEquals("La minuta se escribe al concluir la reunión.", dice("GRABANDO"))
        assertEquals("NEXARA está escribiendo la minuta.", dice("CONCLUYENDO"))
        assertEquals("La minuta no se pudo escribir. Quien conduce la reunión puede volver a intentarlo.", dice("ERROR"))
        assertNull(dice("LISTA"))
        assertNull(PanelReunion.textoParaLector(MinutaParaLeerDto(existe = false)))
        assertNull(PanelReunion.textoParaLector(null))
    }

    @Test fun `la barra de escribir la minuta cuenta las partes que ya estan en texto`() {
        assertEquals(0.5f, PanelReunion.avance(grabada.copy(estado = "CONCLUYENDO", total = 4, listas = 2)))
        assertEquals(1f, PanelReunion.avance(grabada.copy(total = 0, listas = 0)))
        assertEquals("Pasando a texto lo último de la grabación.", PanelReunion.textoEscribiendo(grabada.copy(pendientes = 1)))
        assertEquals("NEXARA está ordenando los temas y los acuerdos. Suele tardar uno o dos minutos; puedes ver otra cosa y volver.", PanelReunion.textoEscribiendo(grabada.copy(pendientes = 0)))
    }

    // ── Grabar y escribir ──

    @Test fun `que se ensena de la grabacion segun el servidor y lo que quedo en el telefono`() {
        fun momento(g: EstadoGrabacionDto?, enTelefono: Int = 0, r: ReunionDetalleDto = reunion) = PanelReunion.momento(r, g, enTelefono)
        val nadie = EstadoGrabacionDto(disponible = true, existe = false)
        val presencial = reunion.copy(medio = "PRESENCIAL", enCurso = false)
        assertEquals(PanelReunion.Momento.SIN_MINUTA, momento(nadie, r = presencial))
        // Sin saber aún, en una llamada o si ya hay gente dentro, no se ofrece grabar.
        assertEquals(PanelReunion.Momento.NADA, momento(null, r = presencial))
        assertEquals(PanelReunion.Momento.NADA, momento(nadie, r = presencial.copy(medio = "LLAMADA")))
        assertEquals(PanelReunion.Momento.NADA, momento(nadie, r = presencial.copy(enCurso = true)))
        assertEquals(PanelReunion.Momento.NADA, momento(nadie, r = presencial.copy(estado = "CANCELADA")))
        // Lo que quedó en este teléfono manda: hay que subirlo o seguir.
        assertEquals(PanelReunion.Momento.RETOMAR, momento(nadie, enTelefono = 2, r = presencial))
        val abierta = grabada.copy(estado = "GRABANDO", minuta = null)
        assertEquals(PanelReunion.Momento.RETOMAR, momento(abierta, r = presencial))
        assertEquals(PanelReunion.Momento.EN_OTRO_LADO, momento(abierta, r = presencial.copy(enCurso = true)))
        assertEquals(PanelReunion.Momento.RETOMAR, momento(abierta, enTelefono = 1, r = presencial.copy(enCurso = true)))
        assertEquals(PanelReunion.Momento.ESCRIBIENDO, momento(grabada.copy(estado = "CONCLUYENDO", minuta = null)))
        assertEquals(PanelReunion.Momento.NADA, momento(grabada))
        assertEquals(PanelReunion.Momento.FALTA_SUBIR, momento(grabada, enTelefono = 1))
        // Falló, o dice que está lista y no trae nada: se vuelve a intentar.
        assertEquals(PanelReunion.Momento.FALLA, momento(grabada.copy(estado = "ERROR", minuta = null)))
        assertEquals(PanelReunion.Momento.FALLA, momento(grabada.copy(minuta = null)))
    }
}
