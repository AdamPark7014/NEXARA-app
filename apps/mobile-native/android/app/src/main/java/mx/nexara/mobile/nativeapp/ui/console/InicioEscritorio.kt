package mx.nexara.mobile.nativeapp.ui.console

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.BandejaRules
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.console.ServiciosRepository
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.icono
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.data.console.OperativoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBellButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.theme.InterTight
import mx.nexara.mobile.nativeapp.ui.theme.NxPreferencias
import mx.nexara.mobile.nativeapp.ui.theme.NxTema
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens

/**
 * Tableta y pantalla grande como la web (Adam, 16-12-2026, con la captura de `app.nexara.com.mx/erp/inicio`: «o sea
 * así mira»). Sin barra lateral ni barra inferior: arriba la barra de la web (logo, buscar, Asignar, campana y tu
 * foto); Inicio con saludo, los tres cuadros grandes (Proyectos, Servicios, Operativo) y abajo la cuadrícula de
 * módulos; el chat en la burbuja de la esquina. Mismas reglas que `apps/web/lib/inicio-cuadros.ts`.
 * Sin Android: `InicioEscritorioRulesTest`.
 */
object InicioEscritorioRules {
    /** El mosaico más chico y el hueco entre mosaicos de la cuadrícula (`CUADRO_MIN` y gap de la web). */
    const val CUADRO_MIN = 128
    const val CUADRO_HUECO = 12
    const val COLUMNAS_MAX = 6

    /** Desde este margen lateral (dp) la burbuja del chat cabe a la orilla sin tapar los botones de la pantalla. */
    const val MARGEN_BURBUJA = 96

    /** «Buenos días», «Buenas tardes» o «Buenas noches», igual que la web. */
    fun saludo(hora: Int): String = when (hora) {
        in 5..11 -> "Buenos días"
        in 12..18 -> "Buenas tardes"
        else -> "Buenas noches"
    }

    /** «Buenos días, Christian»: solo el primer nombre. */
    fun titulo(hora: Int, nombre: String?): String {
        val primero = nombre?.trim()?.split(Regex("\\s+"))?.firstOrNull()?.takeIf { it.isNotEmpty() }
        return if (primero == null) saludo(hora) else "${saludo(hora)}, $primero"
    }

    /**
     * Cuántas columnas: las que caben (3 a 6) y, si el último renglón quedaría con un solo mosaico, una menos. Con
     * pocos mosaicos no pasa de los que hay. Como `columnasDeCuadros` de la web.
     */
    fun columnas(n: Int, anchoDp: Int): Int {
        val caben = ((anchoDp + CUADRO_HUECO) / (CUADRO_MIN + CUADRO_HUECO)).coerceIn(3, COLUMNAS_MAX)
        val cols = if (n > caben && n % caben == 1 && caben > 3) caben - 1 else caben
        return cols.coerceAtMost(n.coerceAtLeast(1)).coerceAtLeast(1)
    }

    /** ¿La burbuja flota en la esquina (sobra margen junto al contenido centrado) o va como ícono en la barra? */
    fun burbujaFlotante(anchoDp: Int, tope: Int): Boolean = (anchoDp - tope) / 2 >= MARGEN_BURBUJA

    /** «Miércoles, 16 de diciembre». */
    fun fecha(dia: java.time.LocalDate): String {
        val es = java.util.Locale.forLanguageTag("es-MX")
        val texto = dia.format(java.time.format.DateTimeFormatter.ofPattern("EEEE, d 'de' MMMM", es))
        return texto.replaceFirstChar { it.titlecase(es) }
    }
}

/** Un mosaico de la cuadrícula de Inicio: un módulo o una pestaña (Resumen, Actividades, Asistencia). */
data class MosaicoInicio(
    val clave: String,
    val etiqueta: String,
    val icono: ImageVector,
    val tinta: NxTinta,
    val onClick: () -> Unit,
)

