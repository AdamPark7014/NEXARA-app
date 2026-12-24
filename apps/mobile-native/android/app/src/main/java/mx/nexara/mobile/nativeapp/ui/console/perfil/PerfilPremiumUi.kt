package mx.nexara.mobile.nativeapp.ui.console.perfil

import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.fondo
import mx.nexara.mobile.nativeapp.ui.enterprise.punto
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.ui.theme.InterTight

/*
 * Perfil premium (20-12-2026), piezas de la pantalla principal: hero con anillo de perfil completo, «Mis números del mes»,
 * «Mis accesos» en mosaicos de vidrio y la lista de Preferencias. Todas son «sin estado»: reciben lo que pintan, para que las
 * capturas en la JVM las armen con datos de ejemplo y la pantalla las alimente con el ViewModel.
 */

/** El título de una sección del perfil («Mis números», «Mis accesos», «Preferencias»): el mismo de la maqueta. */
@Composable
fun PerfilTituloSeccion(texto: String, modifier: Modifier = Modifier) {
    Text(
        texto,
        modifier = modifier.semantics { heading() },
        fontFamily = InterTight,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.Bold,
        color = NxTheme.colors.fg,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
}

// ── Anillo de una cifra ─────────────────────────────────────────────────────

/**
 * Un anillo de una sola cifra (el de la foto y los tres de «Mis números»): pista suave, trazo con cabo redondo en degradado
 * de [desde] a [hasta] y el [contenido] al centro. Estático: nada se mueve mientras se lee. Para TalkBack lo dice quien lo usa.
 */
@Composable
fun PerfilAnillo(
    fraccion: Float,
    tamano: Dp,
    grosor: Dp,
    desde: Color,
    hasta: Color,
    modifier: Modifier = Modifier,
    contenido: @Composable () -> Unit = {},
) {
    val c = NxTheme.colors
    val pista = c.borderStrong.copy(alpha = if (c.isDark) 0.35f else 0.30f)
    val f = fraccion.coerceIn(0f, 1f)
    Box(modifier.size(tamano), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(tamano)) {
            val g = grosor.toPx()
            val lado = size.width - g
            val esquina = Offset(g / 2, g / 2)
            drawArc(pista, 0f, 360f, false, topLeft = esquina, size = Size(lado, lado), style = Stroke(g))
            if (f > 0f) {
                // El sweep arranca a la derecha: se gira −90° para empezar arriba.
                rotate(-90f) {
                    drawArc(
                        brush = Brush.sweepGradient(0f to desde, f.coerceAtLeast(0.05f) to hasta, 1f to hasta),
                        startAngle = 0f,
                        sweepAngle = 360f * f,
                        useCenter = false,
                        topLeft = esquina,
                        size = Size(lado, lado),
                        style = Stroke(g, cap = StrokeCap.Round),
                    )
                }
            }
        }
        contenido()
    }
}

// ── Hero ────────────────────────────────────────────────────────────────────

data class PerfilChipUi(val texto: String, val tono: NxTone = NxTone.Neutral, val punto: Boolean = false)

/** Un chip del perfil: píldora con el fondo y el texto de su tono, y un punto de color si es un estado. */
@Composable
fun PerfilChipVista(chip: PerfilChipUi) {
    Row(
        Modifier
            .clip(NxShapes.Pill)
            .background(chip.tono.fondo())
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (chip.punto) Box(Modifier.size(7.dp).clip(CircleShape).background(chip.tono.punto()))
        Text(chip.texto, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = chip.tono.texto(), maxLines = 1)
    }
}

/**
 * La foto con su anillo de «perfil completo» y, abajo a la derecha, el botón de cámara (48 dp de toque). Mientras sube se
 * atenúa y gira el indicador; sin permiso de [onCambiarFoto] (`null`) no hay botón.
 */
