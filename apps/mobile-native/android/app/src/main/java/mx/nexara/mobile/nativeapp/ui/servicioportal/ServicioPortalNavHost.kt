package mx.nexara.mobile.nativeapp.ui.servicioportal

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import mx.nexara.mobile.nativeapp.llamadas.LlamadaClienteActivity
import mx.nexara.mobile.nativeapp.navigation.PendingDeepLink
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBrandTopAppBarColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLightStatusBarIcons
import mx.nexara.mobile.nativeapp.ui.enterprise.NxNavAnimStyle
import mx.nexara.mobile.nativeapp.ui.enterprise.nxComposable
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTopeLegible

internal object PortalRutas {
    const val Tickets = "servicio/tickets"
    const val Mensajes = "servicio/mensajes"
    const val Caja = "servicio/caja"
    const val Nuevo = "servicio/tickets/nuevo"
    const val Ticket = "servicio/tickets/{id}"

    fun ticket(id: Long) = "servicio/tickets/$id"

    val pestanas = listOf(Tickets, Mensajes, Caja)
}

private data class Pestana(val ruta: String, val etiqueta: String, val icono: ImageVector)

private val PESTANAS = listOf(
    Pestana(PortalRutas.Tickets, "Tickets", Icons.Outlined.ConfirmationNumber),
    Pestana(PortalRutas.Mensajes, "Mensajes", Icons.AutoMirrored.Outlined.Chat),
    Pestana(PortalRutas.Caja, "Caja fuerte", Icons.Outlined.Lock),
)

/**
 * Portal de servicio en la app (18-12-2026): tres pestañas como la web (`/servicio`), pensadas para el teléfono. La
 * cuenta del cliente ve todas sus sucursales; la sucursal, solo lo suyo. Lo que se administra (sucursales nuevas,
 * contraseñas de la caja, accesos) sigue en la web: es trabajo de escritorio.
 */
@Composable
@OptIn(ExperimentalMaterial3Api::class)
fun ServicioPortalNavHost(onLogout: () -> Unit) {
    val vm: ServicioPortalViewModel = viewModel()
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    val ctx = LocalContext.current
    // Videollamadas de hoy y si se ofrece «Llamar»: se pregunta solo mientras el portal está a la vista.
    LifecycleStartEffect(vm) {
        vm.empezarLlamadas()
        onStopOrDispose { vm.pararLlamadas() }
    }

    // Un enlace de Core no aplica aquí: se consume para que no quede pendiente y se queda en el portal.
    val deepLinkSignal by PendingDeepLink.signal.collectAsState()
    LaunchedEffect(deepLinkSignal) { PendingDeepLink.consume() }

    val nav = rememberNavController()
    val entrada by nav.currentBackStackEntryAsState()
    val ruta = entrada?.destination?.route
    val enPestana = ruta == null || ruta in PortalRutas.pestanas
    val yo = state.yo
    val titulo = when (ruta) {
        PortalRutas.Nuevo -> "Levantar ticket"
        PortalRutas.Ticket -> state.ticket?.folio ?: "Ticket"
        else -> yo?.sucursal?.nombre?.ifBlank { null } ?: yo?.cliente?.nombre?.ifBlank { null } ?: "NEXARA Servicio"
    }
    val subtitulo = if (!enPestana) null else when {
        yo?.sucursal != null -> yo.cliente?.nombre
        yo != null -> "Servicio de ${yo.proveedor ?: "NEXARA"}"
        else -> null
    }

    NxLightStatusBarIcons()
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(titulo, color = Color.White, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        subtitulo?.let {
                            Text(it, color = Color.White.copy(alpha = 0.8f), style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                },
                colors = NxBrandTopAppBarColors(),
                navigationIcon = {
                    if (!enPestana) {
                        IconButton(onClick = { nav.popBackStack() }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
                        }
                    }
                },
                actions = {
                    IconButton(onClick = onLogout, modifier = Modifier.testTag("portal-salir")) {
                        Icon(Icons.AutoMirrored.Filled.ExitToApp, contentDescription = "Salir")
                    }
                },
            )
        },
        bottomBar = {
            if (enPestana) {
                NavigationBar(containerColor = NxColors.Card) {
                    PESTANAS.forEach { p ->
                        NavigationBarItem(
                            selected = ruta == p.ruta || (ruta == null && p.ruta == PortalRutas.Tickets),
                            onClick = {
                                nav.navigate(p.ruta) {
                                    popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(p.icono, contentDescription = null) },
                            label = { Text(p.etiqueta) },
                            modifier = Modifier.testTag("pestana-${p.ruta.substringAfterLast('/')}"),
                        )
                    }
                }
            }
        },
    ) { inner ->
        Column(Modifier.padding(inner).fillMaxSize().nxTopeLegible()) {
            // Arriba de las tres pestañas, como en la web; la ve la cuenta del cliente, no sus sucursales.
            if (enPestana && !state.esSucursal) {
                InvitacionesPortal(state.invitaciones) { i -> ctx.startActivity(LlamadaClienteActivity.entrar(ctx, i.codigo.orEmpty(), i.titulo.orEmpty())) }
            }
            Rutas(nav, state, vm, Modifier.weight(1f).fillMaxWidth())
        }
    }
}

@Composable
private fun Rutas(nav: NavHostController, state: ServicioPortalUiState, vm: ServicioPortalViewModel, modifier: Modifier) {
    NavHost(
        navController = nav,
        startDestination = PortalRutas.Tickets,
        modifier = modifier,
    ) {
        nxComposable(PortalRutas.Tickets) {
            PortalTicketsScreen(
                state = state,
                vm = vm,
                abrir = { id -> nav.navigate(PortalRutas.ticket(id)) { launchSingleTop = true } },
                nuevo = { nav.navigate(PortalRutas.Nuevo) { launchSingleTop = true } },
            )
        }
        nxComposable(PortalRutas.Mensajes) { PortalMensajesScreen(state = state, vm = vm) }
        nxComposable(PortalRutas.Caja) { PortalCajaScreen(state = state, vm = vm) }
        nxComposable(PortalRutas.Nuevo, style = NxNavAnimStyle.Modal) {
            PortalNuevoScreen(
                state = state,
                vm = vm,
                alCrear = { id ->
                    nav.popBackStack()
                    nav.navigate(PortalRutas.ticket(id)) { launchSingleTop = true }
                },
            )
        }
        nxComposable(PortalRutas.Ticket, style = NxNavAnimStyle.Push) { e ->
            val id = e.arguments?.getString("id")?.toLongOrNull()
            if (id != null) PortalTicketScreen(id = id, state = state, vm = vm)
        }
    }
}
