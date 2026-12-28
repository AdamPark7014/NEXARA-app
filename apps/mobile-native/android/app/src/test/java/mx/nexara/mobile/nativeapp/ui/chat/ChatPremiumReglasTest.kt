package mx.nexara.mobile.nativeapp.ui.chat

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Chat premium (20-12-2026): la franja de fijado, el glifo por canal, reenviar, compartir ubicación, la búsqueda con filtros y el menú
 * del mensaje. Reglas puras de `ChatPremiumReglas.kt`.
 */
class ChatPremiumReglasTest {
    private fun msg(
        id: Long = 10L,
        body: String = "hola",
        autor: String? = "Mariana López",
        autorId: Long = 5L,
        adjunto: String? = null,
        url: String? = null,
        fijado: String? = null,
        hilo: Int = 0,
        padre: Long? = null,
        asistente: Boolean = false,
    ) = ChatMessageDto(
        id = id, authorId = autorId, body = body, attachmentName = adjunto, attachmentUrl = url, pinnedAt = fijado,
        replyCount = hilo, parentId = padre, asistente = asistente, author = autor?.let { ChatAuthorDto(id = autorId, nombre = it) },
        createdAt = "2026-12-20T15:17:00Z",
    )

    private fun canal(
        id: Long = 1L,
        nombre: String = "operaciones",
        kind: String = "PUBLIC",
        slug: String? = null,
        supervisado: Boolean = false,
        ultimo: String? = null,
        icono: String? = null,
        color: String? = null,
    ) = ChatChannelDto(
        id = id, name = nombre, kind = kind, slug = slug, supervised = supervisado, lastMessageAt = ultimo, icono = icono, iconoColor = color,
    )

    private fun hit(
        id: Long = 1L,
        cuerpo: String = "falta material",
        autorId: Long = 7L,
        autor: String? = "Javier Morales Ortega",
        adjunto: String? = null,
        url: String? = null,
    ) = ChatSearchHitDto(
        id = id, channelId = 3L, authorId = autorId, body = cuerpo, attachmentName = adjunto, attachmentUrl = url,
        createdAt = "2026-12-20T15:17:00Z", author = autor?.let { ChatAuthorDto(id = autorId, nombre = it) },
    )

    // ── Tipo de adjunto ────────────────────────────────────────────────────────

    @Test
    fun elTipoDeAdjuntoSeLeeDelNombreOLaUrl() {
        assertEquals(TipoAdjunto.NINGUNO, ChatAdjuntos.tipo(null, null))
        assertEquals(TipoAdjunto.NINGUNO, ChatAdjuntos.tipo("  ", ""))
        assertEquals(TipoAdjunto.VOZ, ChatAdjuntos.tipo("nota-de-voz-1733300000000-23s.m4a", "/uploads/chat/x.m4a"))
        assertEquals(TipoAdjunto.VOZ, ChatAdjuntos.tipo(null, "/uploads/chat/audio.opus"))
        assertEquals(TipoAdjunto.FOTO, ChatAdjuntos.tipo("IMG_0042.JPG", "/uploads/chat/a.jpg"))
        assertEquals(TipoAdjunto.FOTO, ChatAdjuntos.tipo(null, "/uploads/chat/a.png?token=1"))
        assertEquals(TipoAdjunto.PDF, ChatAdjuntos.tipo("Cotizacion.pdf", "/uploads/chat/c.pdf"))
        assertEquals(TipoAdjunto.ARCHIVO, ChatAdjuntos.tipo("presupuesto.xlsx", "/uploads/chat/p.xlsx"))
    }

    // ── Franja de fijado ───────────────────────────────────────────────────────

    @Test
    fun laFranjaEnseniaElFijadoMasRecientePrimero() {
        val viejo = msg(id = 1, fijado = "2026-12-10T10:00:00Z")
        val nuevo = msg(id = 2, fijado = "2026-12-19T10:00:00Z")
        val sinFecha = msg(id = 3, fijado = null)
        assertEquals(listOf(2L, 1L, 3L), ChatFijados.ordenar(listOf(viejo, sinFecha, nuevo)).map { it.id })
    }

    @Test
    fun tocarLaFranjaPasaAlSiguienteYDaLaVuelta() {
        assertEquals(1, ChatFijados.siguiente(0, 3))
        assertEquals(2, ChatFijados.siguiente(1, 3))
        assertEquals("tras el último vuelve al primero", 0, ChatFijados.siguiente(2, 3))
        assertEquals("con uno solo se queda", 0, ChatFijados.siguiente(0, 1))
        assertEquals("sin fijados no truena", 0, ChatFijados.siguiente(4, 0))
    }

