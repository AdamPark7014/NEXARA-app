package mx.nexara.mobile.nativeapp.ui.servicioportal

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.view.WindowManager
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.llamadas.LlamadaClienteActivity
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache
import mx.nexara.mobile.nativeapp.ui.util.openFile
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

// ── Mensajes ────────────────────────────────────────────────────────────────────────────────────────

/** `proyecto`: el nombre del proyecto cuando es su sala (portal de proyectos); sin él, la sala de la cuenta de servicio. */
@Composable
internal fun PortalMensajesScreen(state: ServicioPortalUiState, vm: PortalAcciones, proyecto: String? = null) {
    // Pregunta por lo nuevo solo mientras la pantalla está a la vista y la app en primer plano.
    val ciclo = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(ciclo) {
        val obs = LifecycleEventObserver { _, e ->
            if (e == Lifecycle.Event.ON_START) vm.empezarSondeo()
            if (e == Lifecycle.Event.ON_STOP) vm.pararSondeo()
        }
        ciclo.addObserver(obs)
        if (ciclo.currentState.isAtLeast(Lifecycle.State.STARTED)) vm.empezarSondeo()
        onDispose {
            ciclo.removeObserver(obs)
            vm.pararSondeo()
        }
    }

    val ctx = LocalContext.current
    // La sala de un proyecto no llama: «Llamar a NEXARA» es de la cuenta de servicio, como en la web.
    val puedeLlamar = state.llamadasActivas && proyecto == null
    val llamar = { ctx.startActivity(LlamadaClienteActivity.llamar(ctx)) }

    if (state.cargandoSala && state.carriles.isEmpty()) {
        NxSkeletonList(itemCount = 4, modifier = Modifier.padding(NxMedidas.MargenLateral))
        return
    }
    if (state.carriles.isEmpty()) {
        if (state.errorSala != null) {
            NxErrorState(state.errorSala, onRetry = { vm.reintentarSala() })
        } else {
            NxEmptyState(
                title = "Mensajes",
                subtitle = "Tu cuenta todavía no tiene conversación con NEXARA. Llámanos o levanta un ticket.",
                actionLabel = if (puedeLlamar) "Llamar a NEXARA" else null,
                onAction = if (puedeLlamar) llamar else null,
            )
        }
        return
    }

    val carril = state.carriles.firstOrNull { it.id == state.carrilId }
    val delCarril = ServicioPortalRules.delCarril(state.mensajes, state.carrilId)
    val lista = rememberLazyListState()
    LaunchedEffect(delCarril.size, state.carrilId) {
        if (delCarril.isNotEmpty()) lista.animateScrollToItem(delCarril.lastIndex)
    }
    var texto by rememberSaveable { mutableStateOf("") }

    Column(Modifier.fillMaxSize().imePadding().testTag("portal-mensajes")) {
        // Con varias conversaciones (la cuenta del cliente y sus sucursales), se elige arriba como en WhatsApp.
        if (!state.esSucursal && state.carriles.size > 1) {
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.carriles.forEach { c ->
                    val color = Color(ServicioPortalRules.colorCarril(c.clave))
                    FilterChip(
                        selected = c.id == state.carrilId,
                        onClick = { vm.elegirCarril(c.id) },
                        label = { Text(ServicioPortalRules.nombreCarril(c)) },
                        leadingIcon = { Box(Modifier.size(8.dp).background(color, CircleShape)) },
                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = color.copy(alpha = 0.18f)),
                        modifier = Modifier.testTag("carril-${c.id}"),
                    )
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(proyecto ?: ServicioPortalRules.tituloCarril(carril), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                Text(if (proyecto != null) ServicioPortalRules.AVISO_PROYECTO else ServicioPortalRules.avisoCarril(state.esSucursal), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            if (puedeLlamar) BotonLlamarNexara(llamar)
        }
        LazyColumn(
            state = lista,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (delCarril.isEmpty()) {
                item {
                    NxEmptyState(
                        title = "Escríbenos aquí",
                        subtitle = if (proyecto != null) "Una duda, un cambio o un aviso de tu proyecto." else "Una falla, una duda o un cambio. Si es urgente, levanta un ticket y llega directo al técnico.",
                    )
                }
            }
            val conDia = delCarril.mapIndexed { i, m -> m to (i == 0 || NxFormat.date(m.at) != NxFormat.date(delCarril[i - 1].at)) }
            items(conDia, key = { it.first.id }) { (m, cambio) ->
                Column {
                    if (cambio) {
                        Text(NxFormat.date(m.at), style = MaterialTheme.typography.labelMedium, color = NxColors.Muted, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    }
                    Burbuja(m)
                }
            }
        }
        state.errorSala?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral)) }
        Row(
            Modifier.fillMaxWidth().background(NxColors.Card).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = texto,
                onValueChange = { texto = it.take(ServicioPortalRules.TEXTO_MAX) },
                placeholder = { Text("Escribe a NEXARA") },
                maxLines = 5,
                modifier = Modifier.weight(1f).testTag("portal-redactor"),
            )
            IconButton(
                onClick = { vm.escribir(texto) { texto = "" } },
                enabled = texto.isNotBlank() && !state.enviando,
                modifier = Modifier.testTag("portal-mandar"),
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Mandar", tint = if (texto.isNotBlank()) NxColors.Brand else NxColors.Muted)
            }
        }
    }
}