/** La barra de arriba en tableta y pantalla grande, como la de la web. */
@Composable
internal fun NxBarraSuperiorEscritorio(
    onInicio: () -> Unit,
    onBack: (() -> Unit)?,
    onBuscar: () -> Unit,
    onAsignar: (() -> Unit)?,
    unreadCount: Int,
    onCampana: () -> Unit,
    nombre: String?,
    fotoUrl: String?,
    semilla: String?,
    onAvatar: () -> Unit,
    /** Con la burbuja sin lugar en la esquina, el chat va aquí. null = no lleva chat o ya flota. */
    onChat: (() -> Unit)?,
    chatSinLeer: Int,
) {
    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .background(c.surface)
            .statusBarsPadding()
            .heightIn(min = 64.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver", tint = c.fg) }
        }
        Row(
            Modifier
                .clip(RoundedCornerShape(10.dp))
                .clickable(role = Role.Button, onClick = onInicio)
                .semantics(mergeDescendants = true) { contentDescription = "NEXARA, ir a Inicio" }
                .padding(horizontal = 6.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(NxTokens.Dark.Bg), contentAlignment = Alignment.Center) {
                Image(painterResource(R.drawable.logo_nexara), contentDescription = null, modifier = Modifier.size(26.dp), contentScale = ContentScale.Fit)
            }
            Text("NEXARA", fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = 1.sp, color = c.fg)
        }
        // Buscar: abre Módulos con su búsqueda (módulo, cliente, folio o persona), como Ctrl K en la web. Ocupa lo que
        // sobra hasta 460 dp, pegado a los botones: la barra llega a la orilla derecha como la de la web.
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
        Row(
            Modifier
                .widthIn(max = 460.dp)
                .fillMaxWidth()
                .heightIn(min = 44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(c.card)
                .border(BorderStroke(1.dp, c.border), RoundedCornerShape(12.dp))
                .clickable(role = Role.Button, onClick = onBuscar)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Outlined.Search, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
            Text("Buscar módulo, cliente, folio o persona…", fontSize = 14.sp, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        }
        if (onAsignar != null) {
            Row(
                Modifier
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(c.brandSoft)
                    .clickable(role = Role.Button, onClick = onAsignar)
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
                Text("Asignar", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = c.brandText)
                // Como la web: se asigna escribiendo o dictando.
                Icon(Icons.Outlined.Mic, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
            }
        }
        if (onChat != null) IconoChat(chatSinLeer, onChat)
        // Tema claro / oscuro, como el botón de la web. Lo mismo que «Mi perfil › Tema».
        IconButton(onClick = { NxPreferencias.cambiarTema(if (c.isDark) NxTema.CLARO else NxTema.OSCURO) }) {
            Icon(
                if (c.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                contentDescription = if (c.isDark) "Cambiar a tema claro" else "Cambiar a tema oscuro",
                tint = c.fg,
            )
        }
        NxBellButton(unreadCount = unreadCount, onClick = onCampana)
        Box(
            Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onAvatar).semantics { contentDescription = "Mi perfil" },
        ) { NxAvatar(nombre, fotoUrl = fotoUrl, lado = 38.dp, semilla = semilla) }
    }
}

@Composable
private fun IconoChat(sinLeer: Int, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box(contentAlignment = Alignment.TopEnd) {
        IconButton(onClick = onClick) {
            Icon(Icons.AutoMirrored.Outlined.Chat, contentDescription = if (sinLeer > 0) "Chat, $sinLeer sin leer" else "Chat", tint = c.fg)
        }
        if (sinLeer > 0) Insignia(sinLeer, Modifier.padding(top = 6.dp, end = 6.dp))
    }
}

@Composable
private fun Insignia(cuenta: Int, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Box(
        modifier.clip(RoundedCornerShape(50)).background(c.danger).border(1.5.dp, c.card, RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 1.dp),
    ) { Text(if (cuenta > 99) "99+" else cuenta.toString(), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White) }
}

/**
 * La burbuja de la esquina: el orbe de Nexi (Adam, 16-12-2026: «que se vea la burbuja de IA en lugar del
 * ícono de mensajes»), con los mensajes sin leer en la insignia. Una sola burbuja, como la web.
 */
@Composable
internal fun NxBurbujaChat(
    sinLeer: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    quieta: Boolean = false,
    /** Con el chat privado del Asistente encendido va el orbe; sin él (o si el estado no llega), el ícono de mensajes. */
    conAsistente: Boolean = true,
) {
    val c = NxTheme.colors
    if (!conAsistente) {
        Box(modifier, contentAlignment = Alignment.TopEnd) {
            Box(
                Modifier
                    .size(60.dp)
                    .shadow(8.dp, CircleShape)
                    .clip(CircleShape)
                    .background(c.brand)
                    .clickable(role = Role.Button, onClick = onClick)
                    .semantics { contentDescription = if (sinLeer > 0) "Abrir el chat, $sinLeer sin leer" else "Abrir el chat" },
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.AutoMirrored.Outlined.Chat, contentDescription = null, tint = Color.White, modifier = Modifier.size(26.dp)) }
            if (sinLeer > 0) Insignia(sinLeer)
        }
        return
    }
    Box(modifier, contentAlignment = Alignment.TopEnd) {
        Box(
            Modifier
                .size(64.dp)
                .shadow(10.dp, CircleShape)
                .clip(CircleShape)
                .background(c.card)
                .border(BorderStroke(1.dp, c.border), CircleShape)
                .clickable(role = Role.Button, onClick = onClick)
                .semantics { contentDescription = if (sinLeer > 0) "Abrir Nexi y tus chats, $sinLeer sin leer" else "Abrir Nexi y tus chats" },
            contentAlignment = Alignment.Center,
        ) { mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente(talla = 52.dp, quieta = quieta || LocalInspectionMode.current) }
        if (sinLeer > 0) Insignia(sinLeer)
    }
}

/** Un dato de «lo que te espera hoy» bajo el saludo (decisiones, asistencia, evidencias), como la web. */
internal data class ChipDeInicio(
    val clave: String,
    val valor: String,
    val etiqueta: String,
    val icono: ImageVector,
    val tono: InicioCifrasRules.Tono = InicioCifrasRules.Tono.NORMAL,
    val onClick: (() -> Unit)? = null,
)

/** Inicio de tableta y pantalla grande: saludo, los tres cuadros grandes con sus cifras y la cuadrícula de módulos. */
@Composable
internal fun InicioDeCuadros(
    titulo: String,
    fecha: String,
    vertientes: List<Pair<ModulosRules.CuadroVertiente, NxTinta>>,
    onVertiente: (ModulosRules.CuadroVertiente) -> Unit,
    mosaicos: List<MosaicoInicio>,
    frase: String = "",
    chips: List<ChipDeInicio> = emptyList(),
    /** «Te toca decidir», entre el saludo y los cuadros; no ocupa nada si no hay qué decidir. */
    decidir: (@Composable () -> Unit)? = null,
    cifras: (ModulosRules.Vertiente) -> List<InicioCifrasRules.Cifra>? = { null },
) {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxSize()
            .background(c.surface)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(titulo, fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 28.sp, color = c.fg, modifier = Modifier.semantics { heading() })
            Text(fecha, fontSize = 15.sp, color = c.fg2)
            if (frase.isNotEmpty()) Text(frase, fontSize = 15.sp, color = c.fg, modifier = Modifier.padding(top = 6.dp))
            if (chips.isNotEmpty()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(top = 10.dp).semantics { contentDescription = "Lo que te espera hoy" },
                ) { chips.forEach { ChipDeHoy(it) } }
            }
            if (decidir != null) {
                // Dentro del bloque del saludo: sin pendientes no deja un hueco. Con tope de ancho, los botones no se estiran.
                Box(Modifier.widthIn(max = 720.dp).padding(top = 16.dp)) { decidir() }
            }
        }
        if (vertientes.isNotEmpty()) {
            // Las tarjetas del mismo alto aunque una etiqueta ocupe dos renglones («tickets abiertos»). Cuatro van de dos
            // en dos: en una tableta, cuatro en fila cortarían las frases.
            val porFila = if (vertientes.size > 3) 2 else 3
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                vertientes.chunked(porFila).forEach { fila ->
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Max)) {
                        fila.forEach { (cuadro, tinta) ->
                            CuadroGrande(cuadro, tinta, cifras(cuadro.vertiente), onClick = { onVertiente(cuadro) }, modifier = Modifier.weight(1f).fillMaxHeight())
                        }
                        repeat(porFila - fila.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val cols = InicioEscritorioRules.columnas(mosaicos.size, maxWidth.value.toInt())
            Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
                mosaicos.chunked(cols).forEach { fila ->
                    Row(horizontalArrangement = Arrangement.spacedBy(InicioEscritorioRules.CUADRO_HUECO.dp), modifier = Modifier.fillMaxWidth()) {
                        fila.forEach { m -> CeldaDeInicio(m, Modifier.weight(1f)) }
                        repeat(cols - fila.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
        Spacer(Modifier.height(48.dp))
    }
}

@Composable
private fun CuadroGrande(
    cuadro: ModulosRules.CuadroVertiente,
    tinta: NxTinta,
    cifras: List<InicioCifrasRules.Cifra>?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val v = cuadro.vertiente
    val leido = buildString {
        append(v.titulo).append(", ").append(v.frase)
        cifras?.forEach { append(", ").append(it.valor).append(' ').append(it.etiqueta) }
    }
    Column(
        modifier
            .clip(RoundedCornerShape(20.dp))
            .background(c.card)
            .border(BorderStroke(1.dp, c.border), RoundedCornerShape(20.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = leido }
            .heightIn(min = 112.dp)
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            if (mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(cuadro.vertiente.name)) mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorDibujo(cuadro.vertiente.name, lado = 64.dp) else NxMosaico(tinta, cuadro.icono(), lado = 64.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(v.titulo, fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(v.frase, fontSize = 14.sp, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        // Sin datos no hay número: el renglón ni se dibuja (nunca un cero falso).
        if (cifras != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                cifras.forEach { n ->
                    Column(
                        Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.surface)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Text(
                            n.valor.toString(),
                            fontFamily = InterTight,
                            fontWeight = FontWeight.Bold,
                            fontSize = 24.sp,
                            color = colorDeTono(n.tono),
                            maxLines = 1,
                        )
                        Text(n.etiqueta, fontSize = 12.sp, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun colorDeTono(t: InicioCifrasRules.Tono): Color {
    val c = NxTheme.colors
    return when (t) {
        InicioCifrasRules.Tono.NORMAL -> c.fg
        InicioCifrasRules.Tono.ALERTA -> c.warning
        InicioCifrasRules.Tono.PELIGRO -> c.danger
    }
}

@Composable
private fun ChipDeHoy(chip: ChipDeInicio) {
    val c = NxTheme.colors
    val tinta = if (chip.tono == InicioCifrasRules.Tono.NORMAL) c.brand else colorDeTono(chip.tono)
    Row(
        Modifier
            .clip(CircleShape)
            .background(c.card)
            .border(BorderStroke(1.dp, c.border), CircleShape)
            .then(if (chip.onClick != null) Modifier.clickable(role = Role.Button, onClick = chip.onClick) else Modifier)
            .semantics(mergeDescendants = true) { contentDescription = "${chip.valor} ${chip.etiqueta}" }
            .heightIn(min = 40.dp)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(chip.icono, contentDescription = null, tint = tinta, modifier = Modifier.size(18.dp))
        Text(chip.valor, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.fg)
        Text(chip.etiqueta, fontSize = 14.sp, color = c.fg2)
    }
}

@Composable
private fun CeldaDeInicio(m: MosaicoInicio, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .clickable(role = Role.Button, onClick = m.onClick)
            .semantics(mergeDescendants = true) { contentDescription = m.etiqueta }
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier
                .size(96.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(c.card)
                .border(BorderStroke(1.dp, c.border), RoundedCornerShape(22.dp)),
            contentAlignment = Alignment.Center,
        ) { NxMosaico(m.tinta, m.icono, lado = 58.dp) }
        Text(
            m.etiqueta,
            fontSize = 15.sp,
            fontWeight = FontWeight.Medium,
            color = c.fg,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/**
 * Inicio de tableta y pantalla grande armado con lo que la persona puede abrir: los cuadros grandes de
 * [ModulosRules.vertientes] y abajo Resumen (el Inicio de siempre), Actividades, Asistencia y sus módulos.
 */
@Composable
internal fun InicioDeEscritorio(
    nombre: String?,
    extras: List<CoreExtraModule>,
    tieneActividades: Boolean,
    /** Las pestañas que tiene la persona (rutas). */
    tabs: Set<String>,
    onResumen: () -> Unit,
    onPestana: (String) -> Unit,
    onModulo: (ModulosRules.Modulo) -> Unit,
    /** Cifras ya armadas (capturas); sin ellas se piden a la API. */
    datosFijos: DatosDeInicio? = null,
    /** «Te toca decidir» con sus botones, ahí mismo. */
    decidir: (@Composable () -> Unit)? = null,
) {
    val oscuro = NxTheme.colors.isDark
    val zona = java.time.ZoneId.of("America/Mexico_City")
    val ahora = remember { java.time.ZonedDateTime.now(zona) }
    val visibles = remember(extras) { ModulosRules.visibles(extras, false) }
    val vertientes = remember(visibles, tieneActividades) { ModulosRules.vertientes(visibles, tieneActividades) }
    val abajo = remember(visibles, vertientes) { ModulosRules.sinVertientes(visibles, vertientes) }
    val actividadesArriba = vertientes.any { it.modulo == null }
    val mosaicos = buildList {
        add(MosaicoInicio("resumen", "Resumen", Icons.Outlined.Dashboard, NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 40.0, oscuro), onResumen))
        if (ConsoleRoutes.Activities in tabs && !actividadesArriba) {
            add(MosaicoInicio("actividades", "Actividades", Icons.Outlined.CheckBox, NxTintas.deModulo(NxFamiliaModulo.EQUIPO, -50.0, oscuro)) { onPestana(ConsoleRoutes.Activities) })
        }
        if (ConsoleRoutes.Attendance in tabs) {
            add(MosaicoInicio("asistencia", "Asistencia", Icons.Outlined.Schedule, NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 40.0, oscuro)) { onPestana(ConsoleRoutes.Attendance) })
        }
        abajo.forEach { m -> add(MosaicoInicio(m.clave, m.etiqueta, m.icono(), ModulosRules.tintaDe(m.clave, oscuro)) { onModulo(m) }) }
    }
    val datos = datosFijos ?: cifrasDeInicio(vertientes.map { it.vertiente }.toSet())
    val aprobaciones = visibles.firstOrNull { it.clave == CoreExtraModule.APROBACIONES.key }
    val chips = buildList {
        datos.decidir?.takeIf { it > 0 }?.let { n ->
            add(ChipDeInicio("decidir", n.toString(), "te toca decidir", Icons.Outlined.TaskAlt, InicioCifrasRules.Tono.ALERTA, aprobaciones?.let { m -> { onModulo(m) } }))
        }
        datos.asistencia?.let { a ->
            add(ChipDeInicio("asistencia", "${a.presentes} / ${a.total}", "asistencia", Icons.Outlined.Schedule, onClick = if (ConsoleRoutes.Attendance in tabs) ({ onPestana(ConsoleRoutes.Attendance) }) else null))
        }
        datos.operativo?.porRevisar?.takeIf { it > 0 }?.let { n ->
            add(ChipDeInicio("revisar", n.toString(), "evidencias por revisar", Icons.Outlined.Visibility, onClick = if (ConsoleRoutes.Activities in tabs) ({ onPestana(ConsoleRoutes.Activities) }) else null))
        }
    }
    InicioDeCuadros(
        titulo = InicioEscritorioRules.titulo(ahora.hour, nombre),
        fecha = InicioEscritorioRules.fecha(ahora.toLocalDate()),
        vertientes = vertientes.map { it to ModulosRules.tintaDeVertiente(it, oscuro) },
        onVertiente = { cuadro ->
            OperativoRules.areaPedida = OperativoRules.areaDeTarjeta(cuadro.vertiente)
            cuadro.modulo?.let(onModulo) ?: onPestana(ConsoleRoutes.Activities)
        },
        mosaicos = mosaicos,
        frase = InicioCifrasRules.fraseDelDia(datos.decidir),
        chips = chips,
        decidir = decidir,
        cifras = { v -> InicioCifrasRules.cifrasDe(v, datos.proyectos, datos.servicios, datos.operativo, datos.resumen) },
    )
}

/** Lo que trae cada cuadro; cada llamada falla sola y entonces su cuadro se queda sin número. */
internal data class DatosDeInicio(
    val proyectos: InicioCifrasRules.Proyectos? = null,
    val servicios: InicioCifrasRules.Servicios? = null,
    val operativo: InicioCifrasRules.Operativo? = null,
    val resumen: InicioCifrasRules.Resumen? = null,
    val asistencia: InicioCifrasRules.Asistencia? = null,
    val decidir: Int? = null,
)

/** Como `useCifras` de la web: solo pide lo de los cuadros que la persona ve, más sus decisiones pendientes. */
@Composable
internal fun cifrasDeInicio(cuadros: Set<ModulosRules.Vertiente>, conDecidir: Boolean = true, /** Sube para volver a pedirlas. */ recarga: Int = 0): DatosDeInicio {
    if (LocalInspectionMode.current) return DatosDeInicio()
    val app = LocalContext.current.applicationContext
    var datos by remember { mutableStateOf(DatosDeInicio()) }
    LaunchedEffect(cuadros, recarga) {
        coroutineScope {
            if (ModulosRules.Vertiente.PROYECTOS in cuadros) launch {
                val filas = runCatching { CoreExtrasRepository(app).proyectos() }.getOrNull()
                datos = datos.copy(proyectos = InicioCifrasRules.deProyectos(filas))
            }
            if (ModulosRules.Vertiente.SERVICIOS in cuadros) launch {
                val panel = runCatching { ServiciosRepository(app).panel() }.getOrNull()
                datos = datos.copy(servicios = InicioCifrasRules.deServicios(panel))
            }
            if (ModulosRules.Vertiente.COMERCIAL in cuadros) launch {
                val r = runCatching { OperativoRepository(app).resumen() }.getOrNull()
                datos = datos.copy(resumen = InicioCifrasRules.deResumen(r))
            }
            if (ModulosRules.Vertiente.OPERATIVO in cuadros) launch {
                val pizarra = runCatching { CoreActivitiesRepository(app).board() }.getOrNull()
                datos = datos.copy(operativo = InicioCifrasRules.deOperativo(pizarra), asistencia = InicioCifrasRules.deAsistencia(pizarra))
            }
            if (conDecidir) launch {
                // «Te toca decidir» cuenta las firmas del flujo y «Lo que me toca decidir» de la bandeja (`me/decisiones`).
                val repo = AprobacionesRepository(app)
                val firmas = runCatching { repo.pendientes() }.getOrNull()
                datos = datos.copy(decidir = BandejaRules.contador(firmas?.size, repo.totalDecisiones()))
            }
        }
    }
    return datos
}
