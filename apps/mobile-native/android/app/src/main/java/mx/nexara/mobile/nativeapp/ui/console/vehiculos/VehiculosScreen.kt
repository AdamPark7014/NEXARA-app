package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.console.inicio.TeTocaDecidirSuelta
import mx.nexara.mobile.nativeapp.ui.console.inicio.TeTocaDecidirViewModel
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.ui.semantics.semantics
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.IconButton
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.filled.LocalGasStation
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxCancelarSolicitudHoja
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoBusqueda
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLupa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * «Vehículos» de Core en la app: lo que traigo asignado, mis solicitudes y la
 * flota libre. El CEO no pide vehículos: él ve [FlotillaDireccionScreen]. Salida y regreso pasan por [ChecklistVehiculoFlow] — siete fotos
 * con cámara en vivo, nunca galería. La gestora de vehículos y dirección además dan de alta unidades.
 */
@Composable
fun VehiculosScreen(
    /** Abre el Historial de un vehículo desde su ficha (solo la de dirección); `null` = no se ofrece. */
    onOpenHistorial: ((Long, String?) -> Unit)? = null,
    /** Abre la bandeja «Revisión» (daños de la IA e incidencias); solo se ofrece a quien tiene `vehicles.review`. */
    onOpenRevision: (() -> Unit)? = null,
    /**
     * «Registrar regreso» desde la tarjeta «Ahora» o desde la actividad: al cargar, abre directo el checklist de regreso de lo que traigo
     * (un toque menos que buscar «Regreso» en la ficha). [onRegresoAbierto] apaga la bandera: se abrió o no había nada que regresar.
     */
    abrirRegreso: Boolean = false,
    onRegresoAbierto: () -> Unit = {},
) {
    val vm: VehiculosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    /** «Pedir vehículo» abierta; trae la unidad si se eligió en la lista. */
    var pidiendo by remember { mutableStateOf<PedirVehiculo?>(null) }
    var masTiempo by remember { mutableStateOf<AsignacionActivaDto?>(null) }
    var reportando by remember { mutableStateOf<AsignacionActivaDto?>(null) }
    /** Lo aprobado que ya no se ocupa: el id del préstamo y cómo se llama la unidad. */
    var soltando by remember { mutableStateOf<Pair<Long, String>?>(null) }
    val context = LocalContext.current
    val esDireccion = remember(context) {
        AuthRepository(context).loadSession()?.let { u ->
            FlotillaRules.esDireccion(u.email, u.roleKey, u.orgRoleKey, u.role, u.isSuperAdmin)
        } == true
    }
    val daDeAlta = remember(context) { PorRol.daDeAltaUnidades(AuthRepository(context).loadSession()) }
    // Quien tiene `vehicles.review` (la gestora de vehículos y dirección) ve el acceso a «Revisión» con su recuento.
    val puedeRevisar = remember(context) {
        AuthRepository(context).loadSession()?.let { RevisionVehiculosRules.puedeRevisar(it.isSuperAdmin, it.permissions) } == true
    }
    // El recuento se guarda: al volver de «Revisión» el renglón sale donde estaba y luego se corrige.
    var porRevisar by rememberSaveable { mutableStateOf<Int?>(null) }
    /** Ya contestó (o falló) la cuenta de daños: antes de eso no se sabe si «Revisión» va arriba o abajo. */
    var revisionLeida by rememberSaveable { mutableStateOf(false) }
    // La primera lectura de la lista (vueltas 0 → 1) coincide con lo que ya se pidió al abrir: no se repite.
    val relectura = maxOf(state.vueltas, 1)
    LaunchedEffect(puedeRevisar, relectura) {
        if (!puedeRevisar) return@LaunchedEffect
        try {
            porRevisar = mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository(context.applicationContext).danos("PROPUESTO").size
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Sin respuesta se queda la cuenta anterior.
        }
        revisionLeida = true
    }
    /** Con daños por revisar, «Revisión» sube al principio; sin ellos va con lo de administrar. */
    val urge = (porRevisar ?: 0) > 0
    val accesoRevision: (@Composable () -> Unit)? = if (puedeRevisar && onOpenRevision != null) {
        { RevisionVehiculosAcceso(porRevisar = porRevisar, onClick = onOpenRevision) }
    } else {
        null
    }
    /** El mismo renglón dentro de «Administrar la flotilla», mientras no urge; recibe si lleva separador. */
    val revisionEnGrupo: (@Composable (Boolean) -> Unit)? = if (puedeRevisar && onOpenRevision != null) {
        { separador -> RevisionVehiculosFila(porRevisar = porRevisar, onClick = onOpenRevision, separador = separador) }
    } else {
        null
    }
    /** Se quiso cargar gasolina sin traer unidad: se elige ahí mismo en cuál se sale. */
    var gasolinaSinSalida by remember { mutableStateOf(false) }
    var dandoDeAlta by remember { mutableStateOf(false) }
    var asignando by remember { mutableStateOf(false) }
    /** El préstamo que se ve de cerca (quien gestiona). */
    var prestamoAbierto by remember { mutableStateOf<Long?>(null) }
    // Registrar una salida, un regreso o una carga usa toda la tableta, no el tercio de la lista.
    NxSoloLista(state.guiado != null || state.flujo != null || state.gasolina != null || (!esDireccion && !puedeRevisar))
    val prestamosVm: PrestamosViewModel = viewModel()
    val gestion by prestamosVm.state.collectAsState()
    // «Prestados» se pide aquí y no dentro de su sección: mientras se espera a tenerlo todo, la sección no está en pantalla.
    LaunchedEffect(puedeRevisar, relectura) { if (puedeRevisar) prestamosVm.cargar() }
    val puedeAsignar = puedeRevisar && gestion.sePuedeAsignar
    /** Tope de la espera de abajo ([VehiculosCargaRules.pintaTodo]): con una lectura lenta la pantalla no se queda en gris. */
    var esperaVencida by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!esperaVencida) {
            delay(VehiculosCargaRules.ESPERA_MAXIMA_MS)
            esperaVencida = true
        }
    }
    /** Lo que a quien revisa le llega aparte de la lista (préstamos y daños por revisar) ya contestó, bien o mal. */
    val loDemasLeido = gestion.contesto && revisionLeida

    LaunchedEffect(abrirRegreso, state.loading, state.activa) {
        if (!abrirRegreso || state.loading) return@LaunchedEffect
        val activa = state.activa
        if (activa != null && activa.pideDevolucion) {
            vm.abrirChecklist(activa.flujoDeRegreso())
        } else {
            vm.avisar("No tienes ninguna unidad por regresar")
        }
        onRegresoAbierto()
    }

    LaunchedEffect(state.loading, state.activa) {
        if (!GasolinaRules.cargarAlAbrir || state.loading || state.error != null) return@LaunchedEffect
        GasolinaRules.cargarAlAbrir = false
        val activa = state.activa?.takeIf { it.pideDevolucion }
        val unidad = activa?.vehiculo?.id?.takeIf { it > 0 }
        if (activa != null && unidad != null) vm.abrirGasolina(unidad, nombreDe(activa), activa.prestamoDeGasolina()) else gasolinaSinSalida = true
    }

    // El acceso «Pedir vehículo» de Inicio abre la hoja, no la lista.
    LaunchedEffect(state.loading, state.flotilla) {
        if (!PrestamosRules.pedirAlAbrir || state.loading || state.error != null) return@LaunchedEffect
        PrestamosRules.pedirAlAbrir = false
        if (state.flotilla.isNotEmpty()) pidiendo = PedirVehiculo(null)
    }

    LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        snackbar.showSnackbar(msg)
    }

    // Captura guiada de 5 pasos (solo con el interruptor prendido en la API): la vuelta en video, tres fotos y km/gasolina.
    val guiado = state.guiado
    if (guiado != null) {
        val kmAnterior = state.guiadoInfo?.takeIf { it.esExigida }?.ultimoRegistro?.km
        NxScreenScaffold {
            CapturaGuiadaFlow(
                titulo = guiado.titulo,
                vehiculo = guiado.vehiculo,
                info = state.guiadoInfo,
                enviando = state.enviando,
                error = state.accionError,
                onCancelar = vm::cerrarChecklist,
                onEnviar = vm::enviarCapturaGuiada,
                kmAnterior = kmAnterior,
                // Sacar una unidad del inventario pide actividad (lo exige la API con el interruptor prendido).
                pideActividad = guiado.inventario && !guiado.devolucion,
                leerTablero = { foto -> vm.leerTablero(foto, kmAnterior ?: guiado.kmInicio) },
            )
        }
        return
    }

    val flujo = state.flujo
    if (flujo != null) {
        NxScreenScaffold {
            ChecklistVehiculoFlow(
                titulo = flujo.titulo,
                vehiculo = flujo.vehiculo,
                kmInicio = flujo.kmInicio,
                enviando = state.enviando,
                error = state.accionError,
                onCancelar = vm::cerrarChecklist,
                onEnviar = vm::enviarChecklist,
                pideActividad = flujo.inventario && !flujo.devolucion,
                encabezadoRegreso = flujo.encabezadoRegreso,
                leerTablero = { foto -> vm.leerTablero(foto, flujo.kmInicio) },
            )
        }
        return
    }

    val gasolina = state.gasolina
    if (gasolina != null) {
        NxScreenScaffold {
            val ficha = gasolina.ficha
            when {
                ficha != null -> CargarGasolinaFlow(
                    vehiculo = gasolina.vehiculo,
                    ficha = ficha,
                    enviando = state.enviando,
                    error = state.accionError,
                    onCancelar = vm::cerrarGasolina,
                    pideFoto = gasolina.prestamoId != null,
                    onGuardar = vm::guardarCarga,
                    leerTicket = vm::leerTicket,
                    leerTablero = { foto -> vm.leerTablero(foto, ficha.odometro?.km) },
                )
                gasolina.cargando -> Column(Modifier.padding(16.dp)) {
                    NxSkeletonList(itemCount = 3, itemHeight = 120.dp)
                }
                else -> Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    BackHandler(onBack = vm::cerrarGasolina)
                    NxErrorBlock(
                        gasolina.errorFicha ?: "No se pudo abrir la ficha del vehículo",
                        onRetry = vm::cargarFichaDeGasolina,
                    )
                    TextButton(onClick = vm::cerrarGasolina) { Text("Volver") }
                }
            }
        }
        return
    }

    HojasDeLoMio(
        state = state,
        vm = vm,
        pidiendo = pidiendo,
        masTiempo = masTiempo,
        reportando = reportando,
        soltando = soltando,
        onCerrar = {
            pidiendo = null
            masTiempo = null
            reportando = null
            soltando = null
        },
    )
    if (gasolinaSinSalida) {
        val apartadaTuya = state.activa?.takeIf { it.pideSalida }
        val libresYa = state.disponibles.filter { it.pedidaPorOtro != true && !PrestamosRules.tieneSolicitudPendiente(it, state.solicitudes) }
        val salir: (FlujoChecklist) -> Unit = { gasolinaSinSalida = false; vm.abrirChecklist(it) }
        val pedir = { gasolinaSinSalida = false; pidiendo = PedirVehiculo(null) }
        val hayEnCual = apartadaTuya != null || libresYa.isNotEmpty()
        NxSheet(
            onDismiss = { gasolinaSinSalida = false },
            titulo = if (hayEnCual) GasolinaRules.SIN_UNIDAD_TITULO else "No traes vehículo",
            subtitulo = if (hayEnCual) GasolinaRules.SIN_UNIDAD else "Hoy no hay ninguno libre: pide uno con fecha.",
            etiquetaAccion = if (hayEnCual || state.flotilla.isEmpty()) null else "Pedir vehículo",
            onAccion = if (hayEnCual || state.flotilla.isEmpty()) null else pedir,
            etiquetaCancelar = "Cancelar",
        ) {
            if (hayEnCual) NxGrupo {
                apartadaTuya?.let { a ->
                    NxFila(
                        principal = nombreDe(a),
                        secundario = "Apartado para ti",
                        onClick = { salir(FlujoChecklist(id = a.id ?: 0L, vehiculo = nombreDe(a), devolucion = false, inventario = a.esInventario)) },
                        separador = libresYa.isNotEmpty(),
                    )
                }
                libresYa.forEachIndexed { i, v ->
                    NxFila(
                        principal = v.nombre?.takeIf { it.isNotBlank() } ?: v.etiqueta(),
                        secundario = v.placas,
                        onClick = { salir(FlujoChecklist(id = v.id ?: 0L, vehiculo = v.etiqueta(), devolucion = false, inventario = true)) },
                        separador = i < libresYa.lastIndex,
                    )
                }
            }
        }
    }
    val tarjeta: @Composable (AsignacionActivaDto) -> Unit = { activa ->
        AsignacionActivaCard(
            activa = activa,
            onAccion = vm::abrirChecklist,
            onGasolina = vm::abrirGasolina,
            onMasTiempo = { masTiempo = activa },
            onReportar = { reportando = activa },
            onSoltar = { soltando = (activa.id ?: 0L) to activa.rotulo() },
            onCorregido = { vm.load(refresh = true) },
        )
    }
    val prestamos: (@Composable () -> Unit)? = if (puedeRevisar) {
        {
            PrestamosDeQuienGestiona(
                onAviso = vm::avisar,
                onAsignar = { asignando = true },
                pedidas = state.disponibles
                    .filter { it.pedidaPorOtro == true || PrestamosRules.tieneSolicitudPendiente(it, state.solicitudes) }
                    .mapNotNull { it.id }.toSet(),
                conLibres = esDireccion || state.disponibles.isEmpty(),
                onAbrir = { prestamoAbierto = it },
            )
        }
    } else {
        null
    }
    if (puedeRevisar) {
        FichaDelPrestamo(
            abierto = prestamoAbierto,
            alLado = true,
            abrePrimero = !esDireccion,
            onAbrir = { prestamoAbierto = it },
            onAviso = vm::avisar,
            onChecklist = vm::abrirChecklist,
            onCambio = { vm.load(refresh = true) },
        )
    }

    if (asignando) {
        HojaAsignarVehiculo(
            onListo = { aviso ->
                asignando = false
                vm.avisar(aviso)
                vm.load(refresh = true)
            },
            onCerrar = { asignando = false },
        )
    }

    if (dandoDeAlta) {
        val flotilla: FlotillaDireccionViewModel? = if (esDireccion) viewModel() else null
        DialogoAltaUnidad(
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                dandoDeAlta = false
                vm.limpiarAccionError()
            },
            onGuardar = { nombre, placas, notas ->
                vm.altaUnidad(nombre, placas, notas) {
                    dandoDeAlta = false
                    flotilla?.cargar()
                }
            },
        )
    }

    if (esDireccion) {
        NxScreenScaffold {
            AccionesDeVehiculos(
                onAsignar = { asignando = true }.takeIf { puedeAsignar },
                onAlta = { dandoDeAlta = true }.takeIf { daDeAlta },
            )
            FlotillaDireccionScreen(
                encabezado = if (state.activa != null || puedeRevisar) {
                    {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            // Con daños por revisar, «Revisión» va arriba; sin ellos, con lo de administrar.
                            if (urge) accesoRevision?.invoke()
                            state.activa?.let { tarjeta(it) }
                            prestamos?.invoke()
                            if (puedeRevisar) AdministrarFlotilla(onAviso = vm::avisar, revision = if (urge) null else revisionEnGrupo)
                        }
                    }
                } else {
                    null
                },
                // Dirección no trae «Te toca decidir» aquí: sus solicitudes llegan con la flotilla.
                esperando = !VehiculosCargaRules.pintaTodo(
                    listaLeida = !state.loading,
                    revisa = puedeRevisar,
                    loDemasLeido = loDemasLeido,
                    esperaVencida = esperaVencida,
                ),
                onAviso = vm::avisar,
                onAbrirHistorial = onOpenHistorial,
                vuelta = state.vueltas,
            )
            NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
        return
    }

    // «Cancelar solicitud» de lo mío pendiente: la solicitud elegida, con la confirmación abierta.
    var aCancelar by remember { mutableStateOf<SolicitudResumenDto?>(null) }
    var aOtraHora by remember { mutableStateOf<SolicitudResumenDto?>(null) }

    val pendientes = remember(state.solicitudes, state.activa) { PrestamosRules.pendientes(state.solicitudes, state.activa) }
    val anteriores = remember(state.solicitudes) { PrestamosRules.anteriores(state.solicitudes) }
    val yaArriba = remember(gestion.filas, gestion.gestiona, puedeRevisar) {
        if (puedeRevisar && gestion.gestiona) PrestamosRules.prestados(gestion.filas).map { it.id }.toSet() else emptySet()
    }
    val noDisponibles = remember(state.flotilla, state.disponibles, state.activa, yaArriba) {
        PrestamosRules.noDisponibles(state.flotilla, state.disponibles.map { it.id }, state.activa?.vehiculo?.id, yaArriba)
    }
    var todas by rememberSaveable { mutableStateOf(false) }

    // Buscar entre las unidades disponibles (con pocas unidades no se ofrece).
    var consulta by rememberSaveable { mutableStateOf("") }
    var buscando by rememberSaveable { mutableStateOf(false) }
    val buscandoAbierto = buscando || consulta.isNotEmpty()
    val ofreceBuscar = VehiculosBuscarRules.ofreceBuscar(state.disponibles.size)
    val disponiblesVistos = remember(state.disponibles, consulta) { VehiculosBuscarRules.buscar(state.disponibles, consulta) }
    // Lo que ya pidió alguien no está disponible: va aparte y no suma en la cuenta.
    val apartada: (VehiculoFlotaDto) -> Boolean = { it.pedidaPorOtro == true || PrestamosRules.tieneSolicitudPendiente(it, state.solicitudes) }
    val libres = state.disponibles.count { !apartada(it) }
    val (conDuenio, libresVistas) = disponiblesVistos.partition(apartada)
    // La que pediste tú ya está en «Lo que sigue», con su «Cancelar».
    // Y quien las autoriza las tiene arriba, en «Te toca decidir»: cada unidad sale una vez. Revisar no es autorizar: a quien
    // solo revisa el servidor no le manda la decisión, y la unidad desaparecía de la pantalla.
    val decisiones = if (puedeRevisar) viewModel<TeTocaDecidirViewModel>().state.collectAsState().value else null
    val arribaPorDecidir = decisiones?.grupos?.any { it.clave == DecisionesRules.Clave.VEHICULOS && it.elementos.isNotEmpty() } == true
    val pedidasVistas = if (arribaPorDecidir) emptyList() else conDuenio.filterNot { PrestamosRules.tieneSolicitudPendiente(it, state.solicitudes) }
    // Quien revisa recibe la lista, los préstamos, lo que le toca decidir y los daños por revisar en lecturas aparte. Pintadas
    // conforme llegaban, «Prestados» y «Te toca decidir» aparecían arriba y recorrían lo que ya se iba a tocar: se pinta todo junto.
    val pintaTodo = VehiculosCargaRules.pintaTodo(
        listaLeida = !state.loading,
        revisa = puedeRevisar,
        loDemasLeido = loDemasLeido && (decisiones == null || decisiones.leido || decisiones.sinLeer),
        esperaVencida = esperaVencida,
    )

    NxScreenScaffold(isRefreshing = state.refreshing, onRefresh = { vm.load(refresh = true) }) {
        AccionesDeVehiculos(
            onAsignar = { asignando = true }.takeIf { puedeAsignar },
            onPedir = { pidiendo = PedirVehiculo(null) }.takeIf { state.flotilla.isNotEmpty() },
            onAlta = { dandoDeAlta = true }.takeIf { daDeAlta && !state.vacio },
        )
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Quien gestiona aprueba o rechaza aquí mismo: antes solo decía «Ya la pidieron», sin botones.
            if (puedeRevisar) item(key = "revision") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    TeTocaDecidirSuelta(
                        onOpenActivity = { _, _ -> },
                        onOpenCotizacion = null,
                        onOpenAprobaciones = null,
                        solo = DecisionesRules.Clave.VEHICULOS,
                        onDecidida = { vm.load(refresh = true) },
                    )
                    if (pintaTodo && urge) accesoRevision?.invoke()
                }
            }
            if (!pintaTodo && state.error == null) {
                item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
            }
            state.error?.let { msg ->
                item {
                    if (state.vacio) {
                        NxErrorBlock(msg, onRetry = { vm.load(refresh = true) })
                    } else {
                        NxRefreshErrorBanner(msg, onRetry = { vm.load(refresh = true) })
                    }
                }
            }
            // Todo junto o nada: lo de abajo se pinta cuando ya contestó lo que puede moverlo de lugar.
            if (!pintaTodo) return@LazyColumn
            state.activa?.let { activa ->
                item(key = "activa") { tarjeta(activa) }
            }
            prestamos?.let { item(key = "prestamos") { it() } }
            // Con algo que ver, «Pedir vehículo» es el «+» de la barra.
            if (state.flotilla.isNotEmpty() && state.activa == null && state.disponibles.isEmpty()) {
                item(key = "pedir") {
                    NxEmptyState(
                            title = "No traes vehículo",
                            subtitle = "Hoy no hay ninguno libre. Aparta uno con fecha y te avisamos cuando lo autoricen.",
                            actionLabel = "Pedir vehículo",
                            onAction = { pidiendo = PedirVehiculo(null) },
                            icon = IconosModulo.Vehiculos,
                        )
                }
            }
            if (pendientes.isNotEmpty()) {
                item(key = "lo-que-pediste") { NxSectionHeader(title = "Lo que sigue") }
                item(key = "pendientes") {
                    NxGrupo {
                        pendientes.forEachIndexed { i, s ->
                            SolicitudRow(
                                s,
                                onCancelar = { aCancelar = it },
                                onCambiarHora = { aOtraHora = it },
                                onSoltar = { soltando = (it.id ?: 0L) to SolicitudVehiculoRules.resumen(it) },
                                // La que está en uso ya trae su botón arriba.
                                onCorregido = if (state.activa?.esInventario == false && state.activa?.id == s.id) null else ({ vm.load(refresh = true) }),
                                separador = i < pendientes.lastIndex,
                            )
                        }
                    }
                }
            }
            if (state.disponibles.isNotEmpty()) {
                item {
                    NxSectionHeader(
                        title = "Disponibles · $libres",
                        subtitle = if (libres > 0) "Toca uno para sacarlo o pedirlo" else "Los que hay ya están pedidos",
                        trailing = if (ofreceBuscar) {
                            {
                                NxLupa(
                                    abierta = buscandoAbierto,
                                    conTexto = consulta.isNotEmpty(),
                                    onClick = { if (buscandoAbierto) { consulta = ""; buscando = false } else buscando = true },
                                )
                            }
                        } else {
                            null
                        },
                    )
                }
                if (ofreceBuscar && buscandoAbierto) {
                    item(key = "buscar") {
                        NxCampoBusqueda(consulta = consulta, onConsulta = { consulta = it }, placeholder = "Buscar por nombre, placas o conductor")
                    }
                }
                if (disponiblesVistos.isEmpty()) {
                    item(key = "sin-resultados") {
                        NxEmptyState(
                            title = BuscarRules.sinResultados(consulta),
                            subtitle = "Prueba con otro nombre o con las placas.",
                            actionLabel = "Quitar búsqueda",
                            onAction = { consulta = ""; buscando = false },
                            icon = IconosModulo.Vehiculos,
                        )
                    }
                }
                // Ola 2 (punto 5): UNA fila por unidad en un solo grupo (nombre, placas · km y el combustible como barra fina); el toque abre
                // la hoja con «Registrar salida» y «Solicitar». Antes cada unidad era una tarjeta con sus dos botones repetidos.
                listOf("disponibles" to libresVistas, "pedidas" to pedidasVistas).filter { it.second.isNotEmpty() }.forEach { (clave, unidades) ->
                  if (clave == "pedidas") item(key = "titulo-pedidas") { NxSectionHeader(title = "Pedidos, sin autorizar · ${unidades.size}") }
                  item(key = clave) {
                    NxGrupo {
                        unidades.forEachIndexed { i, v ->
                            DisponibleRow(
                                vehiculo = v,
                                yaSolicitada = PrestamosRules.tieneSolicitudPendiente(v, state.solicitudes),
                                yaTengo = PrestamosRules.yaTengo(state.activa, state.solicitudes),
                                separador = i < unidades.lastIndex,
                                onSolicitar = { pidiendo = PedirVehiculo(v.id) },
                                onSalida = {
                                    vm.abrirChecklist(
                                        FlujoChecklist(
                                            id = v.id ?: 0L,
                                            vehiculo = v.etiqueta(),
                                            devolucion = false,
                                            inventario = true,
                                        ),
                                    )
                                },
                            )
                        }
                    }
                  }
                }
            }
            if (noDisponibles.isNotEmpty()) {
                item(key = "titulo-no-disponibles") { NxSectionHeader(title = "No disponibles · ${noDisponibles.size}", subtitle = "Toca uno para pedirlo otro día") }
                item(key = "no-disponibles") {
                    val ahora = NxReloj.ahora()
                    NxGrupo {
                        noDisponibles.forEachIndexed { i, v ->
                            NxFila(
                                principal = PrestamosRules.nombreDe(v),
                                secundario = PrestamosRules.porQueNo(v, ahora),
                                inicio = { MosaicoVehiculo() },
                                onClick = { pidiendo = PedirVehiculo(v.id) },
                                separador = i < noDisponibles.lastIndex,
                            )
                        }
                    }
                }
            }
            // Lo de administrar va después de los vehículos: sin daños por revisar no hay nada urgente ahí.
            if (puedeRevisar) item(key = "administrar") { AdministrarFlotilla(onAviso = vm::avisar, revision = if (urge) null else revisionEnGrupo) }
            if (anteriores.isNotEmpty()) {
                item(key = "anteriores") {
                    NxSectionHeader(
                        title = "Anteriores",
                        trailing = if (anteriores.size > ANTERIORES_A_LA_VISTA) {
                            { NxTextButton(if (todas) "Ver menos" else "Ver ${anteriores.size - ANTERIORES_A_LA_VISTA} más", onClick = { todas = !todas }) }
                        } else {
                            null
                        },
                    )
                }
                item(key = "anteriores-lista") {
                    val vistas = if (todas) anteriores else anteriores.take(ANTERIORES_A_LA_VISTA)
                    NxGrupo { vistas.forEachIndexed { i, s -> SolicitudRow(s, separador = i < vistas.lastIndex) } }
                }
            }
            if (!state.loading && state.error == null && state.vacio) {
                item {
                    NxEmptyState(
                        title = "Sin vehículos",
                        subtitle = FlotillaRules.vacioVehiculos(daDeAlta),
                        actionLabel = "Dar de alta unidad".takeIf { daDeAlta },
                        onAction = { dandoDeAlta = true }.takeIf { daDeAlta },
                        icon = IconosModulo.Vehiculos,
                    )
                }
            }
            item { Spacer(Modifier.height(16.dp)) }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }

    aOtraHora?.let { solicitud ->
        HojaCambiarHora(
            solicitud = solicitud,
            onCerrar = { aOtraHora = null },
            onListo = { aviso ->
                aOtraHora = null
                vm.avisar(aviso)
                vm.load(refresh = true)
            },
        )
    }

    aCancelar?.let { solicitud ->
        NxCancelarSolicitudHoja(
            tipo = SolicitudPropiaRules.Tipo.VEHICULO,
            resumen = SolicitudVehiculoRules.resumen(solicitud),
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                aCancelar = null
                vm.limpiarAccionError()
            },
            onConfirmar = { motivo ->
                vm.cancelarSolicitud(solicitud.id ?: 0L, motivo) { aCancelar = null }
            },
        )
    }
}

