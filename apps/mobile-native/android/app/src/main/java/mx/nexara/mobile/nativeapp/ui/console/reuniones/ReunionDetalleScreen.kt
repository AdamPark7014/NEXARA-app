package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/** Lo que se abre encima de la reunión. */
private sealed interface HojaDetalle {
    data object Completa : HojaDetalle
    data object EditarMinuta : HojaDetalle
    data object MisNotas : HojaDetalle
    data object NotasPorTramo : HojaDetalle
    data object Asistencia : HojaDetalle
    data object Invitados : HojaDetalle
    data object Cliente : HojaDetalle
    data object Resumen : HojaDetalle

    /** Uno guardado para corregirlo, o ninguno para registrar otro. */
    data class Acuerdo(val a: AcuerdoDto?) : HojaDetalle

    /** Uno del borrador, por su lugar en la lista; sin lugar, uno nuevo. */
    data class Propuesto(val i: Int?, val asunto: String? = null) : HojaDetalle
    data class Asignar(val i: Int) : HojaDetalle
}

private enum class Confirmar { CANCELAR, REESCRIBIR, ENVIAR, BORRAR }
internal enum class PermisoMic { LIBRE, EXPLICAR, NEGADO }

/** Lo que se toca en la reunión. */
internal class AccionesReunion(
    val menu: (PanelReunion.Accion) -> Unit,
    val grabacion: AccionesGrabacion,
    val porAprobar: AccionesPorAprobar,
    val datos: AccionesDatos,
    val aprobar: (correo: Boolean) -> Unit,
    val deshacer: () -> Unit,
    val mover: (AcuerdoDto, AcuerdosRules.Opcion) -> Unit,
    val crearActividad: (AcuerdoDto) -> Unit,
    val abrirActividad: (Long) -> Unit,
    val corregirAcuerdo: (AcuerdoDto) -> Unit,
    val registrar: () -> Unit,
    val verCompleta: () -> Unit,
    val editarMinuta: () -> Unit,
    val pdf: (String?) -> Unit,
    val sinVoz: () -> Unit,
    val permitirMicrofono: () -> Unit,
    val ahoraNo: () -> Unit,
    val abrirAjustes: () -> Unit,
    val reintentar: () -> Unit,
    val reintentarMinuta: () -> Unit,
    val descartarAviso: () -> Unit,
)

/**
 * Una reunión de cerca, igual que en la web (`PanelReunion.tsx`): su minuta con los acuerdos por aprobar, o lo que le falta para
 * tenerla. Los botones salen de `acceso`, lo que el servidor de verdad le deja hacer a quien mira.
 */
