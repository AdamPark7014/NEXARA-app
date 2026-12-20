package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectosRules
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.console.servicios.ServiciosRules
import mx.nexara.mobile.nativeapp.ui.console.usuarios.UsuariosRules
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.ContenidoDeUnidad
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.DisponibleRow
import mx.nexara.mobile.nativeapp.ui.console.viaticos.MesaViaticosRules
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.detalleDeUnidad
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
 * Capturas de la Ola 2 de UI/UX de teléfono (19-12-2026): la hoja de una unidad de Vehículos y el encabezado compacto de las seis pantallas
 * que aún traían la fila de pastillas vieja (Herramientas, Operativo, Servicios, Usuarios, Proyectos, Reporte de viáticos). Del encabezado se
 * pinta lo que cambió (cifras → filtros con lupa → búsqueda), con las mismas llamadas que hacen las pantallas. Solo con `-Pcapturas=true`;
 * deja los PNG en `app/build/capturas/ola2/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasOla2Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun pestanas() = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = 3, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 2),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                    Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                        BarraDeEstadoDeCaptura()
                        contenido()
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (CapturaMarco.PANTALLA_DP * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/ola2").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** El marco de una pantalla de módulo tal como lo arma `ConsoleNavHost`: tinta del módulo, cabecera grande con volver y cuadro, y la barra de pestañas. */
    @Composable
    private fun Modulo(clave: String, titulo: String, icono: androidx.compose.ui.graphics.vector.ImageVector, cuerpo: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit) {
        val tinta = ModulosRules.tintaDe(clave, NxTheme.colors.isDark)
        NxModuloProvider(tinta) {
            Column(Modifier.fillMaxSize()) {
                NxLargeTopBar(titulo = titulo, estado = rememberNxCabeceraEstado(), onBack = {}, moduloIcono = icono, moduloColor = tinta.relleno)
                Box(Modifier.weight(1f), content = cuerpo)
                NxBottomTabBar(tabs = pestanas(), isSelected = { it == "mas" }, onTabSelected = {})
            }
        }
    }

    /** Lo de arriba de una lista, con el margen y el aire que le da `LazyColumn` en la pantalla real. */
    @Composable
    private fun Cuerpo(contenido: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = contenido,
        )
    }

    // ── Vehículos: la hoja de una unidad libre ──────────────────────────────

    private val unidades = listOf(
        VehiculoFlotaDto(id = 4, nombre = "RAM 700", placas = "TYB-55-10", estatus = "Disponible", odometroUltimo = 31_870, combustibleUltimoPct = 60),
        VehiculoFlotaDto(id = 5, nombre = "Nissan NP300", placas = "TXC-90-22", estatus = "Disponible", odometroUltimo = 77_420, combustibleUltimoPct = 18),
        VehiculoFlotaDto(id = 6, nombre = "Toyota Hilux", placas = "TXD-41-08", estatus = "Disponible", odometroUltimo = 52_300, combustibleUltimoPct = 85),
    )

    @Composable
    private fun FondoVehiculos() = Modulo(CoreExtraModule.VEHICULOS.key, "Vehículos", IconosModulo.Vehiculos) {
        Cuerpo {
            NxSectionHeader(title = "Disponibles")
            NxGrupo {
                unidades.forEachIndexed { i, v -> DisponibleRow(v, onSolicitar = {}, onSalida = {}, separador = i < unidades.lastIndex) }
            }
        }
    }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Composable
    private fun HojaUnidad() {
        val unidad = unidades.first()
        HojaDeCaptura(
            titulo = unidad.nombre.orEmpty(),
            subtitulo = detalleDeUnidad(unidad),
            etiquetaAccion = "Registrar salida",
            etiquetaCancelar = "Cancelar",
            fondo = { FondoVehiculos() },
        ) {
            ContenidoDeUnidad(unidad, onSolicitar = {})
        }
    }

    @Test fun vehiculosLista() = capturar("5-vehiculos-lista", false) { FondoVehiculos() }
    @Test fun vehiculosHoja() = capturar("5-vehiculos-hoja", false) { HojaUnidad() }

    // ── Encabezado compacto en las seis pantallas que faltaban ──────────────

    @Test fun herramientas() = capturar("6-herramientas", false) {
        Modulo(CoreExtraModule.HERRAMIENTAS.key, "Herramientas", IconosModulo.Herramientas) {
            Cuerpo {
                NxEncabezadoDeModulo(
                    pastillas = HerramientasRules.FiltroPrestamo.entries.mapIndexed { i, o -> NxPastilla(etiqueta = o.etiqueta, seleccionada = i == 0, onClick = {}) },
                    consulta = "",
                    placeholderBusqueda = "Herramienta, modelo o serie",
                )
            }
        }
    }

    @Test fun operativo() = capturar("6-operativo", false) {
        Modulo(CoreExtraModule.OPERATIVO.key, "Operativo", IconosModulo.Operativo) {
            Cuerpo {
                NxSegmented(options = OperativoRules.Area.entries.map { it.etiqueta }, selectedIndex = 1, onSelect = {})
                NxEncabezadoDeModulo(
                    pastillas = listOf(
                        NxPastilla("Clientes", 12, true, onClick = {}),
                        NxPastilla("Ventas", 5, false, onClick = {}),
                        NxPastilla("Prospectos", 3, false, onClick = {}),
                    ),
                    consulta = "",
                    placeholderBusqueda = "Cliente o teléfono",
                )
            }
        }
    }

    @Test fun servicios() = capturar("6-servicios", false) {
        Modulo(CoreExtraModule.SERVICIOS.key, "Servicios", IconosModulo.Servicios) {
            Cuerpo {
                NxEncabezadoDeModulo(
                    pastillas = listOf(
                        NxPastilla(ServiciosRules.Vista.MIOS.etiqueta, 2, true, onClick = {}),
                        NxPastilla(ServiciosRules.Vista.ABIERTOS.etiqueta, 7, false, onClick = {}),
                    ),
                )
            }
        }
    }

    @Test fun usuarios() = capturar("6-usuarios", false) {
        Modulo(CoreExtraModule.USUARIOS.key, "Usuarios", IconosModulo.Usuarios) {
            Cuerpo {
                NxEncabezadoDeModulo(
                    pastillas = UsuariosRules.Foco.entries.mapIndexed { i, f -> NxPastilla(etiqueta = f.etiqueta, conteo = listOf(18, 2, 3, 1, 4)[i], seleccionada = i == 0, onClick = {}) },
                    consulta = "",
                    placeholderBusqueda = "Nombre, correo, puesto o área",
                )
            }
        }
    }

    @Test fun proyectos() = capturar("6-proyectos", false) {
        Modulo(CoreExtraModule.PROYECTOS.key, "Proyectos", IconosModulo.Proyectos) {
            Cuerpo {
                NxSegmented(options = listOf("Proyectos", "Clientes · 9"), selectedIndex = 0, onSelect = {})
                NxEncabezadoDeModulo(
                    pastillas = buildList {
                        add(NxPastilla(etiqueta = "Clínica Santa Elena · Quitar", seleccionada = true, onClick = {}))
                        ProyectosRules.Filtro.entries.forEachIndexed { i, f ->
                            add(NxPastilla(etiqueta = f.etiqueta, conteo = listOf(6, 2, 1, 3, 4, 16)[i], seleccionada = i == 0, grupoNuevo = i == 0, onClick = {}))
                        }
                    },
                    consulta = "",
                    placeholderBusqueda = "Proyecto, cliente o responsable",
                )
            }
        }
    }

    @Test fun reporteViaticos() = capturar("6-reporte-viaticos", false) {
        Modulo(CoreExtraModule.VIATICOS.key, "Viáticos", IconosModulo.Viaticos) {
            Cuerpo {
                NxEncabezadoDeModulo(
                    pastillas = MesaViaticosRules.Vista.entries.mapIndexed { i, v ->
                        NxPastilla(etiqueta = v.etiqueta, conteo = listOf(4, 2, null)[i], seleccionada = v == MesaViaticosRules.Vista.REPORTE, onClick = {})
                    },
                )
                NxSegmented(options = listOf("Por mes", "Por fechas"), selectedIndex = 0, onSelect = {})
            }
        }
    }

    // ── «Antes» de esas seis pantallas: la composición de la versión anterior (fila de pastillas de Material + buscador siempre abierto) ──
    // Se arma con los mismos componentes viejos (`MoreFilaDePastillas`, `NxSearchField`) y los mismos datos, porque el estado anterior
    // de la pantalla ya no existe en el código.

    @Composable
    private fun Viejas(vararg etiquetas: Pair<String, Int?>, elegida: Int = 0) =
        mx.nexara.mobile.nativeapp.ui.console.more.MoreFilaDePastillas(
            etiquetas.mapIndexed { i, (e, n) -> mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla(etiqueta = e, conteo = n, seleccionada = i == elegida, onClick = {}) },
        )

    @Test fun herramientasAntes() = capturar("6-herramientas-antes", false) {
        Modulo(CoreExtraModule.HERRAMIENTAS.key, "Herramientas", IconosModulo.Herramientas) {
            Cuerpo {
                Viejas("Abiertos" to null, "Historial" to null)
                NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar por herramienta, modelo o serie")
            }
        }
    }

    @Test fun operativoAntes() = capturar("6-operativo-antes", false) {
        Modulo(CoreExtraModule.OPERATIVO.key, "Operativo", IconosModulo.Operativo) {
            Cuerpo {
                NxSegmented(options = OperativoRules.Area.entries.map { it.etiqueta }, selectedIndex = 1, onSelect = {})
                Viejas("Clientes" to 12, "Ventas" to 5, "Prospectos" to 3)
                NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar cliente o teléfono")
            }
        }
    }

    @Test fun serviciosAntes() = capturar("6-servicios-antes", false) {
        Modulo(CoreExtraModule.SERVICIOS.key, "Servicios", IconosModulo.Servicios) {
            Cuerpo { Viejas(ServiciosRules.Vista.MIOS.etiqueta to 2, ServiciosRules.Vista.ABIERTOS.etiqueta to 7) }
        }
    }

    @Test fun usuariosAntes() = capturar("6-usuarios-antes", false) {
        Modulo(CoreExtraModule.USUARIOS.key, "Usuarios", IconosModulo.Usuarios) {
            Cuerpo {
                Viejas(*UsuariosRules.Foco.entries.mapIndexed { i, f -> f.etiqueta to listOf(18, 2, 3, 1, 4)[i] }.toTypedArray())
                NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar por nombre, correo, puesto o área")
            }
        }
    }

    @Test fun proyectosAntes() = capturar("6-proyectos-antes", false) {
        Modulo(CoreExtraModule.PROYECTOS.key, "Proyectos", IconosModulo.Proyectos) {
            Cuerpo {
                NxSegmented(options = listOf("Proyectos", "Clientes · 9"), selectedIndex = 0, onSelect = {})
                Viejas("Clínica Santa Elena · Quitar" to null)
                Viejas(*ProyectosRules.Filtro.entries.mapIndexed { i, f -> f.etiqueta to listOf(6, 2, 1, 3, 4, 16)[i] }.toTypedArray())
                NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar por proyecto, cliente o responsable")
            }
        }
    }

    @Test fun reporteViaticosAntes() = capturar("6-reporte-viaticos-antes", false) {
        Modulo(CoreExtraModule.VIATICOS.key, "Viáticos", IconosModulo.Viaticos) {
            Cuerpo {
                Viejas(*MesaViaticosRules.Vista.entries.mapIndexed { i, v -> v.etiqueta to listOf(4, 2, null)[i] }.toTypedArray(), elegida = 2)
                Viejas("Por mes" to null, "Por fechas" to null)
            }
        }
    }
}
