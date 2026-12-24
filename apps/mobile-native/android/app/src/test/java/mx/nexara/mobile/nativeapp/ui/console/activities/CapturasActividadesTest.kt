package mx.nexara.mobile.nativeapp.ui.console.activities

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.printToString
import androidx.compose.ui.unit.dp
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.CelebracionDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Actividades pintada en la JVM (claro): el aviso de celebraciones, la pizarra del equipo (segmentado,
 * chips, tira, «Para atender hoy» y personas), la cola propia y el detalle (cabecera, pasos y dock).
 * Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/actividades-*.png`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h1250dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasActividadesTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private fun equipo(): List<TeamBoardUserDto> {
        val json = """
        [
          {"id":1,"nombre":"Javier Morales Ortega","puesto":"Ingeniero de Campo y Mantenimiento","status":"atrasado",
           "currentLateMinutes":45,"currentLateReason":"tope","entradaHoyAt":"2026-12-03T14:05:00.000Z",
           "currentActivity":{"id":10,"titulo":"Cableado estructurado · Bodega Norte","anNumber":"AN-1042"},
           "openActivities":[{"id":10,"titulo":"Cableado estructurado · Bodega Norte","anNumber":"AN-1042","assignmentCharge":"ejecucion","progressPct":40}]},
          {"id":2,"nombre":"Ricardo Hernández Vega","puesto":"Soporte","status":"sin_actividad","entradaHoyAt":"2026-12-03T14:30:00.000Z",
           "idleSinceAt":"2026-12-03T14:30:00.000Z"},
          {"id":3,"nombre":"Diego Ramírez Soto","puesto":"Ingeniero de Campo","status":"activo","entradaHoyAt":"2026-12-03T14:00:00.000Z",
           "openActivities":[{"id":11,"titulo":"Mantenimiento preventivo CCTV · Hotel Casa Azul","assignmentCharge":"ejecucion","progressPct":55}]},
          {"id":4,"nombre":"Luis Fernando Torres","puesto":"Ingeniero de Redes","status":"activo","entradaHoyAt":"2026-12-03T14:10:00.000Z",
           "enEsperaAprobacion":2,
           "openActivities":[{"id":12,"titulo":"Configuración de red y NVR · Grupo Textil del Valle","assignmentCharge":"ejecucion","progressPct":80}]},
          {"id":5,"nombre":"Mariana López Herrera","puesto":"Coordinadora de Operaciones","status":"libre","entradaHoyAt":"2026-12-03T14:00:00.000Z",
           "idleSinceAt":"2026-12-03T20:30:00.000Z",
           "lastFinished":{"id":9,"titulo":"Revisión de bitácoras","anNumber":"AN-0991","finishedAt":"2026-12-03T20:30:00.000Z","lateMinutes":0}}
        ]
        """.trimIndent()
        val tipo = com.squareup.moshi.Types.newParameterizedType(List::class.java, TeamBoardUserDto::class.java)
        return moshi.adapter<List<TeamBoardUserDto>>(tipo).fromJson(json)!!
    }

    private fun pantalla(oscuro: Boolean = false, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) { contenido() }
            }
        }
        // Las listas perezosas componen en el cuadro siguiente: se avanza el reloj a mano.
        repeat(6) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(400)
    }

    @Test
    fun pizarraDelEquipo() {
        pantalla {
            CelebracionesAviso(
                titulo = "¡Feliz cumpleaños, Carolina!",
                fila = emptyList(),
                pastel = true,
                onCerrar = {},
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
            )
            androidx.compose.foundation.layout.Box(Modifier.padding(top = 0.dp).fillMaxSize()) {
                TeamBoardContent(
                    users = equipo(),
                    meId = 99L,
                    loading = false,
                    error = null,
                    onRefresh = {},
                    onOpenPerson = {},
                )
            }
        }
        guardar("actividades-equipo.png")
    }

    private fun enCurso() = mx.nexara.mobile.nativeapp.data.api.PanelEnCursoDto(
        enCurso = listOf(
            mx.nexara.mobile.nativeapp.data.api.FilaEnCursoDto(104, 7, "Javier Morales Ortega", "Javier está instalando cámaras en el estacionamiento norte de Planta Centro", "PROYECTO", "campo", 95.0, 60.0, true),
            mx.nexara.mobile.nativeapp.data.api.FilaEnCursoDto(105, 8, "Sofía Martínez Ruiz", "Sofía está haciendo una cotización", "OPERATIVO", "administrativa", 20.0, null, false),
        ),
        cuenta = mx.nexara.mobile.nativeapp.data.api.CuentaEnCursoDto(personas = 2, campo = 1, administrativas = 1),
    )

    @Test
    fun queHaceCadaQuien() {
        pantalla { QueHaceCadaQuienVista(enCurso(), cargando = false, error = null, onRefresh = {}, onAbrir = {}) }
        guardar("actividades-que-hace-cada-quien.png")
    }

    @Test
    fun queHaceCadaQuienOscuro() {
        pantalla(oscuro = true) { QueHaceCadaQuienVista(enCurso(), cargando = false, error = "Sin conexión.", onRefresh = {}, onAbrir = {}) }
        guardar("actividades-que-hace-cada-quien-oscuro.png")
    }

    @Test
    fun pizarraConQueHaceCadaQuien() {
        pantalla {
            TeamBoardContent(users = equipo(), meId = 99L, loading = false, error = null, onRefresh = {}, onOpenPerson = {}, onEnCurso = {})
        }
        guardar("actividades-equipo-en-curso.png")
    }

    @Test
    fun pruebaDelContenedor() {
        pantalla {
            mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox(isRefreshing = false, onRefresh = {}, modifier = Modifier.fillMaxSize()) {
                androidx.compose.material3.Text("Hola contenedor")
            }
        }
        guardar("actividades-prueba.png")
    }

    @Test
    fun pizarraDelEquipoOscura() {
        pantalla(oscuro = true) {
            TeamBoardContent(
                users = equipo(),
                meId = 99L,
                loading = false,
                error = null,
                onRefresh = {},
                onOpenPerson = {},
            )
        }
        guardar("actividades-equipo-oscuro.png")
    }

    @Test
    fun avisoConVariasCelebraciones() {
        pantalla {
            CelebracionesAviso(
                titulo = "Hoy celebramos en el equipo · 2",
                fila = listOf(
                    CelebracionDto(userId = 1, nombre = "Ana López Pérez", tipo = "cumpleanos"),
                    CelebracionDto(userId = 2, nombre = "Pedro Ruiz", tipo = "aniversario", anios = 3),
                ),
                pastel = false,
                onCerrar = {},
                modifier = Modifier.padding(16.dp),
            )
        }
        guardar("actividades-celebraciones.png")
    }

    @Test
    fun colaPropia() {
        val a = MyActivityItemDto(
            id = 1L, titulo = "Cableado estructurado · Bodega Norte", anNumber = "AN-1042", coreKind = "obra",
            estatus = "En Proceso", prioridad = "alta", semaforo = "amarillo", aceptacion = "PENDIENTE",
            fechaInicio = "2026-12-03T16:00:00.000Z", cliente = "Grupo Textil del Valle",
            tiempoEstimadoMin = 150.0,
        )
        val b = a.copy(id = 2L, titulo = "Mantenimiento preventivo CCTV", anNumber = "AN-1043", prioridad = "media", semaforo = "verde", estatus = "Asignada")
        pantalla {
            Column(Modifier.padding(16.dp)) {
                NxGrupo(vidrio = true) {
                    listOf(a, b).forEachIndexed { i, x ->
                        if (i > 0) DivisorDeLista()
                        OpenActivityCard(
                            a = x, index = i, total = 2, highlighted = false, canReorder = true,
                            onOpen = {}, onRepartir = {}, onMove = { _, _ -> },
                        )
                    }
                }
            }
        }
        guardar("actividades-cola.png")
    }

    @Test
    fun detalle() {
        val detalle = ActivityDto(
            id = 5L, titulo = "Instalación de 14 cámaras en sucursal Centro", anNumber = "AN-0407",
            estatus = "En Proceso", coreKind = "obra", prioridad = "alta", semaforo = "amarillo",
            minutosPlan = 150.0, minutosReales = 70.0,
        )
        val pasos = listOf(
            ActivityDockRules.Paso(CoreActivityRules.STEP_ENTRY, "Foto de entrada", ActivityDockRules.PasoEstado.HECHO, "Hecha 09:12"),
            ActivityDockRules.Paso(CoreActivityRules.STEP_PHOTOS, "Fotos en sitio", ActivityDockRules.PasoEstado.ACTUAL, "2 de 4 fotos"),
            ActivityDockRules.Paso(CoreActivityRules.STEP_DATA, "Formulario", ActivityDockRules.PasoEstado.PENDIENTE, "Pendiente"),
            ActivityDockRules.Paso(CoreActivityRules.STEP_EXIT, "Foto de salida", ActivityDockRules.PasoEstado.PENDIENTE, "Pendiente"),
        )
        pantalla {
            ActivityHeaderV2(detail = detalle, sesion = null, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                ActivityStepsCard(pasos = pasos, onOpen = {})
            }
            androidx.compose.foundation.layout.Spacer(Modifier.padding(top = 140.dp))
            ActivityDock(
                label = "Tomar fotos\n2 de 4",
                onPrimary = {},
                icon = NxGlyph.PHOTO.icon,
                hint = "Faltan 2 fotos para seguir.",
                secondary = listOf(DockSecondary(label = "Pausar", icon = androidx.compose.material.icons.Icons.Outlined.Pause, onClick = {})),
            )
        }
        guardar("actividades-detalle.png")
    }

    private fun guardar(nombre: String) {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas").apply { mkdirs() }
        File(dir, nombre.removeSuffix(".png") + ".txt").writeText(
            compose.onRoot(useUnmergedTree = true).printToString(maxDepth = 12),
        )
        File(dir, nombre).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