@Composable
fun ReunionDetalleScreen(
    reunionId: Long,
    vm: ReunionDetalleViewModel = viewModel(),
    /** Se acaba de crear para grabarla: el micrófono arranca solo. */
    grabarAlAbrir: Boolean = false,
    onEditar: () -> Unit = {},
    onAbrirActividad: (Long) -> Unit = {},
    /** Se editó en otra pantalla: se vuelve a leer al regresar. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    onCambio: () -> Unit = {},
) {
    val s by vm.state.collectAsState()
    val local by GrabacionActiva.estado.collectAsState()
    val ctx = LocalContext.current
    val haptics = rememberNxHaptics()
    val snackbar = rememberNxSnackbarHostState()
    var hoja by remember { mutableStateOf<HojaDetalle?>(null) }
    var confirmar by remember { mutableStateOf<Confirmar?>(null) }
    var permiso by rememberSaveable { mutableStateOf(PermisoMic.LIBRE) }
    var arranco by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(reunionId) { vm.cargar(reunionId) }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onCambio()
            onRecargaConsumida()
        }
    }
    LaunchedEffect(s.cambios) { if (s.cambios > 0) onCambio() }
    // La grabación terminó de subirse y concluyó: la lista de reuniones se entera.
    LaunchedEffect(local.fase) { if (local.fase == GrabacionActiva.Fase.CONCLUIDA) onCambio() }
    LaunchedEffect(s.mensaje) {
        s.mensaje?.let {
            snackbar.showSnackbar(it)
            vm.descartarMensaje()
        }
    }

    // ── Micrófono: se explica antes del aviso del sistema y, si se niega, se manda a Ajustes ──
    val conMicrofono = { ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED }
    val dueno = LocalLifecycleOwner.current
    DisposableEffect(dueno) {
        // Si se fue a Ajustes a permitirlo y regresa, el aviso se quita solo.
        val observador = LifecycleEventObserver { _, evento -> if (evento == Lifecycle.Event.ON_RESUME && permiso == PermisoMic.NEGADO && conMicrofono()) permiso = PermisoMic.LIBRE }
        dueno.lifecycle.addObserver(observador)
        onDispose { dueno.lifecycle.removeObserver(observador) }
    }
    val pedirNotificaciones = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    val pedirMicrofono = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        permiso = if (ok) PermisoMic.LIBRE else PermisoMic.NEGADO
        if (ok) {
            // El aviso fijo de «grabando» necesita el permiso de notificaciones en Android 13+; si se niega, graba igual.
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                pedirNotificaciones.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            vm.iniciarGrabacion()
        }
    }
    val grabar = {
        haptics.tick()
        when {
            conMicrofono() -> {
                permiso = PermisoMic.LIBRE
                vm.iniciarGrabacion()
            }
            // Ya se negó: el sistema no vuelve a preguntar, solo Ajustes.
            permiso != PermisoMic.NEGADO -> permiso = PermisoMic.EXPLICAR
        }
    }
    LaunchedEffect(grabarAlAbrir, s.grabacion) {
        val g = s.grabacion
        if (grabarAlAbrir && !arranco && s.puedeConducir && g != null) {
            arranco = true
            if (g.disponible != false && g.existe != true) grabar()
        }
    }

    s.pdf?.let { archivo ->
        PdfViewerScreen(file = archivo, title = s.reunion?.titulo ?: "Reunión", onClose = vm::cerrarPdf)
        return
    }

    val abrir = { h: HojaDetalle -> vm.descartarAviso(); hoja = h }
    val cerrar = { hoja = null }
    ReunionDeCerca(
        s = s,
        local = local,
        instante = NxReloj.ahora(),
        permiso = permiso,
        acciones = AccionesReunion(
            menu = { a ->
                when (a) {
                    PanelReunion.Accion.PDF -> vm.verPdf()
                    PanelReunion.Accion.EDITAR -> onEditar()
                    PanelReunion.Accion.CORREO -> confirmar = Confirmar.ENVIAR
                    PanelReunion.Accion.TRANSCRIPCION -> vm.verTranscripcion()
                    PanelReunion.Accion.NOTAS -> abrir(HojaDetalle.NotasPorTramo)
                    // Solo se pregunta si hay algo escrito a mano que se perdería.
                    PanelReunion.Accion.REESCRIBIR -> if (s.grabacion?.minuta?.editadaAt != null) confirmar = Confirmar.REESCRIBIR else vm.regenerar()
                    PanelReunion.Accion.REALIZADA -> vm.cerrarReunion()
                    PanelReunion.Accion.CANCELAR -> confirmar = Confirmar.CANCELAR
                    PanelReunion.Accion.BORRAR -> confirmar = Confirmar.BORRAR
                }
            },
            grabacion = AccionesGrabacion(
                grabar = grabar,
                pausar = vm::pausar,
                reanudar = vm::reanudar,
                terminar = { haptics.exito(); vm.terminar() },
                salirSinEsperar = vm::salirSinEsperar,
                concluirConLoGrabado = vm::concluirConLoGrabado,
                subirPendientes = vm::subirPendientes,
                dejarSubida = vm::dejarSubidaParaDespues,
                regenerar = vm::regenerar,
                usarNotas = { abrir(HojaDetalle.MisNotas) },
            ),
            porAprobar = AccionesPorAprobar(
                cambiar = vm::cambiarPropuesta,
                asignar = { i -> if (s.personas.isEmpty()) vm.cargarPersonas(); abrir(HojaDetalle.Asignar(i)) },
                corregir = { i -> abrir(HojaDetalle.Propuesto(i)) },
                agregar = { asunto -> abrir(HojaDetalle.Propuesto(null, asunto)) },
            ),
            datos = AccionesDatos(
                pasarLista = { abrir(HojaDetalle.Asistencia) },
                invitados = { abrir(HojaDetalle.Invitados) },
                entrar = { ctx.startActivity(LlamadaActivity.reunion(ctx, reunionId)) },
                alternarVideollamada = { haptics.tick(); vm.alternarVideollamada() },
                copiar = { copiarLiga(ctx, it) },
                compartir = { compartirLiga(ctx, it) },
                invitarCliente = { abrir(HojaDetalle.Cliente) },
                revisarResumen = { vm.corregirResumen(); abrir(HojaDetalle.Resumen) },
                corregida = { vm.reintentar(); onCambio() },
            ),
            aprobar = { correo ->
                haptics.tick()
                if (s.servidorAnterior) {
                    vm.guardarPropuestas()
                } else {
                    // Lo que falta se abre de una vez, para completarlo ahí mismo.
                    val falta = MinutaRules.loQueFalta(s.propuestas)
                    vm.aprobar(correo)
                    falta?.first?.let { i -> hoja = if (s.propuestas[i].faltaResponsable) HojaDetalle.Asignar(i) else HojaDetalle.Propuesto(i) }
                }
            },
            deshacer = { haptics.tick(); vm.deshacerAprobacion() },
            mover = { a, o -> haptics.tick(); vm.moverAcuerdo(a, o) },
            crearActividad = { haptics.tick(); vm.crearActividad(it) },
            abrirActividad = onAbrirActividad,
            corregirAcuerdo = { abrir(HojaDetalle.Acuerdo(it)) },
            registrar = { abrir(HojaDetalle.Acuerdo(null)) },
            verCompleta = { hoja = HojaDetalle.Completa },
            editarMinuta = { abrir(HojaDetalle.EditarMinuta) },
            pdf = vm::verPdf,
            sinVoz = { vm.avisar("Este teléfono no tiene voz en español. Actívala en Ajustes › Accesibilidad › Texto a voz.") },
            permitirMicrofono = { pedirMicrofono.launch(Manifest.permission.RECORD_AUDIO) },
            ahoraNo = { permiso = PermisoMic.LIBRE },
            abrirAjustes = { abrirAjustes(ctx) },
            reintentar = vm::reintentar,
            reintentarMinuta = vm::reintentarGrabacion,
            descartarAviso = vm::descartarAviso,
        ),
        pie = { NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter)) },
    )

    s.reunion?.let { r ->
        hoja?.let { h -> Hojas(h, r, s, vm, puedeTocar = contextoDe(r, s, local).puedeTocar, onAbrir = abrir, onCerrar = cerrar) }
        confirmar?.let { c -> Confirmacion(c, convocados = r.asistentes.orEmpty().size, vm = vm, onCerrar = { confirmar = null }) }
    }
    s.transcripcion?.let { HojaTranscripcion(it, onDismiss = vm::cerrarTranscripcion) }
}

@Composable
private fun Hojas(h: HojaDetalle, r: ReunionDetalleDto, s: ReunionDetalleUiState, vm: ReunionDetalleViewModel, puedeTocar: Boolean, onAbrir: (HojaDetalle) -> Unit, onCerrar: () -> Unit) {
    val haptics = rememberNxHaptics()
    // Al salirse sin guardar, el error de la hoja se va con ella.
    val salir = { vm.descartarAviso(); onCerrar() }
    val persona = { id: Long? -> personaDe(id, s) }
    val ocupadoEn = { a: AccionReunion -> s.ocupado == a }
    when (h) {
        HojaDetalle.Completa -> PanelReunion.minutaDe(s.grabacion, s.leer)?.let { m ->
            HojaMinutaCompleta(r.titulo ?: "Minuta", m, bajando = ocupadoEn(AccionReunion.PDF), onDismiss = onCerrar, onPdf = { vm.verPdf(it) }, onEditar = if (puedeTocar && s.grabacion?.minuta != null) ({ onAbrir(HojaDetalle.EditarMinuta) }) else null)
        }
        HojaDetalle.EditarMinuta -> s.grabacion?.minuta?.let { m -> HojaEditarMinuta(m, s, onDismiss = salir, onGuardar = { vm.editarMinuta(MinutaRules.cuerpoDeEdicion(it), onCerrar) }) }
        HojaDetalle.MisNotas -> HojaMisNotas(s, onDismiss = salir, onEnviar = { vm.minutaDesdeTexto(it, onCerrar) })
        HojaDetalle.NotasPorTramo -> HojaNotasPorTramo(s.notas, onDismiss = onCerrar)
        HojaDetalle.Asistencia -> HojaAsistencia(r, s, onCargarPersonas = vm::cargarPersonas, onDismiss = salir, onGuardar = { vm.pasarLista(it, onCerrar) })
        HojaDetalle.Invitados -> HojaInvitados(r.invitadosExternos.orEmpty(), s, onDismiss = salir, onGuardar = { vm.guardarInvitados(it, onCerrar) })
        HojaDetalle.Cliente -> HojaInvitarCliente(
            clientes = s.clientesInvitables,
            enviando = ocupadoEn(AccionReunion.CLIENTE),
            error = s.avisoError,
            onDismiss = salir,
            onInvitar = { clienteId -> haptics.tick(); vm.invitarCliente(clienteId, onCerrar) },
        )
        HojaDetalle.Resumen -> s.resumenCliente?.let { v ->
            HojaResumenCliente(
                v = v,
                guardia = s.resumenGuardia,
                enviando = ocupadoEn(AccionReunion.RESUMEN),
                error = s.avisoError,
                onDismiss = salir,
                onCorregir = vm::corregirResumen,
                onMandar = { texto, aunAsi -> haptics.tick(); vm.mandarResumen(texto, aunAsi, onCerrar) },
            )
        }
        is HojaDetalle.Acuerdo -> HojaAcuerdo(
            acuerdo = h.a,
            s = s,
            onCargarPersonas = vm::cargarPersonas,
            onDismiss = salir,
            onRegistrar = { vm.agregarAcuerdo(it, onCerrar) },
            onCorregir = { cuerpo -> h.a?.id?.let { vm.corregirAcuerdo(it, cuerpo, onCerrar) } },
        )
        is HojaDetalle.Propuesto -> {
            val p = h.i?.let(s.propuestas::getOrNull)
            HojaAcuerdoPropuesto(
                inicial = p ?: MinutaRules.acuerdoAMano(h.asunto),
                nuevo = p == null,
                persona = persona,
                s = s,
                onCargarPersonas = vm::cargarPersonas,
                onDismiss = onCerrar,
                onQuitar = { h.i?.let { i -> vm.cambiarPropuesta(i) { it.copy(incluir = false) } }; onCerrar() },
                onListo = { nueva -> if (h.i == null || p == null) vm.agregarPropuesta(nueva) else vm.cambiarPropuesta(h.i) { nueva }; onCerrar() },
            )
        }
        is HojaDetalle.Asignar -> s.propuestas.getOrNull(h.i)?.let { p ->
            HojaResponsable(p, s, vm::cargarPersonas, onDismiss = onCerrar) { id -> haptics.tick(); vm.cambiarPropuesta(h.i) { it.copy(responsableId = id) }; onCerrar() }
        }
    }
}

@Composable
private fun Confirmacion(c: Confirmar, convocados: Int, vm: ReunionDetalleViewModel, onCerrar: () -> Unit) {
    fun ya(hacer: () -> Unit): () -> Unit = { onCerrar(); hacer() }
    when (c) {
        Confirmar.ENVIAR -> ConfirmarEnReunion("Mandar la minuta por correo", "Les llega el PDF a quienes estuvieron en la reunión.", "Mandar", onCerrar, onSi = ya(vm::enviarMinuta))
        Confirmar.REESCRIBIR -> ConfirmarEnReunion("Volver a escribir la minuta", "NEXARA la escribe de nuevo y se pierden las correcciones que se hicieron a mano.", "Volver a escribir", onCerrar, onSi = ya(vm::regenerar))
        Confirmar.CANCELAR -> ConfirmarEnReunion(
            "Cancelar la reunión",
            (if (convocados > 0) "Les llega el aviso a ${if (convocados == 1) "1 persona" else "$convocados personas"}. " else "") + "No se puede volver a programar: se convoca otra.",
            "Cancelar la reunión",
            onCerrar,
            no = "No, dejarla",
            onSi = ya(vm::cancelarReunion),
        )
        Confirmar.BORRAR -> ConfirmarEnReunion("Borrar la grabación", "Se borran la grabación, su transcripción, las notas y la minuta. Los acuerdos ya guardados se quedan.", "Borrar para siempre", onCerrar, onSi = ya(vm::borrarGrabacion))
    }
}

private fun contextoDe(r: ReunionDetalleDto, s: ReunionDetalleUiState, local: GrabacionActiva.Estado): PanelReunion.Contexto =
    PanelReunion.contexto(r, s.grabacion, s.leer, s.hoy, conduce = s.puedeConducir, enVivo = local.activa && local.reunionId == r.id, puedeBorrar = s.puedeBorrar)

/** La reunión, sin ViewModel: así también se saca en captura. */
@Composable
internal fun ReunionDeCerca(
    s: ReunionDetalleUiState,
    local: GrabacionActiva.Estado,
    instante: Instant,
    acciones: AccionesReunion,
    permiso: PermisoMic = PermisoMic.LIBRE,
    datosAbiertos: Boolean = false,
    pie: @Composable BoxScope.() -> Unit = {},
) {
    val r = s.reunion
    if (r == null) {
        NxScreenScaffold {
            Box(Modifier.padding(16.dp)) {
                if (s.cargando) NxSkeletonList(itemCount = 5, itemHeight = 72.dp) else NxErrorBlock(s.error ?: "No se pudo abrir la reunión", onRetry = acciones.reintentar)
            }
        }
        return
    }
    val c = contextoDe(r, s, local)
    val g = s.grabacion
    val minuta = PanelReunion.minutaDe(g, s.leer)
    val aprobadaAt = PanelReunion.aprobadaAt(g, s.leer)
    val repartiendo = c.repartiendo || s.quedan != null
    val aprueba = c.porAprobar && c.conduce && c.existe
    val ocupado = s.ocupado != null
    val momento = PanelReunion.momento(r, g, s.partesEnTelefono)
    val panel = c.conduce && !s.grabacionNegada && hayPanelDeGrabacion(local, s)
    var asunto by rememberSaveable { mutableStateOf<String?>(null) }
    var correo by rememberSaveable { mutableStateOf(true) }
    var salioVisto by rememberSaveable { mutableStateOf<String?>(null) }

    val guardados: @Composable () -> Unit = {
        AcuerdosDeLaReunion(r.acuerdos.orEmpty(), registra = c.conduce && r.estado != "CANCELADA", s = s, acciones = acciones)
    }
    val datos: @Composable () -> Unit = { DatosReunion(r, s, porVenir = c.porVenir, acciones = acciones.datos, abiertosAlInicio = datosAbiertos) }
    val conQuien: (MinutaDto) -> List<Pair<String, String?>> = {
        if (aprueba) {
            s.propuestas.filter { it.incluir && it.tipo == "ACUERDO" }.map { it.descripcion to personaDe(it.responsableId, s)?.nombre }
        } else {
            r.acuerdos.orEmpty().filter { it.tipo == "ACUERDO" }.map { it.descripcion.orEmpty() to it.responsable?.nombre }
        }
    }
    val escuchar: @Composable (MinutaDto, Modifier) -> Unit = { m, mod -> BotonEscuchar({ PanelReunion.guionDeVoz(r.titulo ?: "Reunión", m, conQuien(m)) }, acciones.sinVoz, mod) }

    NxScreenScaffold {
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f).fillMaxWidth()) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp),
                ) {
                    item(key = "cabeza") { Cabeza(r, c, minuta, PanelReunion.duracionMin(r, g), acciones.menu) }
                    if (permiso != PermisoMic.LIBRE) item(key = "permiso") { PermisoMicrofonoCard(permiso == PermisoMic.NEGADO, acciones) }

                    // ── Lo que se dijo, o en qué va ──
                    if (panel) {
                        item(key = "grabacion") { GrabacionPanel(local, s, acciones.grabacion) }
                    }
                    if (minuta != null) {
                        item(key = "minuta") { LoQueSeDijo(minuta, asunto, bajando = s.ocupado == AccionReunion.PDF, onAsunto = { asunto = it }, onVerCompleta = acciones.verCompleta, onPdf = { acciones.pdf(it) }) }
                    } else if (!r.notas.isNullOrBlank()) {
                        item(key = "notas") {
                            NxGrupo(titulo = "Minuta") { Text(r.notas.trim(), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.padding(NxMedidas.MargenLateral)) }
                        }
                    } else {
                        PanelReunion.textoParaLector(s.leer)?.let { item(key = "en-que-va") { NotaDeReunion(it) } }
                    }
                    if (s.errorGrabacion != null) {
                        item(key = "error-minuta") { NxErrorBlock(s.errorGrabacion, onRetry = acciones.reintentarMinuta, solo = false) }
                    } else if (s.buscandoMinuta && minuta == null && r.notas.isNullOrBlank() && !c.porVenir) {
                        item(key = "buscando") { NxSkeletonList(itemCount = 2, itemHeight = 56.dp) }
                    }
                    PanelReunion.comoSalio(g?.reparto, aprobadaAt, instante)?.takeIf { salioVisto != g?.minutaAt.orEmpty() }?.let { a ->
                        item(key = "como-salio") { AvisoConAccion(a.texto, "Entendido", { salioVisto = g?.minutaAt.orEmpty() }, titulo = a.titulo, tono = a.tono) }
                    }

                    // ── Con la minuta por aprobar los acuerdos son los del borrador; después, los guardados ──
                    if (aprueba) {
                        if (!repartiendo) {
                            item(key = "por-aprobar") { AcuerdosPorAprobar(s.propuestas, asunto, s.falta?.first, { personaDe(it, s) }, acciones.porAprobar) }
                            item(key = "reparto") { ComoSeReparte(correo) { correo = it } }
                            item(key = "leerla") {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    minuta?.let { escuchar(it, Modifier.weight(1f)) }
                                    NxSecondaryButton(text = "Editar", onClick = acciones.editarMinuta, enabled = !ocupado, icon = Icons.Outlined.Edit, modifier = Modifier.weight(1f))
                                }
                            }
                        }
                        if (!r.acuerdos.isNullOrEmpty()) item(key = "acuerdos") { guardados() }
                        item(key = "datos") { datos() }
                    } else {
                        if (c.porAprobar) item(key = "borrador") { NotaDeReunion("Es un borrador: falta que la apruebe quien conduce la reunión.") }
                        val puedeRegistrar = c.conduce && r.estado != "CANCELADA" && !c.porVenir && !c.enVivo && momento != PanelReunion.Momento.ESCRIBIENDO
                        if (!r.acuerdos.isNullOrEmpty() || puedeRegistrar) item(key = "acuerdos") { guardados() }
                        if (c.porVenir) item(key = "datos") { datos() }
                        if (c.conduce && !panel && !s.grabacionNegada && momento == PanelReunion.Momento.SIN_MINUTA) {
                            item(key = "sin-minuta") {
                                SinMinuta(
                                    puedeGrabar = g?.disponible != false,
                                    yaPaso = !c.porVenir,
                                    // Con videollamada lo principal es entrar: ella sola se graba para su minuta.
                                    principal = r.videollamada != true,
                                    ocupado = ocupado,
                                    onGrabar = acciones.grabacion.grabar,
                                    onNotas = acciones.grabacion.usarNotas,
                                )
                            }
                        }
                        if (!c.porVenir) item(key = "datos") { datos() }
                        if (minuta != null && aprobadaAt != null) {
                            item(key = "aprobada") {
                                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    PanelReunion.quienAprobo((g?.aprobadaPor ?: s.leer?.aprobadaPor)?.nombre, aprobadaAt)?.let { NotaDeReunion(it) }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        escuchar(minuta, Modifier.weight(1f))
                                        NxSecondaryButton(text = "PDF", onClick = { acciones.pdf(null) }, enabled = !ocupado, loading = s.ocupado == AccionReunion.PDF, icon = Icons.Outlined.PictureAsPdf, modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                    }
                }
                pie()
            }
            // Se queda a la vista aunque se haya bajado hasta el final.
            s.avisoError?.let { Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { AvisoConAccion(it, "Cerrar", acciones.descartarAviso, tono = NxTone.Danger) } }
            if (aprueba) {
                DockAprobar(
                    quedan = s.quedan ?: 0.takeIf { c.repartiendo },
                    tardada = s.tardada,
                    falta = s.falta?.second,
                    aprobando = s.ocupado == AccionReunion.APROBAR || s.ocupado == AccionReunion.GUARDAR_ACUERDOS,
                    deshaciendo = s.ocupado == AccionReunion.DESHACER,
                    ocupado = ocupado,
                    guardarEnVezDeAprobar = if (s.servidorAnterior) MinutaRules.textoGuardar(s.propuestas) else null,
                    onAprobar = { acciones.aprobar(correo) },
                    onDeshacer = acciones.deshacer,
                )
            }
        }
    }
}