/** El «+» de la barra: asignar (quien gestiona), pedir y dar de alta. Con una sola opción la abre directo. */
@Composable
private fun AccionesDeVehiculos(onAsignar: (() -> Unit)? = null, onPedir: (() -> Unit)? = null, onAlta: (() -> Unit)? = null) {
    val opciones = listOfNotNull(
        onAsignar?.let { "Asignar vehículo" to it },
        onPedir?.let { "Pedir vehículo" to it },
        onAlta?.let { "Dar de alta unidad" to it },
    )
    if (opciones.isEmpty()) return
    NxCabeceraAcciones {
        var menu by remember { mutableStateOf(false) }
        // La caja ancla el menú debajo del «+»: suelto en la barra se abría del otro lado de la pantalla.
        Box {
            IconButton(onClick = { opciones.singleOrNull()?.second?.invoke() ?: run { menu = true } }) {
                Icon(
                    Icons.Filled.Add,
                    contentDescription = opciones.singleOrNull()?.first ?: "Agregar",
                    tint = NxTheme.colors.brandText,
                )
            }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                opciones.forEach { (texto, abrir) ->
                    DropdownMenuItem(text = { Text(texto) }, onClick = { menu = false; abrir() })
                }
            }
        }
    }
}

/** Las ya cerradas que se ven de entrada. */
private const val ANTERIORES_A_LA_VISTA = 4

