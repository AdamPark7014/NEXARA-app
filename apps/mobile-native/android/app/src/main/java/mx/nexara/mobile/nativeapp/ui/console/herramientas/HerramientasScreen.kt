package mx.nexara.mobile.nativeapp.ui.console.herramientas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.more.MoreSelectorDeVista
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Herramientas (`/erp/almacen/herramientas`) en el teléfono. La misma pantalla, con lo que le toca a
 * cada quien ([HerramientasRules.Perfil]):
 *
 * - **Dirección:** préstamos de toda la empresa e inventario. Solo lectura y sin escáner.
 * - **Iván:** escáner arriba, por aprobar, préstamos (entregar y recibir), inventario con alta, y
 *   lo suyo: mi kit y mis préstamos.
 * - **Personal:** mi kit, mis préstamos y pedir préstamo. Abre en «Mi kit» a propósito: es lo que la
 *   persona trae encima ahora mismo y de lo que responde.
 *
 * Error y vacío nunca salen juntos: mientras la primera carga esté fallando se ve el bloque de error
 * y nada más, porque un «no tienes herramientas» sobre una lista que no se pudo leer es mentira.
 *
 * Las cuentas viven en [HerramientasRules], que se prueba sin Android.
 */
@Composable
fun HerramientasScreen(vm: HerramientasViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    val vista by vm.vista.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val filtroEmpresa by vm.filtroEmpresa.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val snackbar = rememberNxSnackbarHostState()

    /** Préstamo al que se le está pidiendo prórroga; `null` = sin diálogo abierto. */
    var renovando by remember { mutableStateOf<PrestamoHerramientaDto?>(null) }
    var reportando by remember { mutableStateOf<KitAsignacionDto?>(null) }
    var dialogoAlmacen by remember { mutableStateOf<DialogoDeAlmacen?>(null) }
    var pidiendo by remember { mutableStateOf(false) }
    var dandoDeAlta by remember { mutableStateOf(false) }
    var enKits by remember { mutableStateOf<HojaDeKits?>(null) }
    var porBorrar by remember { mutableStateOf<KitPiezaDto?>(null) }

    LaunchedEffect(Unit) {
        vm.arrancar()
        // «Pedir herramienta» desde Inicio. Dirección administra, no pide: el servidor se lo rechaza.
        if (HerramientasRules.pedirAlAbrir) {
            HerramientasRules.pedirAlAbrir = false
            if (vm.perfil != HerramientasRules.Perfil.DIRECCION) pidiendo = true
        }
    }

    LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        snackbar.showSnackbar(msg)
    }

    val perfil = vm.perfil
    val vistas = remember(perfil) { HerramientasRules.vistas(perfil) }
    val hoy = vm.hoy
    // Un solo instante para toda la lista: dos lecturas del reloj podrían dar
    // por caducado un código en una tarjeta y por vigente el mismo en otra.
    val ahora = remember(state.prestamos, state.empresa) { NxReloj.ahora() }

    val kitVisible = remember(state.kit, hoy) {
        HerramientasRules.ordenarKit(HerramientasRules.kitActivo(state.kit), hoy)
    }
    val prestamosVisibles = remember(state.prestamos, filtro, consulta, hoy) {
        HerramientasRules.ordenarPrestamos(
            HerramientasRules.buscarPrestamos(
                HerramientasRules.filtrarPrestamos(state.prestamos, filtro),
                consulta,
            ),
            hoy,
        )
    }
    val porAprobar = remember(state.empresa) { HerramientasRules.porAprobar(state.empresa) }
    // A quien administra lo que espera aprobación le sale arriba, en «Por aprobar»; a dirección, todo junto.
    val baseEmpresa = remember(state.empresa, perfil) {
        if (HerramientasRules.puedeOperar(perfil)) HerramientasRules.sinPorAprobar(state.empresa) else state.empresa
    }
    val empresaVisibles = remember(baseEmpresa, filtroEmpresa, consulta, hoy) {
        HerramientasRules.ordenarPrestamos(
            HerramientasRules.buscarPrestamos(
                HerramientasRules.filtrarEmpresa(baseEmpresa, filtroEmpresa, hoy),
                consulta,
            ),
            hoy,
        )
    }
    // La cuenta técnica entra como quien administra, pero el servidor no la deja decidir: él lo dice.
    val opera = HerramientasRules.puedeOperar(perfil) && state.resumen?.puede?.administrar != false
    val inventarioVisible = remember(state.inventario, consulta) {
        HerramientasRules.buscarInventario(state.inventario, consulta)
    }

    /** Primera carga fallida: no hay nada que enseñar y el vacío no aplica. */
    val soloError = state.error != null && !state.cargado
    val principal = HerramientasRules.botonPrincipal(perfil, vista).takeIf { state.cargado }

    NxScreenScaffold(
        isRefreshing = state.refrescando,
        onRefresh = vm::refrescar,
        // Las vistas del módulo: pestañas (con más de cuatro, el carrusel de pastillas). Lo único fijo
        // además de la barra; el escáner, el aviso y la lista se desplazan.
        cabeceraFija = {
            MoreSelectorDeVista(
                    vistas.map { opcion ->
                        MorePastilla(
                            etiqueta = opcion.etiqueta,
                            seleccionada = opcion == vista,
                            onClick = { vm.cambiarVista(opcion) },
                        )
                    },
                )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            // Abajo cabe el botón principal sin tapar la última tarjeta.
            contentPadding = PaddingValues(
                start = NxMedidas.MargenLateral,
                end = NxMedidas.MargenLateral,
                top = NxMedidas.MargenLateral,
                bottom = RellenoConFab + 8.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            if (HerramientasRules.muestraEscaner(perfil)) {
                item(key = "escaner") { EscanerDeHerramientas(onMovimiento = vm::refrescar) }
            }

            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.cargado) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 104.dp) }
            }

            if (soloError) {
                item(key = "error") { NxErrorBlock(state.error.orEmpty(), onRetry = vm::reintentar) }
            } else if (state.cargado) {
                // Media pantalla caída (normalmente un 403 en la mitad que el rol
                // no tiene): se dice arriba, pero no tapa lo que sí llegó.
                state.avisoParcial?.let { parcial ->
                    item(key = "parcial") {
                        NxAlertBanner(
                            NxAlert(
                                id = "herramientas-parcial",
                                title = parcial,
                                subtitle = "Lo demás de esta pantalla sí se pudo leer.",
                                tone = NxTone.Warning,
                                actionLabel = "Reintentar",
                                onAction = vm::refrescar,
                            ),
                        )
                    }
                }

                when (vista) {
                    HerramientasRules.Vista.KIT -> seccionKit(
                        kit = kitVisible,
                        resumen = HerramientasRules.resumenKit(state.kit, hoy),
                        hoy = hoy,
                        hayPrestamos = state.prestamos.isNotEmpty(),
                        onVerPrestamos = { vm.cambiarVista(HerramientasRules.Vista.PRESTAMOS) },
                        onReportar = { reportando = it },
                    )

                    HerramientasRules.Vista.PRESTAMOS -> seccionPrestamos(
                        prestamos = prestamosVisibles,
                        resumen = HerramientasRules.resumenPrestamos(state.prestamos, hoy),
                        total = state.prestamos.size,
                        filtro = filtro,
                        consulta = consulta,
                        hoy = hoy,
                        ahora = ahora,
                        hayVencidos = state.prestamos.any { HerramientasRules.estaVencido(it, hoy) },
                        onPedir = {
                            vm.limpiarAccionError()
                            pidiendo = true
                        },
                        onFiltro = vm::cambiarFiltro,
                        onBuscar = vm::buscar,
                        onRenovar = { renovando = it },
                        onCorregido = { vm.refrescar() },
                    )

                    HerramientasRules.Vista.EMPRESA -> {
                        val hayPorAprobar = HerramientasRules.puedeOperar(perfil) &&
                            filtroEmpresa == HerramientasRules.FiltroEmpresa.ABIERTOS && consulta.isBlank() &&
                            (porAprobar.isNotEmpty() || state.renovaciones.isNotEmpty())
                        if (hayPorAprobar) {
                            bloquePorAprobar(
                                prestamos = porAprobar,
                                renovaciones = state.renovaciones,
                                resumen = state.resumen,
                                miId = vm.miId,
                                opera = opera,
                                enviando = state.enviando,
                                onRevisar = {
                                    vm.limpiarAccionError()
                                    dialogoAlmacen = it
                                },
                            )
                        }
                        seccionEmpresa(
                        prestamos = empresaVisibles,
                        perfil = perfil,
                        opera = opera,
                        detalles = state.resumen,
                        miId = vm.miId,
                        filtro = filtroEmpresa,
                        total = state.empresa.size,
                        consulta = consulta,
                        hoy = hoy,
                        ahora = ahora,
                        enviando = state.enviando,
                        onFiltro = vm::cambiarFiltroEmpresa,
                        onBuscar = vm::buscar,
                        onEntregar = { dialogoAlmacen = DialogoDeAlmacen.Entregar(it) },
                        onRecibir = { dialogoAlmacen = DialogoDeAlmacen.Recibir(it) },
                        onOtroCodigo = vm::generarOtroCodigo,
                        onOtraFecha = {
                            vm.limpiarAccionError()
                            dialogoAlmacen = DialogoDeAlmacen.OtraFecha(it)
                        },
                        onAvisar = vm::avisarle,
                        onCorregido = { vm.refrescar() },
                        resumen = HerramientasRules.resumenPrestamos(state.empresa, hoy),
                        hayVencidos = state.empresa.any { HerramientasRules.estaVencido(it, hoy) },
                        hayPorAprobar = hayPorAprobar,
                        )
                    }

                    HerramientasRules.Vista.KITS -> seccionKits(
                        kits = state.kitsEmpresa,
                        leidos = state.kitsLeidos,
                        consulta = consulta,
                        hoy = hoy,
                        onBuscar = vm::buscar,
                        onAbrir = {
                            vm.limpiarAccionError()
                            enKits = HojaDeKits.Pieza(it.id)
                        },
                    )

                    HerramientasRules.Vista.INVENTARIO -> seccionInventario(
                        piezas = inventarioVisible,
                        total = state.inventario.size,
                        perfil = perfil,
                        prestamos = state.empresa,
                        kits = state.kitsEmpresa,
                        consulta = consulta,
                        hoy = hoy,
                        onBuscar = vm::buscar,
                        onEditar = { pieza: KitPiezaDto ->
                            vm.limpiarAccionError()
                            enKits = HojaDeKits.Editar(pieza)
                        }.takeIf { HerramientasRules.puedeOperar(perfil) },
                        onBorrar = if (vm.puedeBorrar) { pieza -> porBorrar = pieza } else null,
                    )
                }
            }

        }

        // La acción de la pestaña: el «+» de la barra. Cambia con ella.
        principal?.let { boton ->
            MoreFab(
                text = boton.etiqueta,
                onClick = {
                    vm.limpiarAccionError()
                    when (boton) {
                        HerramientasRules.BotonPrincipal.PEDIR_PRESTAMO -> pidiendo = true
                        HerramientasRules.BotonPrincipal.NUEVA_HERRAMIENTA -> dandoDeAlta = true
                        HerramientasRules.BotonPrincipal.ASIGNAR_KIT -> enKits = HojaDeKits.Asignar
                    }
                },
            )
        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp),
        )
    }

    renovando?.let { prestamo ->
        DialogoRenovar(
            prestamo = prestamo,
            hoy = hoy,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                renovando = null
                vm.limpiarAccionError()
            },
            onConfirmar = { fecha, motivo ->
                vm.renovar(prestamo, fecha, motivo) { renovando = null }
            },
        )
    }

    reportando?.let { asignacion ->
        DialogoReportarDanio(
            pieza = HerramientasRules.tituloPieza(asignacion),
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                reportando = null
                vm.limpiarAccionError()
            },
            onConfirmar = { descripcion -> vm.reportarDanio(asignacion, descripcion) { reportando = null } },
        )
    }

    enKits?.let { abierta ->
        HojasDeKits(
            hoja = abierta,
            vm = vm,
            state = state,
            hoy = hoy,
            onCambiar = {
                vm.limpiarAccionError()
                enKits = it
            },
        )
    }

    porBorrar?.let { pieza ->
        DialogoBorrarHerramienta(
            pieza = pieza,
            onCerrar = { porBorrar = null },
            onBorrar = {
                porBorrar = null
                vm.borrarHerramienta(pieza)
            },
        )
    }

    dialogoAlmacen?.let { abierto ->
        val cerrar = {
            dialogoAlmacen = null
            vm.limpiarAccionError()
        }
        DialogoAlmacen(
            dialogo = abierto,
            hoy = hoy,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = cerrar,
            onMoverFecha = { p, dia -> vm.moverFecha(p, dia) { dialogoAlmacen = null } },
            onEntregar = { p, codigo, fotos -> vm.entregar(p, codigo, fotos) { dialogoAlmacen = null } },
            onRecibir = { p, condicion, descripcion, fotos ->
                vm.recibir(p, condicion, descripcion, fotos) { dialogoAlmacen = null }
            },
            onAprobarPrestamo = { p -> vm.aprobarPrestamo(p) { dialogoAlmacen = null } },
            onAprobarRenovacion = { r -> vm.aprobarRenovacion(r) { dialogoAlmacen = null } },
            onRechazarPrestamo = { p, motivo -> vm.rechazarPrestamo(p, motivo) { dialogoAlmacen = null } },
            onRechazarRenovacion = { r, motivo -> vm.rechazarRenovacion(r, motivo) { dialogoAlmacen = null } },
        )
    }

    if (pidiendo) {
        HojaPedirPrestamo(
            hoy = hoy,
            enviando = state.enviando,
            error = state.accionError,
            buscar = vm::buscarInventario,
            cargarActividades = vm::misActividades,
            cargarDestinos = vm::destinos,
            onPedir = { pieza, regreso, motivo, actividad, destino ->
                vm.pedirPrestamo(pieza, regreso, motivo, actividad, destino) { pidiendo = false }
            },
            onCerrar = {
                pidiendo = false
                vm.limpiarAccionError()
            },
        )
    }

    if (dandoDeAlta) {
        HojaNuevaHerramienta(
            enviando = state.enviando,
            error = state.accionError,
            onGuardar = { nombre, modelo, serie, panoramica, fotoSerie, _ ->
                vm.nuevaHerramienta(nombre, modelo, serie, panoramica, fotoSerie) { dandoDeAlta = false }
            },
            onCerrar = {
                dandoDeAlta = false
                vm.limpiarAccionError()
            },
        )
    }
}