@Composable
private fun PerfilFotoConAnillo(
    nombre: String,
    fotoUrl: String?,
    fraccionPerfil: Float?,
    subiendo: Boolean,
    onCambiarFoto: (() -> Unit)?,
) {
    val c = NxTheme.colors
    val descripcion = buildString {
        append("Foto de perfil de ").append(nombre)
        if (fraccionPerfil != null) append(". Perfil completo al ").append(Math.round(fraccionPerfil * 100)).append(" por ciento")
    }
    Box(Modifier.size(100.dp).semantics { contentDescription = descripcion }, contentAlignment = Alignment.Center) {
        PerfilAnillo(
            fraccion = fraccionPerfil ?: 0f,
            tamano = 100.dp,
            grosor = 5.dp,
            desde = NxAnilloMedidas.Teal,
            hasta = c.brand,
        ) {
            Box(contentAlignment = Alignment.Center) {
                NxAvatar(nombre, fotoUrl = fotoUrl, lado = 82.dp)
                if (subiendo) {
                    Box(Modifier.size(82.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.38f)), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp, color = Color.White)
                    }
                }
            }
        }
        if (fraccionPerfil != null) {
            // Cuánto lleva su expediente, sobre el filo del anillo (igual que iPhone).
            Text(
                "${Math.round(fraccionPerfil * 100)} %",
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .offset(y = 9.dp)
                    .clip(CircleShape)
                    .background(c.card)
                    .border(1.dp, c.border, CircleShape)
                    .padding(horizontal = 8.dp, vertical = 1.dp)
                    .clearAndSetSemantics { },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
                maxLines = 1,
            )
        }
        if (onCambiarFoto != null) {
            Box(
                Modifier
                    .align(Alignment.BottomEnd)
                    .size(NxMedidas.Tactil)
                    .offset(x = 8.dp, y = 8.dp)
                    .clip(CircleShape)
                    .clickable(enabled = !subiendo, role = Role.Button, onClick = onCambiarFoto)
                    .semantics { contentDescription = "Cambiar foto de perfil" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(Brush.verticalGradient(listOf(NxAnilloMedidas.Teal, c.brand)))
                        .border(1.5.dp, Color.White.copy(alpha = 0.7f), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.PhotoCamera, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                }
            }
        }
    }
}

/**
 * La tarjeta de vidrio con la foto, el nombre, el puesto, el equipo y dos chips (jornada y número de empleado). Con letra
 * grande (≥ 1,15) se apila al centro en vez de apretar el nombre junto a la foto.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PerfilHeroPremium(
    nombre: String,
    fotoUrl: String?,
    puesto: String,
    equipo: String?,
    fraccionPerfil: Float?,
    chips: List<PerfilChipUi>,
    subiendoFoto: Boolean,
    errorFoto: String?,
    onCambiarFoto: (() -> Unit)?,
    modifier: Modifier = Modifier,
    onDescartarErrorFoto: () -> Unit = {},
) {
    val c = NxTheme.colors
    val apilado = LocalDensity.current.fontScale > 1.15f
    val datos: @Composable (Alignment.Horizontal) -> Unit = { alineacion ->
        Column(Modifier.fillMaxWidth(), horizontalAlignment = alineacion, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                nombre,
                modifier = Modifier.semantics { heading() },
                fontFamily = InterTight,
                fontSize = 22.sp,
                lineHeight = 28.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                textAlign = if (alineacion == Alignment.CenterHorizontally) TextAlign.Center else TextAlign.Start,
            )
            Text(
                puesto,
                fontSize = 17.sp,
                lineHeight = 22.sp,
                color = c.fg2,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = if (alineacion == Alignment.CenterHorizontally) TextAlign.Center else TextAlign.Start,
            )
            if (!equipo.isNullOrBlank()) {
                Text(
                    equipo,
                    fontSize = 15.sp,
                    color = c.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = if (alineacion == Alignment.CenterHorizontally) TextAlign.Center else TextAlign.Start,
                )
            }
            if (chips.isNotEmpty()) {
                FlowRow(
                    Modifier.fillMaxWidth().padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, alineacion),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) { chips.forEach { PerfilChipVista(it) } }
            }
        }
    }
    NxTarjetaVidrio(modifier, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)) {
        if (apilado) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                PerfilFotoConAnillo(nombre, fotoUrl, fraccionPerfil, subiendoFoto, onCambiarFoto)
                datos(Alignment.CenterHorizontally)
            }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                PerfilFotoConAnillo(nombre, fotoUrl, fraccionPerfil, subiendoFoto, onCambiarFoto)
                Box(Modifier.weight(1f)) { datos(Alignment.Start) }
            }
        }
        if (errorFoto != null) {
            Column(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalAlignment = Alignment.End) {
                Text(errorFoto, Modifier.fillMaxWidth(), fontSize = 14.sp, lineHeight = 19.sp, color = NxTone.Danger.texto())
                TextButton(onClick = onDescartarErrorFoto, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Entendido") }
            }
        }
    }
}

// ── Mis números del mes ─────────────────────────────────────────────────────

private fun colorDeNumero(clave: String, brand: Color): Pair<Color, Color> = when (clave) {
    "horas" -> NxAnilloMedidas.Teal to brand
    "puntualidad" -> NxAnilloMedidas.CieloClaro to NxAnilloMedidas.Cielo
    else -> Color(0xFF3CC47C) to Color(0xFF16A34A)
}

/**
 * «Mis números del mes»: tres anillos (horas, puntualidad, actividades) en una tarjeta de vidrio, con el selector de mes
 * arriba. [carga] manda: cargando = esqueleto, error = frase y «Reintentar», sin datos que mostrar (`NoAplica`) = no se pinta.
 */
