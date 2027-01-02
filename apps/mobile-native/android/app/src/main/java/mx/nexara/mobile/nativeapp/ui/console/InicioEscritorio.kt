package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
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
import androidx.compose.material.icons.automirrored.outlined.ArrowBackIos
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.console.ServiciosRepository
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import mx.nexara.mobile.nativeapp.ui.console.screens.FaltasJustificadas
import mx.nexara.mobile.nativeapp.ui.console.screens.attendanceScopeParam
import mx.nexara.mobile.nativeapp.ui.console.screens.attendanceViewMode
import mx.nexara.mobile.nativeapp.ui.console.screens.fmtHoraCorta
import mx.nexara.mobile.nativeapp.ui.console.screens.hoyIso
import mx.nexara.mobile.nativeapp.ui.console.screens.mapPersonas
import mx.nexara.mobile.nativeapp.data.console.OperativoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBellButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara
import mx.nexara.mobile.nativeapp.ui.theme.NxPreferencias
import mx.nexara.mobile.nativeapp.ui.theme.NxTema
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens

/**
 * Tableta y pantalla grande como la web (Adam, 16-12-2026, con la captura de `app.nexara.com.mx/erp/inicio`: «o sea
 * así mira»). Sin barra lateral ni barra inferior: arriba la barra de la web (logo, buscar, Asignar, campana y tu
 * foto); Inicio con saludo, los tres cuadros grandes (Proyectos, Servicios, Operativo) y abajo la cuadrícula de
 * módulos; el chat, en el orbe de Nexi de la barra. Mismas reglas que `apps/web/lib/inicio-cuadros.ts`.
 * Sin Android: `InicioEscritorioRulesTest`.
 */
object InicioEscritorioRules {
    /** El mosaico más chico y el hueco entre mosaicos de la cuadrícula (`CUADRO_MIN` y gap de la web). */
    const val CUADRO_MIN = 128
    const val CUADRO_HUECO = 12
    const val COLUMNAS_MAX = 9
    /** Desde aquí las cuatro áreas van en una sola fila (Adam: «los 4 grandes en una sola fila»), también con la tableta parada. */
    const val ANCHO_CUATRO_EN_FILA = 700
    /** Con menos, tres áreas apretadas parten las palabras: cada una en su renglón. */
    const val ANCHO_TRES_EN_FILA = 560
    /** Un cuadro más angosto lleva el dibujo arriba y el texto debajo, a todo su ancho. */
    const val CUADRO_ANGOSTO = 260
    /** Con menos (tableta parada) lo que te espera hoy va bajo el saludo, no a su lado. */
    const val ANCHO_CHIPS_AL_LADO = 900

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
        val huerfano = { cols: Int -> n > cols && n % cols == 1 }
        val cols = if (huerfano(caben) && caben > 3 && !huerfano(caben - 1)) caben - 1 else caben
        return cols.coerceAtMost(n.coerceAtLeast(1)).coerceAtLeast(1)
    }

    /** Cuántas áreas por renglón: hasta tres caben siempre; cuatro, en fila solo si hay ancho. */
    fun areasPorFila(n: Int, anchoDp: Int): Int = when {
        n > 3 && anchoDp < ANCHO_CUATRO_EN_FILA -> 2
        // Tres apretadas partían las palabras y dos dejan una sola abajo: cada una en su renglón.
        n == 3 && anchoDp < ANCHO_TRES_EN_FILA -> 1
        else -> n.coerceIn(1, 4)
    }

    /**
     * Tu día a lo ancho y los módulos en la columna angosta: para quien ejecuta y para quien no tiene cuadros grandes (viáticos, RH),
     * que se quedaba con media pantalla vacía y sus decisiones apretadas a un lado. Igual que el iPad.
     */
    fun diaVaAncho(areas: Int, ejecuta: Boolean): Boolean = areas == 0 || ejecuta

    /** Frase corta bajo cada módulo, la misma que `FRASE_DE_MODULO` de la web. Lo que no esté aquí va solo con su nombre. */
    val FRASE_DE_MODULO: Map<String, String> = mapOf(
        "resumen" to "Tu día y tu equipo",
        "actividades" to "Qué hace cada quien",
        "asistencia" to "Entradas y salidas",
        CoreExtraModule.SERVICIOS.key to "Tickets de clientes",
        CoreExtraModule.KPIS_EQUIPO.key to "Rendimiento por rango",
        CoreExtraModule.VENTAS.key to "CRM de vendedores",
        CoreExtraModule.COTIZACIONES.key to "Borradores y envíos",
        CoreExtraModule.DOCUMENTOS.key to "Con portada Nexara",
        CoreExtraModule.VEHICULOS.key to "Estado y préstamos",
        CoreExtraModule.HERRAMIENTAS.key to "Lo que traes y lo que hay",
        CoreExtraModule.ALMACEN.key to "Inventario y salidas",
        CoreExtraModule.REUNIONES.key to "Internas y con clientes",
        CoreExtraModule.VIATICOS.key to "Dinero para salir",
        CoreExtraModule.GASTOS.key to "Gastos de campo",
        CoreExtraModule.PAGOS_EMPLEADOS.key to "Pagos al personal",
        CoreExtraModule.FACTURAS.key to "Emitidas y por emitir",
        CoreExtraModule.USUARIOS.key to "Perfiles y permisos",
        CoreExtraModule.APROBACIONES.key to "Lo que te toca decidir",
        CoreExtraModule.SUPERVISION.key to "Plan y cierre del día",
        CoreExtraModule.CONTROL.key to "Parámetros",
    )

    /** El orbe de la barra abre directo a Nexi; con mensajes sin leer abre la lista, que es lo que espera. */
    fun abreNexi(asistentePrivado: Boolean, sinLeer: Int): Boolean = asistentePrivado && sinLeer <= 0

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
    /** Su dibujo de color (`NxIconoColor`), el mismo que en el teléfono y en la web. */
    val dibujo: String = clave,
    val onClick: () -> Unit,
)

