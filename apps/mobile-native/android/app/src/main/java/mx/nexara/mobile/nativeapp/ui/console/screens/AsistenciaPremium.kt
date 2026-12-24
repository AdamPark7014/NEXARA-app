package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMapaCentroVacio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloBrillo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCentroPuebla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.util.DeviceCoords
import mx.nexara.mobile.nativeapp.util.DeviceLocation

/*
 * Asistencia A1 «Obra» (Adam, 20-12-2026): las piezas con las que «Mi jornada», «Equipo» y «Trayecto» se ven como el Inicio nuevo: el mapa con
 * tu ubicación y su precisión, el anillo de la jornada, la línea del día, la semana, el equipo en un vistazo y el recorrido. Todo es
 * presentación: las checadas, los permisos y las reglas de la API no cambian.
 */

/** Lo que se sabe de dónde está la persona: el punto y la precisión que dijo el GPS. */
internal data class UbicacionPropia(val punto: NxPuntoMapa, val precisionM: Float?)

/** Solo para las capturas de la JVM (Robolectric no carga Google Play Services): una ubicación fija en lugar de leer el teléfono. */
internal val LocalUbicacionPropiaFija = androidx.compose.runtime.staticCompositionLocalOf<UbicacionPropia?> { null }

/**
 * La última posición que el teléfono ya tiene (sin encender el GPS ni pedir permiso). Se vuelve a leer cuando cambia [clave] (al terminar de
 * registrar una checada). `null` = sin permiso, sin lectura, simulada o muy vieja: el mapa no se pinta y la tarjeta queda sin él.
 */
@Composable
internal fun rememberUbicacionPropia(clave: Any?): UbicacionPropia? {
    val contexto = LocalContext.current.applicationContext
    val fija = LocalUbicacionPropiaFija.current
    var ubicacion by remember { mutableStateOf<UbicacionPropia?>(null) }
    if (fija != null) return fija
    LaunchedEffect(clave) {
        val c: DeviceCoords? = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { DeviceLocation.ultimaConocida(contexto) }
        ubicacion = InicioMapaRules.posicionPropia(c)?.let { UbicacionPropia(it, c?.accuracyM) }
    }
    return ubicacion
}

// ── Mi jornada ──────────────────────────────────────────────────────────────

private val AltoMapaJornada = 132.dp

/** El mapa de «Mi jornada»: tu posición con su círculo de precisión y, encima, la precisión y el GPS de jornada. */
@Composable
internal fun MapaDeMiJornada(ubicacion: UbicacionPropia, gpsActivo: Boolean, modifier: Modifier = Modifier) {
    val precision = AsistenciaPremiumRules.precisionTexto(ubicacion.precisionM)
    val calidad = AsistenciaPremiumRules.calidad(ubicacion.precisionM)
    val c = NxTheme.colors
    val descripcion = buildString {
        append("Mapa con tu ubicación")
        precision?.let { append(". $it") }
        calidad?.let { append(", calidad ${it.etiqueta.lowercase()}") }
        if (gpsActivo) append(". GPS de jornada activo")
    }
    Box(modifier.fillMaxWidth().height(AltoMapaJornada)) {
        NxMapaModulo(
            spec = NxMapaModuloSpec(
                pines = listOf(NxPinMapa(ubicacion.punto, NxPinTipo.PROPIA, titulo = "Tu ubicación")),
                precisionM = ubicacion.precisionM,
            ),
            modifier = Modifier.matchParentSize().clearAndSetSemantics { },
            relleno = PaddingValues(top = 12.dp, bottom = 38.dp),
        )
        Box(Modifier.matchParentSize().semantics { contentDescription = descripcion })
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp).align(Alignment.BottomStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Una sola pastilla para tu posición: con precisión dice «Precisión ±12 m» (y su color); sin ella, «Tu ubicación». Así cabe «GPS activo».
            if (precision == null) NxChipMapa("Tu ubicación", Modifier.clearAndSetSemantics { }, icono = Icons.Outlined.MyLocation)
            precision?.let {
                NxChipMapa(
                    it,
                    Modifier.clearAndSetSemantics { },
                    icono = Icons.Outlined.MyLocation,
                    color = when (calidad) {
                        AsistenciaPremiumRules.Calidad.BUENA -> c.successText
                        AsistenciaPremiumRules.Calidad.REGULAR -> c.warningText
                        AsistenciaPremiumRules.Calidad.BAJA -> c.dangerText
                        null -> Color.Unspecified
                    },
                )
            }
            Spacer(Modifier.weight(1f))
            if (gpsActivo) NxChipMapa("GPS activo", Modifier.clearAndSetSemantics { }, icono = Icons.Outlined.GpsFixed, color = c.brandText)
        }
    }
}