private data class PedirVehiculo(val vehiculoId: Long?)

/** Pedir, más tiempo, reportar y «ya no lo ocupo»: las cuatro cosas de quien usa el vehículo. */
@Composable
private fun HojasDeLoMio(
    state: VehiculosUiState,
    vm: VehiculosViewModel,
    pidiendo: PedirVehiculo?,
    masTiempo: AsignacionActivaDto?,
    reportando: AsignacionActivaDto?,
    soltando: Pair<Long, String>?,
    onCerrar: () -> Unit,
) {
    fun listo(aviso: String) {
        onCerrar()
        vm.avisar(aviso)
        vm.load(refresh = true)
    }
    pidiendo?.let {
        HojaPedirVehiculo(
            flotilla = state.flotilla,
            inicial = it.vehiculoId,
            onListo = { listo("Solicitud enviada. Te avisamos cuando contesten.") },
            onCerrar = onCerrar,
            yaTengo = PrestamosRules.yaTengo(state.activa, state.solicitudes),
        )
    }
    masTiempo?.let {
        HojaMasTiempo(
            prestamoId = it.id ?: 0L,
            nombre = it.rotulo(),
            hasta = it.fin,
            pedido = it.extension?.hasta,
            gestiona = false,
            onListo = ::listo,
            onCerrar = onCerrar,
        )
    }
    reportando?.let {
        HojaReportarVehiculo(
            vehiculoId = it.vehiculo?.id ?: 0L,
            nombre = it.rotulo(),
            onListo = { listo("Reporte enviado. Quedó en Revisión.") },
            onCerrar = onCerrar,
        )
    }
    soltando?.let { (id, nombre) ->
        HojaConMotivo(
            titulo = "Ya no lo ocupo",
            texto = "$nombre queda libre para alguien más.",
            accion = "Soltar vehículo",
            fallo = "No se pudo soltar el vehículo",
            onAccion = { vm.soltar(id, it) },
            onListo = { listo("$nombre quedó libre.") },
            onCerrar = onCerrar,
        )
    }
}