/** La barra de arriba en tableta y pantalla grande, como la de la web. */
@Composable
internal fun NxBarraSuperiorEscritorio(
    onInicio: () -> Unit,
    onBack: (() -> Unit)?,
    /** null = la pantalla ya trae ese mismo buscador (Módulos): arriba no se repite. */
    onBuscar: (() -> Unit)?,
    onAsignar: (() -> Unit)?,
    unreadCount: Int,
    onCampana: () -> Unit,
    nombre: String?,
    fotoUrl: String?,
    semilla: String?,
    onAvatar: () -> Unit,
    /** El chat. null = la cuenta no lo lleva. */
    onChat: (() -> Unit)?,
    chatSinLeer: Int,
    /** Con el chat privado de Nexi encendido va su orbe (Adam, 16-12-2026: «en lugar del ícono de mensajes»); sin él, el ícono. */
    conAsistente: Boolean = false,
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
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, contentDescription = "Volver", tint = c.brandText, modifier = Modifier.size(20.dp)) }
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
            Text("NEXARA", fontFamily = LetraNexara, fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = 1.sp, color = c.fg)
        }
        // Buscar: abre Módulos con su búsqueda (módulo, cliente, folio o persona), como Ctrl K en la web. Ocupa lo que
        // sobra hasta 460 dp, pegado a los botones: la barra llega a la orilla derecha como la de la web.
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
        if (onBuscar != null) Row(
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
        if (onChat != null) IconoChat(chatSinLeer, conAsistente, onChat)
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
private fun IconoChat(sinLeer: Int, conAsistente: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box(contentAlignment = Alignment.TopEnd) {
        val nombre = if (conAsistente) "Nexi y tus chats" else "Chat"
        IconButton(onClick = onClick, modifier = Modifier.semantics { contentDescription = if (sinLeer > 0) "$nombre, $sinLeer sin leer" else nombre }) {
            if (conAsistente) {
                mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente(talla = 32.dp, quieta = LocalInspectionMode.current)
            } else {
                Icon(Icons.AutoMirrored.Outlined.Chat, contentDescription = null, tint = c.fg)
            }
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

/** Un dato de «lo que te espera hoy» bajo el saludo (decisiones, asistencia, evidencias), como la web. */
internal data class ChipDeInicio(
    val clave: String,
    val valor: String,
    val etiqueta: String,
    val icono: ImageVector,
    val tono: InicioCifrasRules.Tono = InicioCifrasRules.Tono.NORMAL,
    val onClick: (() -> Unit)? = null,
)

/** Lo que mide «tu día» junto a los módulos: como un teléfono ancho. */
private const val ANCHO_TU_DIA = 420

/**
 * Un solo Inicio en tableta acostada: los módulos a la izquierda y tu día a la derecha, lo mismo que el teléfono. Antes eran dos
 * pantallas («Inicio» y «Resumen») con los mismos pendientes. Parada no caben: ahí sigue el mosaico «Resumen».
 */
@Composable
internal fun InicioConTuDia(
    conPanel: Boolean,
    /** [InicioEscritorioRules.diaVaAncho]: su día va a lo ancho y los módulos en la columna angosta. */
    diaAncho: Boolean = false,
    tuDia: @Composable () -> Unit,
    contenido: @Composable () -> Unit,
) {
    if (!conPanel) {
        contenido()
        return
    }
    val total = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    if (diaAncho) {
        Row(Modifier.fillMaxSize()) {
            mx.nexara.mobile.nativeapp.ui.enterprise.NxPanel(total - ANCHO_TU_DIA - 1, Modifier.weight(1f).fillMaxHeight()) { tuDia() }
            Box(Modifier.width(1.dp).fillMaxHeight().background(NxTheme.colors.border))
            mx.nexara.mobile.nativeapp.ui.enterprise.NxPanel(ANCHO_TU_DIA, Modifier.width(ANCHO_TU_DIA.dp).fillMaxHeight()) { contenido() }
        }
        return
    }
    Row(Modifier.fillMaxSize()) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxPanel(total - ANCHO_TU_DIA - 1, Modifier.weight(1f).fillMaxHeight()) { contenido() }
        Box(Modifier.width(1.dp).fillMaxHeight().background(NxTheme.colors.border))
        mx.nexara.mobile.nativeapp.ui.enterprise.NxPanel(ANCHO_TU_DIA, Modifier.width(ANCHO_TU_DIA.dp).fillMaxHeight()) { tuDia() }
    }
}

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
    /** Mientras llegan, el cuadro guarda su renglón: aparecían de golpe y empujaban todo lo de abajo. */
    leyendoCifras: Boolean = false,
) {
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxSize()
            .nxFondoDePantalla()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Column {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
            val alLado = maxWidth.value.toInt() >= InicioEscritorioRules.ANCHO_CHIPS_AL_LADO
            // El saludo a la izquierda y lo que te espera hoy a la derecha, como la web; en la tableta parada, debajo.
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(fecha, fontSize = 14.sp, color = c.fg2)
                    Text(titulo, fontFamily = LetraNexara, fontWeight = FontWeight.Bold, fontSize = 28.sp, color = c.fg, modifier = Modifier.semantics { heading() })
                    if (frase.isNotEmpty()) Text(frase, fontSize = 15.sp, color = c.fg2)
                }
                if (chips.isNotEmpty() && alLado) ChipsDeHoy(chips)
            }
            if (chips.isNotEmpty() && !alLado) ChipsDeHoy(chips)
            }
            }
            // Dentro del bloque del saludo: sin pendientes no deja un hueco.
            if (decidir != null) Box(Modifier.padding(top = 20.dp)) { decidir() }
        }
        if (vertientes.isNotEmpty()) {
            // Las tarjetas del mismo alto aunque una etiqueta ocupe dos renglones («tickets abiertos»).
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val porFila = InicioEscritorioRules.areasPorFila(vertientes.size, maxWidth.value.toInt())
                // Con tres por fila las etiquetas se partían a media palabra («pros-pectos»): ahí cada cifra va en su renglón.
                val angosto = (maxWidth - 16.dp * (porFila - 1)) / porFila < InicioEscritorioRules.CUADRO_ANGOSTO.dp
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    vertientes.chunked(porFila).forEach { fila ->
                        // Todas miden lo que la más alta ya pintada: el alto calculado antes de pintar salía corto y cortaba la última cifra.
                        var alto by remember(fila.map { cifras(it.first.vertiente) }, leyendoCifras, angosto) { mutableStateOf(0) }
                        val minimo = with(LocalDensity.current) { alto.toDp() }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.fillMaxWidth()) {
                            fila.forEach { (cuadro, tinta) ->
                                CuadroGrande(
                                    cuadro, tinta, cifras(cuadro.vertiente), leyendoCifras, angosto, onClick = { onVertiente(cuadro) },
                                    modifier = Modifier.weight(1f).onSizeChanged { if (it.height > alto) alto = it.height }.heightIn(min = minimo),
                                )
                            }
                            repeat(porFila - fila.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                }
            }
        }
        Text("Módulos", fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, color = c.fg, modifier = Modifier.semantics { heading() })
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
    leyendo: Boolean,
    /** Las cifras en renglones, no en columnas. */
    angosto: Boolean,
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
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        val dibujo = @Composable { if (NxIconoColor.tiene(v.name)) NxIconoColorCuadro(v.name, lado = 48.dp) else NxMosaico(tinta, cuadro.icono(), lado = 48.dp) }
        val textos = @Composable { m: Modifier ->
            Column(m, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(v.titulo, fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(v.frase, fontSize = 13.sp, lineHeight = 17.sp, color = c.fg2, minLines = if (angosto) 3 else 2, maxLines = if (angosto) 3 else 2, overflow = TextOverflow.Ellipsis)
            }
        }
        if (angosto) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                dibujo()
                textos(Modifier.fillMaxWidth())
            }
        } else {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                dibujo()
                textos(Modifier.weight(1f))
            }
        }
        // Sin datos no hay número: el renglón ni se dibuja (nunca un cero falso). Tres cifras separadas por una línea fina.
        if (cifras == null && leyendo) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                repeat(3) { NxSkeletonBlock(Modifier.weight(1f), height = 40.dp) }
            }
        }
        if (cifras != null && angosto) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                cifras.forEach { n ->
                    // Al centro y no por línea base: esa no cuenta en el alto de la tarjeta y la última cifra salía cortada.
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            n.valor.toString(),
                            fontFamily = LetraNexara,
                            fontWeight = FontWeight.Bold,
                            fontSize = 18.sp,
                            color = colorDeTono(n.tono),
                            maxLines = 1,
                            modifier = Modifier.widthIn(min = 24.dp),
                        )
                        Text(n.etiqueta, fontSize = 13.sp, lineHeight = 16.sp, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
        if (cifras != null && !angosto) {
            Row(modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                cifras.forEachIndexed { i, n ->
                    if (i > 0) Box(Modifier.padding(horizontal = 10.dp).width(1.dp).fillMaxHeight().background(c.borderSubtle))
                    Column(Modifier.weight(1f)) {
                        Text(
                            n.valor.toString(),
                            fontFamily = LetraNexara,
                            fontWeight = FontWeight.Bold,
                            fontSize = 20.sp,
                            color = colorDeTono(n.tono),
                            maxLines = 1,
                        )
                        Text(n.etiqueta, fontSize = 12.sp, lineHeight = 15.sp, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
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
private fun ChipsDeHoy(chips: List<ChipDeInicio>) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.semantics { contentDescription = "Lo que te espera hoy" },
    ) { chips.forEach { ChipDeHoy(it) } }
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
            .padding(vertical = 8.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (NxIconoColor.tiene(m.dibujo)) NxIconoColorCuadro(m.dibujo, lado = 56.dp) else NxMosaico(m.tinta, m.icono, lado = 56.dp)
        Text(
            m.etiqueta,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = c.fg,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
        )
        InicioEscritorioRules.FRASE_DE_MODULO[m.clave]?.let {
            Text(
                it,
                fontSize = 12.sp,
                lineHeight = 15.sp,
                color = c.fg2,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
            )
        }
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
    /** «9 / 9 con entrada» lleva a la gente, no a la jornada propia. */
    onEquipo: () -> Unit = { onPestana(ConsoleRoutes.Attendance) },
    /** Abre la evidencia de una actividad: con una sola por revisar, el aviso va directo a ella. */
    onEvidencia: ((Long) -> Unit)? = null,
    /** Cifras ya armadas (capturas); sin ellas se piden a la API. */
    datosFijos: DatosDeInicio? = null,
    /** Con tu día al lado ([InicioConTuDia]) no se repiten aquí «Resumen», lo que decides, lo tuyo ni tu entrada. */
    conPanel: Boolean = false,
    /** A qué viene la persona: lo que atiende va al frente de la tira. */
    puesto: mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto.POR_MODULOS,
    /** «Te toca decidir» con sus botones, ahí mismo; recibe a quién avisar cuando se decide algo. */
    decidir: (@Composable (alDecidir: () -> Unit) -> Unit)? = null,
) {
    val oscuro = NxTheme.colors.isDark
    val zona = java.time.ZoneId.of("America/Mexico_City")
    val ahora = remember { java.time.ZonedDateTime.now(zona) }
    val contexto = LocalContext.current
    // Con tu día al lado, a quien no checa (Recursos Humanos) ese panel le abre con «Asistencia de hoy»
    // ([mx.nexara.mobile.nativeapp.ui.console.inicio.InicioScreen]) y las mismas cifras: aquí no se repiten en otro formato. Dirección
    // lleva su tablero, y quien también checa la lleva más abajo, junto al mapa: a ellos la cifra de aquí les sigue sirviendo.
    val asistenciaAlLado = remember(contexto, conPanel, tieneActividades) {
        val sesion = AuthRepository(contexto).loadSession()
        conPanel && !mx.nexara.mobile.nativeapp.access.PlatformAccounts.esDireccion(sesion?.email, sesion?.roleKey) &&
            (!attendanceViewMode(sesion).canRegisterSelf || !tieneActividades)
    }
    val visibles = remember(extras) {
        ModulosRules.visibles(extras, false, soloMiPlan = AuthRepository(contexto).loadSession()?.navSoloMiPlan == true)
    }
    val vertientes = remember(visibles) { ModulosRules.vertientes(visibles) }
    val abajo = remember(visibles, vertientes) { ModulosRules.sinVertientes(visibles, vertientes) }
    val actividadesArriba = vertientes.any { it.modulo == null }
    val mosaicos = buildList {
        if (!conPanel) add(MosaicoInicio("resumen", "Resumen", Icons.Outlined.Dashboard, NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 40.0, oscuro), dibujo = "inicio", onClick = onResumen))
        if (ConsoleRoutes.Activities in tabs && !actividadesArriba) {
            add(MosaicoInicio("actividades", "Actividades", Icons.Outlined.CheckBox, NxTintas.deModulo(NxFamiliaModulo.EQUIPO, -50.0, oscuro)) { onPestana(ConsoleRoutes.Activities) })
        }
        if (ConsoleRoutes.Attendance in tabs) {
            add(MosaicoInicio("asistencia", "Asistencia", Icons.Outlined.Schedule, NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 40.0, oscuro)) { onPestana(ConsoleRoutes.Attendance) })
        }
        abajo.forEach { m -> add(MosaicoInicio(m.clave, m.etiqueta, m.icono(), ModulosRules.tintaDe(m.clave, oscuro)) { onModulo(m) }) }
    }.let { lista ->
        val orden = ModulosRules.ordenDeTira(lista.map { it.clave }, puesto)
        lista.sortedBy { orden.indexOf(it.clave) }
    }
    // Al decidir ahí mismo, la frase y la cifra del saludo se releen: decían «Una decisión te espera» con la lista vacía.
    var recarga by remember { mutableStateOf(0) }
    val datos = datosFijos ?: cifrasDeInicio(vertientes.map { it.vertiente }.toSet(), recarga = recarga)
    val asistencia = if (datosFijos != null || ConsoleRoutes.Attendance !in tabs) AsistenciaDeInicio(datosFijos?.asistencia) else asistenciaDeInicio()
    val aprobaciones = visibles.firstOrNull { it.clave == CoreExtraModule.APROBACIONES.key }
    val chips = buildList {
        datos.decidir?.takeIf { it > 0 && !conPanel }?.let { n ->
            add(ChipDeInicio("decidir", n.toString(), "te toca decidir", Icons.Outlined.TaskAlt, InicioCifrasRules.Tono.ALERTA, aprobaciones?.let { m -> { onModulo(m) } }))
        }
        // Lo propio primero: quien checa ve aquí si ya registró su entrada.
        asistencia.mia?.takeIf { !conPanel }?.let { (valor, etiqueta) ->
            val falta = valor == "Registrar" || valor == "Cerrar"
            add(ChipDeInicio("mi-jornada", valor, etiqueta, Icons.Outlined.Schedule, if (falta) InicioCifrasRules.Tono.ALERTA else InicioCifrasRules.Tono.NORMAL) { onPestana(ConsoleRoutes.Attendance) })
        }
        asistencia.equipo?.takeIf { !asistenciaAlLado }?.let { a ->
            add(ChipDeInicio("asistencia", "${a.presentes} / ${a.total}", a.etiqueta, Icons.Outlined.Schedule, if (a.tarde > 0) InicioCifrasRules.Tono.ALERTA else InicioCifrasRules.Tono.NORMAL, onClick = if (ConsoleRoutes.Attendance in tabs) onEquipo else null))
        }
        datos.porRevisar?.takeIf { it > 0 }?.let { n ->
            add(ChipDeInicio("revisar", n.toString(), if (n == 1) "evidencia por revisar" else "evidencias por revisar", Icons.Outlined.Visibility, onClick = datos.evidenciaUnica?.let { id -> onEvidencia?.let { abrir -> { abrir(id) } } } ?: aprobaciones?.let { m -> { onModulo(m) } } ?: if (ConsoleRoutes.Activities in tabs) ({ onPestana(ConsoleRoutes.Activities) }) else null))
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
        frase = if (conPanel) "" else InicioCifrasRules.fraseDelDia(datos.decidir),
        chips = chips,
        decidir = decidir?.takeIf { !conPanel }?.let { seccion -> { seccion { recarga++ } } },
        cifras = { v -> InicioCifrasRules.cifrasDe(v, datos.proyectos, datos.servicios, datos.operativo, datos.resumen) },
        leyendoCifras = datosFijos == null && !datos.leidas,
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
    /** Las evidencias que esta persona puede revisar (no las suyas ni las de otros jefes). */
    val porRevisar: Int? = null,
    /** La actividad de esa evidencia cuando solo es una. */
    val evidenciaUnica: Long? = null,
    /** Ya contestó todo, bien o mal. */
    val leidas: Boolean = false,
)

/** Las entradas del equipo y la jornada propia, con las mismas lecturas que Asistencia: contadas de la pizarra no cuadraban. */
private data class AsistenciaDeInicio(val equipo: InicioCifrasRules.Asistencia? = null, val mia: Pair<String, String>? = null)

@Composable
private fun asistenciaDeInicio(): AsistenciaDeInicio {
    if (LocalInspectionMode.current) return AsistenciaDeInicio()
    val app = LocalContext.current.applicationContext
    var datos by remember { mutableStateOf(AsistenciaDeInicio()) }
    LaunchedEffect(Unit) {
        val sesion = AuthRepository(app).loadSession()
        val modo = attendanceViewMode(sesion)
        val repo = ConsoleRepository(app)
        val hoy = hoyIso()
        coroutineScope {
            if (modo.canManageTeam) launch {
                val equipo = runCatching { repo.attendanceRange(from = hoy, to = hoy, scope = attendanceScopeParam(sesion)) }.getOrNull() ?: return@launch
                val personas = mapPersonas(equipo.users.orEmpty(), hoy, sesion?.id).filter { it.userId != sesion?.id }
                datos = datos.copy(equipo = InicioCifrasRules.deAsistencia(personas.map { it.entradaIso }, personas.count { (it.minutosTarde ?: 0) > 0 }))
            }
            if (modo.canRegisterSelf) launch {
                // Si algo no se pudo leer no se afirma nada.
                val mia = runCatching {
                    val abierta = repo.attendanceCurrent()?.isOpen == true
                    val checadas = repo.attendanceHistory(hoy)
                    val hora = { tipo: String -> checadas.filter { it.type.equals(tipo, true) }.maxOfOrNull { it.timestamp }?.let(::fmtHoraCorta) }
                    val entrada = hora("entrada")
                    val conFalta = entrada == null && !abierta && FaltasJustificadas.delDia(repo.myAttendanceJustifications(from = hoy, to = hoy), hoy) != null
                    if (conFalta) null else InicioCifrasRules.deMiJornada(entrada, hora("salida"), abierta)
                }.getOrNull()
                datos = datos.copy(mia = mia)
            }
        }
    }
    return datos
}

/** Las últimas cifras leídas y de quién son. */
private var ultimasCifras: Pair<Any?, DatosDeInicio>? = null

/** Como `useCifras` de la web: solo pide lo de los cuadros que la persona ve, más sus decisiones pendientes. */
@Composable
internal fun cifrasDeInicio(cuadros: Set<ModulosRules.Vertiente>, conDecidir: Boolean = true, /** Sube para volver a pedirlas. */ recarga: Int = 0): DatosDeInicio {
    if (LocalInspectionMode.current) return DatosDeInicio()
    val app = LocalContext.current.applicationContext
    // Lo último leído de esta persona sale de inmediato y se corrige al contestar: las cifras aparecían y desaparecían al volver.
    val quien = remember { AuthRepository(app).loadSession()?.id }
    var datos by remember { mutableStateOf(ultimasCifras?.takeIf { it.first == quien }?.second ?: DatosDeInicio()) }
    LaunchedEffect(cuadros, recarga) {
        coroutineScope {
            if (ModulosRules.Vertiente.PROYECTOS in cuadros) launch {
                val filas = runCatching { CoreExtrasRepository(app).proyectos() }.getOrNull()
                if (filas != null) datos = datos.copy(proyectos = InicioCifrasRules.deProyectos(filas))
            }
            if (ModulosRules.Vertiente.SERVICIOS in cuadros) launch {
                val panel = runCatching { ServiciosRepository(app).panel() }.getOrNull()
                if (panel != null) datos = datos.copy(servicios = InicioCifrasRules.deServicios(panel))
            }
            // Operativo también lo pide: sin este conteo, su cuadro contaba todas las actividades del equipo y no las del módulo.
            if (ModulosRules.Vertiente.COMERCIAL in cuadros || ModulosRules.Vertiente.OPERATIVO in cuadros) launch {
                val r = runCatching { OperativoRepository(app).resumen() }.getOrNull()
                if (r != null) datos = datos.copy(resumen = InicioCifrasRules.deResumen(r))
            }
            if (ModulosRules.Vertiente.OPERATIVO in cuadros) launch {
                val pizarra = runCatching { CoreActivitiesRepository(app).board() }.getOrNull()
                if (pizarra != null) datos = datos.copy(operativo = InicioCifrasRules.deOperativo(pizarra))
            }
            if (ModulosRules.Vertiente.OPERATIVO in cuadros) launch {
                val mias = runCatching { CoreActivitiesRepository(app).revisionesPendientes() }.getOrNull()
                val tocan = mias?.filter { it.paraTi != false }
                datos = datos.copy(porRevisar = tocan?.size, evidenciaUnica = tocan?.singleOrNull()?.activityId)
            }
            if (conDecidir) launch {
                // Primero se lee y luego se copia: con todo en una línea se copiaba lo de antes de esperar y borraba las cifras que ya habían llegado.
                val cuantas = AprobacionesRepository(app).cuantasEsperan()
                datos = datos.copy(decidir = cuantas)
            }
        }
        // Sin áreas todavía (los permisos no han llegado) no se ha leído nada: el esqueleto sigue.
        datos = datos.copy(leidas = cuadros.isNotEmpty())
        // Lo que está por decidir y por revisar no se guarda: cambia con cada toque y viejo engaña.
        ultimasCifras = quien to datos.copy(decidir = null, porRevisar = null, evidenciaUnica = null)
    }
    return datos
}