    @Test
    fun siSeQuitaUnFijadoElIndiceNoSeSaleDeLaLista() {
        assertEquals(1, ChatFijados.indiceValido(5, 2))
        assertEquals(0, ChatFijados.indiceValido(-3, 2))
        assertEquals(0, ChatFijados.indiceValido(0, 0))
        assertEquals("el índice viejo se corrige antes de avanzar", 0, ChatFijados.siguiente(9, 2))
    }

    @Test
    fun laEtiquetaDiceCuantosFijadosHay() {
        assertEquals("1 de 2", ChatFijados.etiqueta(0, 2))
        assertEquals("2 de 2", ChatFijados.etiqueta(1, 2))
        assertEquals("1 de 1", ChatFijados.etiqueta(0, 1))
        assertEquals("2 de 2", ChatFijados.etiqueta(7, 2))
    }

    @Test
    fun elResumenDelFijadoSeLeeComoLaPersonaLoEscribio() {
        assertEquals("Calendario de pagos de diciembre", ChatFijados.resumen(msg(body = "Calendario de pagos de diciembre")))
        assertEquals("@Mariana revisa AN-0156", ChatFijados.resumen(msg(body = "[@Mariana](user:3) revisa [AN-0156](/ops/activities/156)")))
        assertEquals("Nota de voz", ChatFijados.resumen(msg(body = "Archivo: nota-de-voz-1-12s.m4a", adjunto = "nota-de-voz-1-12s.m4a", url = "/u/a.m4a")))
        assertEquals("Foto", ChatFijados.resumen(msg(body = "", adjunto = null, url = "/uploads/chat/x.jpg")))
        assertEquals("Cotizacion.pdf", ChatFijados.resumen(msg(body = "Archivo: Cotizacion.pdf", adjunto = "Cotizacion.pdf", url = "/u/c.pdf")))
        assertEquals("Ubicación", ChatFijados.resumen(msg(body = ChatUbicacion.cuerpo(19.0436, -98.1982)!!)))
        assertTrue("un texto largo se corta con puntos suspensivos", ChatFijados.resumen(msg(body = "a".repeat(300)), max = 50).endsWith("…"))
    }

    @Test
    fun elResumenDeUnReenvioNoRepiteElEncabezado() {
        val r = msg(body = "${ChatReenvio.ENCABEZADO}Diego · general\nLlegó el material")
        assertEquals("Llegó el material", ChatFijados.resumen(r))
    }

    // ── Glifo por canal ────────────────────────────────────────────────────────

    @Test
    fun cadaCanalTieneSuGlifoPorTipo() {
        assertEquals(GlifoCanal.PERSONA, ChatGlifos.glifo(canal(kind = "DIRECT", nombre = "Diego")))
        assertEquals(GlifoCanal.HERRAMIENTA, ChatGlifos.glifo(canal(nombre = "operaciones")))
        assertEquals(GlifoCanal.HERRAMIENTA, ChatGlifos.glifo(canal(nombre = "Soporte técnico")))
        assertEquals(GlifoCanal.HERRAMIENTA, ChatGlifos.glifo(canal(nombre = "# almacén")))
        assertEquals(GlifoCanal.CANDADO, ChatGlifos.glifo(canal(nombre = "dirección", kind = "PRIVATE")))
        assertEquals(GlifoCanal.ANUNCIOS, ChatGlifos.glifo(canal(nombre = "anuncios", slug = "anuncios")))
        assertEquals(GlifoCanal.ANUNCIOS, ChatGlifos.glifo(canal(nombre = "Avisos")))
        assertEquals(GlifoCanal.NUMERAL, ChatGlifos.glifo(canal(nombre = "general")))
    }

    @Test
    fun unCanalPrivadoLlevaElDibujoDeSuNombre() {
        assertEquals("lo privado lo dice el candado junto al nombre; el dibujo sigue siendo el operativo", GlifoCanal.HERRAMIENTA, ChatGlifos.glifo(canal(nombre = "obra-norte", kind = "PRIVATE")))
        assertEquals("pero un canal de avisos privado sigue siendo de avisos", GlifoCanal.ANUNCIOS, ChatGlifos.glifo(canal(nombre = "anuncios", kind = "PRIVATE")))
    }