@Composable
private fun Burbuja(m: ServicioPortalMensajeDto) {
    val mio = m.deNexara != true
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mio) Arrangement.End else Arrangement.Start) {
        Surface(
            color = if (mio) NxColors.BrandSoft else NxColors.Card,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.widthIn(max = 320.dp),
        ) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Text(
                    (m.autor ?: "") + if (mio) "" else " · NEXARA",
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.Muted,
                )
                Text(m.cuerpo ?: "", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                m.adjunto?.url?.takeIf { it.isNotBlank() }?.let { AdjuntoPortal(it, m.adjunto.nombre?.ifBlank { null } ?: "Archivo") }
                NxFormat.hora(m.at)?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, modifier = Modifier.align(Alignment.End)) }
            }
        }
    }
}

/** El archivo que mandó NEXARA: la foto se ve aquí mismo; cualquiera se abre al tocarlo, con la sesión del cliente. */
@Composable
private fun AdjuntoPortal(url: String, nombre: String) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var abriendo by remember(url) { mutableStateOf(false) }
    var error by remember(url) { mutableStateOf<String?>(null) }
    val abrir: () -> Unit = {
        if (!abriendo) {
            abriendo = true
            error = null
            alcance.launch {
                try {
                    val archivo = withContext(Dispatchers.IO) { downloadAuthedToCache(contexto, resolveProtectedUploadUrl(url), nombre) }
                    openFile(contexto, archivo)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: ActivityNotFoundException) {
                    error = "No tienes una app para abrir este archivo."
                } catch (_: Exception) {
                    error = "No se pudo abrir el archivo. Intenta de nuevo."
                } finally {
                    abriendo = false
                }
            }
        }
    }
    if (ServicioPortalRules.esImagen(nombre)) {
        NxAsyncImage(
            model = resolveProtectedUploadUrl(url),
            contentDescription = nombre,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .padding(vertical = 4.dp)
                .size(width = 240.dp, height = 180.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClickLabel = "Abrir la foto", onClick = abrir),
        )
    } else {
        Row(
            Modifier.heightIn(min = NxMedidas.Tactil).clickable(onClickLabel = "Abrir el archivo", onClick = abrir),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Outlined.AttachFile, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(20.dp))
            Text(if (abriendo) "Abriendo…" else nombre, style = MaterialTheme.typography.bodyMedium, color = NxColors.BrandDark)
        }
    }
    error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
}

// ── Caja fuerte ─────────────────────────────────────────────────────────────────────────────────────

