package mx.nexara.mobile.nativeapp.ui.console.comidas

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.BorderStroke
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirRules
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccessTime
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ComidaEquipoDto
import mx.nexara.mobile.nativeapp.data.api.ComidaFilaDto
import mx.nexara.mobile.nativeapp.data.api.ComidaMiDiaDto
import mx.nexara.mobile.nativeapp.data.api.ComidaRegistroDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ComidasRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.activities.SoftNote
import mx.nexara.mobile.nativeapp.ui.console.activities.ToneChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

private data class RegistroEnCurso(val momento: String, val aDestiempo: Boolean)

/**
 * Pestaña «Comidas» de Asistencias — paridad con ComidasPanel.tsx:
 * tu salida y regreso con foto (todos menos dirección) y, para jefes, las
 * comidas de su gente con aprobación de las que fueron fuera de 15:00 a 16:00
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ComidasPanel(
    modifier: Modifier = Modifier,
    /** Día que se consulta (`yyyy-MM-dd`); null = hoy. Lo manda el selector de Asistencias. */
    fecha: String? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { ComidasRepository(context) }
    val scope = rememberCoroutineScope()

    var mi by remember { mutableStateOf<ComidaMiDiaDto?>(null) }
    var equipo by remember { mutableStateOf<ComidaEquipoDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var avisoIcon by remember { mutableStateOf<ImageVector>(NxGlyph.DONE.icon) }
    var reload by remember { mutableIntStateOf(0) }
    var offsetMs by remember { mutableLongStateOf(0L) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var filtro by remember { mutableStateOf(ComidasRules.Filtro.TODOS) }

    var registro by remember { mutableStateOf<RegistroEnCurso?>(null) }
    var camaraAbierta by remember { mutableStateOf(false) }
    var eligeLugar by remember { mutableStateOf(false) }
    var enOficina by remember { mutableStateOf(true) }
    var motivoFuera by remember { mutableStateOf("") }
    var foto by remember { mutableStateOf<GeoPhoto?>(null) }
    var pideMotivo by remember { mutableStateOf(false) }
    var motivo by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var registroError by remember { mutableStateOf<String?>(null) }

    var revisando by remember { mutableStateOf<Pair<ComidaFilaDto, Boolean>?>(null) }
    var visor by remember { mutableStateOf<Pair<String, String>?>(null) }

    LaunchedEffect(reload, fecha) {
        loading = true
        var fallo: String? = null
        try {
            val dia = withContext(Dispatchers.IO) { repo.miDia() }
            mi = dia
            offsetMs = ComidasRules.offsetMs(dia.ahora, System.currentTimeMillis())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            fallo = e.toUserMessage("No se pudieron cargar las comidas")
        }
        try {
            // Antes siempre pedía hoy: con el selector de Asistencias en otro día
            // la lista del equipo contradecía a la fecha de arriba.
            equipo = withContext(Dispatchers.IO) { repo.equipo(fecha) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            fallo = fallo ?: e.toUserMessage("No se pudieron cargar las comidas")
        }
        error = fallo
        loading = false
    }

    // La tarjeta sabe si ya es a destiempo sin recargar: reloj del servidor cada 30 s.
    LaunchedEffect(Unit) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(30_000)
        }
    }

    LaunchedEffect(aviso) {
        if (aviso != null) {
            delay(6_000)
            aviso = null
        }
    }

    val serverNow = nowMs + offsetMs
    val dia = mi
    val eq = equipo
    val tieneEquipo = eq != null && eq.alcance != "propio"
    val filas = ComidasRules.filtrar(eq?.filas.orEmpty(), filtro)

    fun empezar(momento: String, aDestiempo: Boolean) {
        registro = RegistroEnCurso(momento, aDestiempo)
        pideMotivo = aDestiempo
        motivo = ""
        registroError = null
        foto = null
        motivoFuera = ""
        eligeLugar = true
    }

    fun cerrarRegistro() {
        registro = null
        foto = null
        camaraAbierta = false
        eligeLugar = false
        registroError = null
    }

    fun registrar() {
        val r = registro ?: return
        val f = foto ?: return
        val texto = motivo.trim()
        if (pideMotivo && !ComidasRules.justificacionValida(texto)) {
            registroError = "Escribe por qué (al menos ${ComidasRules.MIN_JUSTIFICACION} letras): tu jefe lo revisará."
            return
        }
        scope.launch {
            enviando = true
            registroError = null
            try {
                val hora = ComidasRules.ahoraIso()
                val enviado = withContext(Dispatchers.IO) {
                    val tipo = ComidasRules.fotoTipo(enOficina)
                    val fuera = motivoFuera.takeUnless { enOficina }
                    if (r.momento == ComidasRules.SALIDA) {
                        repo.registrarSalida(hora, f.dataUrl, texto, tipo, fuera)
                    } else {
                        repo.registrarRegreso(hora, f.dataUrl, texto, tipo, fuera)
                    }
                }
                if (enviado) {
                    avisoIcon = NxGlyph.DONE.icon
                    aviso = ComidasRules.mensajeRegistro(r.momento, pideMotivo)
                } else {
                    avisoIcon = Icons.Outlined.CloudOff
                    aviso = "Sin conexión: tu registro se enviará en cuanto vuelva la red."
                }
                cerrarRegistro()
                reload++
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val msg = e.toUserMessage("No se pudo registrar tu comida")
                if (ComidasRules.pideMotivoPorError(msg)) pideMotivo = true
                registroError = msg
            } finally {
                enviando = false
            }
        }
    }

    NxPullToRefreshBox(
        isRefreshing = loading,
        onRefresh = { reload++ },
        modifier = modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().nxFondoDePantalla(),
            contentPadding = PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            // Sin nada que enseñar, el error ocupa la pantalla; con datos, es un aviso encima de ellos.
            val hayDatos = dia != null || eq != null
            error?.let { msg ->
                item {
                    if (hayDatos) {
                        NxRefreshErrorBanner(message = msg, onRetry = { reload++ })
                    } else {
                        NxErrorState(message = msg, onRetry = { reload++ })
                    }
                }
            }
            aviso?.let { item { SoftNote(text = it, color = CoreActivityRules.VERDE, icon = avisoIcon) } }

            if (loading && !hayDatos) {
                item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
            }

            if (dia?.debeRegistrar == true) {
                item {
                    MiComidaCard(
                        mi = dia,
                        serverNowMs = serverNow,
                        onRegistrar = ::empezar,
                        onVerFoto = { url, titulo -> visor = url to titulo },
                    )
                }
                item(key = "corregir-comida") {
                    val hoy = CoreActivityKinds.todayInMexico()
                    CorregirBoton(
                        modulo = ModuloCorreccion.COMIDA,
                        registro = hoy,
                        dias = CorregirRules.dias(hoy),
                        etiqueta = "Corregir mi comida",
                        onHecho = { reload++ },
                    )
                }
            }

            if (tieneEquipo && eq != null) {
                item {
                    NxSectionTitle(
                        title = "Comidas de tu equipo",
                        subtitle = (if (eq.alcance == "todo") "Toda la empresa." else "Personas a tu cargo.") +
                            " " + ComidasRules.ventanasDelEquipo(eq.decide),
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
                val pendientes = eq.resumen?.pendientes ?: 0
                if (pendientes > 0) {
                    item {
                        SoftNote(
                            text = "Tienes $pendientes ${if (pendientes == 1) "comida fuera de horario por aprobar" else "comidas fuera de horario por aprobar"}.",
                            color = CoreActivityRules.NARANJA,
                            icon = NxGlyph.WAITING.icon,
                        )
                    }
                }
                item {
                    // Los filtros llegan al borde de la pantalla y el primer chip queda en el margen de 16.
                    NxFilterBar(
                        contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral),
                        sangrado = NxMedidas.MargenLateral,
                    ) {
                        ComidasRules.Filtro.entries.forEach { f ->
                            NxFilterPill(
                                label = f.label,
                                count = ComidasRules.conteo(f, eq.resumen),
                                selected = filtro == f,
                                onClick = { filtro = f },
                            )
                        }
                    }
                }
                if (filas.isEmpty()) {
                    item {
                        NxEmptyState(
                            icon = NxGlyph.MEAL.icon,
                            title = "Nadie en este filtro",
                            subtitle = "Ninguna comida del día cumple con «${filtro.label}».",
                            actionLabel = if (filtro != ComidasRules.Filtro.TODOS) "Ver todas" else null,
                            onAction = { filtro = ComidasRules.Filtro.TODOS },
                        )
                    }
                }
                items(filas, key = { "comida-${it.userId}" }) { fila ->
                    FilaComidaCard(
                        fila = fila,
                        onRevisar = { f, aprobar -> revisando = f to aprobar },
                        onVerFoto = { url, titulo -> visor = url to titulo },
                        corregir = if (eq.decide == false) {
                            null
                        } else {
                            {
                                CorregirBoton(
                                    modulo = ModuloCorreccion.COMIDA,
                                    registro = "${fecha ?: CoreActivityKinds.todayInMexico()}:${fila.userId}",
                                    alAbrir = true,
                                    etiqueta = if (fila.registro == null) "Poner comida" else "Corregir",
                                    onHecho = { reload++ },
                                )
                            }
                        },
                    )
                }
            }

            if (!loading && !tieneEquipo && dia?.debeRegistrar != true && error == null) {
                item {
                    NxEmptyState(
                        icon = NxGlyph.MEAL.icon,
                        title = "Sin comidas por mostrar",
                        subtitle = "No tienes comida que registrar ni personas a tu cargo.",
                    )
                }
            }
            item { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
        }
    }

    val enCurso = registro
    if (enCurso != null && eligeLugar) {
        LugarFotoDialog(
            motivo = motivoFuera,
            onMotivo = { motivoFuera = it.take(300) },
            onOficina = {
                enOficina = true
                motivoFuera = ""
                eligeLugar = false
                camaraAbierta = true
            },
            onFuera = {
                enOficina = false
                eligeLugar = false
                camaraAbierta = true
            },
            onCancelar = { cerrarRegistro() },
        )
    }
    if (enCurso != null && camaraAbierta) {
        LiveCameraCaptureDialog(
            title = ComidasRules.tituloCamara(enCurso.momento, enOficina),
            requireLocation = false,
            captureLocation = false,
            frontCamera = !enOficina,
            subtitle = ComidasRules.subtituloCamara(enCurso.momento, enOficina),
            onCaptured = { photo ->
                foto = photo
                camaraAbierta = false
            },
            onDismiss = { cerrarRegistro() },
        )
    }
    val capturada = foto
    if (enCurso != null && capturada != null && !camaraAbierta) {
        ComidaRegistroDialog(
            momento = enCurso.momento,
            photo = capturada,
            pideMotivo = pideMotivo,
            motivo = motivo,
            onMotivo = { motivo = it.take(1000) },
            ventanaTexto = ComidasRules.ventanaTexto(dia?.ventana),
            enviando = enviando,
            error = registroError,
            onRegistrar = ::registrar,
            onOtra = {
                foto = null
                registroError = null
                camaraAbierta = true
            },
            onCancelar = { if (!enviando) cerrarRegistro() },
        )
    }

    revisando?.let { (fila, aprobar) ->
        ComidaRevisionDialog(
            fila = fila,
            aprobarInicial = aprobar,
            onClose = { revisando = null },
            onDone = { texto ->
                revisando = null
                aviso = texto
                reload++
            },
            repo = repo,
        )
    }

    visor?.let { (url, titulo) ->
        Dialog(onDismissRequest = { visor = null }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
            NxVentanaCompleta(oscuro = true)
            // Visor de foto: velo oscuro sobre la pantalla (no es un color de la paleta, es un scrim).
            Surface(modifier = Modifier.fillMaxSize(), color = Color.Black.copy(alpha = 0.94f)) {
                Column(Modifier.fillMaxSize().systemBarsPadding().padding(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            titulo,
                            color = Color.White,
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = { visor = null }) {
                            Icon(Icons.Outlined.Close, contentDescription = "Cerrar", tint = Color.White)
                        }
                    }
                    ProtectedImage(
                        url = url,
                        contentDescription = titulo,
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        contentScale = ContentScale.Fit,
                    )
                }
            }
        }
    }
}