/** El anillo de la jornada: lo trabajado hoy contra las 8 h, con la cifra al centro. */
@Composable
internal fun AnilloDeJornada(minutos: Int, abierta: Boolean, modifier: Modifier = Modifier, tamano: androidx.compose.ui.unit.Dp = 84.dp) {
    val c = NxTheme.colors
    val texto = AsistenciaPremiumRules.minutosTexto(minutos)
    val (cifra, unidad) = NxAnilloMedidas.partirTiempo(texto)
    NxAnilloBrillo(
        avanceTiempo = AsistenciaPremiumRules.avanceDia(minutos),
        avanceEvidencia = null,
        tamano = tamano,
        modifier = modifier.semantics { contentDescription = "Llevas $texto de ${AsistenciaPremiumRules.META_DIA_MIN / 60} h${if (abierta) ", jornada en curso" else ""}" },
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                cifra,
                style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum", fontWeight = FontWeight.Bold, fontSize = (tamano.value * 0.26f).sp),
                color = c.fg,
                maxLines = 1,
            )
            if (unidad.isNotEmpty()) Text(unidad, style = MaterialTheme.typography.labelSmall, color = c.fg2, maxLines = 1)
        }
    }
}

/**
 * La línea del día, de las 07:00 a las 19:00: la franja trabajada entre la entrada y la salida (o el momento actual), con la hora de cada una
 * y las horas rotuladas debajo. Sin entrada solo se ve la línea vacía.
 */
@Composable
internal fun LineaDelDia(entradaIso: String?, salidaIso: String?, ahora: Instant, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val entrada = parseInstante(entradaIso)
    val salida = parseInstante(salidaIso)
    fun minutoDelDia(i: Instant): Int = i.atZone(NxFormat.ZONA_MEXICO).let { it.hour * 60 + it.minute }
    val desde = entrada?.let { AsistenciaPremiumRules.posicionEnLinea(minutoDelDia(it)) }
    val hasta = ((salida ?: ahora).let { AsistenciaPremiumRules.posicionEnLinea(minutoDelDia(it)) })
    val pista = c.border
    val trazo = c.brand
    val descripcion = buildString {
        append("Línea del día")
        entrada?.let { append(". Entrada ${fmtHoraCorta(entradaIso)}") }
        salida?.let { append(". Salida ${fmtHoraCorta(salidaIso)}") }
    }
    Column(modifier.fillMaxWidth().semantics { contentDescription = descripcion }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(Modifier.fillMaxWidth().height(10.dp)) {
            val alto = size.height
            drawRoundRect(pista, size = Size(size.width, alto), cornerRadius = CornerRadius(alto / 2))
            if (desde != null && hasta > desde) {
                drawRoundRect(
                    trazo,
                    topLeft = Offset(size.width * desde, 0f),
                    size = Size(size.width * (hasta - desde), alto),
                    cornerRadius = CornerRadius(alto / 2),
                )
            }
            // Los dos extremos de la franja: un punto de la marca con borde claro.
            listOfNotNull(desde, if (salida != null) hasta else null).forEach { p ->
                drawCircle(Color.White, radius = alto * 0.62f, center = Offset(size.width * p, alto / 2))
                drawCircle(trazo, radius = alto * 0.42f, center = Offset(size.width * p, alto / 2))
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            AsistenciaPremiumRules.MARCAS_LINEA.forEach { h ->
                Text(h, style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"), color = c.muted, maxLines = 1)
            }
        }
    }
}

// ── Semana ──────────────────────────────────────────────────────────────────

/** «Tu semana»: una columna por día con lo trabajado; hoy resaltado, lo que viene sin barra. */
@Composable
internal fun HistorialSemanaCard(dias: List<AsistenciaPremiumRules.DiaSemana>, modifier: Modifier = Modifier) {
    // Maqueta v4 (21-12, igual que iOS): «Esta semana» como lista con dibujo de color, título, línea y la cifra a la derecha.
    val c = NxTheme.colors
    val total = AsistenciaPremiumRules.totalSemana(dias)
    val (conJornada, transcurridos) = AsistenciaPremiumRules.diasConJornada(dias)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Esta semana", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.fg, modifier = Modifier.padding(horizontal = 4.dp))
        NxTarjetaVidrio(contentPadding = PaddingValues(0.dp)) {
            Column(Modifier.clearAndSetSemantics { contentDescription = AsistenciaPremiumRules.etiquetaSemana(dias) }) {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
                    titulo = "Horas trabajadas",
                    subtitulo = "De ${AsistenciaPremiumRules.META_SEMANA_MIN / 60} h de la semana",
                    izquierda = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado("asistencia") },
                    derecha = { mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila(AsistenciaPremiumRules.horasDecimal(total)) },
                )
                androidx.compose.material3.HorizontalDivider(color = c.borderSubtle)
                mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
                    titulo = "Días con jornada",
                    subtitulo = if (transcurridos == 1) "De 1 día que va" else "De $transcurridos días que van",
                    izquierda = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado("desempeno") },
                    derecha = {
                        mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila(
                            "$conJornada de $transcurridos",
                            color = if (transcurridos > 0 && conJornada == transcurridos) c.brandText else c.fg,
                        )
                    },
                )
            }
        }
    }
}