@Composable
fun PerfilNumerosPremium(
    etiquetaMes: String,
    carga: CargaPerfil<MiResumenMesDto>,
    puedeAtras: Boolean,
    puedeAdelante: Boolean,
    onAnterior: () -> Unit,
    onSiguiente: () -> Unit,
    onReintentar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (carga is CargaPerfil.NoAplica) return
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PerfilTituloSeccion("Mis números")
        NxTarjetaVidrio(contentPadding = PaddingValues(horizontal = 8.dp, vertical = 12.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                SelectorMesBoton(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, "Mes anterior", puedeAtras, onAnterior)
                Text(
                    etiquetaMes.replaceFirstChar { it.uppercase() },
                    Modifier.weight(1f),
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                SelectorMesBoton(Icons.AutoMirrored.Outlined.KeyboardArrowRight, "Mes siguiente", puedeAdelante, onSiguiente)
            }
            Spacer(Modifier.height(4.dp))
            when (carga) {
                is CargaPerfil.Cargando -> Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) { repeat(3) { NxSkeletonBlock(Modifier.weight(1f), height = 128.dp, cornerRadius = 16.dp) } }

                is CargaPerfil.Error -> Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp)) {
                    Text(carga.mensaje, fontSize = 15.sp, color = c.fg2)
                    TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Reintentar") }
                }

                is CargaPerfil.Listo -> {
                    val numeros = PerfilPremiumRules.numeros(carga.datos)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .semantics(mergeDescendants = true) { contentDescription = PerfilPremiumRules.descripcionNumeros(numeros) },
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        numeros.forEachIndexed { i, n ->
                            if (i > 0) Box(Modifier.padding(vertical = 4.dp).width(1.dp).height(56.dp).background(c.borderSubtle))
                            NumeroColumna(n, Modifier.weight(1f))
                        }
                    }
                    PerfilPremiumRules.detalleActividades(carga.datos)?.let { detalle ->
                        Text(
                            detalle,
                            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
                            fontSize = 13.sp,
                            color = c.fg2,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                is CargaPerfil.NoAplica -> Unit
            }
        }
    }
}

@Composable
private fun SelectorMesBoton(icono: ImageVector, descripcion: String, habilitado: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = if (habilitado) NxTheme.colors.fg else NxTheme.colors.muted.copy(alpha = 0.45f), modifier = Modifier.size(26.dp))
    }
}