    @Test
    fun cadaTipoDeCanalTieneSuDibujoDeColor() {
        GlifoCanal.entries.forEach { assertTrue("falta el dibujo de $it", NxIconoColor.tiene(ChatGlifos.dibujo(it))) }
        assertEquals("herramientas", ChatGlifos.dibujo(GlifoCanal.HERRAMIENTA))
        assertEquals("reuniones", ChatGlifos.dibujo(GlifoCanal.ANUNCIOS))
    }

    @Test
    fun elColorDelMosaicoEsElDeLaIaSiHayEmojiYSiNoElDelTipo() {
        assertEquals(0xFF2563EB, ChatGlifos.colorDelCanal(canal(icono = "🛠️", color = "azul")))
        assertEquals("sin emoji, el color de la IA se ignora", ChatGlifos.colorBase(GlifoCanal.HERRAMIENTA), ChatGlifos.colorDelCanal(canal(nombre = "operaciones", color = "azul")))
        assertEquals(ChatGlifos.colorBase(GlifoCanal.NUMERAL), ChatGlifos.colorDelCanal(canal(nombre = "general")))
    }

    @Test
    fun oscurecerBajaElBrilloSinTocarElAlfa() {
        val c = ChatGlifos.oscurecer(0xFF3F72A8, 0.5f)
        assertEquals(0xFF, ((c shr 24) and 0xFF).toInt())
        assertEquals((0x3F * 0.5).toInt(), ((c shr 16) and 0xFF).toInt())
        assertEquals(0xFF000000L, ChatGlifos.oscurecer(0xFFFFFFFF, 1f))
        assertEquals(0xFF3F72A8, ChatGlifos.oscurecer(0xFF3F72A8, 0f))
    }

    // ── Reenviar ───────────────────────────────────────────────────────────────

    @Test
    fun soloSeReenviaLoQueYaEstaGuardadoYTrae() {
        assertTrue(ChatReenvio.puedeReenviar(msg(body = "hola")))
        assertTrue("una foto sin texto", ChatReenvio.puedeReenviar(msg(body = "Archivo: a.jpg", adjunto = "a.jpg", url = "/u/a.jpg")))
        assertFalse("aún sin guardar", ChatReenvio.puedeReenviar(msg(id = 0, body = "hola")))
        assertFalse("sin texto ni adjunto", ChatReenvio.puedeReenviar(msg(body = "   ")))
    }

    @Test
    fun elReenvioLlevaSuOrigenYElTextoConSusLigasPeroSinAvisarDeNuevo() {
        val m = msg(body = "Te dejo [AN-0156](/ops/activities/156) y a [@Rodrigo](user:4)", autor = "Mariana López")
        assertEquals(
            "las ligas a actividades siguen; la mención queda como «@Rodrigo» y ya no avisa",
            "↪ Reenviado de Mariana López · operaciones\nTe dejo [AN-0156](/ops/activities/156) y a @Rodrigo",
            ChatReenvio.cuerpo(m, "operaciones"),
        )
        assertEquals("sin canal conocido, solo la persona", "↪ Reenviado de Mariana López\nhola", ChatReenvio.cuerpo(msg(), null))
    }

    @Test
    fun reenviarNuncaDejaUnaMencionQueElServidorVuelvaAAvisar() {
        // El servidor avisa por cada `](user:N)` que ve en el cuerpo (`notifyUserMentions`): ninguno puede sobrevivir al reenvío.
        val conMenciones = "[@Rodrigo](user:4) y [Ana Ruiz](user:9) revisen [AN-0156](/ops/activities/156) y [@Nexi](user:0)"
        val reenvio = ChatReenvio.cuerpo(msg(body = conMenciones), "operaciones")
        assertFalse(reenvio, reenvio.contains("](user:"))
        assertEquals("↪ Reenviado de Mariana López · operaciones\n@Rodrigo y @Ana Ruiz revisen [AN-0156](/ops/activities/156) y @Nexi", reenvio)
        // Y si lo reenviado ya era un reenvío (su origen se conserva): también.
        val reenviadoDeNuevo = ChatReenvio.cuerpo(msg(body = "↪ Reenviado de Diego · general\nHola [@Luis](user:3), revisa"), "operaciones")
        assertEquals("↪ Reenviado de Diego · general\nHola @Luis, revisa", reenviadoDeNuevo)
    }

