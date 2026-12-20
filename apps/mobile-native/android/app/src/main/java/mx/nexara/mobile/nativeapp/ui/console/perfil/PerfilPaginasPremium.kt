package mx.nexara.mobile.nativeapp.ui.console.perfil

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Devices
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Fingerprint
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.PhoneAndroid
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Tablet
import androidx.compose.material.icons.outlined.Computer
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPremiumRules.CampoContrasena
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlifoBiometrico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.fondo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.ui.theme.InterTight

/*
 * Perfil premium (20-12-2026), las páginas de «Preferencias»: Avisos, Seguridad (con Cambiar contraseña y Dispositivos con
 * sesión), Ayuda y soporte y Privacidad y datos. Cada una es una hoja a casi pantalla completa sobre el fondo profundo con
 * tarjetas de vidrio (la maqueta las dibuja como páginas con «‹ Perfil»). Su contenido es «sin estado»: lo alimenta el
 * ViewModel y las capturas lo arman con datos de ejemplo.
 */

// ── Marco de página ─────────────────────────────────────────────────────────

/**
 * La página: asa, «‹ Perfil» (o la página de la que se viene), título grande y su contenido que se desplaza. Sin la hoja
 * modal alrededor, para que las capturas la pinten tal cual; la pantalla la envuelve con [PerfilHoja].
 */
@Composable
fun PerfilPaginaContenido(
    titulo: String,
    onAtras: () -> Unit,
    modifier: Modifier = Modifier,
    subtitulo: String? = null,
    padre: String = "Perfil",
    /** El desplazamiento de la página; las capturas lo piden para enseñar también el final de las páginas largas. */
    estadoScroll: ScrollState = rememberScrollState(),
    contenido: @Composable () -> Unit,
) {
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth().nxFondoProfundo()) {
        Box(Modifier.fillMaxWidth().padding(top = 10.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.width(36.dp).height(4.dp).clip(CircleShape).background(c.borderStrong))
        }
        Row(Modifier.fillMaxWidth().padding(start = 6.dp, top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier
                    .heightIn(min = NxMedidas.Tactil)
                    .clip(NxShapes.Pill)
                    .clickable(role = Role.Button, onClick = onAtras)
                    .semantics { contentDescription = "Volver a $padre" }
                    .padding(start = 4.dp, end = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, contentDescription = null, tint = c.brandText, modifier = Modifier.size(28.dp))
                Text(padre, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = c.brandText, maxLines = 1)
            }
        }
        Column(
            Modifier.weight(1f).verticalScroll(estadoScroll).padding(horizontal = NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            Text(
                titulo,
                Modifier.semantics { heading() },
                fontFamily = InterTight,
                fontSize = 30.sp,
                lineHeight = 36.sp,
                fontWeight = FontWeight.Bold,
                color = c.fg,
            )
            if (!subtitulo.isNullOrBlank()) Text(subtitulo, fontSize = 16.sp, lineHeight = 22.sp, color = c.fg2)
            contenido()
            Spacer(Modifier.height(28.dp))
        }
    }
}

