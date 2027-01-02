package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirHorasExtra
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalFichasDe
import mx.nexara.mobile.nativeapp.ui.console.util.AbrirFicha
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsBottomHeight
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Assignment
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.access.ClientSector
import mx.nexara.mobile.nativeapp.access.CoreKeys
import mx.nexara.mobile.nativeapp.access.DeepLinkDestination
import mx.nexara.mobile.nativeapp.access.DeepLinkNavigation
import mx.nexara.mobile.nativeapp.access.PanelId
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionRevision
import mx.nexara.mobile.nativeapp.data.api.debeAbrirBarrera
import mx.nexara.mobile.nativeapp.data.chat.ChatRepository
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.data.notifications.NotificationsRepository
import mx.nexara.mobile.nativeapp.navigation.PendingDeepLink
import mx.nexara.mobile.nativeapp.navigation.PendingModuleLink
import mx.nexara.mobile.nativeapp.ui.chat.ChatPanel
import mx.nexara.mobile.nativeapp.ui.chat.ChatScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesUx
import mx.nexara.mobile.nativeapp.ui.console.activities.BoardPersonScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.ConsoleActivityDetailByIdScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityFormScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.EvidenciaApertura
import mx.nexara.mobile.nativeapp.ui.console.activities.FormatosScreen
import mx.nexara.mobile.nativeapp.ui.console.activities.PausarPropiaDialog
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.AprobacionesScreen
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsignarConIaSheet
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.clients.ClientDetailScreen
import mx.nexara.mobile.nativeapp.ui.console.clients.ClientsListScreen
import mx.nexara.mobile.nativeapp.ui.console.clients.NewClientScreen
import mx.nexara.mobile.nativeapp.ui.console.control.ControlScreen
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesScreen
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionScreen
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturaDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasScreen
import mx.nexara.mobile.nativeapp.ui.console.facturas.NuevaFacturaScreen
import mx.nexara.mobile.nativeapp.ui.console.gastos.GastosScreen
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasScreen
import mx.nexara.mobile.nativeapp.ui.console.historial.HISTORIAL_TIPO_ACTIVIDAD
import mx.nexara.mobile.nativeapp.ui.console.historial.HISTORIAL_TIPO_PROYECTO
import mx.nexara.mobile.nativeapp.ui.console.historial.HISTORIAL_TIPO_VEHICULO
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialScreen
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioScreen
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioViewModel
import mx.nexara.mobile.nativeapp.ui.console.inicio.MiniReproductor
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosScreen
import mx.nexara.mobile.nativeapp.ui.console.more.AlmacenScreen
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectoDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectosScreen
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagosEmpleadosConSemana
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagosRules
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilUnicoRules
import mx.nexara.mobile.nativeapp.ui.console.recibos.MisRecibosScreen
import mx.nexara.mobile.nativeapp.ui.console.recibos.ReciboDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.reuniones.NuevaReunionScreen
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionesScreen
import mx.nexara.mobile.nativeapp.ui.console.screens.ConsoleAttendanceScreen
import mx.nexara.mobile.nativeapp.ui.console.screens.MyProfileScreen
import mx.nexara.mobile.nativeapp.ui.console.usuarios.UsuariosScreen
import mx.nexara.mobile.nativeapp.ui.console.util.AbrirChat
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirChat
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirUsuarios
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.RevisionVehiculosScreen
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.VehiculosScreen
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AsignarViaticoScreen
import mx.nexara.mobile.nativeapp.ui.console.viaticos.NuevoViaticoScreen
import mx.nexara.mobile.nativeapp.ui.console.viaticos.RepartoViaticoScreen
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticoDetalleScreen
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticosScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTabBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraDestino
import mx.nexara.mobile.nativeapp.ui.enterprise.nxDesvaneceAbajo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLargeTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxListaConDetalle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxListaYPanel
import mx.nexara.mobile.nativeapp.ui.enterprise.NxNavAnimStyle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRailTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextoNada
import mx.nexara.mobile.nativeapp.ui.enterprise.nxComposable
import mx.nexara.mobile.nativeapp.ui.enterprise.nxHoja
import mx.nexara.mobile.nativeapp.ui.enterprise.nxLuzDeFondo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTopeLegible
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxCabeceraEstado
import mx.nexara.mobile.nativeapp.ui.shared.NotificationsScreen
import mx.nexara.mobile.nativeapp.ui.shared.OfflineQueueScreen

internal object ConsoleRoutes {
    /**
     * Inicio (rediseño v2): jornada, aviso, actividad de ahora y siguientes.
     * Es la primera pestaña y el destino inicial del grafo para todo el personal.
     */
    const val Inicio = "console/inicio"
    const val Activities = "console/activities"
    const val Attendance = "console/attendance"
    const val Chat = "console/chat"
    const val Clients = "console/clients"

    /** Ficha del cliente (`/erp/clientes/:id`); es la ruta que arma [DeepLinkNavigation]. */
    const val ClientDetail = "console/clients/{id}"

    /**
     * Alta de cliente (`/erp/clientes/nuevo?sector=`). No cuelga de
     * `console/clients/` para no competir con [ClientDetail] al resolver la ruta.
     */
    const val NewClient = "console/clients-new?sector={sector}"

    /** Marca en el padrón: la ficha cambió o eliminó un cliente y la lista debe recargarse. */
    const val CLIENTS_CHANGED_KEY = "clientes_cambiaron"

    const val MyProfile = "console/my-profile"

    /** «Más»: el resto de Core que el rol puede abrir ([CoreExtraModule]). */
    const val More = "console/more"

    /**
     * Resumen en tableta y pantalla grande: el Inicio de siempre (jornada, aviso, actividad de ahora), que ahí abre
     * desde su mosaico porque Inicio pasa a ser el de cuadros, como la web.
     */
    const val Resumen = "console/resumen"

    /** Vehículos: ya tiene pantalla nativa (solicitar, salida y regreso con fotos). */
    const val Vehiculos = "console/vehiculos"

    /** Revisión de vehículos (`/erp/vehiculos/revision`): daños que vio la IA e incidencias; solo `vehicles.review`. */
    const val VehiculosRevision = "console/vehiculos-revision"

    /** Cotizaciones (`/erp/cotizaciones`): lista, detalle, PDF, marcar como enviada y, a dirección, aprobar. */
    const val Cotizaciones = "console/cotizaciones"

    /**
     * «Nueva cotización» desde el teléfono (cliente → partidas → guardar el borrador). No cuelga de `console/cotizaciones/` para no competir
     * con [CotizacionDetalle] al resolver la ruta (mismo motivo que [NuevoViatico]).
     */
    const val NuevaCotizacion = "console/cotizaciones-nueva"
    /** Editar una que ya existe, con la misma pantalla. */
    const val EditarCotizacion = "console/cotizaciones-editar/{id}"

    fun editarCotizacion(id: Long): String = "console/cotizaciones-editar/$id"

    /** El archivo de lo vencido (Adam, 18-12-2026). Sin «/» para no chocar con `cotizaciones/{id}`. */
    const val ArchivoCotizaciones = "console/cotizaciones-archivo"
    const val ArchivoProyectos = "console/proyectos-archivo"

    /** Las cotizaciones de cada sala, solo las suyas (Adam, 30-12-2026). El módulo Cotizaciones las trae todas. */
    const val CotizacionesDeProyectos = "console/proyectos-cotizaciones"
    const val CotizacionesDeServicios = "console/servicios-cotizaciones"
    const val CotizacionesDeComercial = "console/operativo-cotizaciones"

    /** Toda pantalla que lista cotizaciones: al crear o cambiar una se releen. */
    val LISTAS_DE_COTIZACIONES = listOf(Cotizaciones, CotizacionesDeProyectos, CotizacionesDeServicios, CotizacionesDeComercial)

    /** Marca en la lista de Cotizaciones: se creó o cambió una y toca releerla. */
    const val COTIZACIONES_CHANGED_KEY = "cotizaciones_cambiaron"

    /** En «Nueva cotización»: la sala desde la que se empezó. */
    const val AREA_DE_COTIZACION_KEY = "area_de_cotizacion"

    /** Una cotización por dentro (`/erp/cotizaciones/:id`). */
    const val CotizacionDetalle = "console/cotizaciones/{id}"

    fun cotizacionDetalle(id: Long): String = "console/cotizaciones/$id"

    /** KPIs del equipo (`/erp/asistencias/indicadores`) — consulta del periodo. */
    const val KpisEquipo = "console/kpis-equipo"

    /** Proyectos (`/erp/proyectos`) — tarjetas por salud. */
    const val Proyectos = "console/proyectos"
    const val ProyectoDetalle = "console/proyectos/{id}"
    const val Reuniones = "console/reuniones"
    const val Usuarios = "console/usuarios"
    const val Servicios = "console/servicios"
    const val Operativo = "console/operativo"
    const val Ventas = "console/ventas"
    const val Documentos = "console/documentos"
    const val Supervision = "console/supervision"

    /** Facturación (`/erp/invoicing`). El alta y la edición van sin «/» para no chocar con `facturas/{id}`. */
    const val Facturas = "console/facturas"
    const val FacturaDetalle = "console/facturas/{id}"
    const val NuevaFactura = "console/facturas-nueva"
    const val EditarFactura = "console/facturas-editar/{id}"

    fun facturaDetalle(id: Long): String = "console/facturas/$id"
    fun editarFactura(id: Long): String = "console/facturas-editar/$id"

    /** Marca en la lista (y en la ficha) de facturas: algo cambió y toca releer. */
    const val FACTURAS_CHANGED_KEY = "facturas_cambiaron"
    const val ReunionDetalle = "console/reuniones/{id}?grabar={grabar}"

    /** Con [grabar], empieza a grabarla al abrir (se acaba de crear con «Grabar»). */
    fun reunionDetalle(id: Long, grabar: Boolean = false): String = if (grabar) "console/reuniones/$id?grabar=true" else "console/reuniones/$id"

    /**
     * «Nueva reunión» desde el teléfono. Sin «/» para no chocar con [ReunionDetalle] (`console/reuniones/{id}`), mismo motivo que
     * [NuevaCotizacion].
     */
    const val NuevaReunion = "console/reuniones-nueva"
    const val EditarReunion = "console/reuniones-editar/{id}"

    fun editarReunion(id: Long): String = "console/reuniones-editar/$id"

    /** Marca en la lista de Reuniones: se creó o cambió una (o terminó una grabación) y toca releerla. */
    const val REUNIONES_CHANGED_KEY = "reuniones_cambiaron"

    /** Marca en la lista de Proyectos: uno pasó a Comercial y toca releerla. */
    const val PROYECTOS_CHANGED_KEY = "proyectos_cambiaron"

    fun proyectoDetalle(id: Long): String = "console/proyectos/$id"

    /** Almacén (`/erp/almacen`): existencias, bajo mínimo y movimientos; quien opera, además, el escáner. */
    const val Almacen = "console/almacen"

    /** Herramientas (`/erp/almacen/herramientas`): cambia según quién mira (`HerramientasRules.Perfil`). */
    const val Herramientas = "console/herramientas"

    /** El material para el personal, abierto desde Almacén: la misma pantalla sin las pestañas de herramienta. */
    const val Material = "console/material"

    /**
     * Pagos a empleados (`/erp/finance/employee-payments`), solo de dirección (`CoreMenu`):
     * la lista, registrar en borrador y marcar pagado. Corregir y anular se quedan en la computadora.
     */
    const val PagosEmpleados = "console/pagos-empleados"

    /**
     * «Mis recibos de nómina» (`/erp/recibos-nomina`): los recibos propios, con su firma. Se llega desde Perfil o desde un aviso; no
     * es un módulo de «Más» (lo tiene todo el personal).
     */
    const val Recibos = "console/recibos"

    /** Un recibo de nómina (`/erp/recibos-nomina/:id`): el PDF, el desglose, los correos, la firma y, para dirección, reenviar y anular. */
    const val ReciboDetalle = "console/recibos/{id}"

    /** Vacaciones y permisos (`/erp/ausencias`): todo el personal pide lo suyo; dirección y RH los dan y autorizan. */
    const val Ausencias = "console/ausencias"

    /** Incidencias: `mias` (desde Perfil) o `todas` (quien decide, desde un aviso). `id` 0 = solo la lista. */
    const val Incidencias = "console/incidencias/{de}/{id}"

    fun incidencias(de: String, id: Long = 0L): String = "console/incidencias/$de/$id"

    /** «Mi gente» (`/erp/perfiles`): quien tiene personal a su cargo lo da de alta y corrige sus datos. */
    const val MiGente = "console/mi-gente"
    const val Organigrama = "console/organigrama"

    fun reciboDetalle(id: Long): String = "console/recibos/$id"

    /**
     * Gastos administrativos (`/erp/finance/expenses`) — registrar con la foto
     * del ticket, autorizar y marcar pagado.
     *
     * Una sola ruta: la ficha de un gasto y el alta son hojas de la misma
     * pantalla, porque de ninguna de las dos se sale a otro sitio.
     */
    const val Gastos = "console/gastos"

    /**
     * Aprobaciones (`/erp/approvals`) — el único módulo de «Más» que **decide**.
     *
     * Aquí sí se escribe: aprobar o rechazar lo que está detenido esperando tu
     * firma. Es lo que más gana al salir de la computadora, porque quien
     * autoriza casi nunca está sentado y cada solicitud parada bloquea a alguien.
     */
    const val Aprobaciones = "console/aprobaciones"

    /** Viáticos: mis anticipos y, para quien autoriza, los de su gente. */
    const val Viaticos = "console/viaticos"

    /** Centro de control: resumen, reglas y parámetros de la empresa. */
    const val Control = "console/control"

    /**
     * Alta de viático con foto del ticket.
     *
     * No cuelga de `console/viaticos/` para no competir con [ViaticoDetalle] al
     * resolver la ruta (mismo motivo que [NewClient]).
     */
    const val NuevoViatico = "console/viaticos-nuevo"
    const val AsignarViatico = "console/viaticos-asignar"

    const val ViaticoDetalle = "console/viaticos/{id}"

    /** Repartir el viático entre actividades; la suma cuadra al centavo. */
    const val RepartoViatico = "console/viaticos/{id}/reparto"

    /** Marca en la lista: un viático cambió (alta, decisión, comprobación) y toca releer. */
    const val VIATICOS_CHANGED_KEY = "viaticos_cambiaron"