/** Qué es, en qué va y lo que se le puede hacer. */
@Composable
private fun Cabeza(r: ReunionDetalleDto, c: PanelReunion.Contexto, minuta: MinutaDto?, duracionMin: Int?, onMenu: (PanelReunion.Accion) -> Unit) {
    // De una llamada sin minuta no hay hoja que bajar ni nada que editar.
    val acciones = if (r.medio == "LLAMADA" && minuta == null && r.notas.isNullOrBlank()) emptyList() else PanelReunion.acciones(c)
    var menu by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (minuta != null) PresenciaAsistente(talla = 28.dp, quieta = true) else SelloReunion(r.medio, lado = 28.dp)
            Text(
                when {
                    minuta != null -> if (c.porAprobar) "Borrador de NEXARA" else "Minuta"
                    r.medio == "LLAMADA" -> "Llamada"
                    else -> "Reunión"
                },
                style = MaterialTheme.typography.labelLarge,
                color = NxColors.Muted,
                modifier = Modifier.weight(1f),
            )
            ChipDeReunion(PanelReunion.insignia(c))
            if (acciones.isNotEmpty()) {
                Box {
                    IconButton(onClick = { menu = true }, modifier = Modifier.size(NxMedidas.Tactil)) { Icon(Icons.Outlined.MoreHoriz, contentDescription = "Más de esta reunión", tint = NxColors.Fg2) }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        acciones.forEach { a ->
                            val color = if (a.peligro) NxTone.Danger.fg() else NxColors.Slate
                            DropdownMenuItem(
                                text = { Text(PanelReunion.etiqueta(a, conMinuta = minuta != null || !r.notas.isNullOrBlank()), color = color) },
                                leadingIcon = { Icon(iconoDe(a), contentDescription = null, tint = if (a.peligro) color else NxColors.Fg2) },
                                onClick = { menu = false; onMenu(a) },
                            )
                        }
                    }
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(ReunionesRules.titulo(ReunionDto(tipo = r.tipo, titulo = r.titulo)), style = MaterialTheme.typography.headlineSmall, color = NxColors.Slate, modifier = Modifier.semantics { heading() })
            Text(PanelReunion.linea(c.dia, r.horaInicio, c.hoy, duracionMin, r.medio, minuta?.let { it.fuente ?: "" }), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        }
        CarasReunion(r.asistentes.orEmpty().mapNotNull { it.user })
    }
}