/** La hoja modal de una página del perfil: casi toda la pantalla, esquinas superiores de 16 y el fondo profundo adentro. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PerfilHoja(
    onDismiss: () -> Unit,
    titulo: String,
    modifier: Modifier = Modifier,
    subtitulo: String? = null,
    padre: String = "Perfil",
    contenido: @Composable () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        containerColor = NxTheme.colors.surface,
        dragHandle = null,
        modifier = modifier,
    ) {
        PerfilPaginaContenido(
            titulo = titulo,
            onAtras = onDismiss,
            subtitulo = subtitulo,
            padre = padre,
            modifier = Modifier.fillMaxHeight(0.94f).navigationBarsPadding(),
            contenido = contenido,
        )
    }
}

// ── Piezas comunes ──────────────────────────────────────────────────────────

/** Una fila con interruptor: toda la fila se toca (≥ 56 dp) y TalkBack la lee como un solo interruptor. */
@Composable
fun PerfilFilaInterruptor(
    titulo: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    descripcion: String? = null,
    enabled: Boolean = true,
    inicio: (@Composable () -> Unit)? = null,
) {
    val c = NxTheme.colors
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        inicio?.invoke()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(titulo, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = if (enabled) c.fg else c.fg2)
            if (!descripcion.isNullOrBlank()) Text(descripcion, fontSize = 14.sp, lineHeight = 19.sp, color = c.fg2)
        }
        Switch(
            checked = checked,
            onCheckedChange = null,
            enabled = enabled,
            colors = SwitchDefaults.colors(
                checkedTrackColor = c.brand,
                checkedThumbColor = Color.White,
                checkedBorderColor = c.brand,
                uncheckedTrackColor = c.border,
                uncheckedThumbColor = Color.White,
                uncheckedBorderColor = c.borderStrong,
            ),
        )
    }
}

@Composable
private fun Separador() {
    Box(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral).height(0.5.dp).background(NxTheme.colors.border))
}

/** Un aviso dentro de la página (error de guardado, de cierre de sesión…): tarjeta de vidrio con su tono y «Entendido». */
@Composable
private fun PerfilAviso(texto: String, tono: NxTone, onDescartar: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(NxShapes.Card)
            .background(tono.fondo())
            .padding(start = 16.dp, top = 6.dp, bottom = 6.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(texto, Modifier.weight(1f).padding(vertical = 6.dp), fontSize = 14.sp, lineHeight = 19.sp, color = tono.texto())
        TextButton(onClick = onDescartar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Entendido") }
    }
}

@Composable
private fun PerfilErrorDeCarga(mensaje: String, onReintentar: () -> Unit) {
    NxTarjetaVidrio {
        Text(mensaje, fontSize = 15.sp, lineHeight = 21.sp, color = NxTheme.colors.fg2)
        TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Reintentar") }
    }
}

@Composable
private fun PerfilEsqueletoGrupo(filas: Int) {
    NxGrupo(vidrio = true) {
        repeat(filas) { i ->
            Column(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSkeletonBlock(Modifier.fillMaxWidth(0.6f), height = 16.dp)
                if (i % 2 == 0) NxSkeletonBlock(Modifier.fillMaxWidth(0.85f), height = 12.dp)
            }
        }
    }
}

// ── Avisos ──────────────────────────────────────────────────────────────────

@Composable
fun PerfilAvisosContenido(
    avisos: CargaPerfil<AvisosPerfilDto>,
    enVuelo: Set<String>,
    error: String?,
    onCategoria: (String, Boolean) -> Unit,
    onSilencioActivo: (Boolean) -> Unit,
    onDesde: (String) -> Unit,
    onHasta: (String) -> Unit,
    onReintentar: () -> Unit,
    onDescartarError: () -> Unit,
) {
    val c = NxTheme.colors
    var editando by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
        Text(
            "Elige qué te llega al teléfono. Los avisos se guardan siempre en la campana.",
            fontSize = 16.sp,
            lineHeight = 22.sp,
            color = c.fg2,
        )
        if (error != null) PerfilAviso(error, NxTone.Danger, onDescartarError)
        when (avisos) {
            is CargaPerfil.Cargando -> {
                PerfilEsqueletoGrupo(3)
                PerfilEsqueletoGrupo(2)
            }
            is CargaPerfil.Error -> PerfilErrorDeCarga(avisos.mensaje, onReintentar)
            is CargaPerfil.NoAplica -> Text("Esta cuenta no tiene avisos que configurar.", fontSize = 15.sp, color = c.fg2)
            is CargaPerfil.Listo -> {
                val dto = avisos.datos
                PerfilPremiumRules.agrupar(dto).forEach { grupo ->
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        PerfilTituloSeccion(grupo.titulo)
                        NxGrupo(vidrio = true) {
                            grupo.filas.forEachIndexed { i, fila ->
                                PerfilFilaInterruptor(
                                    titulo = fila.titulo,
                                    descripcion = fila.descripcion,
                                    checked = fila.activo,
                                    enabled = fila.clave !in enVuelo,
                                    onChange = { onCategoria(fila.clave, it) },
                                )
                                if (i != grupo.filas.lastIndex) Separador()
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    PerfilTituloSeccion("No molestar")
                    val nm = dto.noMolestar
                    val silencioEnVuelo = "noMolestar" in enVuelo
                    NxTarjetaVidrio(contentPadding = PaddingValues(0.dp)) {
                        PerfilFilaInterruptor(
                            titulo = "Horario de silencio",
                            descripcion = if (nm?.ahoraActivo == true) "En silencio ahora" else null,
                            checked = nm?.activo == true,
                            enabled = !silencioEnVuelo,
                            onChange = onSilencioActivo,
                        )
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            HoraTile("Desde", nm?.desde ?: "21:00", Modifier.weight(1f)) { editando = "desde" }
                            Text("→", fontSize = 18.sp, color = c.fg2)
                            HoraTile("Hasta", nm?.hasta ?: "07:00", Modifier.weight(1f)) { editando = "hasta" }
                        }
                        Text(
                            PerfilPremiumRules.notaSiempreSuena(dto),
                            Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 14.dp),
                            fontSize = 14.sp,
                            lineHeight = 19.sp,
                            color = c.fg2,
                        )
                    }
                }
                editando?.let { cual ->
                    val inicial = if (cual == "desde") dto.noMolestar?.desde ?: "21:00" else dto.noMolestar?.hasta ?: "07:00"
                    PerfilHoraDialog(
                        titulo = if (cual == "desde") "Silencio desde" else "Silencio hasta",
                        inicial = inicial,
                        onConfirm = { hhmm ->
                            editando = null
                            if (cual == "desde") onDesde(hhmm) else onHasta(hhmm)
                        },
                        onDismiss = { editando = null },
                    )
                }
            }
        }
    }
}