    /** Acaba de pedir uno: la lista se abre en lo suyo, para que lo vea. */
    const val VIATICO_PEDIDO_KEY = "viatico_pedido"

    fun viaticoDetalle(id: Long): String = "console/viaticos/$id"

    fun repartoViatico(id: Long): String = "console/viaticos/$id/reparto"

    /**
     * A dónde lleva un módulo de «Más»: su pantalla nativa si ya existe, si no
     * la ficha con el enlace a la web.
     *
     * En la ficha queda Documentos, que entró al menú
     * con la segunda ola y todavía no tienen pantalla. El `else` también protege
     * el día que se añada un módulo nuevo a [CoreExtraModule]: cae ahí y no
     * rompe la compilación de una pantalla que todavía no existe.
     */
    fun forExtra(module: CoreExtraModule): String = when (module) {
        CoreExtraModule.VEHICULOS -> Vehiculos
        CoreExtraModule.KPIS_EQUIPO -> KpisEquipo
        CoreExtraModule.PROYECTOS -> Proyectos
        CoreExtraModule.ALMACEN -> Almacen
        CoreExtraModule.HERRAMIENTAS -> Herramientas
        CoreExtraModule.VIATICOS -> Viaticos
        CoreExtraModule.COTIZACIONES -> Cotizaciones
        CoreExtraModule.PAGOS_EMPLEADOS -> PagosEmpleados
        CoreExtraModule.GASTOS -> Gastos
        CoreExtraModule.APROBACIONES -> Aprobaciones
        CoreExtraModule.CONTROL -> Control
        CoreExtraModule.REUNIONES -> Reuniones
        CoreExtraModule.USUARIOS -> Usuarios
        CoreExtraModule.SERVICIOS -> Servicios
        CoreExtraModule.OPERATIVO -> Operativo
        CoreExtraModule.VENTAS -> Ventas
        CoreExtraModule.DOCUMENTOS -> Documentos
        CoreExtraModule.SUPERVISION -> Supervision
        CoreExtraModule.FACTURAS -> Facturas
    }

    /**
     * Qué pestaña de la barra inferior queda marcada en [ruta]. «Más» sigue seleccionada en TODAS
     * sus pantallas hijas (Clientes, Vehículos, Almacén, Aprobaciones…), no solo en el menú; las
     * pantallas que cuelgan de Actividades marcan Actividades. La bandeja de avisos no marca ninguna.
     */
    fun pestanaDe(ruta: String?): String? = when (ruta) {
        null -> null
        Inicio, Resumen -> Inicio
        Activities, ActivityDetail, ActivityHistorial, NewActivity, Formatos, BoardPerson -> Activities
        Attendance -> Attendance
        Chat -> Chat
        Notifications -> null
        else -> More
    }

    /**
     * Clave del módulo (Core o Clientes) al que pertenece [ruta]: su lista, su ficha, su alta, su archivo. `null` en pestañas y
     * pantallas sin módulo (Inicio, Chat, Perfil…). De aquí sale la TINTA del módulo (Ola 1 de UI/UX, punto 1).
     */
    fun moduloDe(ruta: String?): String? = when (ruta) {
        null -> null
        Clients, ClientDetail, NewClient -> ModulosRules.CLAVE_CLIENTES
        Cotizaciones, NuevaCotizacion, EditarCotizacion, ArchivoCotizaciones, CotizacionDetalle -> CoreExtraModule.COTIZACIONES.key
        Facturas, FacturaDetalle, NuevaFactura, EditarFactura -> CoreExtraModule.FACTURAS.key
        Viaticos, NuevoViatico, AsignarViatico, ViaticoDetalle, RepartoViatico -> CoreExtraModule.VIATICOS.key
        // Los recibos propios no son un módulo: van sin tinta, igual que en iPhone.
        Proyectos, ArchivoProyectos, ProyectoDetalle, ProyectoHistorial, CotizacionesDeProyectos -> CoreExtraModule.PROYECTOS.key
        CotizacionesDeServicios -> CoreExtraModule.SERVICIOS.key
        CotizacionesDeComercial -> CoreExtraModule.OPERATIVO.key
        Vehiculos, VehiculosRevision, VehiculoHistorial -> CoreExtraModule.VEHICULOS.key
        Reuniones, NuevaReunion, EditarReunion, ReunionDetalle -> CoreExtraModule.REUNIONES.key
        else -> CoreExtraModule.entries.firstOrNull { forExtra(it) == ruta }?.key
    }

    /** ¿[ruta] es la RAÍZ de un módulo (la lista a la que se llega desde «Módulos»)? Ahí va la cabecera grande con el cuadro del módulo. */
    fun esRaizDeModulo(ruta: String?): Boolean =
        ruta != null && (ruta == Clients || CoreExtraModule.entries.any { forExtra(it) == ruta })

    /**
     * Cromo (Ola 1 de UI/UX, punto 3): la barra inferior y el mini-reproductor son de las pestañas y de las listas de módulo. En un
     * detalle, un formulario o una pantalla a la que se llega para hacer una sola cosa NO van: roban 80 dp justo donde se escribe y
     * se decide, y llevan a otra pestaña a medias. La cápsula «Demostración» no existe en Android.
     */
    fun conBarraInferior(ruta: String?): Boolean = ruta !in SIN_BARRA_INFERIOR

    private val SIN_BARRA_INFERIOR: Set<String?> = setOf(
        ActivityDetail, ActivityHistorial, ProyectoHistorial, VehiculoHistorial,
        NewActivity, Formatos, BoardPerson,
        ClientDetail, NewClient,
        ProyectoDetalle, ReunionDetalle, NuevaReunion, EditarReunion, ArchivoProyectos,
        CotizacionDetalle, NuevaCotizacion, EditarCotizacion, ArchivoCotizaciones,
        CotizacionesDeProyectos, CotizacionesDeServicios, CotizacionesDeComercial,
        FacturaDetalle, NuevaFactura, EditarFactura,
        NuevoViatico, AsignarViatico, ViaticoDetalle, RepartoViatico,
        VehiculosRevision, MyProfile, Recibos, ReciboDetalle, Ausencias, Incidencias, MiGente, Organigrama,
    )

    /** Los formularios que se abren como hoja sobre su lista o su ficha, igual que en iPhone. */
    val HOJAS: Set<String?> = setOf(NuevoViatico, AsignarViatico, NuevaFactura, EditarFactura, NuevaCotizacion, EditarCotizacion, NuevaReunion, EditarReunion)

    /** ¿Este módulo de «Más» ya se abre dentro de la app? */
    fun tienePantallaNativa(module: CoreExtraModule): Boolean =
        !forExtra(module).startsWith("console/more/")

    const val Notifications = "console/notifications"
    const val OfflineQueue = "console/offline-queue"
    const val ActivityDetail = "console/activity/{id}?tab={tab}"

    fun activity(id: Long, tab: String? = null): String =
        if (tab.isNullOrBlank()) "console/activity/$id" else "console/activity/$id?tab=$tab"

    /**
     * Historial de una actividad (`GET expediente/Activity/:id`). `ref` («AN-0407 · Título») solo
     * sirve para ubicarse en la pantalla; sin él, la ruta es la misma.
     */
    const val ActivityHistorial = "console/activity/{id}/historial?ref={ref}"

    fun activityHistorial(id: Long, referencia: String?): String =
        if (referencia.isNullOrBlank()) {
            "console/activity/$id/historial"
        } else {
            "console/activity/$id/historial?ref=${android.net.Uri.encode(referencia)}"
        }

    /** Historial de un proyecto (`GET expediente/OperationalProject/:id`). Misma pantalla, otro `tipo`. */
    const val ProyectoHistorial = "console/proyectos/{id}/historial?ref={ref}"

    fun proyectoHistorial(id: Long, referencia: String?): String =
        if (referencia.isNullOrBlank()) {
            "console/proyectos/$id/historial"
        } else {
            "console/proyectos/$id/historial?ref=${android.net.Uri.encode(referencia)}"
        }

    /** Historial de un vehículo de la flotilla (`GET expediente/VehicleAsset/:id`). Misma pantalla, otro `tipo`. */
    const val VehiculoHistorial = "console/vehiculos/{id}/historial?ref={ref}"

    fun vehiculoHistorial(id: Long, referencia: String?): String =
        if (referencia.isNullOrBlank()) {
            "console/vehiculos/$id/historial"
        } else {
            "console/vehiculos/$id/historial?ref=${android.net.Uri.encode(referencia)}"
        }

    /**
     * Alta Core: `self=true` = /erp/mis-actividades/nueva; `userId` = /erp/pizarra/:userId/asignar.
     */
    const val NewActivity = "console/activities/new?self={self}&userId={userId}&proyectoId={proyectoId}"
    const val Formatos = "console/activities/formatos"

    fun clientDetail(id: Long): String = "console/clients/$id"

    fun newClient(sectorSlug: String?): String = "console/clients-new?sector=${sectorSlug.orEmpty()}"

    fun selfAssign(): String = "console/activities/new?self=true&userId=-1"

    fun assignTo(userId: Long): String = "console/activities/new?self=false&userId=$userId"

    /** «Nueva actividad» desde la ficha de un proyecto: el proyecto ya va elegido (web: NuevaActividad del proyecto). */
    fun selfAssignEnProyecto(proyectoId: Long): String = "console/activities/new?self=true&userId=-1&proyectoId=$proyectoId"

    /** El día de una persona del equipo (/erp/pizarra/:userId). */
    const val BoardPerson = "console/board/{userId}"

    fun boardPerson(userId: Long): String = "console/board/$userId"

    /** Las listas que en tableta acostada llevan su detalle al lado ([mx.nexara.mobile.nativeapp.ui.enterprise.NxListaConDetalle]). */
    val CON_DETALLE_AL_LADO: Set<String?> = setOf(Activities, Clients, Proyectos, Cotizaciones, Facturas, Viaticos, Reuniones, Gastos, Aprobaciones, Usuarios, PagosEmpleados, Almacen, KpisEquipo, Vehiculos, Documentos, Operativo)

    fun forModule(module: CoreModule): String = when (module) {
        CoreModule.ACTIVIDADES -> Activities
        CoreModule.ASISTENCIAS -> Attendance
        CoreModule.CHAT -> Chat
        CoreModule.CLIENTES -> Clients
        CoreModule.MI_PERFIL -> MyProfile
    }

    fun forModuleKey(key: String): CoreModule? = when (key) {
        CoreKeys.ACTIVITIES, CoreKeys.MY_ACTIVITIES -> CoreModule.ACTIVIDADES
        CoreKeys.ATTENDANCE -> CoreModule.ASISTENCIAS
        CoreKeys.CHAT -> CoreModule.CHAT
        CoreKeys.CLIENTS -> CoreModule.CLIENTES
        CoreKeys.MY_PROFILE -> CoreModule.MI_PERFIL
        else -> null
    }
}

/**
 * Una pestaña de la barra inferior v2: icono de trazo en reposo y relleno al
 * estar activa (como la maqueta `movil-inicio.png`).
 */
private data class ShellTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
    /** Dibujo de color de la pestaña (`NxIconoColor`, «tab-…»). */
    val dibujo: String? = null,
)

/**
 * Las 5 pestañas del rediseño v2, en este orden: Inicio · Actividades · Chat ·
 * Asistencia · Módulos. Inicio y Más las tiene todo el personal; las otras tres
 * solo si el rol abre ese módulo ([CoreMenu]). Clientes y Mi perfil dejan de
 * ser pestaña: viven en «Más» (sus rutas y deep links no cambian).
 */
private fun shellTabsFor(modules: List<CoreModule>): List<ShellTab> = buildList {
    add(ShellTab(ConsoleRoutes.Inicio, "Inicio", Icons.Outlined.Home, Icons.Filled.Home, "tab-inicio"))
    if (CoreModule.ACTIVIDADES in modules) {
        add(ShellTab(ConsoleRoutes.Activities, "Actividades", Icons.AutoMirrored.Outlined.Assignment, Icons.AutoMirrored.Filled.Assignment, "tab-actividades"))
    }
    if (CoreModule.CHAT in modules) {
        add(ShellTab(ConsoleRoutes.Chat, "Chat", Icons.Outlined.Forum, Icons.Filled.Forum, "tab-chat"))
    }
    if (CoreModule.ASISTENCIAS in modules) {
        add(ShellTab(ConsoleRoutes.Attendance, "Asistencia", Icons.Outlined.Schedule, Icons.Filled.Schedule, "tab-asistencia"))
    }
    add(ShellTab(ConsoleRoutes.More, "Módulos", Icons.Outlined.GridView, Icons.Filled.GridView, "tab-modulos"))
}

/** La web consulta el contador de la campana cada 45 s (AppShell.tsx). */
private const val UNREAD_POLL_MS = 45_000L

/**
 * NEXARA Core en el teléfono (rediseño v2): barra inferior con 5 destinos
 * —Inicio, Actividades, Chat, Asistencia y Más— según lo que el rol puede abrir
 * ([CoreMenu]), y la campana arriba. Inicio pinta su propia cabecera (saludo y
 * campana), así que ahí no hay barra superior. Sin salida a paneles.
 */