// ── Equipo ──────────────────────────────────────────────────────────────────

/**
 * El equipo en un vistazo (A1 «Obra»), igual que en iOS (`AsistenciaEquipoHero`): el mapa en vivo con la foto de cada quien (`pines` nulo =
 * quien mira no lo ve), el anillo de quienes ya entraron, quién sigue en jornada y quién falta, con «Escribir · Llamar · Justificar» ahí mismo.
 */
@Composable
internal fun EquipoHeroPremium(
    resumen: AsistenciaPremiumRules.ResumenEquipo,
    pines: List<NxPinMapa>?,
    sinEntrada: List<AttendancePersona>,
    esHoy: Boolean,
    yoId: Long?,
    /** «Justificar falta» de una persona; `null` = no se ofrece. */
    onJustificar: (AttendancePersona) -> (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val apilar = LocalDensity.current.fontScale >= 1.3f
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        if (pines != null) {
            Box(Modifier.fillMaxWidth().height(150.dp)) {
                CompositionLocalProvider(LocalNxMapaCentroVacio provides NxCentroPuebla) {
                    NxMapaInicio(pines = pines, modifier = Modifier.matchParentSize().clearAndSetSemantics { })
                }
                Box(Modifier.matchParentSize().semantics { contentDescription = "Mapa del equipo: ${InicioMapaRules.enCampoTexto(pines.size)}" })
                Row(
                    Modifier.align(Alignment.TopStart).padding(10.dp).clip(CircleShape).background(c.surface.copy(alpha = 0.92f))
                        .padding(horizontal = 10.dp, vertical = 5.dp).clearAndSetSemantics { },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(c.success))
                    Text("Equipo en vivo", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = c.fg, maxLines = 1)
                }
            }
        }
        val anillo: @Composable () -> Unit = {
            NxAnilloBrillo(
                avanceTiempo = AsistenciaPremiumRules.avanceEquipo(resumen),
                avanceEvidencia = null,
                tamano = 116.dp,
                modifier = Modifier.semantics { contentDescription = "${resumen.conEntrada} de ${resumen.total} personas con entrada" },
            ) {
                Column(Modifier.clearAndSetSemantics { }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        AsistenciaPremiumRules.fraccionEquipo(resumen),
                        style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum", fontWeight = FontWeight.Bold),
                        color = c.fg,
                        maxLines = 1,
                    )
                    Text("con entrada", style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp), color = c.fg2, maxLines = 1)
                }
            }
        }
        val leyendas: @Composable (Modifier) -> Unit = { m ->
            Column(m, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                LeyendaEquipo(
                    titulo = if (esHoy) "En jornada" else "Con entrada",
                    valor = if (esHoy) "${resumen.enJornada} ahora" else AsistenciaPremiumRules.personasTexto(resumen.conEntrada),
                    pie = if (resumen.completos > 0) "Completaron ${resumen.completos}" else null,
                )
                LeyendaEquipo(
                    titulo = "Sin entrada",
                    valor = AsistenciaPremiumRules.personasTexto(resumen.sinEntrada),
                    pie = AsistenciaPremiumRules.nombresTexto(sinEntrada.map { p -> p.nombre.split(" ").take(2).joinToString(" ") }),
                )
            }
        }
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (apilar) {
                anillo()
                leyendas(Modifier.fillMaxWidth())
            } else {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    anillo()
                    leyendas(Modifier.weight(1f))
                }
            }
            if (sinEntrada.isNotEmpty()) {
                HorizontalDivider(color = c.borderSubtle)
                Text("Sin entrada", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = c.fg, modifier = Modifier.semantics { heading() })
                // Hasta tres; el resto se atiende desde el filtro «Sin entrada».
                sinEntrada.take(3).forEach { persona -> FilaSinEntrada(persona, yoId, onJustificar(persona)) }
            }
        }
    }
}