private fun iconoDe(a: PanelReunion.Accion): ImageVector = when (a) {
    PanelReunion.Accion.PDF -> Icons.Outlined.PictureAsPdf
    PanelReunion.Accion.EDITAR -> Icons.Outlined.Edit
    PanelReunion.Accion.CORREO -> Icons.Outlined.MailOutline
    PanelReunion.Accion.TRANSCRIPCION -> Icons.Outlined.Description
    PanelReunion.Accion.NOTAS -> Icons.Outlined.Layers
    PanelReunion.Accion.REESCRIBIR -> Icons.Outlined.History
    PanelReunion.Accion.REALIZADA -> Icons.Outlined.CheckCircle
    PanelReunion.Accion.CANCELAR -> Icons.Outlined.Block
    PanelReunion.Accion.BORRAR -> Icons.Outlined.Delete
}

/** Los acuerdos ya guardados de la reunión (`AcuerdosGuardados.tsx`). */
@Composable
private fun AcuerdosDeLaReunion(lista: List<AcuerdoDto>, registra: Boolean, s: ReunionDetalleUiState, acciones: AccionesReunion) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        NxGrupo(titulo = "Acuerdos") {
            if (lista.isEmpty()) {
                Text("No quedó nada registrado de esta reunión.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(NxMedidas.MargenLateral))
            }
            lista.forEachIndexed { i, a ->
                FilaAcuerdo(
                    a = a,
                    mueve = registra || (s.miId != null && (a.responsableId ?: a.responsable?.id) == s.miId),
                    conduce = registra,
                    ocupado = s.moviendo == a.id,
                    bloqueado = s.ocupado != null,
                    onMover = { o -> acciones.mover(a, o) },
                    onActividad = { acciones.crearActividad(a) },
                    onCorregir = { acciones.corregirAcuerdo(a) },
                    onAbrirActividad = acciones.abrirActividad,
                    separador = i < lista.lastIndex,
                )
            }
        }
        if (registra) NxTextButton(text = "Registrar", onClick = acciones.registrar, icon = Icons.Filled.Add)
    }
}

