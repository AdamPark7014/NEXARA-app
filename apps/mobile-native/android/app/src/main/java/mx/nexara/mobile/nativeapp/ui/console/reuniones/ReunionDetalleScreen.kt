package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddTask
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity
import mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

private enum class HojaDetalle { NINGUNA, ASISTENCIA, ACUERDO, INVITADOS, TEXTO, CERRAR, EDITAR_MINUTA, CLIENTE, RESUMEN }
private enum class Confirmar { NINGUNA, CANCELAR, REGENERAR, ENVIAR, BORRAR }
private enum class PermisoMic { LIBRE, EXPLICAR, NEGADO }

/**
 * Una reunión: cuándo, quién va, la agenda, los acuerdos y su acta. Quien conduce (`canLeadMeetings` de la web) además
 * graba con el micrófono, pasa lista, registra acuerdos, enciende la videollamada, cierra o cancela la junta y trabaja
 * la minuta que escribe la IA. Lo que el servidor niegue (403) se enseña tal cual.
 */
@Composable
fun ReunionDetalleScreen(reunionId: Long, vm: ReunionDetalleViewModel = viewModel(), onCambio: () -> Unit = {}) {
    val s by vm.state.collectAsState()
    val local by GrabacionActiva.estado.collectAsState()
    val ctx = LocalContext.current
    val haptics = rememberNxHaptics()
    val snackbar = rememberNxSnackbarHostState()
    var hoja by remember { mutableStateOf(HojaDetalle.NINGUNA) }
    var confirmar by remember { mutableStateOf(Confirmar.NINGUNA) }
    var estadoDe by remember { mutableStateOf<AcuerdoDto?>(null) }
    var responsableDe by remember { mutableStateOf<Int?>(null) }
    var permiso by rememberSaveable { mutableStateOf(PermisoMic.LIBRE) }

    LaunchedEffect(reunionId) { vm.cargar(reunionId) }
    LaunchedEffect(s.mensaje) {
        s.mensaje?.let {
            snackbar.showSnackbar(it)
            vm.descartarMensaje()
            onCambio()
        }
    }
    // La grabación terminó de subirse y concluyó: la lista de reuniones se entera.
    LaunchedEffect(local.fase) { if (local.fase == GrabacionActiva.Fase.CONCLUIDA) onCambio() }
    // Para ver los nombres de los responsables de la minuta hace falta el equipo.
    LaunchedEffect(s.propuestas.isNotEmpty()) { if (s.propuestas.isNotEmpty() && s.personas.isEmpty()) vm.cargarPersonas() }

    // Si se fue a Ajustes a permitir el micrófono y regresa, el aviso de «bloqueado» se quita solo.
    val dueno = LocalLifecycleOwner.current
    DisposableEffect(dueno) {
        val observador = LifecycleEventObserver { _, evento ->
            if (evento == Lifecycle.Event.ON_RESUME && permiso == PermisoMic.NEGADO &&
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            ) {
                permiso = PermisoMic.LIBRE
            }
        }
        dueno.lifecycle.addObserver(observador)
        onDispose { dueno.lifecycle.removeObserver(observador) }
    }

    // ── Permiso del micrófono: se explica antes del aviso del sistema y, si se niega, se manda a Ajustes. ──
    val pedirNotificaciones = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    val pedirMicrofono = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) {
            permiso = PermisoMic.LIBRE
            // El aviso fijo de «grabando» necesita el permiso de notificaciones en Android 13+; si se niega, graba igual.
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                pedirNotificaciones.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            vm.iniciarGrabacion()
        } else {
            permiso = PermisoMic.NEGADO
        }
    }
    val grabar: () -> Unit = {
        haptics.tick()
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            permiso = PermisoMic.LIBRE
            vm.iniciarGrabacion()
        } else if (permiso == PermisoMic.NEGADO) {
            // Ya se negó: el sistema no vuelve a preguntar, solo Ajustes.
            permiso = PermisoMic.NEGADO
        } else {
            permiso = PermisoMic.EXPLICAR
        }
    }

    s.pdf?.let { archivo ->
        PdfViewerScreen(file = archivo, title = s.tituloPdf, onClose = vm::cerrarPdf)
        return
    }

    NxScreenScaffold {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val r = s.reunion
            if (r == null) {
                item(key = "carga") {
                    if (s.cargando) {
                        NxSkeletonList(itemCount = 3, itemHeight = 96.dp)
                    } else {
                        NxEmptyState(title = s.error ?: "No se pudo abrir la reunión", subtitle = "", actionLabel = "Reintentar", onAction = vm::reintentar, icon = IconosModulo.Reuniones)
                    }
                }
                return@LazyColumn
            }
            val abierta = r.estado != "REALIZADA" && r.estado != "CANCELADA"
            val conduce = s.puedeConducir
            val resumen = ReunionDto(tipo = r.tipo, titulo = r.titulo, estado = r.estado)

            item(key = "cabeza") {
                MoreTarjeta {
                    Text(ReunionesRules.titulo(resumen), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                    Text(ReunionesRules.cuando(r.fecha, r.horaInicio), style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
                    NxStatusChip(
                        ReunionesRules.ESTADO[r.estado] ?: "—",
                        when (r.estado) { "REALIZADA" -> NxTone.Success; "PROGRAMADA" -> NxTone.Info; else -> NxTone.Neutral },
                    )
                    Text("De qué es: ${ReunionesRules.deQueEsDetalle(r.deQueEs)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    r.facilitador?.nombre?.let { Text("Conduce: $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
                }
            }
            r.id?.let { rid ->
                item(key = "corregir") {
                    CorregirBoton(
                        modulo = ModuloCorreccion.REUNION,
                        registro = rid.toString(),
                        version = r.estado,
                        onHecho = {
                            vm.reintentar()
                            onCambio()
                        },
                    )
                }
            }
            s.avisoError?.let { aviso ->
                item(key = "aviso") { Banner(aviso, onCerrar = vm::descartarAviso) }
            }
            if (conduce && r.estado != "CANCELADA") {
                if (permiso != PermisoMic.LIBRE) {
                    item(key = "permiso") {
                        PermisoMicrofonoCard(
                            negado = permiso == PermisoMic.NEGADO,
                            onPermitir = { pedirMicrofono.launch(Manifest.permission.RECORD_AUDIO) },
                            onAhoraNo = { permiso = PermisoMic.LIBRE },
                            onAjustes = { abrirAjustes(ctx) },
                        )
                    }
                }
                if (!s.grabacionNegada) {
                    item(key = "grabacion") {
                        GrabacionPanel(
                            local = local,
                            s = s,
                            acciones = AccionesGrabacion(
                                grabar = grabar,
                                pausar = vm::pausar,
                                reanudar = vm::reanudar,
                                terminar = { haptics.exito(); vm.terminar() },
                                salirSinEsperar = vm::salirSinEsperar,
                                concluirConLoGrabado = vm::concluirConLoGrabado,
                                subirPendientes = vm::subirPendientes,
                                dejarSubida = vm::dejarSubidaParaDespues,
                                regenerar = { confirmar = Confirmar.REGENERAR },
                                borrar = { confirmar = Confirmar.BORRAR },
                                pegarTexto = { hoja = HojaDetalle.TEXTO },
                            ),
                        )
                    }
                    s.errorGrabacion?.let { err ->
                        item(key = "err-grab") {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(err, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                                NxTextButton(text = "Reintentar", onClick = vm::reintentarGrabacion)
                            }
                        }
                    }
                }
            }
            // Videollamada.
            if (r.id != null && abierta && (r.videollamada == true || (s.videollamadasActivas && (conduce || s.clientesInvitables.isNotEmpty())))) {
                item(key = "video") {
                    VideollamadaBloque(
                        r,
                        conduce,
                        s,
                        onEntrar = { ctx.startActivity(LlamadaActivity.reunion(ctx, r.id)) },
                        onAlternar = { haptics.tick(); vm.alternarVideollamada() },
                        onCopiar = { copiar(ctx, it) },
                        onCompartir = { compartir(ctx, it) },
                        onInvitarCliente = { hoja = HojaDetalle.CLIENTE },
                    )
                }
            }
            s.resumenCliente?.let { v ->
                item(key = "resumen-cliente") { ResumenClienteBloque(v, s.resumenCarril) { vm.corregirResumen(); hoja = HojaDetalle.RESUMEN } }
            }
            // Conducir: lista, acuerdos, invitados, cerrar, cancelar.
            if (conduce && r.estado != "CANCELADA") {
                item(key = "conducir") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxSecondaryButton(text = if (r.estado == "REALIZADA") "Pasar lista" else "Quién va", onClick = { vm.cargarPersonas(); hoja = HojaDetalle.ASISTENCIA }, icon = Icons.Outlined.Groups, modifier = Modifier.weight(1f).heightIn(min = 52.dp))
                            NxSecondaryButton(text = "Registrar acuerdo", onClick = { vm.cargarPersonas(); hoja = HojaDetalle.ACUERDO }, icon = Icons.Outlined.AddTask, modifier = Modifier.weight(1f).heightIn(min = 52.dp))
                        }
                        NxSecondaryButton(text = "Invitados de fuera", onClick = { hoja = HojaDetalle.INVITADOS }, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
                        if (r.estado == "PROGRAMADA") {
                            NxPrimaryButton(text = "Marcar como realizada", onClick = { hoja = HojaDetalle.CERRAR }, enabled = s.ocupado == null, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
                            NxTextButton(text = "Cancelar la reunión", onClick = { confirmar = Confirmar.CANCELAR }, enabled = s.ocupado == null, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            }
            // Minuta de la IA.
            val g = s.grabacion
            if (conduce && g?.estado == "LISTA" && g.minuta != null) {
                item(key = "minuta") {
                    MinutaSeccion(
                        g = g,
                        s = s,
                        nombreDe = { id -> nombreDe(id, s, r) },
                        acciones = AccionesMinuta(
                            verPdf = vm::verMinutaPdf,
                            enviar = { confirmar = Confirmar.ENVIAR },
                            corregir = { hoja = HojaDetalle.EDITAR_MINUTA },
                            regenerar = { confirmar = Confirmar.REGENERAR },
                            verTranscripcion = vm::verTranscripcion,
                            borrar = { confirmar = Confirmar.BORRAR },
                            elegirResponsable = { i -> vm.cargarPersonas(); responsableDe = i },
                            cambiarPropuesta = vm::cambiarPropuesta,
                            guardarPropuestas = { haptics.exito(); vm.guardarPropuestas() },
                        ),
                    )
                }
            } else if (g?.estado == "LISTA" && !conduce) {
                // Quien no conduce solo ve el acta en PDF.
            }
            if (r.estado == "REALIZADA" && (!conduce || g?.minuta == null)) {
                item(key = "acta") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxPrimaryButton(text = "Ver el acta (PDF)", onClick = vm::verActa, loading = s.ocupado == AccionReunion.PDF, enabled = s.ocupado == null, icon = Icons.Outlined.PictureAsPdf)
                    }
                }
            }
            r.agenda?.trim()?.takeIf { it.isNotEmpty() }?.let { agenda ->
                item(key = "agenda") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        MoreCabecera(titulo = "Agenda")
                        MoreTarjeta { Text(agenda, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                    }
                }
            }
            val personas = r.asistentes.orEmpty().mapNotNull { a -> a.user?.nombre?.let { n -> if (a.asistio == false && r.estado == "REALIZADA") "$n (no asistió)" else n } }
            val externos = r.invitadosExternos.orEmpty().mapNotNull { i -> i.nombre?.let { n -> listOfNotNull(n, i.empresa?.takeIf { it.isNotBlank() }, i.puesto?.takeIf { it.isNotBlank() }).joinToString(" · ") } }
            if (personas.isNotEmpty() || externos.isNotEmpty()) {
                item(key = "quienes") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        MoreCabecera(titulo = "Participantes", trailing = "${personas.size + externos.size}")
                        MoreTarjeta {
                            personas.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                            if (externos.isNotEmpty()) {
                                Text("Invitados de fuera", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                                externos.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                            }
                        }
                    }
                }
            }
            val acuerdos = ReunionesRules.ordenarAcuerdos(r.acuerdos.orEmpty())
            if (acuerdos.isNotEmpty()) {
                item(key = "cab-acuerdos") { MoreCabecera(titulo = "Acuerdos", trailing = "${acuerdos.size}") }
                items(acuerdos, key = { "a${it.id}" }) { a ->
                    MoreTarjeta {
                        TarjetaAcuerdoCuerpo(a)
                        if (conduce && a.id != null && r.estado != "CANCELADA") {
                            NxTextButton(text = "Cambiar estado", onClick = { estadoDe = a }, enabled = s.ocupado == null)
                        }
                    }
                }
            }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }

    // ── Hojas y confirmaciones ───────────────────────────────────────────────────────────────────
    val r = s.reunion
    if (r != null) {
        when (hoja) {
            HojaDetalle.ASISTENCIA -> HojaAsistencia(r, s, onCargarPersonas = vm::cargarPersonas, onDismiss = { hoja = HojaDetalle.NINGUNA }, onGuardar = { vm.pasarLista(it); hoja = HojaDetalle.NINGUNA })
            HojaDetalle.ACUERDO -> HojaAcuerdoManual(s, onCargarPersonas = vm::cargarPersonas, onDismiss = { hoja = HojaDetalle.NINGUNA }, onGuardar = { vm.agregarAcuerdo(it); hoja = HojaDetalle.NINGUNA })
            HojaDetalle.INVITADOS -> HojaInvitados(r.invitadosExternos.orEmpty(), s, onDismiss = { hoja = HojaDetalle.NINGUNA }, onGuardar = { vm.guardarInvitados(it); hoja = HojaDetalle.NINGUNA })
            HojaDetalle.TEXTO -> HojaPegarTexto(s, onDismiss = { hoja = HojaDetalle.NINGUNA }, onEnviar = { vm.minutaDesdeTexto(it); hoja = HojaDetalle.NINGUNA })
            HojaDetalle.CERRAR -> HojaCerrar(s, onDismiss = { hoja = HojaDetalle.NINGUNA }, onCerrar = { vm.cerrarReunion(it); hoja = HojaDetalle.NINGUNA })
            HojaDetalle.EDITAR_MINUTA -> s.grabacion?.minuta?.let { m ->
                HojaEditarMinuta(m, s, onDismiss = { hoja = HojaDetalle.NINGUNA }, onGuardar = { e -> vm.editarMinuta(MinutaRules.cuerpoDeEdicion(e)) { hoja = HojaDetalle.NINGUNA } })
            }
            HojaDetalle.CLIENTE -> HojaInvitarCliente(
                clientes = s.clientesInvitables,
                enviando = s.ocupado == AccionReunion.CLIENTE,
                error = s.avisoError,
                onDismiss = { hoja = HojaDetalle.NINGUNA },
                onInvitar = { clienteId -> haptics.tick(); vm.invitarCliente(clienteId) { hoja = HojaDetalle.NINGUNA } },
            )
            HojaDetalle.RESUMEN -> s.resumenCliente?.let { v ->
                HojaResumenCliente(
                    v = v,
                    guardia = s.resumenGuardia,
                    enviando = s.ocupado == AccionReunion.RESUMEN,
                    error = s.avisoError,
                    onDismiss = { hoja = HojaDetalle.NINGUNA },
                    onCorregir = vm::corregirResumen,
                    onMandar = { texto, confirmar -> haptics.tick(); vm.mandarResumen(texto, confirmar) { hoja = HojaDetalle.NINGUNA } },
                )
            }
            HojaDetalle.NINGUNA -> Unit
        }
    }
    estadoDe?.let { a ->
        HojaEstadoAcuerdo(actual = a.estado, onDismiss = { estadoDe = null }, onElegir = { nuevo ->
            a.id?.let { id -> if (nuevo != a.estado) vm.cambiarEstadoAcuerdo(id, nuevo) }
            estadoDe = null
        })
    }
    responsableDe?.let { i ->
        HojaPersonas(
            titulo = "Responsable del acuerdo",
            personas = s.personas,
            elegidas = setOfNotNull(s.propuestas.getOrNull(i)?.responsableId),
            varias = false,
            onDismiss = { responsableDe = null },
            onConfirmar = { ids ->
                val nuevo = ids.firstOrNull()
                vm.cambiarPropuesta(i) { it.copy(responsableId = nuevo) }
                responsableDe = null
            },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = vm::cargarPersonas,
        )
    }
    s.transcripcion?.let { HojaTranscripcion(it, onDismiss = vm::cerrarTranscripcion) }

    when (confirmar) {
        Confirmar.CANCELAR -> Confirmacion("¿Cancelar la reunión?", "Se marca como cancelada y ya no se puede grabar ni cerrar.", "Cancelar la reunión", { confirmar = Confirmar.NINGUNA }) { vm.cancelarReunion() }
        Confirmar.REGENERAR -> Confirmacion(
            "¿Volver a escribir la minuta?",
            if (s.grabacion?.minuta?.editadaAt != null) "Se pierden las correcciones que hiciste a mano." else "La IA la escribe otra vez con la misma grabación.",
            "Volver a escribirla",
            { confirmar = Confirmar.NINGUNA },
        ) { vm.regenerar() }
        Confirmar.ENVIAR -> Confirmacion("¿Enviar la minuta por correo?", "Se manda el PDF a las personas convocadas que tienen correo.", "Enviar", { confirmar = Confirmar.NINGUNA }) { vm.enviarMinuta() }
        Confirmar.BORRAR -> Confirmacion("¿Borrar la grabación?", "Se borran el audio, la transcripción y la minuta. No se puede deshacer.", "Borrar", { confirmar = Confirmar.NINGUNA }) { vm.borrarGrabacion() }
        Confirmar.NINGUNA -> Unit
    }
}

@Composable
private fun Confirmacion(titulo: String, texto: String, boton: String, alCerrar: () -> Unit, alConfirmar: () -> Unit) {
    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text(titulo) },
        text = { Text(texto) },
        confirmButton = { TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { alCerrar(); alConfirmar() }) { Text(boton) } },
        dismissButton = { TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = alCerrar) { Text("Mejor no") } },
    )
}