@Composable
private fun DialogoAltaUnidad(
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (nombre: String, placas: String, notas: String) -> Unit,
) {
    var nombre by remember { mutableStateOf("") }
    var placas by remember { mutableStateOf("") }
    var notas by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = { Text("Dar de alta unidad") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxFormTextField(value = nombre, onValueChange = { nombre = it.take(120) }, label = "Nombre")
                NxFormTextField(value = placas, onValueChange = { placas = it.take(20) }, label = "Placas (opcional)")
                NxFormTextField(
                    value = notas,
                    onValueChange = { notas = it.take(300) },
                    label = "Notas (opcional)",
                    singleLine = false,
                    minLines = 2,
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, fontSize = 13.sp) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onGuardar(nombre, placas, notas) },
                enabled = nombre.isNotBlank() && !enviando,
            ) { Text(if (enviando) "Enviando…" else "Dar de alta") }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Cancelar") }
        },
    )
}

internal fun VehiculoFlotaDto.etiqueta(): String =
    listOfNotNull(nombre?.takeIf { it.isNotBlank() }, placas?.takeIf { it.isNotBlank() })
        .joinToString(" · ")
        .ifBlank { "Vehículo" }

@Composable
internal fun AsignacionActivaCard(
    activa: AsignacionActivaDto,
    onAccion: (FlujoChecklist) -> Unit,
    onGasolina: (vehicleId: Long, vehiculo: String, prestamoId: Long?) -> Unit,
    onMasTiempo: (() -> Unit)? = null,
    onReportar: (() -> Unit)? = null,
    onSoltar: (() -> Unit)? = null,
    onCorregido: (() -> Unit)? = null,
) {
    val ahora = NxReloj.ahora()
    val tarde = PrestamosRules.vaTarde(activa, ahora)
    val nombre = nombreDe(activa)

    NxPanelShell {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MosaicoVehiculo()
            Text(
                nombre,
                style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, fontWeight = FontWeight.Bold),
                color = NxColors.Slate,
                maxLines = 2,
                modifier = Modifier.weight(1f),
            )
            // El chip dice en qué está el vehículo, no de dónde salió (antes decía «Solicitud» aun en uso).
            val sinRecoger = activa.pideSalida && !activa.pideDevolucion && FlotillaRules.sinRecoger(PrestamosRules.instante(activa.inicio), ahora)
            if (tarde) NxStatusChip("Va tarde", NxTone.Danger)
            else NxStatusChip(
                FlotillaRules.estadoDeAsignacion(activa.pideSalida, activa.pideDevolucion, sinRecoger),
                if (sinRecoger) NxTone.Warning else NxTone.Brand,
            )
        }
        // La actividad a la que va la unidad (folio, título y cliente): sin ella el técnico no sabe para qué trabajo salió.
        activa.actividad?.let { act ->
            val linea = listOfNotNull(
                act.folio?.takeIf { it.isNotBlank() },
                act.titulo?.takeIf { it.isNotBlank() },
                act.proyecto?.takeIf { it.isNotBlank() },
            ).joinToString(" · ")
            if (linea.isNotBlank()) NxRenglonFicha("Va a", linea, SangriaMosaico, onClick = LocalAbrirFicha.current.actividad.con(act.id))
        }
        PrestamosRules.quienLoAsigno(activa.asignadoPor, activa.nota)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3, modifier = SangriaMosaico)
        }
        // Ola 2 (punto 5): las fechas y el kilometraje en UNA línea gris; el combustible, la barra fina; UN botón principal (el que toca
        // ahora) y «Cargar gasolina» de texto debajo. Antes eran hasta cuatro líneas sueltas y tres botones del mismo peso.
        val cuando = listOfNotNull(
            // Las mismas palabras que la solicitud y que Aprobaciones («hoy, de 19:48 a 23:42»): las dos fechas con flecha eran otro formato más.
            PrestamosRules.periodo(activa.inicio, activa.fin, ahora)
                .takeIf { PrestamosRules.instante(activa.inicio) != null || PrestamosRules.instante(activa.fin) != null },
            activa.odometroInicio?.let { "Salió con ${NxFormatoCampo.km(it.toDouble())}" },
        ).joinToString(" · ").replaceFirstChar { it.uppercase() }
        if (cuando.isNotBlank()) {
            Text(cuando, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 2, modifier = SangriaMosaico)
        }
        // El combustible con el que salió, como medidor (rojo con ¼ o menos): se lee de un vistazo, no hay que leer «75 %».
        activa.combustibleInicioPct?.let { MedidorCombustible(it, SangriaMosaico) }
        PrestamosRules.instante(activa.extension?.hasta)?.let {
            Text(
                "Pediste más tiempo, hasta ${PrestamosRules.momento(it, ahora)}. Te avisamos cuando contesten.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.WarningText,
                modifier = SangriaMosaico,
            )
        }
        Spacer(Modifier.height(12.dp))
        if (activa.pideSalida) {
            NxPrimaryButton(
                text = "Registrar salida",
                onClick = {
                    onAccion(
                        FlujoChecklist(
                            id = activa.id ?: 0L,
                            vehiculo = nombre,
                            devolucion = false,
                            inventario = activa.esInventario,
                        ),
                    )
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            )
        }
        if (activa.pideDevolucion) {
            NxPrimaryButton(
                text = "Registrar regreso",
                onClick = { onAccion(activa.flujoDeRegreso()) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            )
        }
        val esPrestamo = !activa.esInventario && (activa.id ?: 0L) > 0L
        if (activa.pideSalida && esPrestamo && onSoltar != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                NxTextButton(text = "Ya no lo ocupo", onClick = onSoltar)
            }
        }
        // Solo con el vehículo afuera, y sin id (una solicitud sin inventario) no hay ficha que abrir.
        val vehicleId = activa.vehiculo?.id?.takeIf { it > 0 }
        if (activa.pideDevolucion && vehicleId != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                NxTextButton(
                    text = "Cargar gasolina",
                    // Un préstamo (no inventario) carga la gasolina a su proyecto, servicio u operativo.
                    onClick = { onGasolina(vehicleId, nombre, activa.prestamoDeGasolina()) },
                )
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                if (esPrestamo && onMasTiempo != null) {
                    NxTextButton(text = if (activa.extension != null) "Cambiar lo que pedí" else "Pedir más tiempo", onClick = onMasTiempo)
                }
                if (onReportar != null) NxTextButton(text = "Reportar problema", onClick = onReportar)
            }
        }
        val solicitudId = activa.id?.takeIf { it > 0 && !activa.esInventario }
        if (onCorregido != null && solicitudId != null && !activa.pideSalida) {
            CorregirBoton(
                modulo = ModuloCorreccion.VEHICULO,
                registro = solicitudId.toString(),
                onHecho = onCorregido,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
        }
    }
}