    @Test
    fun sinMencionesSoloQuitaLasMarcasDePersona() {
        assertEquals("hola @Ana", ChatReenvio.sinMenciones("hola [@Ana](user:3)"))
        assertEquals("sin la @ de la etiqueta, también", "hola @Ana", ChatReenvio.sinMenciones("hola [Ana](user:3)"))
        assertEquals("[AN-1](/ops/activities/1) [web](https://nexara.mx)", ChatReenvio.sinMenciones("[AN-1](/ops/activities/1) [web](https://nexara.mx)"))
        assertEquals("sin menciones, igual", "nada que quitar", ChatReenvio.sinMenciones("nada que quitar"))
        assertEquals("@Ana y @Luis", ChatReenvio.sinMenciones("[@Ana](user:3) y [@Luis](user:4)"))
    }

    @Test
    fun sinEncabezadoDejaLoQueDiceElMensaje() {
        assertEquals("Llegó el material", ChatReenvio.sinEncabezado("↪ Reenviado de Diego · general\nLlegó el material"))
        assertEquals("", ChatReenvio.sinEncabezado("↪ Reenviado de Diego · general"))
        assertEquals("un mensaje normal", ChatReenvio.sinEncabezado("un mensaje normal"))
    }

    @Test
    fun copiarUnReenvioNoSeLlevaLaLineaDeOrigen() {
        val reenvio = msg(body = "↪ Reenviado de Diego · general\nHola [@Luis](user:3), llegó el material")
        assertEquals("Hola @Luis, llegó el material", ChatMensajeRules.textoParaCopiar(reenvio))
        val soloArchivo = msg(body = "↪ Reenviado de Diego · general", adjunto = "foto.jpg", url = "/u/foto.jpg")
        assertNull("un reenvío de solo un archivo no tiene texto que copiar", ChatMensajeRules.textoParaCopiar(soloArchivo))
        assertEquals("un mensaje normal se copia igual", "hola", ChatMensajeRules.textoParaCopiar(msg(body = "hola")))
    }

    @Test
    fun crearActividadDeUnReenvioUsaSoloSuTexto() {
        val conTexto = msg(body = "↪ Reenviado de Diego · general\nCambiar el rack del cuarto 2")
        assertTrue(AccionMensaje.CREAR_ACTIVIDAD in ChatMenuMensaje.acciones(conTexto, false, true, true, false))
        val soloOrigen = msg(body = "↪ Reenviado de Diego · general", adjunto = "foto.jpg", url = "/u/foto.jpg")
        assertFalse(
            "la línea «↪ Reenviado de…» no es el texto de una actividad",
            AccionMensaje.CREAR_ACTIVIDAD in ChatMenuMensaje.acciones(soloOrigen, false, false, true, false),
        )
    }

    // ── Vista previa del último mensaje en la lista ────────────────────────────

    /*
     * Los textos «del servidor» salen de correr `preview()` de `apps/api/src/chat/chat.service.ts` (node) sobre lo que manda esta app:
     * quita los emojis (también «↪» y «📍») y junta los saltos de línea en espacios.
     */
    private fun vista(preview: String?) = formatLastMessagePreview(preview)