@Composable
private fun Banner(texto: String, onCerrar: () -> Unit) {
    NxCard(color = NxColors.DangerSoft, borderColor = NxColors.Danger.copy(alpha = 0.35f)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
            TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = onCerrar) { Text("Cerrar") }
        }
    }
}

@Composable
private fun PermisoMicrofonoCard(negado: Boolean, onPermitir: () -> Unit, onAhoraNo: () -> Unit, onAjustes: () -> Unit) {
    NxCard(color = if (negado) NxColors.WarningSoft else NxColors.InfoSoft, borderColor = (if (negado) NxColors.Warning else NxColors.Info).copy(alpha = 0.3f)) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                if (negado) "El micrófono está bloqueado para NEXARA" else "NEXARA necesita tu micrófono para grabar la reunión",
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
            )
            Text(
                if (negado) {
                    "Para grabar, permítelo en Ajustes: Permisos › Micrófono › Permitir. Luego vuelve aquí y toca «Grabar reunión»."
                } else {
                    "Sirve para tomar la minuta. El audio se pasa a texto en nuestro servidor y se borra en cuanto se transcribe. Después sale el aviso de Android: solo se pide una vez."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (negado) {
                    NxPrimaryButton(text = "Abrir ajustes", onClick = onAjustes, modifier = Modifier.weight(1f))
                } else {
                    NxPrimaryButton(text = "Permitir micrófono", onClick = onPermitir, modifier = Modifier.weight(1f))
                }
                NxSecondaryButton(text = "Ahora no", onClick = onAhoraNo)
            }
        }
    }
}