/** Las cifras de una hora o de una duración van de ancho fijo: no bailan al cambiar. */
private fun TextStyle.cifras(): TextStyle = copy(fontFeatureSettings = "tnum")

/** `15:02` en hora de México (24 h); «—» si no hay hora. */
private fun hora(iso: String?): String = CoreActivityRules.formatClock(iso, NxFormat.ZONA_MEXICO)

@Composable
private fun FotoComida(url: String?, titulo: String, onOpen: (String, String) -> Unit) {
    if (url.isNullOrBlank()) return
    // Miniatura de 72 dp; el área táctil de abrirla en grande es la miniatura entera.
    Box(
        modifier = Modifier
            .size(72.dp)
            .clip(NxShapes.Button)
            .border(1.dp, NxColors.Border, NxShapes.Button)
            .background(NxColors.Sunken)
            .clickable(onClickLabel = "Ver la foto en grande") { onOpen(url, titulo) },
    ) {
        ProtectedImage(url = url, contentDescription = titulo, modifier = Modifier.fillMaxSize())
    }
}

/** Tarjeta de una comida: la tarjeta única de la app; el estado va en un chip dentro, no en una franja. */
@Composable
private fun TarjetaComida(content: @Composable () -> Unit) {
    NxCard(contentPadding = PaddingValues(NxMedidas.MargenLateral)) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    }
}