@Composable
private fun NumeroColumna(n: PerfilPremiumRules.NumeroMes, modifier: Modifier = Modifier) {
    // Maqueta v4 (21-12, igual que iOS): la cifra plana y grande, sin anillo.
    val c = NxTheme.colors
    Column(modifier.padding(horizontal = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            if (n.clave == "horas") "${n.valor} h" else n.valor,
            fontFamily = InterTight,
            fontSize = 26.sp,
            fontWeight = FontWeight.Bold,
            color = if (n.clave == "puntualidad") c.brandText else c.fg,
            maxLines = 1,
            softWrap = false,
        )
        Text(n.titulo.lowercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(n.pie, fontSize = 12.sp, lineHeight = 16.sp, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

// ── Mis accesos ─────────────────────────────────────────────────────────────

data class PerfilTileUi(
    val titulo: String,
    val subtitulo: String?,
    val icono: ImageVector,
    val tinta: NxTinta,
    /** Pendientes por atender: > 0 pinta la insignia roja con la cifra. */
    val insignia: Int = 0,
    val onClick: () -> Unit,
)

/** El dibujo de color de cada acceso (maqueta v4, igual que iOS). */
internal fun dibujoDeAcceso(titulo: String): String {
    val t = titulo.lowercase()
    return when {
        "asistencia" in t -> "asistencia"
        "viático" in t || "viatico" in t -> "maleta"
        "vacaciones" in t -> "reuniones"
        "nómina" in t || "nomina" in t || "recibo" in t -> "pagos"
        else -> "usuarios"
    }
}

/** «Lo mío» (maqueta v4, 21-12; igual que iOS): lista agrupada con el dibujo de color, título, una línea, insignia y flecha. */
@Composable
fun PerfilAccesosPremium(tiles: List<PerfilTileUi>, modifier: Modifier = Modifier) {
    if (tiles.isEmpty()) return
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PerfilTituloSeccion("Lo mío")
        NxGrupo(vidrio = true) {
            tiles.forEachIndexed { i, t ->
                val descripcion = buildString {
                    append(t.titulo)
                    t.subtitulo?.let { append(". ").append(it) }
                    if (t.insignia > 0) append(". ").append(t.insignia).append(if (t.insignia == 1) " pendiente" else " pendientes")
                }
                if (i > 0) androidx.compose.material3.HorizontalDivider(color = c.borderSubtle)
                mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
                    titulo = t.titulo,
                    subtitulo = t.subtitulo,
                    modifier = Modifier
                        .clickable(role = Role.Button, onClick = t.onClick)
                        .semantics(mergeDescendants = true) { contentDescription = descripcion },
                    izquierda = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(dibujoDeAcceso(t.titulo)) },
                    derecha = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (t.insignia > 0) InsigniaDeTile(t.insignia)
                            Icon(
                                Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                                contentDescription = null,
                                tint = c.muted,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun InsigniaDeTile(n: Int) {
    Box(
        Modifier.heightIn(min = 24.dp).widthIn(min = 24.dp).clip(CircleShape).background(NxTheme.colors.danger).padding(horizontal = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(if (n > 99) "99+" else n.toString(), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 1)
    }
}

@Composable
private fun TextoDeTile(t: PerfilTileUi) {
    val c = NxTheme.colors
    Text(t.titulo, fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold, color = c.fg, maxLines = 3, overflow = TextOverflow.Ellipsis)
    if (!t.subtitulo.isNullOrBlank()) {
        Text(t.subtitulo, fontSize = 13.sp, lineHeight = 17.sp, color = c.fg2, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
    }
}

// ── Preferencias ────────────────────────────────────────────────────────────

data class PerfilPrefUi(
    val titulo: String,
    val subtitulo: String?,
    val icono: ImageVector,
    val tinta: NxTinta,
    val onClick: () -> Unit,
)

/** La lista de Preferencias: una fila por página (Avisos, Seguridad, Apariencia, Ayuda…) con su mosaico de color. */
@Composable
fun PerfilPreferenciasPremium(filas: List<PerfilPrefUi>, modifier: Modifier = Modifier) {
    if (filas.isEmpty()) return
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PerfilTituloSeccion("Preferencias")
        NxGrupo(vidrio = true) {
            filas.forEachIndexed { i, f ->
                NxFila(
                    principal = f.titulo,
                    secundario = f.subtitulo,
                    inicio = { PerfilIconoSuave(f.tinta, f.icono) },
                    onClick = f.onClick,
                    separador = i != filas.lastIndex,
                )
            }
        }
    }
}

/** El glifo en su color sobre un cuadro tintado claro (maqueta v4), en vez del mosaico lleno. */
@Composable
internal fun PerfilIconoSuave(tinta: NxTinta, icono: ImageVector, lado: androidx.compose.ui.unit.Dp = 40.dp) {
    Box(
        Modifier.size(lado).clip(androidx.compose.foundation.shape.RoundedCornerShape(lado * 0.3f)).background(tinta.relleno.copy(alpha = 0.13f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = tinta.relleno, modifier = Modifier.size(lado * 0.5f))
    }
}