@Composable
private fun PermisoMicrofonoCard(negado: Boolean, a: AccionesReunion) {
    NxCard(color = if (negado) NxColors.WarningSoft else NxColors.InfoSoft, borderColor = (if (negado) NxColors.Warning else NxColors.Info).copy(alpha = 0.3f)) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (negado) "El micrófono está bloqueado para NEXARA" else "NEXARA necesita tu micrófono para grabar la reunión", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(
                if (negado) {
                    "Para grabar, permítelo en Ajustes: Permisos › Micrófono › Permitir. Luego vuelve aquí y toca «Comenzar a grabar»."
                } else {
                    "Sirve para tomar la minuta. El audio se pasa a texto en nuestro servidor y se borra en cuanto se transcribe. Después sale el aviso de Android: solo se pide una vez."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxPrimaryButton(text = if (negado) "Abrir ajustes" else "Permitir micrófono", onClick = if (negado) a.abrirAjustes else a.permitirMicrofono, modifier = Modifier.weight(1f).heightIn(min = 52.dp))
                NxSecondaryButton(text = "Ahora no", onClick = a.ahoraNo, modifier = Modifier.heightIn(min = 52.dp))
            }
        }
    }
}

/** Quién es, buscando donde haya: el equipo, los convocados, quien conduce o lo que dijo la minuta. */
private fun personaDe(id: Long?, s: ReunionDetalleUiState): PersonaBreveDto? {
    if (id == null) return null
    val r = s.reunion
    val acuerdos = s.grabacion?.minuta?.acuerdos.orEmpty()
    return s.personas.find { it.id == id }
        ?: r?.asistentes.orEmpty().find { it.userId == id }?.user
        ?: r?.facilitador?.takeIf { it.id == id }
        ?: acuerdos.flatMap { listOfNotNull(it.responsable) + it.responsableCandidatos.orEmpty() }.find { it.id == id }?.let { PersonaBreveDto(id = id, nombre = it.nombre) }
}

private fun abrirAjustes(ctx: Context) {
    runCatching {
        ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