@Composable
private fun MiComidaCard(
    mi: ComidaMiDiaDto,
    serverNowMs: Long,
    onRegistrar: (String, Boolean) -> Unit,
    onVerFoto: (String, String) -> Unit,
) {
    val r = mi.registro
    val revision = ComidasRules.estadoRevision(r?.revisionEstado)
    when {
        mi.siguiente == "salida" -> {
            val destiempo = ComidasRules.salidaADestiempo(mi, serverNowMs)
            TarjetaComida {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        NxIconText(
                            text = "Tu hora de comida",
                            icon = NxGlyph.MEAL.icon,
                            style = MaterialTheme.typography.titleMedium,
                            color = NxColors.Slate,
                            iconSize = 20.dp,
                        )
                        Text(
                            "Horario: ${ComidasRules.ventanaTexto(mi.ventana)}. Registra tu salida y tu regreso con foto.",
                            style = MaterialTheme.typography.bodySmall.cifras(),
                            color = NxColors.Fg2,
                        )
                    }
                    ToneChip(
                        text = if (destiempo) "Fuera de horario" else "Es tu horario",
                        color = if (destiempo) CoreActivityRules.NARANJA else CoreActivityRules.VERDE,
                        icon = if (destiempo) Icons.Outlined.AccessTime else NxGlyph.DONE.icon,
                    )
                }
                if (destiempo) {
                    Text(
                        "Si sales a comer ahora tendrás que escribir por qué; tu jefe lo aprobará o rechazará.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Fg2,
                    )
                }
                NxPrimaryButton(
                    text = "Salir a comer",
                    onClick = { onRegistrar(ComidasRules.SALIDA, destiempo) },
                    icon = NxGlyph.MEAL.icon,
                )
            }
        }
        mi.siguiente == "regreso" && r != null -> {
            val destiempo = ComidasRules.regresoADestiempo(mi, serverNowMs)
            val minutos = ComidasRules.minutosDesde(r.checkinTime, serverNowMs)
            TarjetaComida {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    FotoComida(r.checkinPhotoUrl, "Tu foto de salida a comer", onVerFoto)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        NxIconText(
                            text = "Estás en tu hora de comida",
                            icon = NxGlyph.MEAL.icon,
                            style = MaterialTheme.typography.titleMedium,
                            color = NxColors.Slate,
                            iconSize = 20.dp,
                        )
                        Text(
                            "Saliste a las ${hora(r.checkinTime)} · llevas ${NxFormatoCampo.duracion(minutos)}",
                            style = MaterialTheme.typography.bodySmall.cifras(),
                            color = NxColors.Fg2,
                        )
                    }
                }
                revision?.let { ToneChip(it) }
                if (destiempo) {
                    NxIconText(
                        text = ComidasRules.avisoRegresoTarde(mi.ventana?.regresoLimite),
                        icon = Icons.Outlined.AccessTime,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Fg2,
                    )
                }
                NxPrimaryButton(
                    text = "Ya regresé",
                    onClick = { onRegistrar(ComidasRules.REGRESO, destiempo) },
                    icon = NxGlyph.ENTRY.icon,
                )
            }
        }
        mi.siguiente == "listo" && r != null -> {
            TarjetaComida {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FotoComida(r.checkinPhotoUrl, "Tu foto de salida a comer", onVerFoto)
                    FotoComida(r.checkoutPhotoUrl, "Tu foto de regreso", onVerFoto)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        NxIconText(
                            text = "Comida registrada",
                            icon = NxGlyph.DONE.icon,
                            style = MaterialTheme.typography.titleMedium,
                            color = NxColors.Slate,
                            iconSize = 20.dp,
                        )
                        Text(
                            "${hora(r.checkinTime)} – ${hora(r.checkoutTime)}" +
                                (r.minutos?.let { " · ${NxFormatoCampo.duracion(it.toLong())}" } ?: ""),
                            style = MaterialTheme.typography.bodySmall.cifras(),
                            color = NxColors.Fg2,
                        )
                    }
                }
                ToneChip(revision ?: CoreActivityRules.Tone("A tiempo", CoreActivityRules.VERDE))
                ComidasRules.decisionPropia(r)?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilaComidaCard(
    fila: ComidaFilaDto,
    onRevisar: (ComidaFilaDto, Boolean) -> Unit,
    onVerFoto: (String, String) -> Unit,
    /** Quien decide sobre las comidas de su gente también las corrige; `null` = solo mira. */
    corregir: (@Composable () -> Unit)? = null,
) {
    val r = fila.registro
    val revision = ComidasRules.estadoRevision(r?.revisionEstado)
    val corto = CoreActivityRules.shortName(fila.nombre)
    TarjetaComida {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PersonAvatar(fila.nombre, fila.avatarUrl, 40.dp, userId = fila.userId)
            Column(Modifier.weight(1f)) {
                Text(
                    fila.nombre ?: "—",
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                fila.puesto?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            ToneChip(ComidasRules.estadoFila(r))
            revision?.let { ToneChip(it) }
        }
        if (r != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FotoComida(r.checkinPhotoUrl, "$corto · salida", onVerFoto)
                FotoComida(r.checkoutPhotoUrl, "$corto · regreso", onVerFoto)
                Column {
                    Row {
                        Text(
                            hora(r.checkinTime),
                            style = MaterialTheme.typography.titleSmall.cifras(),
                            color = if (r.isCheckinLate == true) NxColors.WarningText else NxColors.Slate,
                        )
                        Text(" – ", style = MaterialTheme.typography.titleSmall, color = NxColors.Muted)
                        Text(
                            if (r.checkoutTime.isNullOrBlank()) "en comida" else hora(r.checkoutTime),
                            style = MaterialTheme.typography.titleSmall.cifras(),
                            color = if (r.isCheckoutLate == true) NxColors.WarningText else NxColors.Slate,
                        )
                    }
                    r.minutos?.let {
                        Text(
                            NxFormatoCampo.duracion(it.toLong()),
                            style = MaterialTheme.typography.bodySmall.cifras(),
                            color = NxColors.Muted,
                        )
                    }
                }
            }
            val justificaciones = listOfNotNull(
                r.checkinMotivoFuera?.takeIf { it.isNotBlank() }?.let { "Salió fuera de oficina: «$it»" },
                r.checkoutMotivoFuera?.takeIf { it.isNotBlank() }?.let { "Regresó fuera de oficina: «$it»" },
                r.checkinJustificacion?.takeIf { it.isNotBlank() }?.let {
                    "Salida a las ${hora(r.checkinTime)}: «$it»"
                },
                r.checkoutJustificacion?.takeIf { it.isNotBlank() }?.let {
                    "Regreso a las ${hora(r.checkoutTime)}: «$it»"
                },
                ComidasRules.decisionEquipo(r),
            )
            if (justificaciones.isNotEmpty()) {
                SoftNote(text = justificaciones.joinToString("\n"), icon = NxGlyph.CHAT.icon)
            }
            if (fila.puedoRevisar == true) {
                if (r.revisionEstado == "PENDIENTE") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxPrimaryButton(
                            text = "Aprobar",
                            onClick = { onRevisar(fila, true) },
                            icon = NxGlyph.APPROVED.icon,
                            modifier = Modifier.weight(1f),
                        )
                        NxSecondaryButton(
                            text = "Rechazar",
                            onClick = { onRevisar(fila, false) },
                            icon = NxGlyph.REJECTED.icon,
                            contentColor = NxColors.DangerText,
                            modifier = Modifier.weight(1f),
                        )
                    }
                } else if (!r.revisionEstado.isNullOrBlank()) {
                    NxSecondaryButton(
                        text = "Cambiar decisión",
                        onClick = { onRevisar(fila, r.revisionEstado != "APROBADA") },
                    )
                }
            }
        }
        corregir?.invoke()
    }
}