/** Los datos bajo el nombre empiezan donde empieza el nombre (mosaico de 40 dp + 12 dp), no debajo del mosaico. */
private val SangriaMosaico = Modifier.padding(start = 52.dp)

/** El mosaico de Vehículos (la misma tinta que en Módulos e Inicio): la tarjeta se reconoce como un vehículo sin leerla. */
@Composable
internal fun MosaicoVehiculo() {
    NxMosaico(ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, NxTheme.colors.isDark), Icons.Outlined.DirectionsCar, lado = 40.dp, clave = "vehiculos")
}

/**
 * Medidor de combustible: bomba, barra y el porcentaje. Rojo con ¼ o menos, ámbar hasta ½, verde de marca arriba
 * ([FlotillaRules.nivelCombustible]); TalkBack lee una sola frase y, si está bajo, qué hacer.
 */
@Composable
internal fun MedidorCombustible(pct: Int, modifier: Modifier = Modifier) {
    val p = pct.coerceIn(0, 100)
    val relleno = when (FlotillaRules.nivelCombustible(p)) {
        FlotillaRules.NivelCombustible.BAJO -> NxColors.Danger
        FlotillaRules.NivelCombustible.MEDIO -> NxColors.Warning
        FlotillaRules.NivelCombustible.BIEN -> NxColors.Brand
    }
    val descripcion = FlotillaRules.descripcionCombustible(p)
    Row(
        modifier
            .widthIn(max = 312.dp)
            .fillMaxWidth()
            .padding(top = 4.dp)
            .clearAndSetSemantics { contentDescription = descripcion },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.LocalGasStation, contentDescription = null, tint = relleno, modifier = Modifier.size(16.dp))
        Box(
            Modifier
                .weight(1f)
                .height(8.dp)
                .clip(RoundedCornerShape(4.dp))
                .background(NxColors.Border),
        ) {
            if (p > 0) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(p / 100f)
                        .clip(RoundedCornerShape(4.dp))
                        .background(relleno),
                )
            }
        }
        Text(
            NxFormatoCampo.porcentaje(p),
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = NxColors.Slate,
            textAlign = TextAlign.End,
            modifier = Modifier.widthIn(min = 44.dp),
        )
    }
}