@Composable
internal fun VideollamadaBloque(
    r: ReunionDetalleDto,
    conduce: Boolean,
    s: ReunionDetalleUiState,
    onEntrar: () -> Unit,
    onAlternar: () -> Unit,
    onCopiar: (String) -> Unit,
    onCompartir: (String) -> Unit,
    onInvitarCliente: () -> Unit,
) {
    val encendida = r.videollamada == true
    val enlace = r.salaCodigo?.takeIf { it.isNotBlank() }?.let { "https://nexara.com.mx/sala/$it" }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (encendida) {
            NxPrimaryButton(text = "Entrar a la videollamada", onClick = onEntrar, icon = Icons.Outlined.Videocam, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            if (enlace != null) {
                NxCard {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Enlace para invitados de fuera", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                        Text(enlace, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                        Text(
                            "El link vale solo el día de la reunión; los de fuera esperan a que alguien de dentro los deje pasar.",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxSecondaryButton(text = "Copiar", onClick = { onCopiar(enlace) }, icon = Icons.Outlined.ContentCopy, modifier = Modifier.weight(1f))
                            NxSecondaryButton(text = "Compartir", onClick = { onCompartir(enlace) }, icon = Icons.Outlined.Share, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        } else if (conduce) {
            NxSecondaryButton(
                text = "Iniciar videollamada",
                onClick = onAlternar,
                enabled = s.ocupado == null,
                loading = s.ocupado == AccionReunion.VIDEO,
                icon = Icons.Outlined.Videocam,
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
            )
            NxInfoNote("La videollamada queda ligada a esta reunión: entran los convocados desde la app y los de fuera con un enlace.")
        }
        if (s.clientesInvitables.isNotEmpty()) {
            NxSecondaryButton(text = "Invitar cliente", onClick = onInvitarCliente, enabled = s.ocupado == null, icon = Icons.Outlined.PersonAdd, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
        }
        s.invitacion?.let { v ->
            Text(LlamadaTextos.avisoDeInvitacion(v), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        }
        if (encendida && conduce) {
            NxTextButton(text = "Quitar la videollamada", onClick = onAlternar, enabled = s.ocupado == null, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun TarjetaAcuerdoCuerpo(a: AcuerdoDto) {
    val vencido = a.vencido == true && a.estado != "CUMPLIDO" && a.estado != "CANCELADO"
    val tipo = a.tipo?.takeIf { it != "ACUERDO" }?.let { MinutaRules.TIPO_ETIQUETA[it] }
    if (tipo != null) Text(tipo, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
    Text(a.descripcion?.trim().orEmpty().ifEmpty { "Acuerdo sin descripción" }, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
    Text(
        listOfNotNull(a.responsable?.nombre, ReunionesRules.ESTADO_ACUERDO[a.estado], ReunionesRules.plazo(a)).joinToString(" · "),
        style = MaterialTheme.typography.labelMedium,
        color = if (vencido) NxTone.Danger.fg() else NxColors.Muted,
    )
}

/** El nombre de una persona por su id, buscando donde haya: el equipo, los convocados o lo que dijo la minuta. */
private fun nombreDe(id: Long?, s: ReunionDetalleUiState, r: ReunionDetalleDto): String? {
    if (id == null) return null
    s.personas.firstOrNull { it.id == id }?.nombre?.let { return it }
    r.asistentes.orEmpty().firstOrNull { it.userId == id }?.user?.nombre?.let { return it }
    if (r.facilitador?.id == id) r.facilitador.nombre?.let { return it }
    s.grabacion?.minuta?.acuerdos.orEmpty().firstOrNull { it.responsable?.id == id }?.responsable?.nombre?.let { return it }
    return null
}

private fun abrirAjustes(ctx: Context) {
    runCatching {
        ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

private fun copiar(ctx: Context, texto: String) {
    runCatching {
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("Enlace de la videollamada", texto))
    }
}

private fun compartir(ctx: Context, texto: String) {
    runCatching {
        val i = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "Entra a la videollamada de la reunión: $texto")
        ctx.startActivity(Intent.createChooser(i, "Compartir enlace").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