/**
 * «Mi kit»: lo que traigo asignado.
 *
 * El vacío de aquí no es un fallo — la mayoría del personal administrativo no
 * tiene kit — así que en vez de un mensaje seco se ofrece la otra mitad de la
 * pantalla, que es donde sí puede haber algo suyo.
 */
private fun LazyListScope.seccionKit(
    kit: List<KitAsignacionDto>,
    resumen: String?,
    hoy: LocalDate,
    hayPrestamos: Boolean,
    onVerPrestamos: () -> Unit,
    onReportar: (KitAsignacionDto) -> Unit,
) {
    if (resumen != null) {
        item(key = "kit-resumen") {
            // Un solo aviso arriba (ámbar: pide atención, no es una alarma); cada fila dice cuál es.
            NxAlertBanner(
                NxAlert(
                    id = "kit-atencion",
                    title = "Tu kit necesita atención",
                    subtitle = "$resumen. Almacén revisa cada daño reportado y decide qué sigue.",
                    tone = NxTone.Warning,
                ),
            )
        }
    }

    if (kit.isEmpty()) {
        item(key = "kit-vacio") {
            NxEmptyState(
                title = "No traes herramienta asignada",
                subtitle = "Tu kit está vacío: nadie te ha asignado una herramienta de forma " +
                    "permanente. Si necesitas una para un trabajo, pídela prestada.",
                actionLabel = if (hayPrestamos) "Ver mis préstamos" else null,
                onAction = if (hayPrestamos) onVerPrestamos else null,
                icon = IconosModulo.Herramientas,
            )
        }
        return
    }

    item(key = "kit-cabecera") {
        MoreCabecera(
            titulo = if (kit.size == 1) "1 herramienta asignada" else "${kit.size} herramientas asignadas",
        )
    }
    item(key = "kit-lista") {
        ListaDeHerramientas(kit) { asignacion ->
            TarjetaKit(asignacion = asignacion, hoy = hoy, onReportar = { onReportar(asignacion) })
        }
    }
}