@Composable
internal fun SolicitudRow(
    solicitud: SolicitudResumenDto,
    onCancelar: ((SolicitudResumenDto) -> Unit)? = null,
    onSoltar: ((SolicitudResumenDto) -> Unit)? = null,
    onCambiarHora: ((SolicitudResumenDto) -> Unit)? = null,
    onCorregido: (() -> Unit)? = null,
    separador: Boolean = true,
) {
    val estado = PrestamosRules.estadoDeSolicitud(solicitud)
    val estatus = solicitud.estatusAprobacion.orEmpty()
    val cancelada = SolicitudVehiculoRules.estaCancelada(solicitud)
    val cancela = onCancelar?.takeIf { PrestamosRules.puedeCancelar(solicitud) }
    val suelta = onSoltar?.takeIf { PrestamosRules.seSuelta(solicitud) }
    Column {
        NxFila(
            principal = listOfNotNull(
                solicitud.nombreVehiculo?.takeIf { it.isNotBlank() },
                solicitud.placasVehiculo?.takeIf { it.isNotBlank() },
            ).joinToString(" · ").ifBlank { "Solicitud" },
            secundario = PrestamosRules.periodo(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada, NxReloj.ahora())
                .replaceFirstChar { it.uppercase() },
            maxLineasPrincipal = 1,
            separador = separador,
            extra = {
                Text(
                    // Quién se lo asignó, o por qué se rechazó o se canceló, con sus palabras.
                    listOfNotNull(estado.texto, PrestamosRules.horaVencida(solicitud, NxReloj.ahora()), PrestamosRules.quienLoAsigno(solicitud.asignadoPor), solicitud.respuesta?.trim()?.takeIf { it.isNotEmpty() }?.let { "«$it»" }).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = estado.tono.texto(),
                )
            },
            // Lo mío sin revisar se retira desde aquí, sin pasar por la computadora ni por quien la iba a autorizar.
            fin = when {
                cancela != null -> {
                    {
                        Column(horizontalAlignment = Alignment.End) {
                            // Ya pasó su hora: lo primero es moverla, no cancelar y pedir otra.
                            if (onCambiarHora != null && PrestamosRules.horaVencida(solicitud, NxReloj.ahora()) != null) {
                                NxBotonDeFila(titulo = "Cambiar hora", onClick = { onCambiarHora(solicitud) })
                            }
                            NxBotonDeFila(
                                titulo = "Cancelar",
                                peligro = true,
                                onClick = { cancela(solicitud) },
                                modifier = Modifier.semantics { contentDescription = SolicitudPropiaRules.ETIQUETA_CANCELAR },
                            )
                        }
                    }
                }
                suelta != null -> {
                    { NxBotonDeFila(titulo = "Ya no lo ocupo", onClick = { suelta(solicitud) }) }
                }
                else -> null
            },
        )
        val id = solicitud.id?.takeIf { it > 0 }
        if (onCorregido != null && id != null && !cancelada) {
            CorregirBoton(
                modulo = ModuloCorreccion.VEHICULO,
                registro = id.toString(),
                version = "$estatus-${solicitud.entregaEstatus}",
                onHecho = onCorregido,
                modifier = Modifier.align(Alignment.End),
            )
        }
    }
}