@Composable
private fun HoraTile(etiqueta: String, hora: String, modifier: Modifier, onClick: () -> Unit) {
    val c = NxTheme.colors
    Column(
        modifier
            .heightIn(min = 76.dp)
            .clip(NxShapes.Button)
            .background(c.surface)
            .border(1.dp, c.border, NxShapes.Button)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "$etiqueta: $hora. Toca para cambiarla" }
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(etiqueta, fontSize = 14.sp, color = c.fg2)
        Text(hora, fontFamily = InterTight, fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold, color = c.fg, maxLines = 1)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PerfilHoraDialog(titulo: String, inicial: String, onConfirm: (String) -> Unit, onDismiss: () -> Unit) {
    val estado = rememberTimePickerState(
        initialHour = PerfilPremiumRules.horaDe(inicial),
        initialMinute = PerfilPremiumRules.minutoDe(inicial),
        is24Hour = true,
    )
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(titulo) },
        text = { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TimePicker(state = estado) } },
        confirmButton = {
            TextButton(onClick = { onConfirm(PerfilPremiumRules.hhmm(estado.hour, estado.minute)) }) { Text("Aceptar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}

// ── Seguridad ───────────────────────────────────────────────────────────────

/** El texto bajo «Tu sesión está protegida», según haya o no huella/rostro/código en el teléfono y el bloqueo esté encendido. */
fun descripcionBloqueo(activo: Boolean, disponible: Boolean, timeout: AppLock.Timeout): String = when {
    !disponible -> "Este teléfono no tiene huella, rostro ni código configurado. Actívalo en los ajustes del teléfono para proteger tu sesión."
    !activo -> "Pide huella, rostro o el código del teléfono cuando vuelves a NEXARA. Hoy está apagado."
    timeout == AppLock.Timeout.IMMEDIATE -> "Se pide huella, rostro o el código del teléfono cada vez que vuelves a NEXARA."
    else -> "Se pide huella, rostro o el código del teléfono si pasan más de ${timeout.label} fuera de NEXARA."
}

private fun etiquetaTiempo(t: AppLock.Timeout): String = if (t == AppLock.Timeout.IMMEDIATE) "Ya" else t.label

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PerfilSeguridadContenido(
    bloqueoActivo: Boolean,
    disponible: Boolean,
    timeout: AppLock.Timeout,
    modelo: String,
    conCuenta: Boolean,
    resumenContrasena: String,
    resumenDispositivos: String,
    onBloqueo: (Boolean) -> Unit,
    onTimeout: (AppLock.Timeout) -> Unit,
    onContrasena: () -> Unit,
    onDispositivos: () -> Unit,
    tintaContrasena: NxTinta,
    tintaDispositivos: NxTinta,
) {
    val c = NxTheme.colors
    val protegida = bloqueoActivo && disponible
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        NxTarjetaVidrio(contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp)) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxGlifoBiometrico(Icons.Outlined.Fingerprint, tamano = 168.dp)
                Text(
                    if (protegida) "Tu sesión está protegida" else "Protege tu sesión",
                    fontFamily = InterTight,
                    fontSize = 24.sp,
                    lineHeight = 30.sp,
                    fontWeight = FontWeight.Bold,
                    color = c.fg,
                    textAlign = TextAlign.Center,
                )
                Text(
                    descripcionBloqueo(bloqueoActivo, disponible, timeout),
                    fontSize = 16.sp,
                    lineHeight = 22.sp,
                    color = c.fg2,
                    textAlign = TextAlign.Center,
                )
                FlowRow(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PerfilChipVista(PerfilChipUi(if (protegida) "Bloqueo activado" else "Bloqueo apagado", if (protegida) NxTone.Success else NxTone.Warning, punto = true))
                    PerfilChipVista(PerfilChipUi(modelo, NxTone.Neutral))
                }
            }
        }
        NxTarjetaVidrio(contentPadding = PaddingValues(0.dp)) {
            PerfilFilaInterruptor(
                titulo = "Desbloquear con huella o rostro",
                descripcion = if (disponible) "O con el código del teléfono" else "No disponible en este teléfono",
                checked = bloqueoActivo && disponible,
                enabled = disponible,
                onChange = onBloqueo,
                inicio = { NxMosaico(NxTinta(c.brand, c.brand.copy(alpha = 0.14f), c.brandText), Icons.Outlined.Fingerprint, lado = 40.dp) },
            )
        }
        if (protegida) {
            NxTarjetaVidrio(contentPadding = PaddingValues(16.dp)) {
                Text("Bloquear después de", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = c.fg, modifier = Modifier.semantics { heading() })
                Spacer(Modifier.height(10.dp))
                val todos = AppLock.Timeout.entries
                if (LocalDensity.current.fontScale > 1.15f) {
                    // Con letra grande cinco opciones no caben en una sola barra (se cortaban «15 …»): píldoras que se acomodan en renglones.
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        todos.forEach { t -> OpcionDeTiempo(etiquetaTiempo(t), seleccionada = t == timeout) { onTimeout(t) } }
                    }
                } else {
                    NxSegmented(
                        options = todos.map(::etiquetaTiempo),
                        selectedIndex = todos.indexOf(timeout),
                        onSelect = { onTimeout(todos[it]) },
                    )
                }
                Text(
                    if (timeout == AppLock.Timeout.IMMEDIATE) "Se pide siempre que sales de NEXARA y vuelves."
                    else "Se pide si pasan más de ${timeout.label} fuera de la app.",
                    Modifier.padding(top = 10.dp),
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    color = c.fg2,
                )
            }
        }
        if (conCuenta) {
            Spacer(Modifier.height(4.dp))
            PerfilTituloSeccion("Cuenta")
            NxGrupo(vidrio = true) {
                NxFila(
                    principal = "Cambiar contraseña",
                    secundario = resumenContrasena,
                    inicio = { NxMosaico(tintaContrasena, Icons.Outlined.Verified, lado = 40.dp) },
                    onClick = onContrasena,
                )
                NxFila(
                    principal = "Dispositivos con sesión",
                    secundario = resumenDispositivos,
                    inicio = { NxMosaico(tintaDispositivos, Icons.Outlined.Devices, lado = 40.dp) },
                    onClick = onDispositivos,
                    separador = false,
                )
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(Icons.Outlined.Verified, contentDescription = null, tint = c.success, modifier = Modifier.size(22.dp))
            Text(
                "Tu huella y tu rostro nunca salen del teléfono: NEXARA solo recibe un «sí» de Android.",
                Modifier.weight(1f),
                fontSize = 14.sp,
                lineHeight = 19.sp,
                color = c.fg2,
            )
        }
    }
}