/**
 * «Mis préstamos»: lo que pedí y todavía debo.
 *
 * Abre en «Abiertos» porque la pregunta de campo es «¿qué tengo que devolver?»,
 * no «¿qué pedí el año pasado?». El historial completo está a una pastilla.
 */
private fun LazyListScope.seccionPrestamos(
    prestamos: List<PrestamoHerramientaDto>,
    resumen: String?,
    total: Int,
    filtro: HerramientasRules.FiltroPrestamo,
    consulta: String,
    hoy: LocalDate,
    ahora: Instant,
    hayVencidos: Boolean,
    onPedir: () -> Unit,
    onFiltro: (HerramientasRules.FiltroPrestamo) -> Unit,
    onBuscar: (String) -> Unit,
    onRenovar: (PrestamoHerramientaDto) -> Unit,
    onCorregido: (() -> Unit)? = null,
) {
    if (resumen != null) {
        item(key = "prestamos-resumen") {
            MoreTarjeta {
                Text("Lo que tienes prestado", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                Text(
                    resumen,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (hayVencidos) NxColors.DangerText else NxColors.Slate,
                )
            }
        }
    }

    // Ola 2 (punto 6): el encabezado compacto de los módulos: una fila de filtros con la lupa al final (el buscador se abre con ella y
    // solo existe cuando hay lista que valga la pena filtrar: con tres renglones estorba más de lo que ayuda).
    item(key = "prestamos-encabezado") {
        NxEncabezadoDeModulo(
            pastillas = HerramientasRules.FiltroPrestamo.entries.map { opcion ->
                NxPastilla(etiqueta = opcion.etiqueta, seleccionada = opcion == filtro, onClick = { onFiltro(opcion) })
            },
            consulta = consulta.takeIf { total > 6 },
            onConsulta = onBuscar,
            placeholderBusqueda = "Herramienta, modelo o serie",
            comoMenu = true,
        )
    }

    if (prestamos.isEmpty()) {
        item(key = "prestamos-vacio") {
            when {
                consulta.isNotBlank() -> NxEmptyState(
                    title = "Sin coincidencias",
                    subtitle = "Ninguna herramienta tuya coincide con «$consulta».",
                    actionLabel = "Limpiar búsqueda",
                    onAction = { onBuscar("") },
                    icon = IconosModulo.Herramientas,
                )

                filtro == HerramientasRules.FiltroPrestamo.ABIERTOS && total > 0 -> NxEmptyState(
                    title = "No debes ninguna",
                    subtitle = "No tienes préstamos abiertos: todo lo que pediste ya se cerró.",
                    actionLabel = "Ver el historial",
                    onAction = { onFiltro(HerramientasRules.FiltroPrestamo.TODOS) },
                    icon = IconosModulo.Herramientas,
                )

                else -> NxEmptyState(
                    title = HerramientasRules.VACIO_MIS_PRESTAMOS.titulo,
                    subtitle = HerramientasRules.VACIO_MIS_PRESTAMOS.texto,
                    actionLabel = HerramientasRules.BotonPrincipal.PEDIR_PRESTAMO.etiqueta,
                    onAction = onPedir,
                    icon = IconosModulo.Herramientas,
                )
            }
        }
        return
    }

    item(key = "prestamos-lista") {
        ListaDeHerramientas(prestamos) { prestamo ->
            TarjetaPrestamo(
                prestamo = prestamo,
                hoy = hoy,
                ahora = ahora,
                onRenovar = { onRenovar(prestamo) },
                onCorregido = onCorregido,
            )
        }
    }
}