/**
 * Una unidad libre, en UNA fila (Ola 2, punto 5): mosaico, nombre, «placas · km · Combustible 50 %» y, solo si dice algo que el grupo no
 * dice, un chip («Solicitud pendiente», «Gasolina baja»). Sin botones: el toque abre [HojaDeUnidad]. Espejo de `DisponibleVehiculoRow` en iOS.
 */
@Composable
internal fun DisponibleRow(
    vehiculo: VehiculoFlotaDto,
    onSolicitar: () -> Unit,
    onSalida: () -> Unit,
    separador: Boolean = true,
    yaSolicitada: Boolean = false,
    /** «Ya tienes apartado: …»: su hoja lo avisa antes de sacar otra. */
    yaTengo: String? = null,
) {
    var abierta by remember { mutableStateOf(false) }
    val pedida = PrestamosRules.pedidaPorOtro(vehiculo, NxReloj.ahora())
    NxFila(
        principal = vehiculo.nombre?.takeIf { it.isNotBlank() } ?: vehiculo.etiqueta(),
        secundario = listOfNotNull(
            listOfNotNull(
                detalleDeUnidad(vehiculo),
                vehiculo.combustibleUltimoPct?.let { "Combustible ${NxFormatoCampo.porcentaje(it.coerceIn(0, 100))}" },
            ).joinToString(" · ").ifBlank { null },
            pedida,
        ).joinToString("\n").ifBlank { null },
        inicio = { MosaicoVehiculo() },
        fin = when {
            yaSolicitada -> { { NxStatusChip("Solicitud pendiente", NxTone.Warning) } }
            // Con quién y para cuándo ya escrito, la pastilla repetía lo mismo.
            vehiculo.pedidaPorOtro == true && pedida == null -> { { NxStatusChip("Ya lo pidieron", NxTone.Warning) } }
            vehiculo.combustibleUltimoPct?.let { FlotillaRules.nivelCombustible(it) } == FlotillaRules.NivelCombustible.BAJO ->
                { { NxStatusChip("Gasolina baja", NxTone.Danger) } }
            else -> null
        },
        onClick = { abierta = true },
        separador = separador,
        maxLineasPrincipal = 1,
        maxLineasSecundario = if (pedida != null) 4 else 2,
    )
    if (abierta) {
        HojaDeUnidad(
            vehiculo = vehiculo,
            yaSolicitada = yaSolicitada,
            yaTengo = yaTengo,
            onCerrar = { abierta = false },
            onSalida = { abierta = false; onSalida() },
            onSolicitar = { abierta = false; onSolicitar() },
        )
    }
}