@Composable
internal fun PortalCajaScreen(state: ServicioPortalUiState, vm: PortalAcciones) {
    LaunchedEffect(Unit) { vm.cargarCaja() }
    var ahora by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val abierta = ServicioPortalRules.abierta(state.cajaHasta, ahora)
    LaunchedEffect(state.cajaHasta) {
        while (state.cajaHasta != null) {
            ahora = System.currentTimeMillis()
            if (!ServicioPortalRules.abierta(state.cajaHasta, ahora)) {
                vm.cerrarCaja()
                break
            }
            delay(1000)
        }
    }
    // Mientras se ve una contraseña: sin capturas de pantalla ni vista previa en «recientes».
    val contexto = LocalContext.current
    val visible = state.cajaVisible.isNotEmpty()
    DisposableEffect(visible) {
        val w = (contexto as? Activity)?.window
        if (visible) w?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { if (visible) w?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
    // Al salir de la pestaña la caja se cierra: nada queda a la vista.
    DisposableEffect(Unit) { onDispose { vm.cerrarCaja() } }

    val vista = state.caja
    if (vista == null) {
        if (state.errorCaja != null) NxErrorState(state.errorCaja, onRetry = { vm.cargarCaja() })
        else NxSkeletonList(itemCount = 3, modifier = Modifier.padding(NxMedidas.MargenLateral))
        return
    }
    val grupos = ServicioPortalRules.gruposCaja(vista)
    val falta = ServicioPortalRules.faltaConfigurar(vista, state.esSucursal)
    var configurando by rememberSaveable { mutableStateOf(false) }
    var agregando by rememberSaveable { mutableStateOf(false) }
    if (configurando) HojaConfigurarCaja(state, vm) { configurando = false }
    if (agregando) HojaEquipoCaja(state, vm) { agregando = false }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(NxMedidas.MargenLateral).testTag("portal-caja"),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        if (grupos.isEmpty()) {
            NxEmptyState(
                title = "Tu caja está vacía",
                subtitle = when {
                    falta -> "Ponle contraseña y guarda aquí las de tus equipos y sistemas."
                    abierta -> "Guarda aquí las contraseñas de tus equipos y sistemas."
                    else -> "Ábrela para guardar las contraseñas de tus equipos y sistemas."
                },
                icon = Icons.Outlined.Lock,
            )
        }
        grupos.forEachIndexed { gi, g ->
            NxGrupo(
                titulo = g.titulo,
                pie = if (gi == grupos.lastIndex) {
                    if (abierta) "Caja abierta · se cierra en ${ServicioPortalRules.restante(state.cajaHasta!!, ahora)}. Cada contraseña que ves queda en la bitácora."
                    else "Para ver una contraseña abre la caja."
                } else null,
            ) {
                g.secretos.forEachIndexed { i, sec ->
                    val valor = state.cajaVisible[sec.id]
                    LaunchedEffect(valor) {
                        if (valor != null) {
                            delay(ServicioPortalRules.VISIBLE_MS)
                            vm.taparSecreto(sec.id)
                        }
                    }
                    NxFila(
                        principal = sec.etiqueta?.ifBlank { null } ?: "Sin nombre",
                        secundario = listOfNotNull(
                            sec.usuario?.ifBlank { null }?.let { "Usuario: $it" },
                            valor?.let { "Contraseña: $it" },
                        ).joinToString("\n").ifEmpty { null },
                        maxLineasSecundario = 3,
                        separador = i < g.secretos.lastIndex,
                        negrita = false,
                        onClick = if (abierta && valor == null) ({ vm.verSecreto(sec.id) }) else null,
                        fin = when {
                            valor != null -> {
                                { IconButton(onClick = { copiarSensible(contexto, sec.etiqueta ?: "Contraseña", valor) }) { Icon(Icons.Outlined.ContentCopy, contentDescription = "Copiar contraseña", tint = NxColors.Slate) } }
                            }
                            !abierta -> {
                                { Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.Muted) }
                            }
                            else -> null
                        },
                        modifier = Modifier.testTag("secreto-${sec.id}"),
                    )
                }
            }
        }
        if (!configurando && !agregando) state.errorCaja?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
        if (falta) {
            NxPrimaryButton(text = "Ponle contraseña a tu caja", onClick = { vm.limpiarErrorCaja(); configurando = true }, modifier = Modifier.fillMaxWidth().testTag("portal-configurar-caja"))
        } else if (!abierta) {
            AbrirCajaPortal(state, vm)
        }
        if (abierta) NxPrimaryButton(text = "Agregar un equipo", onClick = { vm.limpiarErrorCaja(); agregando = true }, modifier = Modifier.fillMaxWidth().testTag("portal-agregar-equipo"))
        if (abierta) NxSecondaryButton(text = "Cerrar la caja", onClick = vm::cerrarCaja, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun AbrirCajaPortal(state: ServicioPortalUiState, vm: PortalAcciones) {
    var pidiendo by rememberSaveable { mutableStateOf(false) }
    var texto by remember { mutableStateOf("") }
    if (!pidiendo) {
        NxPrimaryButton(text = "Abrir caja fuerte", icon = Icons.Outlined.Lock, onClick = { pidiendo = true }, modifier = Modifier.fillMaxWidth().testTag("portal-abrir-caja"))
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = texto,
            onValueChange = { texto = it.take(200) },
            label = { Text(ServicioPortalRules.etiquetaContrasena(state.esSucursal)) },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth().testTag("portal-caja-contrasena"),
        )
        NxPrimaryButton(text = "Abrir", loading = state.cajaOcupado, enabled = texto.isNotEmpty(), onClick = {
            vm.abrirCaja(texto)
            texto = ""
        })
        NxSecondaryButton(text = "Cancelar", enabled = !state.cajaOcupado, onClick = { pidiendo = false; texto = "" }, modifier = Modifier.fillMaxWidth())
    }
}

/** Al portapapeles marcada como sensible: Android 13+ no la enseña en la vista previa. */
private fun copiarSensible(contexto: Context, etiqueta: String, valor: String) {
    val cm = contexto.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    val clip = ClipData.newPlainText(etiqueta, valor)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
    }
    cm.setPrimaryClip(clip)
}