/** El fondo de todos los diálogos propios: la tarjeta de la app (radio 16, borde de 1 px, sin sombra). */
@Composable
private fun HojaDialogo(content: @Composable () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth().padding(NxMedidas.MargenLateral),
        shape = NxShapes.Card,
        color = NxColors.Card,
        border = BorderStroke(1.dp, NxColors.Border),
    ) { content() }
}

/**
 * Antes de la cámara: todos toman foto de su escritorio, y quien no está en oficina se toma la personal
 * diciendo por qué (Adam, 04-11). No cuenta en KPI ni en nómina: lo ve quien revisa comidas.
 */
@Composable
private fun LugarFotoDialog(
    motivo: String,
    onMotivo: (String) -> Unit,
    onOficina: () -> Unit,
    onFuera: () -> Unit,
    onCancelar: () -> Unit,
) {
    var fuera by remember { mutableStateOf(false) }
    Dialog(onDismissRequest = onCancelar, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        HojaDialogo {
            Column(
                modifier = Modifier.padding(NxMedidas.MargenLateral).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                NxIconText(
                    text = "¿Dónde estás?",
                    icon = NxGlyph.PHOTO.icon,
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                    iconSize = 20.dp,
                )
                if (!fuera) {
                    Text(
                        "En oficina, la foto es de tu escritorio limpio y en orden.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Slate,
                    )
                    NxPrimaryButton(text = "Estoy en oficina", onClick = onOficina)
                    NxSecondaryButton(
                        text = "No estoy en oficina",
                        onClick = { fuera = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Text(
                        "Te tomas la foto personal. Di por qué no estás en oficina: lo ve quien revisa comidas.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Slate,
                    )
                    // Motivos de un toque: chips de la app, no botones sueltos.
                    NxFilterBar(contentPadding = PaddingValues(0.dp)) {
                        ComidasRules.MOTIVOS_FUERA.forEach { m ->
                            NxFilterPill(label = m, count = null, selected = motivo == m, onClick = { onMotivo(m) })
                        }
                    }
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = onMotivo,
                        label = { Text("¿Por qué?") },
                        shape = NxShapes.Field,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    NxPrimaryButton(
                        text = "Tomar foto personal",
                        onClick = onFuera,
                        enabled = ComidasRules.motivoFueraValido(motivo),
                    )
                }
                TextButton(
                    onClick = onCancelar,
                    modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
                ) {
                    Text("Cancelar", color = NxColors.Fg2)
                }
            }
        }
    }
}

@Composable
private fun ComidaRegistroDialog(
    momento: String,
    photo: GeoPhoto,
    pideMotivo: Boolean,
    motivo: String,
    onMotivo: (String) -> Unit,
    ventanaTexto: String,
    enviando: Boolean,
    error: String?,
    onRegistrar: () -> Unit,
    onOtra: () -> Unit,
    onCancelar: () -> Unit,
) {
    val salida = momento == ComidasRules.SALIDA
    Dialog(onDismissRequest = onCancelar, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        HojaDialogo {
            Column(
                modifier = Modifier.padding(NxMedidas.MargenLateral).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                NxIconText(
                    text = if (salida) "Tu foto de salida a comer" else "Tu foto de regreso de comer",
                    icon = NxGlyph.PHOTO.icon,
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                    iconSize = 20.dp,
                )
                Image(
                    bitmap = photo.preview.asImageBitmap(),
                    contentDescription = "Tu foto",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                        .clip(NxShapes.Card)
                        .background(NxColors.Sunken),
                )
                if (pideMotivo) {
                    SoftNote(
                        text = "Estás fuera del horario de comida ($ventanaTexto). Escribe por qué; " +
                            "tu jefe lo aprobará o rechazará y queda en el registro.",
                        color = CoreActivityRules.NARANJA,
                        icon = Icons.Outlined.AccessTime,
                    )
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = onMotivo,
                        label = { Text("¿Por qué?") },
                        placeholder = {
                            Text(
                                if (salida) {
                                    "Ej. Estaba en sitio con el cliente de 14:00 a 16:00 y salí a comer al terminar."
                                } else {
                                    "Ej. La fila del comedor tardó; regresé en cuanto pude."
                                },
                            )
                        },
                        minLines = 3,
                        enabled = !enviando,
                        shape = NxShapes.Field,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                // El texto del servidor viene con horas en 12 h: se pasa a 24 h como el resto de la app.
                error?.let { Text(ComidasRules.horasEn24(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
                NxPrimaryButton(
                    text = when {
                        enviando -> "Registrando…"
                        salida -> "Registrar salida"
                        else -> "Registrar regreso"
                    },
                    onClick = onRegistrar,
                    enabled = !enviando,
                    loading = enviando,
                    icon = NxGlyph.DONE.icon,
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSecondaryButton(
                        text = "Tomar otra",
                        onClick = onOtra,
                        enabled = !enviando,
                        icon = NxGlyph.PHOTO.icon,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = onCancelar,
                        enabled = !enviando,
                        modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                    ) { Text("Cancelar", color = NxColors.Fg2) }
                }
            }
        }
    }
}

@Composable
private fun ComidaRevisionDialog(
    fila: ComidaFilaDto,
    aprobarInicial: Boolean,
    onClose: () -> Unit,
    onDone: (String) -> Unit,
    repo: ComidasRepository,
) {
    val r: ComidaRegistroDto = fila.registro ?: return
    val scope = rememberCoroutineScope()
    var aprobar by remember { mutableStateOf(aprobarInicial) }
    var notas by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val corto = CoreActivityRules.shortName(fila.nombre)

    Dialog(onDismissRequest = { if (!enviando) onClose() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        HojaDialogo {
            Column(
                modifier = Modifier.padding(NxMedidas.MargenLateral).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    "Comida fuera de horario de $corto",
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                )
                NxIconText(
                    text = "Salió ${hora(r.checkinTime)}" +
                        if (!r.checkoutTime.isNullOrBlank()) {
                            " · regresó ${hora(r.checkoutTime)}" +
                                (r.minutos?.let { " (${NxFormatoCampo.duracion(it.toLong())})" } ?: "")
                        } else {
                            " · sigue en comida"
                        },
                    icon = NxGlyph.MEAL.icon,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Slate,
                )
                r.checkinJustificacion?.takeIf { it.isNotBlank() }?.let {
                    NxIconText(
                        text = "Salida: «$it»",
                        icon = NxGlyph.CHAT.icon,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Slate,
                    )
                }
                r.checkoutJustificacion?.takeIf { it.isNotBlank() }?.let {
                    NxIconText(
                        text = "Regreso: «$it»",
                        icon = NxGlyph.CHAT.icon,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Slate,
                    )
                }
                NxSegmented(
                    options = listOf("Aprobar", "Rechazar"),
                    selectedIndex = if (aprobar) 0 else 1,
                    onSelect = { aprobar = it == 0 },
                )
                OutlinedTextField(
                    value = notas,
                    onValueChange = { notas = it.take(1000) },
                    label = { Text(if (aprobar) "Comentario (opcional)" else "¿Por qué la rechazas?") },
                    minLines = 3,
                    enabled = !enviando,
                    shape = NxShapes.Field,
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSecondaryButton(
                        text = "Cancelar",
                        onClick = onClose,
                        enabled = !enviando,
                        modifier = Modifier.weight(1f),
                    )
                    NxPrimaryButton(
                        text = when {
                            enviando -> "Guardando…"
                            aprobar -> "Aprobar"
                            else -> "Rechazar"
                        },
                        onClick = {
                            if (!aprobar && !ComidasRules.justificacionValida(notas)) {
                                error = "Escribe por qué la rechazas (al menos ${ComidasRules.MIN_JUSTIFICACION} letras)."
                                return@NxPrimaryButton
                            }
                            scope.launch {
                                enviando = true
                                error = null
                                try {
                                    withContext(Dispatchers.IO) { repo.revisar(r.id, aprobar, notas) }
                                    onDone(
                                        if (aprobar) {
                                            "Aprobaste la comida fuera de horario de $corto."
                                        } else {
                                            "Rechazaste la comida fuera de horario de $corto."
                                        },
                                    )
                                } catch (e: CancellationException) {
                                    throw e
                                } catch (e: Exception) {
                                    error = e.toUserMessage("No se pudo guardar la revisión")
                                } finally {
                                    enviando = false
                                }
                            }
                        },
                        enabled = !enviando,
                        loading = enviando,
                        containerColor = if (aprobar) NxColors.Brand else NxColors.Danger,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