@Composable
@OptIn(ExperimentalMaterial3Api::class)
fun ConsoleNavHost(
    onLogout: () -> Unit,
) {
    val context = LocalContext.current
    val authRepo = remember(context) { AuthRepository(context) }
    val notificationsRepo = remember(context) { NotificationsRepository(context) }
    val chatRepo = remember(context) { ChatRepository(context) }
    // El chat de la barra (escritorio) es el orbe de Nexi solo si su chat privado está encendido, como la web.
    var asistentePrivado by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        asistentePrivado = runCatching { chatRepo.asistenteEstado().privado == true }.getOrDefault(false)
    }
    // Tocar el orbe abre Chat directo en el Asistente; ChatScreen la apaga al abrirlo (o al salir de Chat).
    var abrirAsistenteEnChat by remember { mutableStateOf(false) }
    val user = remember { authRepo.loadSession() }
    // Vive en el ámbito del shell (la entrada `Routes.Erp`, que se borra al cerrar
    // sesión): Inicio lo pinta y la pestaña Actividades saca de aquí su insignia.
    val inicioVm: InicioViewModel = viewModel()
    val inicioState by inicioVm.state.collectAsState()

    /**
     * La misma sesión, pero releída cuando se guarda una versión nueva.
     *
     * La sesión se enriquece DESPUÉS del login: `me/navigation` llega segundos
     * más tarde y es quien trae la lista de módulos. Leyéndola una sola vez, el
     * menú de «Más» se quedaba recortado a los cuatro que tiene todo el personal
     * —sin Cotizaciones, Proyectos, Almacén ni KPIs— hasta que se cerraba la app.
     *
     * Alimenta «Más» y la barra de abajo: `MainActivity` relee `me/navigation`
     * al volver a primer plano (máx. cada 5 min), y a quien le dan o quitan un
     * módulo le aparece sin cerrar sesión.
     *
     * Lo que NO se mueve es el destino inicial del grafo: cambiar
     * `startDestination` con el NavHost ya vivo deja la pila incoherente y las
     * pestañas dejan de responder —probado el 21-09, cuando el destino inicial
     * salía de `modules`: el botón de Chat no abría nada y ninguna pestaña quedaba
     * marcada—. Desde el rediseño v2 es fijo (Inicio) y todas las rutas están
     * siempre en el grafo, así que las pestañas ya pueden seguir a la sesión.
     */
    val revisionSesion by SessionRevision.valor.collectAsState()
    val userAlDia = remember(revisionSesion) { authRepo.loadSession() } ?: user
    val navController = rememberNavController()
    var chatChannelId by remember { mutableStateOf<Long?>(null) }
    var chatMessageId by remember { mutableStateOf<Long?>(null) }
    /** «Escribir» a una persona desde otra pantalla: Chat abre su mensaje directo (con borrador) y apaga la bandera. */
    var chatDmUserId by remember { mutableStateOf<Long?>(null) }
    var chatBorrador by remember { mutableStateOf<String?>(null) }
    /** `?vista=mias|equipo` que llegó por deep link a Actividades. */
    var actividadesVista by remember { mutableStateOf<String?>(null) }
    /** `comidas` cuando un aviso de hora de comida abre Asistencias. */
    var attendanceTab by remember { mutableStateOf<String?>(null) }
    /** «Registrar regreso» (tarjeta «Ahora» o actividad): Vehículos abre directo el checklist de regreso y apaga la bandera. */
    var vehiculoRegreso by remember { mutableStateOf(false) }
    /** `?nueva=` de la web: la actividad recién auto-asignada se resalta en Mis actividades. */
    var nuevaActividadId by remember { mutableStateOf<Long?>(null) }
    var unreadCount by remember { mutableIntStateOf(0) }
    /** Con una conversación de Chat abierta, esa pantalla trae su propia barra: no se duplican las del shell. */
    var chatEnConversacion by remember { mutableStateOf(false) }
    /** Conversaciones de chat con algo sin leer (cuenta de `unreadCount > 0` en `chat/channels`), para la insignia. */
    var chatUnread by remember { mutableIntStateOf(0) }
    /** 409 JORNADA_NO_ABIERTA o GET estado-jornada: barrera para ir a checar entrada. */
    var barreraJornada by remember { mutableStateOf(false) }
    val consoleRepo = remember(context) { mx.nexara.mobile.nativeapp.data.console.ConsoleRepository(context) }
    DisposableEffect(Unit) {
        mx.nexara.mobile.nativeapp.data.api.JornadaCandadoEvents.setListener { barreraJornada = true }
        onDispose { mx.nexara.mobile.nativeapp.data.api.JornadaCandadoEvents.setListener(null) }
    }
    LaunchedEffect(Unit) {
        runCatching { consoleRepo.estadoJornada() }
            .onSuccess { if (it.debeAbrirBarrera()) barreraJornada = true }
    }


    // «Asignar con IA y por voz»: el botón solo existe si la API dice que esta cuenta puede usarlo.
    val asistenteRepo = remember(context) { AsistenteIaRepository(context) }
    var asistenteDisponible by remember { mutableStateOf(false) }
    var asistenteAbierto by remember { mutableStateOf(false) }
    var asistenteTexto by remember { mutableStateOf("") }
    var pausandoActividadId by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(revisionSesion) {
        // Con gente a cargo reparte; sin ella, solo se autoasigna (3.17). La hoja sabe cuál es al abrir.
        // Si falla la conexión se vuelve a preguntar: antes el botón no salía hasta cerrar sesión y volver a entrar.
        var intento = 0
        while (true) {
            val respuesta = runCatching { asistenteRepo.estado() }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
            val estado = respuesta.getOrNull()
            if (estado != null) {
                val modo = AsistenteIaRules.modo(estado)
                asistenteDisponible = modo != null
                break
            }
            asistenteDisponible = false
            // Sesión vencida: al volver a entrar cambia `revisionSesion` y se pregunta de nuevo.
            if ((respuesta.exceptionOrNull() as? retrofit2.HttpException)?.code() == 401) break
            kotlinx.coroutines.delay(AsistenteIaRules.esperaDeReintento(intento))
            intento += 1
        }
    }
    val cabeceraEstado = rememberNxCabeceraEstado()
    val cabeceraDestino = remember { NxCabeceraDestino() }

    val modules = remember(userAlDia) { CoreMenu.modulesFor(userAlDia) }
    /** «Más»: el resto de Core (cotizaciones, proyectos, KPIs, almacén, herramientas, vehículos). */
    val extras = remember(userAlDia) { CoreMenu.extraModulesFor(userAlDia) }
    val tabs = remember(modules) { shellTabsFor(modules) }
    val tieneChat = CoreModule.CHAT in modules
    val tieneAsistencia = CoreModule.ASISTENCIAS in modules
    // Fijo a propósito: cambiar `startDestination` con el NavHost vivo deja la pila incoherente.
    val startRoute = ConsoleRoutes.Inicio

    val backStackEntry by navController.currentBackStackEntryAsState()
    // Con un formulario abierto como hoja, la barra y el título son los de la pantalla que se ve debajo.
    val currentDestination = (if (backStackEntry?.destination?.route in ConsoleRoutes.HOJAS) navController.previousBackStackEntry else backStackEntry)?.destination
    val currentRoute = currentDestination?.route

    // Campana: al entrar, cada 45 s y al volver de cualquier pantalla.
    val rutaAnterior = remember { arrayOfNulls<String>(1) }
    LaunchedEffect(currentRoute) {
        if (currentRoute != ConsoleRoutes.Chat) abrirAsistenteEnChat = false
        val vieneDeBandeja = rutaAnterior[0] == ConsoleRoutes.Notifications
        rutaAnterior[0] = currentRoute
        // Abrir la bandeja la da por vista (NotificationsScreen llama a «leer todo»):
        // el contador vuelve a cero y no se consulta mientras sigas ahí.
        if (currentRoute == ConsoleRoutes.Notifications) {
            unreadCount = 0
            return@LaunchedEffect
        }
        // Al salir de la bandeja se da tiempo a que termine ese «leer todo» antes de contar.
        if (vieneDeBandeja) delay(1_500)
        while (true) {
            runCatching { notificationsRepo.unreadCount() }
                .onSuccess { unreadCount = it.unreadCount }
            // Insignia de Chat: la misma lista de canales que ya pide la pantalla de Chat. Cuenta CONVERSACIONES
            // con algo sin leer (como WhatsApp y como el filtro «No leídos»): la misma cifra en la pestaña y en el filtro.
            if (tieneChat) {
                runCatching { chatRepo.channels() }
                    .onSuccess { canales -> chatUnread = mx.nexara.mobile.nativeapp.ui.chat.ChatListFiltering.count(canales, mx.nexara.mobile.nativeapp.ui.chat.ChatListFilter.NO_LEIDOS, emptySet()) }
            }
            delay(UNREAD_POLL_MS)
        }
    }

    val deepLinkSignal by PendingDeepLink.signal.collectAsState()
    LaunchedEffect(deepLinkSignal) {
        val pending = PendingDeepLink.consume() ?: return@LaunchedEffect
        if (pending is DeepLinkDestination.Notifications) {
            navController.navigate(ConsoleRoutes.Notifications) { launchSingleTop = true }
            return@LaunchedEffect
        }
        val module = pending as DeepLinkDestination.Module
        // El personal interno no abre el portal: ese enlace cae en la casa de Core.
        if (module.panel != PanelId.ERP) {
            navController.navigate(startRoute) { launchSingleTop = true }
            return@LaunchedEffect
        }
        val link = PendingModuleLink(key = module.key, entityId = module.entityId, params = module.params)
        if (link.key == CoreKeys.CHAT) {
            chatChannelId = DeepLinkNavigation.chatChannelId(link)
            chatMessageId = DeepLinkNavigation.chatMessageId(link)
        }
        DeepLinkNavigation.actividadesVista(link)?.let { actividadesVista = it }
        DeepLinkNavigation.attendanceTab(link)?.let { attendanceTab = it }

        // Módulo de «Más»: su pantalla nativa o su ficha, si el rol lo tiene.
        val extra = CoreExtraModule.fromKey(link.key)
        if (extra != null) {
            val ruta = when {
                extra !in extras -> startRoute
                // El aviso de un viático trae su id: abre ESE viático, no la
                // lista. Es la diferencia entre «te autorizaron algo» y saber qué.
                extra == CoreExtraModule.VIATICOS && (link.entityId ?: 0L) > 0L ->
                    ConsoleRoutes.viaticoDetalle(link.entityId!!)
                // Igual con una cotización: el aviso de «aprobada» o
                // «rechazada» trae su id, y `/erp/cotizaciones/:id` también.
                // Abrir la lista y dejar que la busque sería perder el enlace.
                extra == CoreExtraModule.COTIZACIONES && (link.entityId ?: 0L) > 0L ->
                    ConsoleRoutes.cotizacionDetalle(link.entityId!!)
                extra == CoreExtraModule.FACTURAS && (link.entityId ?: 0L) > 0L ->
                    ConsoleRoutes.facturaDetalle(link.entityId!!)
                // Un aviso abre lo que anuncia, no una lista donde buscarlo.
                extra == CoreExtraModule.PROYECTOS && (link.entityId ?: 0L) > 0L ->
                    ConsoleRoutes.proyectoDetalle(link.entityId!!)
                extra == CoreExtraModule.REUNIONES && (link.entityId ?: 0L) > 0L ->
                    ConsoleRoutes.reunionDetalle(link.entityId!!)
                // Los avisos de material abren esa pestaña.
                extra == CoreExtraModule.HERRAMIENTAS -> {
                    val reglas = mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
                    reglas.vistaPedida.value = reglas.vistaDeEnlace(link.params["tab"])
                    ConsoleRoutes.forExtra(extra)
                }
                else -> ConsoleRoutes.forExtra(extra)
            }
            navController.navigate(ruta) { launchSingleTop = true }
            return@LaunchedEffect
        }

        val target = DeepLinkNavigation.consoleRoute(link)
            ?: ConsoleRoutes.forModuleKey(link.key)
                ?.takeIf { it in modules }
                ?.let { ConsoleRoutes.forModule(it) }
            ?: startRoute
        navController.navigate(target) { launchSingleTop = true }
    }

    /** Marca la lista de facturas (si está en la pila) para que se relea al volver. */
    val facturasCambiaron: () -> Unit = {
        runCatching { navController.getBackStackEntry(ConsoleRoutes.Facturas) }
            .getOrNull()?.savedStateHandle?.set(ConsoleRoutes.FACTURAS_CHANGED_KEY, true)
    }

    /** Lo mismo con las de cotizaciones: el módulo y las tres salas. */
    val cotizacionesCambiaron: () -> Unit = {
        ConsoleRoutes.LISTAS_DE_COTIZACIONES.forEach { ruta ->
            runCatching { navController.getBackStackEntry(ruta) }
                .getOrNull()?.savedStateHandle?.set(ConsoleRoutes.COTIZACIONES_CHANGED_KEY, true)
        }
    }

    val openActivity: (Long, String?) -> Unit = { id, tab ->
        navController.navigate(ConsoleRoutes.activity(id, tab)) { launchSingleTop = true }
    }
    val openPerson: (Long) -> Unit = { personId ->
        navController.navigate(ConsoleRoutes.boardPerson(personId)) { launchSingleTop = true }
    }
    val registrarRegreso: () -> Unit = {
        vehiculoRegreso = true
        navController.navigate(ConsoleRoutes.Vehiculos) { launchSingleTop = true }
    }
    val openSelfAssign: () -> Unit = {
        navController.navigate(ConsoleRoutes.selfAssign()) { launchSingleTop = true }
    }
    /** Cambiar de pestaña: igual que tocarla en la barra inferior (conserva el estado de cada una). */
    val selectTab: (String) -> Unit = { route ->
        navController.navigate(route) {
            popUpTo(startRoute) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    /**
     * «Escribir» desde cualquier pantalla (fila de persona, «Pedir más información»): abre el mensaje directo en Chat. `null` si la
     * cuenta no tiene el módulo Chat; las pantallas lo leen de [LocalAbrirChat] y sin él no pintan el botón.
     */
    val abrirChat = remember(tieneChat) {
        if (tieneChat) {
            AbrirChat(
                abrirCanal = { canalId ->
                    chatChannelId = canalId
                    chatMessageId = null
                    selectTab(ConsoleRoutes.Chat)
                },
            ) { userId, borrador ->
                chatDmUserId = userId
                chatBorrador = borrador
                selectTab(ConsoleRoutes.Chat)
            }
        } else {
            null
        }
    }

    val currentTitle = if (currentRoute == ConsoleRoutes.Supervision && userAlDia?.navSoloMiPlan == true) ModulosRules.MI_PLAN else tituloDeRuta(currentRoute)

    val tabRoutes = remember(tabs) { tabs.map { it.route }.toSet() }
    val showBack = currentRoute != null && currentRoute !in tabRoutes
    /** La campana va solo en las pantallas raíz (las pestañas); en las de detalle no hay campana. */
    val esRaiz = currentRoute != null && currentRoute in tabRoutes
    /** Inicio trae su propia cabecera (saludo, fecha y campana): sin barra superior. */
    val enInicio = (currentRoute ?: startRoute) == ConsoleRoutes.Inicio
    /** El detalle de actividad lleva su dock con la acción grande: ahí la barra inferior estorba. */
    // El historial lleva su campo de nota pegado abajo: ahí la barra inferior también estorba.
    val conBarraInferior = ConsoleRoutes.conBarraInferior(currentRoute)
    // Identidad del módulo (Ola 1, punto 1): su tinta en cabecera, chip activo, progreso, vacío y botón de acción.
    val claveDeModulo = ConsoleRoutes.moduloDe(currentRoute)
    val tintaDeModulo = claveDeModulo?.let { ModulosRules.tintaDe(it, mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.isDark) }
    // El dibujo de color del módulo: lo llevan la cabecera y los estados vacíos.
    val dibujoDeModulo = if (currentRoute == ConsoleRoutes.CotizacionesDeComercial || currentRoute == ConsoleRoutes.Operativo && OperativoRules.areaVisible.value == OperativoRules.Area.COMERCIAL) "comercial" else claveDeModulo

    // La barra superior va clara, sobre el fondo de la pantalla: los iconos de la barra de
    // estado se quedan oscuros en todas las pestañas.
    // Una sola barra de título para toda la app: título 22, flecha de volver en detalle y campana
    // (contorno + insignia numérica) solo en las pantallas raíz. Sin franja de colores debajo.
    LaunchedEffect(currentRoute) { cabeceraEstado.reiniciar() }
    // Acostado o pantalla ancha (tableta, pantallas Android de la oficina): la navegación pasa a un riel a la
    // izquierda; la barra inferior se comería 80 dp de alto o se estiraría de orilla a orilla.
    // Tableta y pantalla grande (≥ 740 × 500 dp): como la web, sin riel ni barra inferior; arriba la barra de la web
    // y ahí mismo el orbe de Nexi con los chats: flotando tapaba módulos y botones fijos.
    val escritorio = mx.nexara.mobile.nativeapp.ui.enterprise.nxModoEscritorio()
    val horizontal = mx.nexara.mobile.nativeapp.ui.enterprise.nxUsaRiel() && !escritorio
    // Lista y detalle lado a lado: cada panel lleva su barra, así que la de toda la pantalla no se pinta.
    val enPaneles = mx.nexara.mobile.nativeapp.ui.enterprise.nxDosPaneles() && (currentRoute == ConsoleRoutes.Chat || currentRoute in ConsoleRoutes.CON_DETALLE_AL_LADO)
    val tabsConInsignias = tabs.map { tab ->
        NxBottomTab(
            route = tab.route,
            icon = tab.icon,
            label = tab.label,
            selectedIcon = tab.selectedIcon,
            badge = when (tab.route) {
                ConsoleRoutes.Activities -> inicioState.pendientes
                ConsoleRoutes.Chat -> chatUnread
                else -> null
            },
            dibujo = tab.dibujo,
        )
    }
    // La cabecera grande (título de 34 que se encoge, campana y avatar a la derecha) es de las pestañas raíz (la campana va en todas, como en Inicio). El detalle sigue con la barra de siempre y su flecha de volver.
    // Ola 1 (punto 2): la raíz de cada módulo usa la MISMA cabecera grande (28 → 22, misma fuente y posición) con la flecha de volver
    // y el cuadro del módulo; sin campana ni avatar. El detalle y el formulario siguen con la barra chica, que es esa misma fila ya colapsada.
    val enRaizDeModulo = !escritorio && ConsoleRoutes.esRaizDeModulo(currentRoute)
    val conCabeceraGrande = !escritorio && (esRaiz || enRaizDeModulo) && !enInicio && !(currentRoute == ConsoleRoutes.Chat && chatEnConversacion)
    // El Inicio de siempre (jornada, aviso, actividad de ahora). En tableta y pantalla grande abre como «Resumen».
    // En tableta acostada va junto a los módulos ([enPanel]): ahí el saludo ya lo puso el Inicio.
    val pantallaResumen: @Composable (enPanel: Boolean) -> Unit = { enPanel ->
            InicioScreen(
                vm = inicioVm,
                unreadCount = unreadCount,
                onOpenNotifications = {
                    navController.navigate(ConsoleRoutes.Notifications) { launchSingleTop = true }
                },
                onOpenActivity = openActivity,
                onOpenActividades = { if (CoreModule.ACTIVIDADES in modules) selectTab(ConsoleRoutes.Activities) },
                onOpenAsistencia = { if (tieneAsistencia) selectTab(ConsoleRoutes.Attendance) },
                onOpenComidas = {
                    if (tieneAsistencia) {
                        attendanceTab = "comidas"
                        selectTab(ConsoleRoutes.Attendance)
                    }
                },
                onOpenAprobaciones = if (CoreExtraModule.APROBACIONES in extras) {
                    { navController.navigate(ConsoleRoutes.Aprobaciones) { launchSingleTop = true } }
                } else {
                    null
                },
                onOpenIncidencia = { id -> navController.navigate(ConsoleRoutes.incidencias("todas", id)) { launchSingleTop = true } },
                onOpenPagos = if (CoreExtraModule.PAGOS_EMPLEADOS in extras) {
                    { navController.navigate(ConsoleRoutes.PagosEmpleados) { launchSingleTop = true } }
                } else {
                    null
                },
                onOpenDesempeno = if (CoreExtraModule.KPIS_EQUIPO in extras) {
                    { navController.navigate(ConsoleRoutes.KpisEquipo) { launchSingleTop = true } }
                } else {
                    null
                },
                onOpenPersona = openPerson,
                onOpenCotizacion = if (CoreExtraModule.COTIZACIONES in extras) {
                    { id -> navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) { launchSingleTop = true } }
                } else {
                    null
                },
                extras = extras,
                onAbrirAcceso = { acceso ->
                    mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.materialAlAbrir = acceso == InicioV2Rules.Acceso.PEDIR_MATERIAL
                    mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.pedirAlAbrir = acceso == InicioV2Rules.Acceso.PEDIR_HERRAMIENTA
                    mx.nexara.mobile.nativeapp.ui.console.vehiculos.GasolinaRules.cargarAlAbrir = acceso == InicioV2Rules.Acceso.CARGAR_GASOLINA
                    mx.nexara.mobile.nativeapp.ui.console.vehiculos.PrestamosRules.pedirAlAbrir = acceso == InicioV2Rules.Acceso.SACAR_VEHICULO
                    // Es una pestaña de la barra, no un módulo que se abre encima.
                    if (acceso == InicioV2Rules.Acceso.VER_ASISTENCIA && tieneAsistencia) {
                        selectTab(ConsoleRoutes.Attendance)
                        return@InicioScreen
                    }
                    val ruta = when (acceso) {
                        InicioV2Rules.Acceso.VER_INCIDENCIAS -> ConsoleRoutes.incidencias("todas")
                        InicioV2Rules.Acceso.REGISTRAR_VIATICO -> ConsoleRoutes.NuevoViatico
                        InicioV2Rules.Acceso.COTIZAR -> ConsoleRoutes.NuevaCotizacion
                        InicioV2Rules.Acceso.FACTURAR -> ConsoleRoutes.NuevaFactura
                        // El material se pide junto a la herramienta; en Almacén está la compra, que es otra cosa.
                        InicioV2Rules.Acceso.PEDIR_MATERIAL -> ConsoleRoutes.forExtra(CoreExtraModule.HERRAMIENTAS)
                        else -> ConsoleRoutes.forExtra(acceso.modulo)
                    }
                    navController.navigate(ruta) { launchSingleTop = true }
                },
                onAsignarConIa = if (asistenteDisponible) ({ asistenteAbierto = true }) else null,
                onOpenPerfil = { navController.navigate(ConsoleRoutes.MyProfile) { launchSingleTop = true } },
                onRegistrarRegreso = if (CoreExtraModule.VEHICULOS in extras) registrarRegreso else null,
                conVertientes = !escritorio,
                soloSaludo = escritorio,
                sinCabecera = enPanel,
                onAbrirModulo = { navController.navigate(ConsoleRoutes.forExtra(it)) { launchSingleTop = true } },
                onAbrirVertiente = { cuadro ->
                    OperativoRules.areaPedida = OperativoRules.areaDeTarjeta(cuadro.vertiente)
                    val modulo = cuadro.modulo?.extra
                    when {
                        modulo != null -> navController.navigate(ConsoleRoutes.forExtra(modulo)) { launchSingleTop = true }
                        CoreModule.ACTIVIDADES in modules -> selectTab(ConsoleRoutes.Activities)
                    }
                },
            )
    }
    /**
     * Los detalles, en un solo lugar: van en la navegación de la app y también, en tableta acostada, en la del panel derecho de cada
     * módulo ([NxListaConDetalle]). `nav` es la navegación en que se abrieron; los formularios y los avisos a las listas van siempre
     * por la de la app.
     */
    val rutasDeDetalle: NavGraphBuilder.(NavHostController) -> Unit = { nav ->
        nxComposable(ConsoleRoutes.ClientDetail, style = NxNavAnimStyle.Push) { entry ->
            val clientId = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            // El padrón que quedó debajo se entera por su savedStateHandle y se recarga al volver.
            val marcarPadron: () -> Unit = {
                runCatching { navController.getBackStackEntry(ConsoleRoutes.Clients) }
                    .getOrNull()
                    ?.savedStateHandle
                    ?.set(ConsoleRoutes.CLIENTS_CHANGED_KEY, true)
            }
            ClientDetailScreen(
                clientId = clientId,
                onBack = { nav.popBackStack() },
                onChanged = marcarPadron,
                onDeleted = {
                    marcarPadron()
                    if (nav !== navController) {
                        nav.popBackStack()
                    } else if (!nav.popBackStack(ConsoleRoutes.Clients, inclusive = false)) {
                        // Llegó por un enlace, sin padrón debajo: se abre uno nuevo (ya viene fresco).
                        nav.popBackStack()
                        navController.navigate(ConsoleRoutes.Clients) {
                            popUpTo(startRoute)
                            launchSingleTop = true
                        }
                    }
                },
            )
        }
        nxComposable(ConsoleRoutes.ReunionDetalle, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull()
            val recargar by entry.savedStateHandle.getStateFlow(ConsoleRoutes.REUNIONES_CHANGED_KEY, false).collectAsState()
            if (CoreExtraModule.REUNIONES in extras && id != null) {
                ReunionDetalleScreen(
                    reunionId = id,
                    grabarAlAbrir = entry.arguments?.getString("grabar") == "true",
                    onEditar = { navController.navigate(ConsoleRoutes.editarReunion(id)) { launchSingleTop = true } },
                    onAbrirActividad = { actividad -> nav.navigate(ConsoleRoutes.activity(actividad)) { launchSingleTop = true } },
                    recargar = recargar,
                    onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.REUNIONES_CHANGED_KEY] = false },
                    // Cerrar, cancelar, convocar gente o terminar una grabación cambian la lista: se vuelve a leer al regresar.
                    onCambio = {
                        runCatching { navController.getBackStackEntry(ConsoleRoutes.Reuniones) }
                            .getOrNull()?.savedStateHandle?.set(ConsoleRoutes.REUNIONES_CHANGED_KEY, true)
                    },
                )
            }
        }
        nxComposable(ConsoleRoutes.ProyectoDetalle, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull()
            if (CoreExtraModule.PROYECTOS in extras && id != null) {
                ProyectoDetalleScreen(
                    proyectoId = id,
                    onSalir = {
                        nav.previousBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.PROYECTOS_CHANGED_KEY, true)
                        // En tableta la lista está al lado, en la navegación de afuera.
                        navController.currentBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.PROYECTOS_CHANGED_KEY, true)
                        nav.popBackStack()
                    },
                    onOpenActivity = { id, tab -> nav.navigate(ConsoleRoutes.activity(id, tab)) { launchSingleTop = true } },
                    onNuevaActividad = { navController.navigate(ConsoleRoutes.selfAssignEnProyecto(id)) { launchSingleTop = true } },
                    onAbrirCotizacion = { cot -> nav.navigate(ConsoleRoutes.cotizacionDetalle(cot)) { launchSingleTop = true } },
                    onOpenHistorial = { referencia ->
                        nav.navigate(ConsoleRoutes.proyectoHistorial(id, referencia)) { launchSingleTop = true }
                    },
                )
            }
        }
        nxComposable(ConsoleRoutes.ProyectoHistorial, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull()
            // Mismo módulo que el detalle del proyecto: sin «Proyectos» en el rol, ni se abre.
            if (CoreExtraModule.PROYECTOS in extras && id != null) {
                HistorialScreen(
                    tipo = HISTORIAL_TIPO_PROYECTO,
                    registroId = id,
                    referencia = entry.arguments?.getString("ref")?.takeIf { it.isNotBlank() },
                    sujeto = "este proyecto",
                )
            }
        }
        nxComposable(ConsoleRoutes.FacturaDetalle, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            val recargar by entry.savedStateHandle.getStateFlow(ConsoleRoutes.FACTURAS_CHANGED_KEY, false).collectAsState()
            if (CoreExtraModule.FACTURAS in extras) {
                FacturaDetalleScreen(
                    facturaId = id,
                    onEditar = { navController.navigate(ConsoleRoutes.editarFactura(it)) { launchSingleTop = true } },
                    onAbrirOtra = { nav.navigate(ConsoleRoutes.facturaDetalle(it)) },
                    onCambio = facturasCambiaron,
                    onEliminada = { nav.popBackStack() },
                    recargar = recargar,
                    onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.FACTURAS_CHANGED_KEY] = false },
                )
            }
        }
        nxComposable(ConsoleRoutes.CotizacionDetalle, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            val recargar by entry.savedStateHandle
                .getStateFlow(ConsoleRoutes.COTIZACIONES_CHANGED_KEY, false)
                .collectAsState()
            if (CoreExtraModule.COTIZACIONES in extras) {
                CotizacionDetalleScreen(
                    cotizacionId = id,
                    onEditar = { navController.navigate(ConsoleRoutes.editarCotizacion(it)) { launchSingleTop = true } },
                    recargar = recargar,
                    onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.COTIZACIONES_CHANGED_KEY] = false },
                    onCambioDeSeccion = cotizacionesCambiaron,
                    onAbrirProyecto = if (CoreExtraModule.PROYECTOS in extras) ({ pid -> nav.navigate(ConsoleRoutes.proyectoDetalle(pid)) { launchSingleTop = true } }) else null,
                )
            }
        }
        nxComposable(ConsoleRoutes.ViaticoDetalle, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            val recargar by entry.savedStateHandle
                .getStateFlow(ConsoleRoutes.VIATICOS_CHANGED_KEY, false)
                .collectAsState()
            ViaticoDetalleScreen(
                viaticoId = id,
                onRepartir = { viaticoId ->
                    nav.navigate(ConsoleRoutes.repartoViatico(viaticoId)) {
                        launchSingleTop = true
                    }
                },
                onCambio = { marcarViaticosCambiaron(navController) },
                recargar = recargar,
                onRecargaConsumida = {
                    entry.savedStateHandle[ConsoleRoutes.VIATICOS_CHANGED_KEY] = false
                },
                // Retiré mi solicitud: la lista ya se marcó como cambiada (`onCambio`) y este detalle ya no existe.
                onCancelado = { nav.popBackStack() },
            )
        }
        nxComposable(ConsoleRoutes.RepartoViatico, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            RepartoViaticoScreen(
                viaticoId = id,
                onListo = {
                    marcarViaticosCambiaron(navController)
                    // El detalle que quedó debajo tiene el reparto viejo en
                    // pantalla: se le avisa antes de volver a él.
                    nav.previousBackStackEntry
                        ?.savedStateHandle
                        ?.set(ConsoleRoutes.VIATICOS_CHANGED_KEY, true)
                    nav.popBackStack()
                },
            )
        }
        nxComposable(ConsoleRoutes.ActivityDetail, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            val tab = entry.arguments?.getString("tab").orEmpty().ifBlank { null }
            ConsoleActivityDetailByIdScreen(
                activityId = id,
                onBack = { nav.popBackStack() },
                initialTabKey = tab,
                onOpenHistorial = { referencia ->
                    nav.navigate(ConsoleRoutes.activityHistorial(id, referencia)) { launchSingleTop = true }
                },
                onRegistrarRegreso = if (CoreExtraModule.VEHICULOS in extras) registrarRegreso else null,
            )
        }
        nxComposable(ConsoleRoutes.ActivityHistorial, style = NxNavAnimStyle.Push) { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
            HistorialScreen(
                tipo = HISTORIAL_TIPO_ACTIVIDAD,
                registroId = id,
                referencia = entry.arguments?.getString("ref")?.takeIf { it.isNotBlank() },
                sujeto = "esta actividad",
            )
        }
        nxComposable(ConsoleRoutes.BoardPerson, style = NxNavAnimStyle.Push) { entry ->
            val personId = entry.arguments?.getString("userId")?.toLongOrNull() ?: return@nxComposable
            BoardPersonScreen(
                userId = personId,
                onOpenActivity = { id, tab -> nav.navigate(ConsoleRoutes.activity(id, tab)) { launchSingleTop = true } },
                onAssign = {
                    navController.navigate(ConsoleRoutes.assignTo(personId)) { launchSingleTop = true }
                },
            )
        }
    }
    // Identidad del módulo (capataz 13-12): en la pantalla raíz de cada módulo, su ícono en su color.
    val iconoDeModulo = when {
        claveDeModulo == null -> null
        claveDeModulo == ModulosRules.CLAVE_CLIENTES -> mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Clientes
        else -> CoreExtraModule.entries.firstOrNull { it.key == claveDeModulo }
            ?.let { mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.de(it) }
    }
    val irA: (String) -> Unit = { ruta -> navController.navigate(ruta) { launchSingleTop = true } }
    /** La barra del panel izquierdo: la misma del módulo, con su flecha, su dibujo y sus acciones. */
    val barraDeLista: @Composable (NxCabeceraDestino) -> Unit = { destino ->
        NxTopBar(
            title = destino.titulo ?: currentTitle,
            onBack = { if (!navController.popBackStack()) selectTab(ConsoleRoutes.Inicio) },
            moduloIcono = iconoDeModulo,
            moduloColor = if (iconoDeModulo != null) tintaDeModulo?.relleno else null,
            moduloClave = dibujoDeModulo,
            actions = { destino.contenido?.invoke(this) },
        )
    }
    val atras = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
    val abrirHorasExtra: (() -> Unit)? = if (CoreExtraModule.KPIS_EQUIPO in extras) ({ irA(ConsoleRoutes.KpisEquipo) }) else null
    val abrirUsuarios: (() -> Unit)? = if (CoreExtraModule.USUARIOS in extras) ({ irA(ConsoleRoutes.Usuarios) }) else null
    // Lo que se nombra en una pantalla abre su ficha, si la cuenta abre ese módulo.
    val fichasDe: (NavHostController) -> AbrirFicha = remember(extras, modules, userAlDia) {
        { nav ->
            fun ir(puede: Boolean, ruta: (Long) -> String): ((Long) -> Unit)? =
                if (puede) ({ id -> nav.navigate(ruta(id)) { launchSingleTop = true } }) else null
            // Los permisos de `GET ventas/clientes/:id`.
            val veClientes = userAlDia?.let { u -> u.isSuperAdmin || u.permissions.any { it in setOf("sales.view", "panel.ventas", "activities.view", "activities.manage") } } == true
            AbrirFicha(
                proyecto = ir(CoreExtraModule.PROYECTOS in extras) { ConsoleRoutes.proyectoDetalle(it) },
                cotizacion = ir(CoreExtraModule.COTIZACIONES in extras) { ConsoleRoutes.cotizacionDetalle(it) },
                factura = ir(CoreExtraModule.FACTURAS in extras) { ConsoleRoutes.facturaDetalle(it) },
                viatico = ir(CoreExtraModule.VIATICOS in extras) { ConsoleRoutes.viaticoDetalle(it) },
                clienteComercial = ir(veClientes) { ConsoleRoutes.clientDetail(it) },
                // El servidor solo les abre las suyas: en lo de otros el toque acababa en «Esta actividad no es tuya».
                actividad = ir(CoreModule.ACTIVIDADES in modules && !PorRol.soloAbreSusActividades(userAlDia)) { ConsoleRoutes.activity(it) },
            )
        }
    }
    val fichasDeLaApp = remember(fichasDe, navController) { fichasDe(navController) }
    CompositionLocalProvider(
        LocalNxCabeceraAcciones provides cabeceraDestino,
        LocalAbrirChat provides abrirChat,
        LocalAbrirUsuarios provides abrirUsuarios,
        mx.nexara.mobile.nativeapp.ui.console.util.LocalActividadEnCurso provides (inicioState.actual?.enCurso == true),
        LocalAbrirHorasExtra provides abrirHorasExtra,
        LocalFichasDe provides fichasDe,
        LocalAbrirFicha provides fichasDeLaApp,
    ) {
    mx.nexara.mobile.nativeapp.ui.persona.ConFichaDePersona(onActividades = { irA(ConsoleRoutes.boardPerson(it)) }, onExpediente = abrirUsuarios) {
    mx.nexara.mobile.nativeapp.ui.enterprise.NxModuloProvider(tintaDeModulo, dibujo = dibujoDeModulo) {
    mx.nexara.mobile.nativeapp.ui.enterprise.NxConFondoDeLaApp {
    Scaffold(
        // La luz de fondo es una sola, detrás de la cabecera y de la pantalla (maqueta v4).
        containerColor = androidx.compose.ui.graphics.Color.Transparent,
        contentColor = androidx.compose.material3.MaterialTheme.colorScheme.onSurface,
        modifier = Modifier.nxLuzDeFondo().nestedScroll(cabeceraEstado.conexion),
        topBar = {
          // Si el contenido va centrado con tope, su título también (ver el `modifier` del NavHost).
          androidx.compose.runtime.CompositionLocalProvider(
              mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxCabeceraConTope provides (escritorio && !enInicio && !enPaneles),
          ) {
          Column {
            if (escritorio) {
                NxBarraSuperiorEscritorio(
                    onInicio = { selectTab(ConsoleRoutes.Inicio) },
                    onBack = null,
                    onBuscar = if (currentRoute == ConsoleRoutes.More) null else ({ selectTab(ConsoleRoutes.More) }),
                    onAsignar = if (asistenteDisponible) ({ asistenteAbierto = true }) else null,
                    unreadCount = unreadCount,
                    onCampana = { navController.navigate(ConsoleRoutes.Notifications) { launchSingleTop = true } },
                    nombre = userAlDia?.nombre,
                    fotoUrl = userAlDia?.avatarUrl,
                    semilla = userAlDia?.id?.toString(),
                    onAvatar = { navController.navigate(ConsoleRoutes.MyProfile) { launchSingleTop = true } },
                    onChat = if (tabs.any { it.route == ConsoleRoutes.Chat }) {
                        {
                            abrirAsistenteEnChat = InicioEscritorioRules.abreNexi(asistentePrivado, chatUnread)
                            selectTab(ConsoleRoutes.Chat)
                        }
                    } else {
                        null
                    },
                    chatSinLeer = chatUnread,
                    conAsistente = asistentePrivado,
                )
            }
            if (conCabeceraGrande) {
                // Actividades, Chat y Asistencia (maqueta v4) llevan solo título y su acción: la campana y la foto viven en Inicio, igual que en iPhone.
                val sinPerfil = enRaizDeModulo || currentRoute in listOf(ConsoleRoutes.Activities, ConsoleRoutes.Chat, ConsoleRoutes.Attendance)
                NxLargeTopBar(
                    titulo = cabeceraDestino.titulo ?: currentTitle,
                    estado = cabeceraEstado,
                    avatar = if (sinPerfil) null else ({ NxAvatar(userAlDia?.nombre, fotoUrl = userAlDia?.avatarUrl, lado = 40.dp, semilla = userAlDia?.id?.toString()) }),
                    onAvatar = if (sinPerfil) null else ({ navController.navigate(ConsoleRoutes.MyProfile) { launchSingleTop = true } }),
                    acciones = cabeceraDestino.contenido,
                    unreadCount = unreadCount,
                    onCampana = if (sinPerfil) null else ({ navController.navigate(ConsoleRoutes.Notifications) { launchSingleTop = true } }),
                    // La flecha hace lo mismo que el gesto de atrás: si la pantalla tiene algo abierto (un documento, una persona), eso
                    // se cierra primero y con su aviso de «sin guardar»; antes sacaba del módulo y perdía lo escrito.
                    onBack = if (enRaizDeModulo) ({ atras?.onBackPressed() ?: navController.popBackStack() }) else null,
                    moduloIcono = if (enRaizDeModulo) iconoDeModulo else null,
                    moduloColor = if (enRaizDeModulo) tintaDeModulo?.relleno else null,
                    moduloClave = dibujoDeModulo,
                )
            } else if (!enInicio && !enPaneles && !(currentRoute == ConsoleRoutes.Chat && chatEnConversacion)) {
                NxTopBar(
                    title = currentTitle,
                    // En tableta y pantalla grande no hay pestañas abajo: toda pantalla fuera de Inicio regresa, como la web.
                    onBack = when {
                        showBack -> ({ navController.popBackStack() })
                        escritorio -> ({ if (!navController.popBackStack()) selectTab(ConsoleRoutes.Inicio) })
                        else -> null
                    },
                    // En escritorio la raíz del módulo lleva su cuadro; en el detalle, solo la tinta de la barra.
                    moduloIcono = if (ConsoleRoutes.esRaizDeModulo(currentRoute)) iconoDeModulo else null,
                    moduloColor = if (ConsoleRoutes.esRaizDeModulo(currentRoute)) tintaDeModulo?.relleno else null,
                    moduloClave = dibujoDeModulo,
                    // Las acciones que declara la pantalla («Nueva» en Cotizaciones) también van en la barra de las pantallas hijas.
                    actions = { cabeceraDestino.contenido?.invoke(this) },
                    // Bajo la barra de la web ya no lleva el margen de la barra de estado.
                    modifier = if (escritorio) Modifier.consumeWindowInsets(WindowInsets.statusBars) else Modifier,
                )
            }
          }
          }
        },
        bottomBar = {
            if (conBarraInferior && !(currentRoute == ConsoleRoutes.Chat && chatEnConversacion)) {
              Column {
                // Mini-reproductor persistente: la actividad corriendo, a un toque desde cualquier pestaña.
                val enCurso = inicioState.actual?.takeIf { it.enCurso == true }
                val sinReloj = setOf(ConsoleRoutes.Activities, ConsoleRoutes.Attendance, ConsoleRoutes.Chat)
                if (enCurso != null && InicioV2Rules.mostrarMiniReproductor(currentRoute, startRoute, true, false, sinReloj)) {
                    MiniReproductor(
                        a = enCurso,
                        onAbrir = { openActivity(enCurso.id, null) },
                        onPausar = { pausandoActividadId = enCurso.id },
                    )
                }
                if (!horizontal && !escritorio) NxBottomTabBar(tabs = tabsConInsignias, isSelected = { route -> ConsoleRoutes.pestanaDe(currentRoute) == route }, onTabSelected = selectTab)
                // Sin pestañas abajo, esta barra vacía le quitaba a la pantalla el margen de los gestos: tapaban el campo del Chat.
                else androidx.compose.foundation.layout.Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.navigationBars))
              }
            }
        },
    ) { inner ->
        androidx.compose.foundation.layout.Row(Modifier.padding(inner).consumeWindowInsets(inner).then(if (escritorio) Modifier.nxDesvaneceAbajo() else Modifier)) {
        if (horizontal && conBarraInferior && !(currentRoute == ConsoleRoutes.Chat && chatEnConversacion)) {
            NxRailTabs(tabs = tabsConInsignias, isSelected = { route -> ConsoleRoutes.pestanaDe(currentRoute) == route }, onTabSelected = selectTab)
        }
        NavHost(
            navController = navController,
            startDestination = startRoute,
            // Lo que ya rellenan las barras no se vuelve a sumar dentro (el dock
            // del detalle y la cabecera de Inicio piden sus propios márgenes). En pantalla ancha, centrado con tope.
            modifier = Modifier.weight(1f).then(if (enPaneles || (enInicio && escritorio)) Modifier else Modifier.nxTopeLegible()),
        ) {
            nxComposable(ConsoleRoutes.Inicio) {
                if (escritorio) {
                    val conPanel = mx.nexara.mobile.nativeapp.ui.enterprise.nxDosPaneles()
                    InicioConTuDia(
                        conPanel = conPanel,
                        diaAncho = InicioEscritorioRules.diaVaAncho(
                            areas = ModulosRules.vertientes(ModulosRules.visibles(extras, false)).size,
                            ejecuta = CoreModule.ACTIVIDADES in modules && CoreExtraModule.APROBACIONES !in extras,
                        ),
                        tuDia = { pantallaResumen(true) },
                    ) {
                    InicioDeEscritorio(
                        conPanel = conPanel,
                        puesto = PorRol.puestoDeAccesos(userAlDia),
                        nombre = userAlDia?.nombre,
                        extras = extras,
                        tieneActividades = CoreModule.ACTIVIDADES in modules,
                        tabs = tabs.map { it.route }.toSet(),
                        onResumen = { navController.navigate(ConsoleRoutes.Resumen) { launchSingleTop = true } },
                        onPestana = selectTab,
                        onEquipo = {
                            attendanceTab = "equipo"
                            selectTab(ConsoleRoutes.Attendance)
                        },
                        onEvidencia = { id -> openActivity(id, "evidencias") },
                        onModulo = { modulo ->
                            val ruta = modulo.extra?.let { ConsoleRoutes.forExtra(it) } ?: ConsoleRoutes.Clients
                            navController.navigate(ruta) { launchSingleTop = true }
                        },
                        decidir = { alDecidir ->
                            // Con tope: en una tableta «Aprobar» quedaba a un metro de su título.
                            Column(Modifier.nxTopeLegible(), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(16.dp)) {
                            mx.nexara.mobile.nativeapp.ui.console.inicio.TeTocaDecidirSuelta(
                                onOpenActivity = openActivity,
                                onOpenCotizacion = if (CoreExtraModule.COTIZACIONES in extras) {
                                    { id -> navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) { launchSingleTop = true } }
                                } else {
                                    null
                                },
                                onOpenAprobaciones = if (CoreExtraModule.APROBACIONES in extras) {
                                    { navController.navigate(ConsoleRoutes.Aprobaciones) { launchSingleTop = true } }
                                } else {
                                    null
                                },
                                onOpenIncidencia = { id -> navController.navigate(ConsoleRoutes.incidencias("todas", id)) { launchSingleTop = true } },
                                onDecidida = alDecidir,
                            )
                            // Lo propio, como en el teléfono: el saludo decía «Todo va en orden» con trabajo sin empezar.
                            mx.nexara.mobile.nativeapp.ui.console.inicio.QueSigueSection(
                                onOpenActivity = { id -> openActivity(id, null) },
                                onOpenActividades = { selectTab(ConsoleRoutes.Activities) },
                                modulos = extras,
                                onAbrirModulo = { m -> navController.navigate(ConsoleRoutes.forExtra(m)) { launchSingleTop = true } },
                                soloLoSuyo = true,
                            )
                            }
                        },
                    )
                    }
                } else {
                    pantallaResumen(false)
                }
            }
            nxComposable(ConsoleRoutes.Resumen, style = NxNavAnimStyle.Push) { pantallaResumen(false) }
            nxComposable(ConsoleRoutes.Activities) { entry ->
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige una actividad", "Aquí ves su detalle sin perder la lista."),
                    dibujo = "tab-actividades",
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    idDe = { e -> e.arguments?.getString("id")?.toLongOrNull() ?: e.arguments?.getString("userId")?.toLongOrNull()?.let { -it } },
                ) { abrir ->
                    // Core (/erp/pizarra): CEO → pizarra; con equipo → pestañas; resto → lo suyo.
                    ActividadesScreen(
                        initialVista = actividadesVista,
                        onOpenActivity = { id, tab -> abrir(ConsoleRoutes.activity(id, tab)) },
                        onOpenPerson = { id -> abrir(ConsoleRoutes.boardPerson(id)) },
                        onSelfAssign = openSelfAssign,
                        onFormatos = { navController.navigate(ConsoleRoutes.Formatos) { launchSingleTop = true } },
                        // «Asignar» de la cabecera también la arma con IA y por voz, solo si la API lo permite a esta cuenta.
                        onAsignarConIa = if (asistenteDisponible) ({ asistenteAbierto = true }) else null,
                        highlightActivityId = nuevaActividadId,
                    )
                    // El resaltado dura mientras sigues en la lista; al salir se olvida.
                    DisposableEffect(Unit) { onDispose { nuevaActividadId = null } }
                }
            }
            nxComposable(ConsoleRoutes.Formatos) {
                FormatosScreen(
                    onBack = { navController.popBackStack() },
                    onOpenActivity = { id -> openActivity(id, null) },
                    onAsignarA = { userId ->
                        val yo = user?.id
                        navController.navigate(if (yo != null && yo == userId) ConsoleRoutes.selfAssign() else ConsoleRoutes.assignTo(userId)) {
                            launchSingleTop = true
                        }
                    },
                    // «Escribe el atajo»: lo que necesita revisión se sigue en «Asignar con IA» con lo mismo escrito.
                    onAbrirEnAsistente = if (asistenteDisponible) ({ texto -> asistenteTexto = texto; asistenteAbierto = true }) else null,
                )
            }
            nxComposable(ConsoleRoutes.NewActivity, style = NxNavAnimStyle.Modal) { entry ->
                val self = entry.arguments?.getString("self") == "true"
                val targetId = entry.arguments?.getString("userId")?.toLongOrNull()?.takeIf { it > 0L }
                val proyectoDeAlta = entry.arguments?.getString("proyectoId")?.toLongOrNull()?.takeIf { it > 0L }
                CoreActivityFormScreen(
                    selfAssign = self,
                    targetUserId = targetId,
                    proyectoId = proyectoDeAlta,
                    onCancel = { navController.popBackStack() },
                    onCreated = { id ->
                        if (self) {
                            // Web: /erp/pizarra?vista=mias&nueva=:id — de vuelta a la lista, resaltada.
                            actividadesVista = "mias"
                            nuevaActividadId = id
                            if (!navController.popBackStack(ConsoleRoutes.Activities, inclusive = false)) {
                                navController.navigate(ConsoleRoutes.Activities) { launchSingleTop = true }
                            }
                        } else {
                            // Web: /erp/pizarra/:userId — de vuelta al día de la persona (se recarga).
                            navController.popBackStack()
                        }
                    },
                    onAssignOther = { otherId -> navController.navigate(ConsoleRoutes.assignTo(otherId)) },
                )
            }
            nxComposable(ConsoleRoutes.Attendance) {
                val tab = attendanceTab
                ConsoleAttendanceScreen(
                    initialTab = tab,
                    onAusencias = { navController.navigate(ConsoleRoutes.Ausencias) { launchSingleTop = true } },
                    onTerminarActividad = { id ->
                        EvidenciaApertura.pedirCamara(id)
                        openActivity(id, ActividadesUx.TAB_EVIDENCIAS)
                    },
                    onVerActividades = if (CoreModule.ACTIVIDADES in modules) ({ selectTab(ConsoleRoutes.Activities) }) else null,
                    onVerDia = openPerson,
                )
                // Se consume una vez: al volver a Asistencias después, abre en su pestaña normal.
                LaunchedEffect(tab) { if (tab != null) attendanceTab = null }
            }
            nxComposable(ConsoleRoutes.Chat) {
                // En tableta acostada, la misma pantalla dos veces con el mismo modelo: las conversaciones y la que está abierta.
                val chat: @Composable (ChatPanel) -> Unit = { panel ->
                    ChatScreen(
                        initialChannelId = chatChannelId,
                        initialMessageId = chatMessageId,
                        initialDmUserId = chatDmUserId,
                        initialBorrador = chatBorrador,
                        onDmAbierto = { chatDmUserId = null; chatBorrador = null },
                        onConversacion = { chatEnConversacion = it && panel == ChatPanel.TODO },
                        onCrearActividad = if (asistenteDisponible) ({ texto -> asistenteTexto = texto; asistenteAbierto = true }) else null,
                        abrirAsistente = abrirAsistenteEnChat,
                        onAsistenteAbierto = { abrirAsistenteEnChat = false },
                        panel = panel,
                    )
                }
                if (enPaneles) {
                    NxListaYPanel(
                        barraDeLista = barraDeLista,
                        lista = { chat(ChatPanel.LISTA) },
                        detalle = { chat(ChatPanel.CONVERSACION) },
                    )
                } else {
                    chat(ChatPanel.TODO)
                }
            }
            // Clientes ya no es pestaña (v2): se abre desde «Más» o por enlace, con flecha de volver.
            nxComposable(ConsoleRoutes.Clients, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle
                    .getStateFlow(ConsoleRoutes.CLIENTS_CHANGED_KEY, false)
                    .collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige un cliente", "Aquí ves su ficha sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.CLIENTS_CHANGED_KEY,
                ) { abrir ->
                    ClientsListScreen(
                        refreshRequested = recargar,
                        onRefreshConsumed = { entry.savedStateHandle[ConsoleRoutes.CLIENTS_CHANGED_KEY] = false },
                        onOpenClient = { clientId ->
                            abrir(ConsoleRoutes.clientDetail(clientId))
                        },
                        onNewClient = { sector ->
                            navController.navigate(ConsoleRoutes.newClient(sector?.slug)) {
                                launchSingleTop = true
                            }
                        },
                    )
                }
            }
            nxComposable(ConsoleRoutes.NewClient, style = NxNavAnimStyle.Modal) { entry ->
                val slug = entry.arguments?.getString("sector").orEmpty()
                NewClientScreen(
                    presetSector = ClientSector.fromApi(slug),
                    onBack = { navController.popBackStack() },
                    onCreated = { clientId ->
                        // Igual que la web: del alta se sale a la ficha recién creada.
                        navController.popBackStack()
                        navController.navigate(ConsoleRoutes.clientDetail(clientId)) {
                            launchSingleTop = true
                        }
                    },
                )
            }
            // Mi perfil se abre desde la tarjeta de arriba de «Más».
            nxComposable(ConsoleRoutes.MyProfile, style = NxNavAnimStyle.Push) {
                MyProfileScreen(
                    onOpenOfflineQueue = {
                        navController.navigate(ConsoleRoutes.OfflineQueue) { launchSingleTop = true }
                    },
                    onLogout = onLogout,
                    onOpenAsistencia = if (tieneAsistencia) ({ selectTab(ConsoleRoutes.Attendance) }) else null,
                    onOpenViaticos = if (CoreExtraModule.VIATICOS in extras) ({ navController.navigate(ConsoleRoutes.Viaticos) { launchSingleTop = true } }) else null,
                    onOpenMiGente = if (userAlDia?.isClient == true || userAlDia?.isBranchUser == true || CoreExtraModule.USUARIOS in extras) null else ({ navController.navigate(ConsoleRoutes.MiGente) { launchSingleTop = true } }),
                    onOpenOrganigrama = if (userAlDia?.isClient == true || userAlDia?.isBranchUser == true || CoreExtraModule.USUARIOS in extras) null else ({ navController.navigate(ConsoleRoutes.Organigrama) { launchSingleTop = true } }),
                    onOpenAusencias = { navController.navigate(ConsoleRoutes.Ausencias) { launchSingleTop = true } },
                    onOpenIncidencias = { navController.navigate(ConsoleRoutes.incidencias("mias")) { launchSingleTop = true } },
                    onOpenRecibos = { navController.navigate(ConsoleRoutes.Recibos) { launchSingleTop = true } },
                    onAbrirLoTuyo = { parte ->
                        val modulo = when (parte) {
                            PerfilUnicoRules.VIATICOS -> CoreExtraModule.VIATICOS
                            PerfilUnicoRules.VEHICULO -> CoreExtraModule.VEHICULOS
                            PerfilUnicoRules.HERRAMIENTA, PerfilUnicoRules.KIT -> CoreExtraModule.HERRAMIENTAS
                            else -> null
                        }
                        when {
                            parte == PerfilUnicoRules.ACTIVIDADES && CoreModule.ACTIVIDADES in modules -> selectTab(ConsoleRoutes.Activities)
                            modulo != null && modulo in extras -> navController.navigate(ConsoleRoutes.forExtra(modulo)) { launchSingleTop = true }
                        }
                    },
                    onOpenAprobaciones = if (CoreExtraModule.APROBACIONES in extras) ({ navController.navigate(ConsoleRoutes.Aprobaciones) { launchSingleTop = true } }) else null,
                )
            }
            // «Módulos» (antes «Más») es la quinta pestaña: la lanzadera con búsqueda, favoritos y los módulos
            // del rol por familia. La ruta conserva su texto (`console/more`) para no romper pilas guardadas.
            nxComposable(ConsoleRoutes.More) {
                ModulosScreen(
                    extras = extras,
                    // Punto 2.1 (Adam, 13-12-2026: «El módulo de clientes pues lo vamos a quitar»): fuera del menú, como
                    // en la web. Cada cliente vive en Proyectos, Servicios u Operativo; su ficha sigue abriendo por enlace.
                    tieneClientes = false,
                    puesto = PorRol.puestoDeAccesos(userAlDia),
                    onAbrir = { modulo ->
                        val ruta = modulo.extra?.let { ConsoleRoutes.forExtra(it) } ?: ConsoleRoutes.Clients
                        navController.navigate(ruta) { launchSingleTop = true }
                    },
                    onAbrirCotizacion = { id -> navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) { launchSingleTop = true } },
                    onAbrirPersona = openPerson,
                    onAbrirCliente = { id -> navController.navigate(ConsoleRoutes.clientDetail(id)) { launchSingleTop = true } },
                    tieneActividades = CoreModule.ACTIVIDADES in modules,
                    onAbrirActividades = { selectTab(ConsoleRoutes.Activities) },
                )
            }
            nxComposable(ConsoleRoutes.Vehiculos, style = NxNavAnimStyle.Push) { entry ->
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige un vehículo", "Aquí ves quién lo trae y lo que sigue sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                ) {
                    VehiculosScreen(
                        onOpenHistorial = { id, referencia ->
                            navController.navigate(ConsoleRoutes.vehiculoHistorial(id, referencia)) { launchSingleTop = true }
                        },
                        onOpenRevision = {
                            navController.navigate(ConsoleRoutes.VehiculosRevision) { launchSingleTop = true }
                        },
                        abrirRegreso = vehiculoRegreso,
                        onRegresoAbierto = { vehiculoRegreso = false },
                    )
                }
            }
            // Revisión: la bandeja de la gestora de vehículos y de dirección. La pantalla comprueba `vehicles.review`;
            // el servidor manda (su 403 se enseña tal cual).
            nxComposable(ConsoleRoutes.VehiculosRevision, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.VEHICULOS in extras) RevisionVehiculosScreen()
            }
            nxComposable(ConsoleRoutes.VehiculoHistorial, style = NxNavAnimStyle.Push) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
                HistorialScreen(
                    tipo = HISTORIAL_TIPO_VEHICULO,
                    registroId = id,
                    referencia = entry.arguments?.getString("ref")?.takeIf { it.isNotBlank() },
                    sujeto = "este vehículo",
                )
            }
            // Los tres de solo consulta. Cada uno comprueba su permiso igual que
            // el resto de «Más»: sin el módulo en el rol, de vuelta a la casa.
            nxComposable(ConsoleRoutes.KpisEquipo, style = NxNavAnimStyle.Push) { entry ->
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige a una persona", "Aquí ves sus actividades medidas sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                ) {
                    if (CoreExtraModule.KPIS_EQUIPO in extras) {
                        mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoScreen(onOpenActivity = { id -> openActivity(id, null) })
                    }
                }
            }
            nxComposable(ConsoleRoutes.Proyectos, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle
                    .getStateFlow(ConsoleRoutes.PROYECTOS_CHANGED_KEY, false)
                    .collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige un proyecto", "Aquí ves su ficha sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.PROYECTOS_CHANGED_KEY,
                ) { abrir ->
                    if (CoreExtraModule.PROYECTOS in extras) {
                        ProyectosScreen(
                            recargar = recargar,
                            onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.PROYECTOS_CHANGED_KEY] = false },
                            onOpenProyecto = { id ->
                                abrir(ConsoleRoutes.proyectoDetalle(id))
                            },
                            onCotizaciones = if (CoreExtraModule.COTIZACIONES in extras) ({ navController.navigate(ConsoleRoutes.CotizacionesDeProyectos) { launchSingleTop = true } }) else null,
                            onArchivo = { navController.navigate(ConsoleRoutes.ArchivoProyectos) { launchSingleTop = true } },
                        )
                    }
                }
            }
            nxComposable(ConsoleRoutes.ArchivoProyectos, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.PROYECTOS in extras) {
                    mx.nexara.mobile.nativeapp.ui.console.archivo.ArchivoScreen(
                        tipo = mx.nexara.mobile.nativeapp.ui.console.archivo.ArchivoRules.Tipo.PROYECTOS,
                        onAbrir = { id -> navController.navigate("console/proyectos/$id") { launchSingleTop = true } },
                    )
                }
            }
            nxComposable(ConsoleRoutes.Reuniones, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle
                    .getStateFlow(ConsoleRoutes.REUNIONES_CHANGED_KEY, false)
                    .collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige una reunión", "Aquí ves sus acuerdos sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.REUNIONES_CHANGED_KEY,
                ) { abrir ->
                    if (CoreExtraModule.REUNIONES in extras) {
                        ReunionesScreen(
                            onOpenReunion = { id -> abrir(ConsoleRoutes.reunionDetalle(id)) },
                            // «Nueva reunión» y «Grabar» solo salen a quien puede convocar.
                            onNueva = { navController.navigate(ConsoleRoutes.NuevaReunion) { launchSingleTop = true } },
                            onGrabar = { id ->
                                entry.savedStateHandle[ConsoleRoutes.REUNIONES_CHANGED_KEY] = true
                                abrir(ConsoleRoutes.reunionDetalle(id, grabar = true))
                            },
                            onAbrirActividad = { actividad -> abrir(ConsoleRoutes.activity(actividad)) },
                            recargar = recargar,
                            onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.REUNIONES_CHANGED_KEY] = false },
                        )
                    }
                }
            }
            nxHoja(ConsoleRoutes.NuevaReunion) {
                if (CoreExtraModule.REUNIONES in extras) {
                    NuevaReunionScreen(
                        onCreada = { id ->
                            // La lista se relee y la reunión recién creada se abre en su ficha (sin dejar el formulario en la pila).
                            runCatching { navController.getBackStackEntry(ConsoleRoutes.Reuniones) }
                                .getOrNull()?.savedStateHandle?.set(ConsoleRoutes.REUNIONES_CHANGED_KEY, true)
                            navController.navigate(ConsoleRoutes.reunionDetalle(id)) {
                                popUpTo(ConsoleRoutes.NuevaReunion) { inclusive = true }
                                launchSingleTop = true
                            }
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            nxHoja(ConsoleRoutes.EditarReunion) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull()
                if (CoreExtraModule.REUNIONES in extras && id != null) {
                    NuevaReunionScreen(
                        editarId = id,
                        onCreada = {
                            // Cambió: se releen la ficha de donde se vino y la lista.
                            navController.previousBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.REUNIONES_CHANGED_KEY, true)
                            runCatching { navController.getBackStackEntry(ConsoleRoutes.Reuniones) }
                                .getOrNull()?.savedStateHandle?.set(ConsoleRoutes.REUNIONES_CHANGED_KEY, true)
                            navController.popBackStack()
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            nxComposable(ConsoleRoutes.Usuarios, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.USUARIOS in extras) {
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige una cuenta", "Aquí ves su acceso y sus datos sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                        // Lo que abre navegando es de otro módulo: su id no es el de un renglón de aquí.
                        idDe = { null },
                    ) { UsuariosScreen() }
                }
            }
            nxComposable(ConsoleRoutes.Servicios, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.SERVICIOS in extras) mx.nexara.mobile.nativeapp.ui.console.servicios.ServiciosScreen(
                    onCotizaciones = if (CoreExtraModule.COTIZACIONES in extras) ({ navController.navigate(ConsoleRoutes.CotizacionesDeServicios) { launchSingleTop = true } }) else null,
                )
            }
            nxComposable(ConsoleRoutes.Operativo, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.OPERATIVO in extras) {
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige un cliente o una tarea", "Aquí ves su detalle sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                    ) { abrir ->
                    mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoScreen(
                        onAbrirProyecto = { id -> navController.navigate(ConsoleRoutes.proyectoDetalle(id)) { launchSingleTop = true } },
                        onAbrirActividad = { id -> abrir(ConsoleRoutes.activity(id, null)) },
                        onAbrirCotizacion = if (CoreExtraModule.COTIZACIONES in extras) {
                            { id -> navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) { launchSingleTop = true } }
                        } else {
                            null
                        },
                        onCotizaciones = if (CoreExtraModule.COTIZACIONES in extras) ({ navController.navigate(ConsoleRoutes.CotizacionesDeComercial) { launchSingleTop = true } }) else null,
                        onAbrirDocumentos = if (CoreExtraModule.DOCUMENTOS in extras) {
                            { navController.navigate(ConsoleRoutes.Documentos) { launchSingleTop = true } }
                        } else {
                            null
                        },
                    )
                    }
                }
            }
            nxComposable(ConsoleRoutes.Ventas, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.VENTAS in extras) {
                    mx.nexara.mobile.nativeapp.ui.console.ventas.VentasScreen(
                        onCotizaciones = if (CoreExtraModule.COTIZACIONES in extras) ({ navController.navigate(ConsoleRoutes.CotizacionesDeComercial) { launchSingleTop = true } }) else null,
                        onAbrirProyecto = { id -> navController.navigate(ConsoleRoutes.proyectoDetalle(id)) { launchSingleTop = true } },
                    )
                }
            }
            nxComposable(ConsoleRoutes.Documentos, style = NxNavAnimStyle.Push) { entry ->
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige un documento", "Aquí lo lees sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                ) {
                    if (CoreExtraModule.DOCUMENTOS in extras) mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosScreen()
                }
            }
            nxComposable(ConsoleRoutes.Supervision, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.SUPERVISION in extras) {
                    mx.nexara.mobile.nativeapp.ui.console.supervision.SupervisionScreen(onAbrirActividad = { openActivity(it, null) })
                }
            }
            nxComposable(ConsoleRoutes.Almacen, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.ALMACEN in extras) {
                    val verMaterial = {
                        navController.navigate(ConsoleRoutes.Material) { launchSingleTop = true }
                    }
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige un producto o un movimiento", "Aquí ves su detalle sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                        idDe = { null },
                    ) {
                        AlmacenScreen(onMaterial = verMaterial.takeIf { CoreExtraModule.HERRAMIENTAS in extras })
                    }
                }
            }
            // Herramientas: según quién mira. Comprueba el módulo igual que el resto de
            // «Más»; el permiso de verdad lo decide el API, y su 403 se enseña tal cual
            // —la pantalla aguanta que falle solo una de las listas.
            nxComposable(ConsoleRoutes.Herramientas, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.HERRAMIENTAS in extras) HerramientasScreen()
            }
            nxComposable(ConsoleRoutes.Material, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.HERRAMIENTAS in extras) HerramientasScreen(soloMaterial = true)
            }
            // Gastos: registrar con la foto del ticket donde se pagó, y
            // autorizar o marcar pagado desde donde estés. Comprueba el módulo
            // igual que el resto de «Más»; los permisos de verdad
            // (`contabilidad.view` para ver y registrar, `contabilidad.manage`
            // para decidir) los aplica el API, y su 403 se enseña tal cual.
            nxComposable(ConsoleRoutes.Gastos, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.GASTOS in extras) {
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige un gasto", "Aquí ves su comprobante sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                        // Lo que abre navegando es de otro módulo: su id no es el de un renglón de aquí.
                        idDe = { null },
                    ) { GastosScreen() }
                }
            }
            nxComposable(ConsoleRoutes.Facturas, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle.getStateFlow(ConsoleRoutes.FACTURAS_CHANGED_KEY, false).collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige una factura", "Aquí ves su detalle sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.FACTURAS_CHANGED_KEY,
                ) { abrir ->
                    if (CoreExtraModule.FACTURAS in extras) {
                        FacturasScreen(
                            onAbrir = { id -> abrir(ConsoleRoutes.facturaDetalle(id)) },
                            onNueva = { navController.navigate(ConsoleRoutes.NuevaFactura) { launchSingleTop = true } },
                            recargar = recargar,
                            onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.FACTURAS_CHANGED_KEY] = false },
                        )
                    }
                }
            }
            nxHoja(ConsoleRoutes.NuevaFactura) {
                if (CoreExtraModule.FACTURAS in extras) {
                    NuevaFacturaScreen(
                        onGuardada = { id ->
                            // La factura recién guardada se abre en su ficha, sin dejar el formulario en la pila.
                            facturasCambiaron()
                            navController.navigate(ConsoleRoutes.facturaDetalle(id)) {
                                popUpTo(ConsoleRoutes.NuevaFactura) { inclusive = true }
                                launchSingleTop = true
                            }
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            nxHoja(ConsoleRoutes.EditarFactura) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxHoja
                if (CoreExtraModule.FACTURAS in extras) {
                    NuevaFacturaScreen(
                        editarId = id,
                        onGuardada = {
                            navController.previousBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.FACTURAS_CHANGED_KEY, true)
                            facturasCambiaron()
                            navController.popBackStack()
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            // Cotizaciones: la lista y el detalle comprueban el
            // módulo igual que el resto de «Más»; el permiso de verdad
            // (`cotizaciones.access`) lo decide el API, y su 403 se enseña tal
            // cual.
            // El módulo trae todas, divididas por sección; las otras tres rutas son las salas, cada una solo con las suyas.
            listOf(
                ConsoleRoutes.Cotizaciones to null,
                ConsoleRoutes.CotizacionesDeProyectos to CotizacionesRules.Area.PROYECTO,
                ConsoleRoutes.CotizacionesDeServicios to CotizacionesRules.Area.SERVICIO,
                ConsoleRoutes.CotizacionesDeComercial to CotizacionesRules.Area.OPERATIVO,
            ).forEach { (ruta, sala) -> nxComposable(ruta, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle
                    .getStateFlow(ConsoleRoutes.COTIZACIONES_CHANGED_KEY, false)
                    .collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige una cotización", "Aquí ves sus partidas sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.COTIZACIONES_CHANGED_KEY,
                ) { abrir ->
                    if (CoreExtraModule.COTIZACIONES in extras) {
                        CotizacionesScreen(
                            sala = sala,
                            onAbrirCotizacion = { id ->
                                abrir(ConsoleRoutes.cotizacionDetalle(id))
                            },
                            // «Nueva» en la barra: un flujo corto (cliente, partidas, guardar) que deja un borrador con folio.
                            onNueva = {
                                navController.navigate(ConsoleRoutes.NuevaCotizacion) { launchSingleTop = true }
                                // Desde una sala nace en su sección.
                                if (sala != null) navController.currentBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.AREA_DE_COTIZACION_KEY, sala.name)
                            },
                            onArchivo = { navController.navigate(ConsoleRoutes.ArchivoCotizaciones) { launchSingleTop = true } },
                            recargar = recargar,
                            onRecargaConsumida = { entry.savedStateHandle[ConsoleRoutes.COTIZACIONES_CHANGED_KEY] = false },
                        )
                    }
                }
            } }
            nxComposable(ConsoleRoutes.ArchivoCotizaciones, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.COTIZACIONES in extras) {
                    mx.nexara.mobile.nativeapp.ui.console.archivo.ArchivoScreen(
                        tipo = mx.nexara.mobile.nativeapp.ui.console.archivo.ArchivoRules.Tipo.COTIZACIONES,
                        onAbrir = { id -> navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) { launchSingleTop = true } },
                    )
                }
            }
            nxHoja(ConsoleRoutes.NuevaCotizacion) { entry ->
                if (CoreExtraModule.COTIZACIONES in extras) {
                    NuevaCotizacionScreen(
                        area = entry.savedStateHandle.get<String>(ConsoleRoutes.AREA_DE_COTIZACION_KEY)?.let(CotizacionesRules.Area::de),
                        onCreada = { id ->
                            // La lista se relee y la cotización recién guardada se abre en su ficha (sin dejar el formulario en la pila).
                            cotizacionesCambiaron()
                            navController.navigate(ConsoleRoutes.cotizacionDetalle(id)) {
                                popUpTo(ConsoleRoutes.NuevaCotizacion) { inclusive = true }
                                launchSingleTop = true
                            }
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            nxHoja(ConsoleRoutes.EditarCotizacion) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxHoja
                if (CoreExtraModule.COTIZACIONES in extras) {
                    NuevaCotizacionScreen(
                        editarId = id,
                        onCreada = {
                            // La ficha y la lista se releen: cambiaron el total, el cliente o el estado.
                            navController.previousBackStackEntry?.savedStateHandle?.set(ConsoleRoutes.COTIZACIONES_CHANGED_KEY, true)
                            cotizacionesCambiaron()
                            navController.popBackStack()
                        },
                        onSalir = { navController.popBackStack() },
                    )
                }
            }
            // Pagos a empleados: comprueba el módulo igual que el resto de «Más»
            // (solo dirección lo tiene); el permiso de verdad y hasta dónde llega
            // el alcance los decide el API, y su 403 se enseña tal cual.
            nxComposable(ConsoleRoutes.PagosEmpleados, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.PAGOS_EMPLEADOS in extras) {
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige a una persona", "Aquí ves su cuenta sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                        // Lo que abre navegando es de otro módulo: su id no es el de un renglón de aquí.
                        idDe = { null },
                    ) {
                        PagosEmpleadosConSemana(
                            veLista = PagosRules.veListaDePagos(userAlDia?.permissions.orEmpty(), userAlDia?.isSuperAdmin == true),
                            puedePagar = mx.nexara.mobile.nativeapp.access.PlatformAccounts.puedePagarNomina(userAlDia?.email, userAlDia?.isSuperAdmin == true),
                            onVerRecibo = { id -> navController.navigate(ConsoleRoutes.reciboDetalle(id)) { launchSingleTop = true } },
                        )
                    }
                }
            }
            // Vacaciones y permisos: las cuentas que no son de personal no piden días; a quién se le dan lo decide el API.
            nxComposable(ConsoleRoutes.Ausencias, style = NxNavAnimStyle.Push) {
                mx.nexara.mobile.nativeapp.ui.console.ausencias.AusenciasScreen(
                    pide = !mx.nexara.mobile.nativeapp.access.PlatformAccounts.isNonEmployeeEmail(userAlDia?.email),
                )
            }
            nxComposable(ConsoleRoutes.Incidencias, style = NxNavAnimStyle.Push) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull()?.takeIf { it > 0L }
                if (entry.arguments?.getString("de") == "todas" && CoreExtraModule.USUARIOS in extras) {
                    val direccion = mx.nexara.mobile.nativeapp.ui.console.PorRol.esDireccion(userAlDia)
                    mx.nexara.mobile.nativeapp.ui.console.incidencias.IncidenciasPorDecidirScreen(puedeEscribir = true, puedeAplicar = direccion, abrir = id)
                } else {
                    mx.nexara.mobile.nativeapp.ui.console.incidencias.MisIncidenciasScreen(abrir = id)
                }
            }
            nxComposable(ConsoleRoutes.Organigrama, style = NxNavAnimStyle.Push) { mx.nexara.mobile.nativeapp.ui.console.usuarios.OrganigramaScreen() }
            nxComposable(ConsoleRoutes.MiGente, style = NxNavAnimStyle.Push) { mx.nexara.mobile.nativeapp.ui.console.usuarios.MiGenteScreen() }
            // Mis recibos de nómina: lo propio de cada persona. El API decide qué recibos son suyos (403 si no lo es).
            nxComposable(ConsoleRoutes.Recibos, style = NxNavAnimStyle.Push) {
                MisRecibosScreen(
                    onAbrir = { id -> navController.navigate(ConsoleRoutes.reciboDetalle(id)) { launchSingleTop = true } },
                )
            }
            nxComposable(ConsoleRoutes.ReciboDetalle, style = NxNavAnimStyle.Push) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@nxComposable
                ReciboDetalleScreen(reciboId = id)
            }
            // Aprobaciones: aquí sí se decide. Comprueba el módulo igual que el
            // resto de «Más»; quién puede firmar **qué paso** lo decide el API
            // (`workflow.service.ts` exige ser el aprobador de ese paso, por
            // usuario o por rol), y su 403 se enseña tal cual.
            nxComposable(ConsoleRoutes.Control, style = NxNavAnimStyle.Push) {
                if (CoreExtraModule.CONTROL in extras) ControlScreen()
            }
            nxComposable(ConsoleRoutes.Aprobaciones, style = NxNavAnimStyle.Push) { entry ->
                if (CoreExtraModule.APROBACIONES in extras) {
                    NxListaConDetalle(
                        entrada = entry,
                        irA = irA,
                        nada = NxTextoNada("Elige qué revisar", "Aquí ves el detalle sin perder la lista."),
                        dibujo = dibujoDeModulo,
                        tituloDe = ::tituloDeRuta,
                        barraDeLista = barraDeLista,
                        rutas = rutasDeDetalle,
                        // Lo que abre navegando es de otro módulo: su id no es el de un renglón de aquí.
                        idDe = { null },
                    ) { abrir ->
                    AprobacionesScreen(
                        onOpenActivity = { id, tab -> abrir(ConsoleRoutes.activity(id, tab)) },
                        onOpenViaticos = { navController.navigate(ConsoleRoutes.Viaticos) { launchSingleTop = true } },
                        onOpenGastos = { navController.navigate(ConsoleRoutes.Gastos) { launchSingleTop = true } },
                        // «Revisar» de las cotizaciones por revisar: solo si el rol abre Cotizaciones; si no, no sale el botón.
                        onOpenCotizacion = if (CoreExtraModule.COTIZACIONES in extras) {
                            { id -> abrir(ConsoleRoutes.cotizacionDetalle(id)) }
                        } else {
                            null
                        },
                        onOpenIncidencia = { id -> navController.navigate(ConsoleRoutes.incidencias("todas", id)) { launchSingleTop = true } },
                    )
                    }
                }
            }
            // Viáticos: el técnico pide desde la calle y la dirección resuelve
            // desde donde esté. La lista se recarga sola cuando el alta, una
            // decisión o una comprobación la dejan desfasada.
            nxComposable(ConsoleRoutes.Viaticos, style = NxNavAnimStyle.Push) { entry ->
                val recargar by entry.savedStateHandle
                    .getStateFlow(ConsoleRoutes.VIATICOS_CHANGED_KEY, false)
                    .collectAsState()
                NxListaConDetalle(
                    entrada = entry,
                    irA = irA,
                    nada = NxTextoNada("Elige un viático", "Aquí ves sus tickets sin perder la lista."),
                    dibujo = dibujoDeModulo,
                    tituloDe = ::tituloDeRuta,
                    barraDeLista = barraDeLista,
                    rutas = rutasDeDetalle,
                    claveDeCambio = ConsoleRoutes.VIATICOS_CHANGED_KEY,
                ) { abrir ->
                    ViaticosScreen(
                        onAbrirViatico = { id ->
                            abrir(ConsoleRoutes.viaticoDetalle(id))
                        },
                        onNuevoViatico = {
                            navController.navigate(ConsoleRoutes.NuevoViatico) { launchSingleTop = true }
                        },
                        onAsignarViatico = {
                            navController.navigate(ConsoleRoutes.AsignarViatico) { launchSingleTop = true }
                        },
                        recargar = recargar,
                        recienPedido = entry.savedStateHandle.get<Boolean>(ConsoleRoutes.VIATICO_PEDIDO_KEY) == true,
                        onRecargaConsumida = {
                            entry.savedStateHandle[ConsoleRoutes.VIATICO_PEDIDO_KEY] = false
                            entry.savedStateHandle[ConsoleRoutes.VIATICOS_CHANGED_KEY] = false
                        },
                    )
                }
            }
            nxHoja(ConsoleRoutes.AsignarViatico) {
                AsignarViaticoScreen(
                    onCancelar = { navController.popBackStack() },
                    onCreado = {
                        marcarViaticosCambiaron(navController)
                        navController.popBackStack()
                    },
                )
            }
            nxHoja(ConsoleRoutes.NuevoViatico) {
                NuevoViaticoScreen(
                    onCancelar = { navController.popBackStack() },
                    onCreado = {
                        marcarViaticosCambiaron(navController, pedido = true)
                        navController.popBackStack()
                    },
                )
            }
            rutasDeDetalle(navController)
            nxComposable(ConsoleRoutes.Notifications, style = NxNavAnimStyle.Push) {
                NotificationsScreen(
                    // El destino pasa por el mismo camino que un push: abre detalle y pestaña.
                    onOpenDestination = { dest -> PendingDeepLink.publish(dest) },
                )
            }
            nxComposable(ConsoleRoutes.OfflineQueue, style = NxNavAnimStyle.Push) {
                OfflineQueueScreen()
            }
        }
        }
    }
    }
    }
    }
    }
    pausandoActividadId?.let { id ->
        PausarPropiaDialog(
            activityId = id,
            onDismiss = { pausandoActividadId = null },
            onDone = {
                pausandoActividadId = null
                inicioVm.load(initial = false)
            },
        )
    }
    if (asistenteAbierto) {
        AsignarConIaSheet(
            onDismiss = { asistenteAbierto = false; asistenteTexto = "" },
            onFormularioNormal = { navController.navigate(ConsoleRoutes.Formatos) { launchSingleTop = true } },
            textoInicial = asistenteTexto,
        )
    }
    if (barreraJornada) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { barreraJornada = false },
            title = { Text("Registra tu entrada para empezar") },
            text = {
                Text(mx.nexara.mobile.nativeapp.data.api.MENSAJE_JORNADA_NO_ABIERTA + ". Puedes consultar, pero no operar hasta checar.")
            },
            confirmButton = {
                mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(
                    onClick = {
                        barreraJornada = false
                        if (tieneAsistencia) selectTab(ConsoleRoutes.Attendance)
                    },
                ) { Text("Ir a checar entrada") }
            },
            dismissButton = {
                mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(onClick = { barreraJornada = false }) {
                    Text("Seguir consultando")
                }
            },
        )
    }
}