/** «Placas · km» de la unidad (una línea); null si no hay ninguno de los dos. */
internal fun detalleDeUnidad(vehiculo: VehiculoFlotaDto): String? = listOfNotNull(
    vehiculo.placas?.takeIf { it.isNotBlank() },
    vehiculo.odometroUltimo?.let { NxFormatoCampo.km(it.toDouble()) },
).joinToString(" · ").takeIf { it.isNotBlank() }

/** La hoja de una unidad libre: su combustible y las dos cosas que se hacen con ella. La primaria es sacarla ahora. */
@Composable
internal fun HojaDeUnidad(
    vehiculo: VehiculoFlotaDto,
    onCerrar: () -> Unit,
    onSalida: () -> Unit,
    onSolicitar: () -> Unit,
    yaSolicitada: Boolean = false,
    yaTengo: String? = null,
) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = vehiculo.nombre?.takeIf { it.isNotBlank() } ?: vehiculo.etiqueta(),
        subtitulo = detalleDeUnidad(vehiculo),
        etiquetaAccion = "Registrar salida",
        onAccion = onSalida,
        etiquetaCancelar = "Cancelar",
    ) {
        ContenidoDeUnidad(vehiculo, onSolicitar, yaSolicitada, yaTengo)
    }
}

/** El cuerpo de la hoja (aparte para que las capturas lo pinten dentro de su marco de hoja). */
@Composable
internal fun ColumnScope.ContenidoDeUnidad(vehiculo: VehiculoFlotaDto, onSolicitar: () -> Unit, yaSolicitada: Boolean = false, yaTengo: String? = null) {
    // Sacar otra teniendo una: se avisa, no se impide (lo mismo que al pedir).
    yaTengo?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxTheme.colors.warningText) }
    vehiculo.combustibleUltimoPct?.let { MedidorCombustible(it) }
    // Con una solicitud tuya ya pendiente de esta unidad, pedirla otra vez no tiene sentido.
    if (!yaSolicitada) NxTextButton(
        text = "Pedir para otro día",
        onClick = onSolicitar,
        modifier = Modifier.align(Alignment.CenterHorizontally),
    )
}

/** «Nissan NP300 · TXA-12-34». */
private fun nombreDe(activa: AsignacionActivaDto): String =
    listOfNotNull(
        activa.vehiculo?.nombre?.takeIf { it.isNotBlank() },
        activa.vehiculo?.placas?.takeIf { it.isNotBlank() },
    ).joinToString(" · ").ifBlank { "Vehículo asignado" }

/** El préstamo al que va la carga; una unidad sacada del inventario no tiene. */
private fun AsignacionActivaDto.prestamoDeGasolina(): Long? = id?.takeIf { !esInventario && it > 0 }
