package mx.nexara.mobile.nativeapp.ui.chat

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDetailDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelMemberDto
import mx.nexara.mobile.nativeapp.data.api.ChatCompartidoItemDto
import mx.nexara.mobile.nativeapp.data.api.ChatConteosCompartidoDto
import mx.nexara.mobile.nativeapp.data.api.ChatLectorDto
import mx.nexara.mobile.nativeapp.data.api.ChatLecturasDto
import mx.nexara.mobile.nativeapp.data.api.ChatLinkDto
import mx.nexara.mobile.nativeapp.data.api.ChatMencionableDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.data.api.FichaPersonaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.BarraDeEstadoDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.DatosDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.persona.FichaPersonaContenido
import mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Capturas de lo que el chat aprendió de WhatsApp (Adam, 27-12-2026): la info del grupo, lo compartido, la @, la info del mensaje, «@ Menciones»,
 * los avisos y la ficha de una persona. Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/chat/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasChatInfoTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun capturar(nombre: String, oscuro: Boolean, fontScale: Float = 1f, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            val abrir: (Long) -> Unit = {}
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale), LocalAbrirPersona provides abrir) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        BarraDeEstadoDeCaptura()
                        contenido()
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(1200)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas/chat").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun hace(min: Long) = DatosDeCaptura.AHORA.minus(min, ChronoUnit.MINUTES).toString()

    private val gente = listOf(
        Triple(1L, DatosDeCaptura.VALERIA, "Directora"),
        Triple(3L, DatosDeCaptura.DIEGO, "Técnico"),
        Triple(4L, DatosDeCaptura.MARIANA, "Ventas"),
        Triple(5L, DatosDeCaptura.RODRIGO, "Ingeniería"),
        Triple(7L, DatosDeCaptura.IVAN, "Almacén"),
    )
    private val grupo = ChatChannelDto(1, "Santa Elena", "PRIVATE", memberCount = gente.size)
    private val detalle = ChatChannelDetailDto(
        id = 1, kind = "PRIVATE", name = "Santa Elena", topic = "Cableado y cámaras de la clínica", memberCount = gente.size,
        members = gente.map { (id, nombre, puesto) ->
            ChatChannelMemberDto(id = id, nombre = nombre, puesto = puesto, avatarUrl = DatosDeCaptura.foto(nombre), role = if (id == 1L) "owner" else "member", sePuedeQuitar = id != 1L)
        },
    )

    private fun foto(id: Long, quien: String) = ChatCompartidoItemDto(id = id, createdAt = hace(id * 10), autor = quien, clase = "foto", url = DatosDeCaptura.foto(quien), nombre = "foto-$id.jpg")
    private val compartido = ChatCompartidoEstado(
        conteos = ChatConteosCompartidoDto(fotos = 6, links = 2, archivos = 2),
        porTipo = mapOf(
            TipoCompartido.FOTOS to listOf(DatosDeCaptura.DIEGO, DatosDeCaptura.RODRIGO, DatosDeCaptura.MARIANA, DatosDeCaptura.IVAN, DatosDeCaptura.ANDREA, DatosDeCaptura.VALERIA)
                .mapIndexed { i, quien -> foto(i + 1L, quien) },
            TipoCompartido.LINKS to listOf(
                ChatCompartidoItemDto(id = 11, createdAt = hace(50), autor = DatosDeCaptura.MARIANA, clase = "link", links = listOf(ChatLinkDto("NEX-0010 · Clínica Santa Elena", "/erp/cotizaciones/10"))),
            ),
            TipoCompartido.ARCHIVOS to listOf(
                ChatCompartidoItemDto(id = 12, createdAt = hace(90), autor = DatosDeCaptura.RODRIGO, clase = "archivo", url = "/uploads/chat/plano-planta-baja.pdf", nombre = "plano-planta-baja.pdf"),
            ),
        ),
    )

    @Composable
    private fun Info() = ChatInfoPantalla(
        canal = grupo, detalle = detalle, yoId = 1, compartido = compartido, silenciado = false, ocupado = false, error = null,
        acciones = ChatInfoAcciones(onVolver = {}, onBuscar = {}, onLlamar = {}, onSilenciar = {}, onVerCompartido = {}, onAgregar = {}, onFoto = {}, onTema = {}, onSalir = {}),
    )

    @Test fun infoClaro() = capturar("chat-info-grupo", false) { Info() }
    @Test fun infoOscuro() = capturar("chat-info-grupo", true) { Info() }
    @Test fun infoLetraGrandeClaro() = capturar("chat-info-grupo-letra-grande", false, fontScale = 1.3f) { Info() }

    @Composable
    private fun Compartido() = ChatCompartidoPantalla("Santa Elena", compartido, onPedir = { _, _ -> }, onVolver = {}, onAbrirArchivo = { _, _ -> }, onAbrirLink = {}, onIrAlMensaje = {})

    @Test fun compartidoClaro() = capturar("chat-compartido", false) { Compartido() }
    @Test fun compartidoOscuro() = capturar("chat-compartido", true) { Compartido() }

    @Composable
    private fun Arroba() = Column(Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.Bottom) {
        val personas = gente.drop(1).map { (id, nombre, puesto) -> ChatMencionableDto(id, nombre, puesto, DatosDeCaptura.foto(nombre)) }
        ChatListaArroba(ChatArroba.sugerencias("", personas, conNexi = true), onElegir = {})
    }

    @Test fun arrobaClaro() = capturar("chat-arroba", false) { Arroba() }
    @Test fun arrobaOscuro() = capturar("chat-arroba", true) { Arroba() }

    private val mensaje = ChatMessageDto(id = 5, channelId = 1, authorId = 1, body = "Cuando termines, mándame la foto del rack.", createdAt = hace(16), author = ChatAuthorDto(1, DatosDeCaptura.VALERIA))

    @Composable
    private fun InfoMensaje() = ChatInfoMensajeContenido(
        mensaje, propio = true,
        lecturas = ChatLecturasDto(
            messageId = 5,
            seen = listOf(ChatLectorDto(3, DatosDeCaptura.DIEGO, DatosDeCaptura.foto(DatosDeCaptura.DIEGO), readAt = hace(12))),
            pending = listOf(
                ChatLectorDto(4, DatosDeCaptura.MARIANA, DatosDeCaptura.foto(DatosDeCaptura.MARIANA), delivered = true),
                ChatLectorDto(7, DatosDeCaptura.IVAN, DatosDeCaptura.foto(DatosDeCaptura.IVAN)),
            ),
        ),
        error = null, onReintentar = {},
    )

    @Test fun infoMensajeClaro() = capturar("chat-info-mensaje", false) { InfoMensaje() }
    @Test fun infoMensajeOscuro() = capturar("chat-info-mensaje", true) { InfoMensaje() }

    private val menciones = listOf(
        DatosDeCaptura.DIEGO to "[@Valeria Montes Rivera](user:1) ya quedó el rack, ¿lo revisas?",
        DatosDeCaptura.MARIANA to "[@Valeria Montes Rivera](user:1) el cliente pide la visita para el lunes.",
    ).mapIndexed { i, (quien, texto) ->
        ChatSearchHitDto(
            id = 30L + i, channelId = 1, authorId = 3L + i, body = texto, createdAt = hace(20L + i * 60),
            author = ChatAuthorDto(3L + i, quien, avatarUrl = DatosDeCaptura.foto(quien)), channel = ChatSearchChannelDto(1, "Santa Elena", "PRIVATE", null),
        )
    }

    @Composable
    private fun Menciones(lista: List<ChatSearchHitDto> = menciones) = Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        ChatMisMenciones(cargando = false, error = null, menciones = lista, onAbrir = {}, onReintentar = {})
        ChatAvisoDelGrupo("Valeria agregó a Iván Torres")
    }

    @Test fun mencionesClaro() = capturar("chat-menciones", false) { Menciones() }
    @Test fun mencionesOscuro() = capturar("chat-menciones", true) { Menciones() }
    @Test fun mencionesVacioClaro() = capturar("chat-menciones-vacio", false) { Menciones(emptyList()) }

    @Composable
    private fun Ficha() = FichaPersonaContenido(
        FichaPersonaDto(id = 3, nombre = DatosDeCaptura.DIEGO, puesto = "Técnico", area = "Operaciones", avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO)),
        onPersona = {}, onEscribir = {}, onLlamar = {}, onActividades = {}, onExpediente = null,
    )

    @Test fun fichaClaro() = capturar("persona-ficha", false) { Ficha() }
    @Test fun fichaOscuro() = capturar("persona-ficha", true) { Ficha() }
}