@Composable
private fun OpcionDeTiempo(texto: String, seleccionada: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box(
        Modifier
            .heightIn(min = NxMedidas.Tactil)
            .clip(NxShapes.Pill)
            .background(if (seleccionada) c.brand.copy(alpha = 0.14f) else Color.Transparent)
            .border(1.dp, if (seleccionada) c.brand else c.borderStrong, NxShapes.Pill)
            .selectable(selected = seleccionada, role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(texto, fontSize = 15.sp, fontWeight = if (seleccionada) FontWeight.SemiBold else FontWeight.Normal, color = if (seleccionada) c.brandText else c.fg, maxLines = 1)
    }
}

// ── Dispositivos con sesión ─────────────────────────────────────────────────

@Composable
fun PerfilDispositivosContenido(
    dispositivos: CargaPerfil<List<DispositivoDto>>,
    cerrando: Set<Long>,
    avisosPendientes: Set<Long>,
    mensaje: PerfilPremiumRules.MensajeCierre?,
    ahora: Instant,
    onCerrar: (Long) -> Unit,
    onReintentar: () -> Unit,
    onDescartarMensaje: () -> Unit,
) {
    val c = NxTheme.colors
    var porCerrar by remember { mutableStateOf<DispositivoDto?>(null) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        Text(
            "Estos son los lugares donde tu cuenta tiene la sesión abierta. Si no reconoces uno, ciérralo y cambia tu contraseña.",
            fontSize = 16.sp,
            lineHeight = 22.sp,
            color = c.fg2,
        )
        if (mensaje != null) PerfilAviso(mensaje.texto, if (mensaje.advertencia) NxTone.Warning else NxTone.Success, onDescartarMensaje)
        when (dispositivos) {
            is CargaPerfil.Cargando -> PerfilEsqueletoGrupo(3)
            is CargaPerfil.Error -> PerfilErrorDeCarga(dispositivos.mensaje, onReintentar)
            is CargaPerfil.NoAplica -> Text("Esta cuenta no tiene sesiones que administrar.", fontSize = 15.sp, color = c.fg2)
            is CargaPerfil.Listo -> {
                if (dispositivos.datos.isEmpty()) {
                    Text("No hay sesiones abiertas.", fontSize = 15.sp, color = c.fg2)
                } else {
                    NxGrupo(vidrio = true) {
                        dispositivos.datos.forEachIndexed { i, d ->
                            FilaDispositivo(
                                d = d,
                                ahora = ahora,
                                cerrando = d.id in cerrando,
                                avisosPendientes = d.id in avisosPendientes,
                                onCerrar = { if (avisosPendientes.contains(d.id)) onCerrar(d.id) else porCerrar = d },
                            )
                            if (i != dispositivos.datos.lastIndex) Separador()
                        }
                    }
                }
            }
        }
    }
    porCerrar?.let { d ->
        AlertDialog(
            onDismissRequest = { porCerrar = null },
            title = { Text("¿Cerrar esta sesión?") },
            text = { Text("${d.nombre ?: "Ese equipo"} tendrá que volver a entrar con tu correo y contraseña.") },
            confirmButton = {
                TextButton(onClick = {
                    porCerrar = null
                    onCerrar(d.id)
                }) { Text("Cerrar sesión", color = NxTone.Danger.texto(), fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = { TextButton(onClick = { porCerrar = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun FilaDispositivo(d: DispositivoDto, ahora: Instant, cerrando: Boolean, avisosPendientes: Boolean, onCerrar: () -> Unit) {
    val c = NxTheme.colors
    val icono = when (PerfilPremiumRules.tipoDeEquipo(d)) {
        PerfilPremiumRules.TipoEquipo.Movil -> Icons.Outlined.PhoneAndroid
        PerfilPremiumRules.TipoEquipo.Tablet -> Icons.Outlined.Tablet
        PerfilPremiumRules.TipoEquipo.Escritorio -> Icons.Outlined.Computer
    }
    val actual = d.actual == true
    Row(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(if (actual) c.brand.copy(alpha = 0.14f) else c.surface),
            contentAlignment = Alignment.Center,
        ) { Icon(icono, contentDescription = null, tint = if (actual) c.brandText else c.fg2, modifier = Modifier.size(22.dp)) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(d.nombre ?: "Equipo", fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(PerfilPremiumRules.lineaDispositivo(d, ahora), fontSize = 13.sp, lineHeight = 18.sp, color = c.fg2, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (avisosPendientes) {
                Text("Sesión cerrada, pero siguen sus avisos.", fontSize = 13.sp, lineHeight = 18.sp, color = NxTone.Warning.texto())
            }
        }
        when {
            actual -> Box(
                Modifier.clip(NxShapes.Pill).background(NxTone.Success.fondo()).padding(horizontal = 10.dp, vertical = 5.dp),
            ) { Text("Esta sesión", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxTone.Success.texto(), maxLines = 1) }

            cerrando -> Box(Modifier.size(NxMedidas.Tactil), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.5.dp, color = c.brand)
            }

            else -> TextButton(onClick = onCerrar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text(
                    if (avisosPendientes) "Reintentar" else "Cerrar",
                    color = if (avisosPendientes) c.brandText else NxTone.Danger.texto(),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

// ── Cambiar contraseña ──────────────────────────────────────────────────────

/**
 * Los tres campos viven aquí y NO en el ViewModel ni en el estado guardado de la pantalla: una contraseña no se guarda, no se
 * encola y no sobrevive a la página. El botón se apaga mientras se envía y, si la cuenta quedó bloqueada (429), hasta que
 * pase el tiempo que dijo el servidor.
 */
@Composable
fun PerfilContrasenaContenido(
    ui: ContrasenaUi,
    ahoraMs: Long,
    onEnviar: (actual: String, nueva: String, confirmar: String) -> Unit,
    onListo: () -> Unit,
    modifier: Modifier = Modifier,
    valoresIniciales: Triple<String, String, String> = Triple("", "", ""),
) {
    val c = NxTheme.colors
    if (ui.exito != null) {
        Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
            NxTarjetaVidrio(contentPadding = PaddingValues(20.dp)) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(
                        if (ui.exito.advertencia) Icons.Outlined.WarningAmber else Icons.Outlined.CheckCircle,
                        contentDescription = null,
                        tint = if (ui.exito.advertencia) c.warning else c.success,
                        modifier = Modifier.size(56.dp),
                    )
                    Text(ui.exito.titulo, fontFamily = InterTight, fontSize = 24.sp, fontWeight = FontWeight.Bold, color = c.fg, textAlign = TextAlign.Center)
                    Text(ui.exito.detalle, fontSize = 16.sp, lineHeight = 22.sp, color = if (ui.exito.advertencia) NxTone.Warning.texto() else c.fg2, textAlign = TextAlign.Center)
                }
            }
            NxBotonMarca("Listo", onListo)
        }
        return
    }
    var actual by remember { mutableStateOf(valoresIniciales.first) }
    var nueva by remember { mutableStateOf(valoresIniciales.second) }
    var confirmar by remember { mutableStateOf(valoresIniciales.third) }
    var verActual by remember { mutableStateOf(false) }
    var verNueva by remember { mutableStateOf(false) }
    val bloqueada = ui.bloqueadaHastaMs != null && ahoraMs < ui.bloqueadaHastaMs
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        Text(
            "Al cambiarla cerramos tus otras sesiones: tendrás que volver a entrar en los demás equipos.",
            fontSize = 16.sp,
            lineHeight = 22.sp,
            color = c.fg2,
        )
        ui.errores[CampoContrasena.General]?.let { PerfilAvisoFijo(it, NxTone.Danger) }
        NxTarjetaVidrio(contentPadding = PaddingValues(16.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                PerfilCampoClave(
                    valor = actual, onCambio = { actual = it }, etiqueta = "Contraseña actual",
                    error = ui.errores[CampoContrasena.Actual], visible = verActual, onVisible = { verActual = !verActual },
                    imeAction = ImeAction.Next,
                )
                PerfilCampoClave(
                    valor = nueva, onCambio = { nueva = it }, etiqueta = "Contraseña nueva",
                    error = ui.errores[CampoContrasena.Nueva], visible = verNueva, onVisible = { verNueva = !verNueva },
                    imeAction = ImeAction.Next,
                )
                FuerzaContrasena(nueva)
                PerfilCampoClave(
                    valor = confirmar, onCambio = { confirmar = it }, etiqueta = "Repite la contraseña nueva",
                    error = ui.errores[CampoContrasena.Confirmar], visible = verNueva, onVisible = null,
                    imeAction = ImeAction.Done,
                )
                Text(PerfilPremiumRules.MENSAJE_POLITICA, fontSize = 13.sp, lineHeight = 18.sp, color = c.fg2)
            }
        }
        NxBotonMarca(
            text = "Cambiar contraseña",
            onClick = { onEnviar(actual, nueva, confirmar) },
            enabled = actual.isNotEmpty() && nueva.isNotEmpty() && confirmar.isNotEmpty() && !bloqueada,
            loading = ui.enviando,
        )
    }
}

@Composable
private fun PerfilAvisoFijo(texto: String, tono: NxTone) {
    Text(
        texto,
        Modifier.fillMaxWidth().clip(NxShapes.Card).background(tono.fondo()).padding(16.dp),
        fontSize = 15.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Medium,
        color = tono.texto(),
    )
}

@Composable
private fun PerfilCampoClave(
    valor: String,
    onCambio: (String) -> Unit,
    etiqueta: String,
    error: String?,
    visible: Boolean,
    onVisible: (() -> Unit)?,
    imeAction: ImeAction,
) {
    val c = NxTheme.colors
    OutlinedTextField(
        value = valor,
        onValueChange = onCambio,
        label = { Text(etiqueta) },
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        isError = error != null,
        supportingText = error?.let { e -> { Text(e, color = NxTone.Danger.texto()) } },
        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = imeAction),
        trailingIcon = onVisible?.let { toggle ->
            {
                Box(
                    Modifier
                        .size(NxMedidas.Tactil)
                        .clip(CircleShape)
                        .clickable(role = Role.Button, onClick = toggle)
                        .semantics { contentDescription = if (visible) "Ocultar contraseñas" else "Mostrar contraseñas" },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(if (visible) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility, contentDescription = null, tint = c.fg2)
                }
            }
        },
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = c.brand,
            unfocusedBorderColor = c.borderStrong,
            cursorColor = c.brand,
        ),
    )
}

@Composable
private fun FuerzaContrasena(nueva: String) {
    val c = NxTheme.colors
    val nivel = PerfilPremiumRules.fuerza(nueva)
    if (nivel == 0) return
    val color = when (nivel) {
        1 -> NxTone.Danger.texto()
        2 -> NxTone.Warning.texto()
        else -> NxTone.Success.texto()
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            repeat(3) { i ->
                Box(Modifier.weight(1f).height(5.dp).clip(CircleShape).background(if (i < nivel) color else c.border))
            }
        }
        Text("Seguridad: ${PerfilPremiumRules.etiquetaFuerza(nivel)}", fontSize = 13.sp, color = color)
    }
}

// ── Ayuda y soporte ─────────────────────────────────────────────────────────

@Composable
fun PerfilAyudaContenido(
    correo: String,
    web: String,
    version: String,
    mensaje: String?,
    onCorreo: () -> Unit,
    onWeb: () -> Unit,
    onCopiarDatos: () -> Unit,
    tintaCorreo: NxTinta,
    tintaWeb: NxTinta,
    tintaCopiar: NxTinta,
) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        Text(
            "¿Algo no funciona o tienes una duda? Escríbenos y dinos qué estabas haciendo.",
            fontSize = 16.sp,
            lineHeight = 22.sp,
            color = c.fg2,
        )
        NxGrupo(vidrio = true) {
            NxFila("Escribir a soporte", secundario = correo, inicio = { NxMosaico(tintaCorreo, Icons.Outlined.Email, lado = 40.dp) }, onClick = onCorreo)
            NxFila("Contacto en la web", secundario = web, inicio = { NxMosaico(tintaWeb, Icons.Outlined.Language, lado = 40.dp) }, onClick = onWeb)
            NxFila(
                "Copiar datos para soporte",
                secundario = "Versión de la app, teléfono y tu correo de cuenta",
                inicio = { NxMosaico(tintaCopiar, Icons.Outlined.ContentCopy, lado = 40.dp) },
                onClick = onCopiarDatos,
                separador = false,
            )
        }
        if (mensaje != null) Text(mensaje, fontSize = 14.sp, lineHeight = 19.sp, color = NxTone.Success.texto(), modifier = Modifier.padding(horizontal = 4.dp))
        Text("NEXARA $version", fontSize = 13.sp, color = c.muted, modifier = Modifier.padding(horizontal = 4.dp))
    }
}

// ── Privacidad y datos ──────────────────────────────────────────────────────

@Composable
fun PerfilPrivacidadContenido(
    lecturaIaPermitida: Boolean,
    onQuitarLecturaIa: () -> Unit,
    onAvisoPrivacidad: () -> Unit,
    tintaAviso: NxTinta,
    tintaIa: NxTinta,
) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        Text("Lo que NEXARA guarda de ti y lo que puedes retirar.", fontSize = 16.sp, lineHeight = 22.sp, color = c.fg2)
        NxGrupo(vidrio = true) {
            NxFila(
                "Aviso de privacidad",
                secundario = "Cómo se usan y se cuidan tus datos",
                inicio = { NxMosaico(tintaAviso, Icons.Outlined.PrivacyTip, lado = 40.dp) },
                onClick = onAvisoPrivacidad,
                separador = false,
            )
        }
        NxTarjetaVidrio(contentPadding = PaddingValues(16.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                NxMosaico(tintaIa, Icons.Outlined.Verified, lado = 40.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Lectura de mis fotos con IA", fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
                    Text(
                        if (lecturaIaPermitida) "Permitida: NEXARA lee las fotos que tomas (por ejemplo, un odómetro) para llenar el dato por ti."
                        else "Sin permiso: ninguna foto tuya se manda a leer con IA.",
                        fontSize = 14.sp,
                        lineHeight = 19.sp,
                        color = c.fg2,
                    )
                }
            }
            if (lecturaIaPermitida) {
                TextButton(onClick = onQuitarLecturaIa, modifier = Modifier.heightIn(min = NxMedidas.Tactil).padding(top = 4.dp)) {
                    Text("Dejar de leer mis fotos con IA", color = NxTone.Danger.texto(), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