/** El título de cada pantalla en su barra. */
private fun tituloDeRuta(ruta: String?): String = when (ruta) {
    ConsoleRoutes.Inicio -> "Inicio"
    ConsoleRoutes.Resumen -> "Resumen"
    ConsoleRoutes.Activities -> "Actividades"
    ConsoleRoutes.Attendance -> "Asistencia"
    ConsoleRoutes.Chat -> "Chat"
    ConsoleRoutes.Clients -> "Clientes"
    ConsoleRoutes.ClientDetail -> "Cliente"
    ConsoleRoutes.NewClient -> "Nuevo cliente"
    ConsoleRoutes.MyProfile -> "Mi perfil"
    ConsoleRoutes.More -> "Módulos"
    ConsoleRoutes.Vehiculos -> "Vehículos"
    ConsoleRoutes.VehiculosRevision -> "Revisión de vehículos"
    ConsoleRoutes.KpisEquipo -> "Desempeño"
    ConsoleRoutes.Proyectos -> "Proyectos"
    ConsoleRoutes.ProyectoDetalle -> "Proyecto"
    ConsoleRoutes.Reuniones -> "Reuniones"
    ConsoleRoutes.Usuarios -> "Usuarios"
    ConsoleRoutes.Servicios -> "Servicios"
    ConsoleRoutes.Operativo -> OperativoRules.areaVisible.value.etiqueta
    ConsoleRoutes.Ventas -> "Ventas"
    ConsoleRoutes.Documentos -> "Documentos"
    ConsoleRoutes.Supervision -> "Supervisión"
    ConsoleRoutes.Facturas -> "Facturación"
    ConsoleRoutes.FacturaDetalle -> "Factura"
    ConsoleRoutes.NuevaFactura -> "Nueva factura"
    ConsoleRoutes.EditarFactura -> "Editar borrador"
    ConsoleRoutes.ReunionDetalle -> "Reunión"
    ConsoleRoutes.NuevaReunion -> "Nueva reunión"
    ConsoleRoutes.EditarReunion -> "Editar la reunión"
    ConsoleRoutes.Almacen -> "Almacén"
    ConsoleRoutes.Herramientas -> "Herramientas"
    ConsoleRoutes.Material -> "Material"
    ConsoleRoutes.Cotizaciones, ConsoleRoutes.CotizacionesDeProyectos, ConsoleRoutes.CotizacionesDeServicios, ConsoleRoutes.CotizacionesDeComercial -> "Cotizaciones"
    ConsoleRoutes.CotizacionDetalle -> "Cotización"
    ConsoleRoutes.NuevaCotizacion -> "Nueva cotización"
    ConsoleRoutes.EditarCotizacion -> "Editar cotización"
    ConsoleRoutes.ArchivoCotizaciones -> "Archivo de cotizaciones"
    ConsoleRoutes.ArchivoProyectos -> "Archivo de proyectos"
    ConsoleRoutes.PagosEmpleados -> "Nómina"
    ConsoleRoutes.Ausencias -> "Vacaciones y permisos"
    ConsoleRoutes.Incidencias -> "Incidencias"
    ConsoleRoutes.MiGente -> "Mi gente"
    ConsoleRoutes.Organigrama -> "Organigrama"
    ConsoleRoutes.Recibos -> "Mis recibos de nómina"
    ConsoleRoutes.ReciboDetalle -> "Recibo de nómina"
    ConsoleRoutes.Gastos -> "Gastos"
    ConsoleRoutes.Aprobaciones -> "Aprobaciones"
    ConsoleRoutes.Control -> "Centro de control"
    ConsoleRoutes.Viaticos -> "Viáticos"
    ConsoleRoutes.NuevoViatico -> "Pedir viático"
    ConsoleRoutes.AsignarViatico -> "Asignar viático"
    ConsoleRoutes.ViaticoDetalle -> "Viático"
    ConsoleRoutes.RepartoViatico -> "Repartir viático"
    ConsoleRoutes.Notifications -> "Notificaciones"
    ConsoleRoutes.OfflineQueue -> "Cambios pendientes"
    ConsoleRoutes.ActivityDetail -> "Actividad"
    ConsoleRoutes.ActivityHistorial, ConsoleRoutes.ProyectoHistorial, ConsoleRoutes.VehiculoHistorial -> "Historial"
    ConsoleRoutes.BoardPerson -> "Equipo"
    ConsoleRoutes.NewActivity -> "Nueva actividad"
    ConsoleRoutes.Formatos -> "Asignar actividad"
    else -> "NEXARA"
}

/**
 * Avisa a la lista de Viáticos que quedó desfasada.
 *
 * Igual que el padrón de clientes: quien cambia algo (alta, autorización,
 * comprobación, reparto) marca la pantalla que quedó debajo, y ésta relee al
 * volver. Sin esto el técnico regresa de pedir un viático y no lo ve, o el jefe
 * autoriza y la lista le sigue diciendo «Pendiente».
 *
 * Si la lista no está en la pila —se llegó por un aviso directo al detalle— no
 * hay nada que marcar y no pasa nada.
 */
private fun marcarViaticosCambiaron(navController: NavHostController, pedido: Boolean = false) {
    val lista = runCatching { navController.getBackStackEntry(ConsoleRoutes.Viaticos) }.getOrNull()?.savedStateHandle ?: return
    if (pedido) lista[ConsoleRoutes.VIATICO_PEDIDO_KEY] = true
    lista[ConsoleRoutes.VIATICOS_CHANGED_KEY] = true
}