/** Un rótulo chico, el dato y una línea de apoyo (iOS `AsistenciaLeyenda`). */
@Composable
private fun LeyendaEquipo(titulo: String, valor: String, pie: String?) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(titulo, style = MaterialTheme.typography.bodySmall, color = c.fg2)
        Text(valor, style = MaterialTheme.typography.titleSmall, color = c.fg)
        if (pie != null) Text(pie, style = MaterialTheme.typography.bodySmall, color = c.fg2)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilaSinEntrada(persona: AttendancePersona, yoId: Long?, onJustificar: (() -> Unit)?) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            NxAvatar(persona.nombre, fotoUrl = persona.avatarUrl, lado = 36.dp, semilla = persona.userId.toString())
            Column(Modifier.weight(1f)) {
                Text(persona.nombre, style = MaterialTheme.typography.titleSmall, color = c.fg)
                Text(AttendanceUx.notaSinEntrada(persona.trabajandoSinEntrada), style = MaterialTheme.typography.bodySmall, color = c.fg2)
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxPersonaAcciones(
                personaId = persona.userId,
                yoId = yoId,
                nombre = persona.nombre,
                telefono = persona.telefono,
                borrador = ContactoRules.borradorSinEntrada(persona.nombre),
            )
            if (onJustificar != null) {
                NxSecondaryButton(
                    text = "Justificar",
                    compacto = true,
                    onClick = onJustificar,
                    modifier = Modifier.semantics { contentDescription = "Justificar falta de ${persona.nombre}" },
                )
            }
        }
    }
}

// ── Trayecto ────────────────────────────────────────────────────────────────

/** El mapa de «Trayecto»: el equipo en campo (pines con iniciales) o tu recorrido del día (la línea con la entrada y el último punto). */
@Composable
internal fun MapaDeTrayecto(
    pines: List<NxPinMapa>,
    ruta: List<NxPuntoMapa>,
    descripcion: String,
    modifier: Modifier = Modifier,
    alto: androidx.compose.ui.unit.Dp = 220.dp,
) {
    if (pines.isEmpty()) return
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        Box(Modifier.fillMaxWidth().height(alto).clip(RoundedCornerShape(20.dp)).semantics { contentDescription = descripcion }) {
            NxMapaModulo(
                spec = NxMapaModuloSpec(pines = pines, ruta = ruta, interactivo = false),
                modifier = Modifier.matchParentSize(),
                relleno = PaddingValues(12.dp),
            )
        }
    }
}