    @Test
    fun laUbicacionDelServidorSeLeeUbicacionCompartida() {
        // `preview("📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200")`
        assertEquals(
            "Ubicación compartida" to false,
            vista("Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
        )
        // En tiempo real llega el cuerpo crudo, con su 📍.
        assertEquals("Ubicación compartida" to false, vista("📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"))
    }

    @Test
    fun unReenvioDelServidorSeLeeConSuFlecha() {
        // `preview("↪ Reenviado de Ana · #operaciones\nHola equipo")`: ya no se sabe dónde acaba el canal; se deja entero.
        assertEquals("↪ Reenviado de Ana · #operaciones Hola equipo" to false, vista("Reenviado de Ana · #operaciones Hola equipo"))
        assertEquals(
            "↪ Reenviado de Mariana López · Ana Pérez Llevar casco" to false,
            vista("Reenviado de Mariana López · Ana Pérez Llevar casco"),
        )
        assertEquals("↪ Reenviado de Ana · #ops Hola @Luis, revisa" to false, vista("Reenviado de Ana · #ops Hola @Luis, revisa"))
        // Un reenvío de solo un archivo: `preview("↪ Reenviado de Mariana López · #ops")`.
        assertEquals("↪ Reenviado de Mariana López · #ops" to false, vista("Reenviado de Mariana López · #ops"))
    }

    @Test
    fun unaUbicacionReenviadaSeLeeUbicacionCompartidaConSuFlecha() {
        // `preview("↪ Reenviado de Ana · #ops\n📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200")`
        assertEquals(
            "↪ Ubicación compartida" to false,
            vista("Reenviado de Ana · #ops Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
        )
        assertEquals(
            "tiempo real, con su 📍 y su salto de línea",
            "↪ Ubicación compartida" to false,
            vista("↪ Reenviado de Ana · #ops\n📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
        )
    }

    @Test
    fun unReenvioEnTiempoRealDejaSoloLaFlechaYElTexto() {
        assertEquals("↪ Hola equipo" to false, vista("↪ Reenviado de Ana · #operaciones\nHola equipo"))
        assertEquals("solo el origen, sin texto", "↪ Reenviado de Ana · #ops" to false, vista("↪ Reenviado de Ana · #ops"))
    }

    @Test
    fun laVistaPreviaDeLoDemasNoCambia() {
        assertEquals("hola, ¿ya llegó el material?" to false, vista("hola, ¿ya llegó el material?"))
        assertEquals("Nota de voz · 0:12" to true, vista("Archivo: nota-de-voz-1-12s.m4a"))
        assertEquals("Nota de voz" to true, vista("Archivo: nota-de-voz-1.m4a"))
        assertEquals("en un canal viene con su autor", "Nota de voz · 0:12" to true, vista("Mariana: Archivo: nota-de-voz-1-12s.m4a"))
        assertEquals("Hola @Luis" to false, vista("Hola [@Luis](user:3)"))
        assertEquals("un texto normal que dice Reenviado de nadie" to false, vista("un texto normal que dice Reenviado de nadie"))
        assertNull(vista(null))
        assertNull(vista("   "))
    }

    @Test
    fun laBandaDeRespuestaTampocoLlevaLaLineaDeOrigen() {
        val respondidoAUnReenvio = msg(body = "↪ Reenviado de Diego · general\nLlegó el material")
        assertEquals("Llegó el material", ChatFijados.resumen(respondidoAUnReenvio))
    }

    @Test
    fun unaNotaDeVozOUnaFotoSeReenvianConSoloElOrigen() {
        val voz = msg(body = "Archivo: nota-de-voz-1-12s.m4a", adjunto = "nota-de-voz-1-12s.m4a", url = "/u/a.m4a")
        assertEquals("↪ Reenviado de Mariana López · general", ChatReenvio.cuerpo(voz, "general"))
    }

    @Test
    fun reenviarUnReenvioNoApilaEncabezados() {
        val original = msg(body = "↪ Reenviado de Diego · general\nLlegó el material")
        assertEquals("↪ Reenviado de Diego · general\nLlegó el material", ChatReenvio.cuerpo(original, "operaciones"))
    }

    @Test
    fun elReenvioNuncaPasaDelLimiteDelApi() {
        assertTrue(ChatReenvio.cuerpo(msg(body = "x".repeat(20_000)), "operaciones").length <= 8000)
    }

    @Test
    fun partirSeparaElOrigenDelTexto() {
        val p = ChatReenvio.partir("↪ Reenviado de Diego · general\nLlegó el material\nmañana")
        assertEquals("Reenviado de Diego · general", p.origen)
        assertEquals("Llegó el material\nmañana", p.resto)
        val normal = ChatReenvio.partir("hola")
        assertEquals("", normal.origen)
        assertEquals("hola", normal.resto)
        assertEquals("", ChatReenvio.partir("↪ Reenviado de Ana").resto)
        assertTrue(ChatReenvio.esReenviado("↪ Reenviado de Ana"))
        assertFalse(ChatReenvio.esReenviado("Reenviado de Ana"))
        assertFalse(ChatReenvio.esReenviado(null))
    }

    @Test
    fun losDestinosDelReenvioSonDondeSeEscribeSinLaConversacionActual() {
        val canales = listOf(
            canal(id = 1, nombre = "operaciones", ultimo = "2026-12-20T09:35:00Z"),
            canal(id = 2, nombre = "general", ultimo = "2026-12-20T09:07:00Z"),
            canal(id = 3, nombre = "Supervisión de actividades", supervisado = true),
            canal(id = 4, nombre = "Farmacias Aurora", slug = "servicio-7"),
            canal(id = 5, nombre = "Prospectos", slug = ChatMesa.SLUG),
            canal(id = 6, nombre = "Diego Ramírez", kind = "DIRECT", ultimo = "2026-12-20T09:19:00Z"),
            canal(id = 7, nombre = "Expediente", kind = "DOCUMENT"),
        )
        assertEquals(
            "sin la actual (1), sin supervisión, sala, mesa ni documentos; la más reciente primero",
            listOf(6L, 2L),
            ChatReenvio.destinos(canales, "", excluirId = 1L).map { it.id },
        )
    }

    @Test
    fun losDestinosSeBuscanSinAcentosNiMayusculas() {
        val canales = listOf(canal(id = 1, nombre = "Dirección", kind = "PRIVATE"), canal(id = 2, nombre = "general"))
        assertEquals(listOf(1L), ChatReenvio.destinos(canales, "direccion", excluirId = null).map { it.id })
        assertTrue(ChatReenvio.destinos(canales, "zzz", excluirId = null).isEmpty())
    }

    // ── Ubicación ──────────────────────────────────────────────────────────────

    @Test
    fun laUbicacionSeEscribeComoLigaAMaps() {
        assertEquals("📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200", ChatUbicacion.cuerpo(19.0436, -98.1982))
        assertEquals("https://maps.google.com/?q=-33.450000,151.200000", ChatUbicacion.enlace(-33.45, 151.2))
    }

    @Test
    fun unaUbicacionSinSentidoNoSeEnvia() {
        assertNull("el (0,0) vacío", ChatUbicacion.cuerpo(0.0, 0.0))
        assertNull(ChatUbicacion.cuerpo(91.0, 10.0))
        assertNull(ChatUbicacion.cuerpo(10.0, -181.0))
        assertNull(ChatUbicacion.cuerpo(Double.NaN, 10.0))
        assertNull(ChatUbicacion.cuerpo(10.0, Double.POSITIVE_INFINITY))
    }

    @Test
    fun laBurbujaReconoceLaLigaYSusCoordenadas() {
        val cuerpo = ChatUbicacion.cuerpo(19.0436, -98.1982)!!
        val p = ChatUbicacion.detectar(cuerpo)
        assertNotNull(p)
        assertEquals(19.0436, p!!.lat, 1e-6)
        assertEquals(-98.1982, p.lng, 1e-6)
        assertEquals("https://maps.google.com/?q=19.043600,-98.198200", ChatUbicacion.enlaceDe(cuerpo))
        assertEquals("19.04360, -98.19820", ChatUbicacion.coordenadas(p))
        assertNull("sin nota adicional", ChatUbicacion.notaAdicional(cuerpo))
    }

    @Test
    fun tambienSeReconocenLasLigasDeMapsQueEscribeOtraPersona() {
        assertNotNull(ChatUbicacion.detectar("estoy aquí https://www.google.com/maps?q=19.05,-98.20 ven"))
        assertNotNull(ChatUbicacion.detectar("https://maps.google.com/maps?q=19.05,-98.20"))
        assertEquals("estoy aquí  ven".replace("  ", " "), ChatUbicacion.notaAdicional("estoy aquí https://maps.google.com/?q=19.05,-98.20 ven")?.replace("  ", " "))
        assertNull(ChatUbicacion.detectar("https://example.com/?q=19.05,-98.20"))
        assertNull(ChatUbicacion.detectar("https://maps.google.com/?q=0,0"))
        assertNull(ChatUbicacion.detectar("hola"))
        assertNull(ChatUbicacion.detectar(null))
    }

    @Test
    fun siNoHayPermisoOSenalSeDiceCualEsElProblema() {
        assertEquals(ChatUbicacion.SIN_PERMISO, ChatUbicacion.falla(tienePermiso = false))
        assertEquals(ChatUbicacion.SIN_SENAL, ChatUbicacion.falla(tienePermiso = true))
        assertTrue(ChatUbicacion.SIN_PERMISO.contains("permiso"))
    }

    // ── Búsqueda con filtros ───────────────────────────────────────────────────

    private val resultados = listOf(
        hit(id = 1, cuerpo = "falta material para el rack"),
        hit(id = 2, cuerpo = "Archivo: foto-rack.jpg", adjunto = "foto-rack.jpg", url = "/u/foto-rack.jpg", autorId = 8, autor = "Mariana López"),
        hit(id = 3, cuerpo = "Archivo: rack.pdf", adjunto = "rack.pdf", url = "/u/rack.pdf"),
        hit(id = 4, cuerpo = "Archivo: nota-de-voz-5-9s.m4a", adjunto = "nota-de-voz-5-9s.m4a", url = "/u/n.m4a", autorId = 8, autor = "Mariana López"),
        hit(id = 5, cuerpo = "[@Javier](user:7) revisa el rack"),
    )

    @Test
    fun cadaFiltroDejaSoloSuTipo() {
        fun ids(f: FiltroBusqueda) = ChatBusqueda.aplicar(resultados, f, null).map { it.id }
        assertEquals(listOf(1L, 2L, 3L, 4L, 5L), ids(FiltroBusqueda.TODO))
        assertEquals(listOf(1L, 5L), ids(FiltroBusqueda.MENSAJES))
        assertEquals(listOf(3L), ids(FiltroBusqueda.ARCHIVOS))
        assertEquals(listOf(2L), ids(FiltroBusqueda.FOTOS))
        assertEquals(listOf(4L), ids(FiltroBusqueda.VOZ))
        assertEquals(listOf(5L), ids(FiltroBusqueda.MENCIONES))
    }

    @Test
    fun elFiltroDePersonaSeSumaAlDeTipo() {
        assertEquals(listOf(2L, 4L), ChatBusqueda.aplicar(resultados, FiltroBusqueda.TODO, 8L).map { it.id })
        assertEquals(listOf(4L), ChatBusqueda.aplicar(resultados, FiltroBusqueda.VOZ, 8L).map { it.id })
        assertTrue(ChatBusqueda.aplicar(resultados, FiltroBusqueda.ARCHIVOS, 8L).isEmpty())
    }

    @Test
    fun losConteosDeLosFiltrosCuadranConLosResultados() {
        assertEquals(5, ChatBusqueda.conteo(resultados, FiltroBusqueda.TODO))
        assertEquals(2, ChatBusqueda.conteo(resultados, FiltroBusqueda.MENSAJES))
        assertEquals(1, ChatBusqueda.conteo(resultados, FiltroBusqueda.FOTOS))
        assertEquals(0, ChatBusqueda.conteo(emptyList(), FiltroBusqueda.TODO))
    }

    @Test
    fun losAutoresSalenPorCuantosResultadosTienen() {
        val autores = ChatBusqueda.autores(resultados)
        assertEquals(listOf("Javier Morales Ortega", "Mariana López"), autores.map { it.nombre })
        assertEquals(listOf(7L, 8L), autores.map { it.id })
        assertTrue("un resultado sin autor conocido no entra", ChatBusqueda.autores(listOf(hit(autor = null))).isEmpty())
    }

    @Test
    fun elTextoDelResultadoNoEnsenaElNombreTecnicoDelArchivo() {
        assertEquals("falta material para el rack", ChatBusqueda.textoDe(resultados[0]))
        assertEquals("foto-rack.jpg", ChatBusqueda.textoDe(resultados[1]))
        assertEquals("Nota de voz", ChatBusqueda.textoDe(resultados[3]))
        assertEquals("@Javier revisa el rack", ChatBusqueda.textoDe(resultados[4]))
        assertEquals("(adjunto)", ChatBusqueda.textoDe(hit(cuerpo = "", adjunto = null, url = "/u/x.bin")))
    }

    @Test
    fun laCoincidenciaSeResaltaSinImportarMayusculasNiAcentos() {
        val texto = "Entregué la caja de PARCHEO cat6; el parcheo quedó listo"
        val r = ChatBusqueda.rangos(texto, "parcheo")
        assertEquals(2, r.size)
        assertEquals("PARCHEO", texto.substring(r[0].first, r[0].last + 1))
        assertEquals("parcheo", texto.substring(r[1].first, r[1].last + 1))
        val acentos = ChatBusqueda.rangos("Instalación lista", "instalacion")
        assertEquals(listOf(0 until 11), acentos)
        assertTrue(ChatBusqueda.rangos("hola", "").isEmpty())
        assertTrue(ChatBusqueda.rangos("hola", "zzz").isEmpty())
    }

    @Test
    fun laFechaDelResultadoSeLeeHoyAyerODia() {
        val ahora = Instant.parse("2026-12-20T18:00:00Z") // 12:00 en México
        assertEquals("Hoy 09:17", ChatBusqueda.fecha("2026-12-20T15:17:00Z", ahora))
        assertEquals("Ayer 11:40", ChatBusqueda.fecha("2026-12-19T17:40:00Z", ahora))
        assertEquals("Mar 15 dic", ChatBusqueda.fecha("2026-12-15T16:00:00Z", ahora))
        assertEquals("15 dic 2025", ChatBusqueda.fecha("2025-12-15T16:00:00Z", ahora))
        assertEquals("", ChatBusqueda.fecha("no es fecha", ahora))
    }

    @Test
    fun elResumenDeResultadosConcuerdaEnNumero() {
        assertEquals("Sin resultados", ChatBusqueda.resumenDeResultados(0, "# operaciones"))
        assertEquals("1 resultado en # operaciones", ChatBusqueda.resumenDeResultados(1, "# operaciones"))
        assertEquals("3 resultados", ChatBusqueda.resumenDeResultados(3, null))
        assertEquals("3 resultados", ChatBusqueda.resumenDeResultados(3, " "))
    }

    // ── Menú del mensaje ───────────────────────────────────────────────────────

    @Test
    fun elMenuDeUnMensajeAjenoEsElDeLaMaqueta() {
        val m = msg(hilo = 2)
        assertEquals(
            listOf(AccionMensaje.RESPONDER, AccionMensaje.REENVIAR, AccionMensaje.COPIAR, AccionMensaje.FIJAR, AccionMensaje.VER_HILO, AccionMensaje.CREAR_ACTIVIDAD, AccionMensaje.INFO),
            ChatMenuMensaje.acciones(m, esPropio = false, puedeCopiar = true, puedeCrearActividad = true, puedeEliminar = false),
        )
    }

    @Test
    fun elMenuDeLoPropioSumaEditarYEliminarAlFinal() {
        val acciones = ChatMenuMensaje.acciones(msg(), esPropio = true, puedeCopiar = true, puedeCrearActividad = false, puedeEliminar = true)
        assertEquals(listOf(AccionMensaje.RESPONDER, AccionMensaje.REENVIAR, AccionMensaje.COPIAR, AccionMensaje.FIJAR, AccionMensaje.INFO, AccionMensaje.EDITAR, AccionMensaje.ELIMINAR), acciones)
        assertEquals("lo destructivo siempre al final", AccionMensaje.ELIMINAR, acciones.last())
    }

    @Test
    fun unFijadoOfreceQuitarloYUnaRespuestaDeHiloNoSeFija() {
        assertTrue(AccionMensaje.DESFIJAR in ChatMenuMensaje.acciones(msg(fijado = "2026-12-19T10:00:00Z"), false, true, false, false))
        val respuesta = ChatMenuMensaje.acciones(msg(padre = 99L), false, true, false, false)
        assertFalse(AccionMensaje.FIJAR in respuesta)
        assertFalse(AccionMensaje.DESFIJAR in respuesta)
        assertFalse(AccionMensaje.VER_HILO in respuesta)
    }

    @Test
    fun sinTextoQueCopiarOSinTextoParaLaActividadNoSeOfrecen() {
        val voz = msg(body = "Archivo: n.m4a", adjunto = "n.m4a", url = "/u/n.m4a")
        val acciones = ChatMenuMensaje.acciones(voz, esPropio = false, puedeCopiar = false, puedeCrearActividad = true, puedeEliminar = false)
        assertFalse(AccionMensaje.COPIAR in acciones)
        assertTrue("el cuerpo técnico «Archivo: …» no es nulo: se sigue ofreciendo como antes", AccionMensaje.CREAR_ACTIVIDAD in acciones)
        assertEquals(listOf(AccionMensaje.RESPONDER, AccionMensaje.INFO), ChatMenuMensaje.acciones(msg(id = 0, body = ""), false, false, false, false).filter { it != AccionMensaje.FIJAR })
    }

    @Test
    fun lasReaccionesRapidasSonLasSeisDeLaMaqueta() {
        assertEquals(listOf("👍", "❤️", "😂", "🔥", "🙌", "✅"), ChatMenuMensaje.REACCIONES_RAPIDAS)
        assertTrue("las «más» no repiten las rápidas", ChatMenuMensaje.REACCIONES_MAS.none { it in ChatMenuMensaje.REACCIONES_RAPIDAS })
    }
}
