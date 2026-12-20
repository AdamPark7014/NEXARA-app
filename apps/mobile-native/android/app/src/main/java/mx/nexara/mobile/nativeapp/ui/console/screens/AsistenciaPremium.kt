package mx.nexara.mobile.nativeapp.ui.console.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloBrillo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.util.DeviceCoords
import mx.nexara.mobile.nativeapp.util.DeviceLocation
import java.time.Instant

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
    val c = NxTheme.colors
    val tope = maxOf(AsistenciaPremiumRules.META_DIA_MIN, dias.maxOfOrNull { it.minutos } ?: 0)
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(16.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Tu semana", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.fg, modifier = Modifier.weight(1f))
                Text(
                    AsistenciaPremiumRules.resumenSemana(dias),
                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                    color = c.fg2,
                    maxLines = 1,
                )
            }
            Row(
                Modifier.fillMaxWidth().height(92.dp).clearAndSetSemantics { contentDescription = AsistenciaPremiumRules.etiquetaSemana(dias) },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                dias.forEach { d ->
                    Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                        val fraccion = if (d.futuro) 0f else (d.minutos.toFloat() / tope).coerceIn(0f, 1f)
                        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                            Box(Modifier.fillMaxHeight().width(14.dp).clip(RoundedCornerShape(7.dp)).background(c.border.copy(alpha = if (d.futuro) 0.45f else 1f)))
                            if (fraccion > 0f) {
                                Box(
                                    Modifier
                                        .fillMaxHeight(fraccion.coerceAtLeast(0.08f))
                                        .width(14.dp)
                                        .clip(RoundedCornerShape(7.dp))
                                        .background(if (d.esHoy) c.brand else NxAnilloMedidas.Teal.copy(alpha = 0.75f)),
                                )
                            }
                        }
                        Text(
                            d.inicial,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = if (d.esHoy) FontWeight.Bold else FontWeight.Normal),
                            color = if (d.esHoy) c.brandText else c.muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

// ── Equipo ──────────────────────────────────────────────────────────────────

/**
 * El equipo en un vistazo (A1 «Obra»): el anillo de quienes ya checaron entrada, las tres cuentas con su color y, si hay ubicaciones
 * (solo dirección las recibe), el mapa del equipo en campo. «Sin entrada» va primero y en su color: es lo que pide acción.
 */
@Composable
internal fun EquipoHeroPremium(
    resumen: AsistenciaPremiumRules.ResumenEquipo,
    pines: List<NxPinMapa>,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val apilar = LocalDensity.current.fontScale >= 1.3f
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(0.dp)) {
        if (pines.isNotEmpty()) {
            Box(Modifier.fillMaxWidth().height(168.dp)) {
                NxMapaModulo(
                    spec = NxMapaModuloSpec(pines = pines),
                    modifier = Modifier.matchParentSize().clearAndSetSemantics { },
                    relleno = PaddingValues(top = 12.dp, bottom = 40.dp),
                )
                Box(Modifier.matchParentSize().semantics { contentDescription = InicioMapaRules.etiquetaMapaEquipo(pines.size) })
                NxChipMapa(
                    InicioMapaRules.enCampoTexto(pines.size),
                    Modifier.align(Alignment.BottomStart).padding(10.dp).clearAndSetSemantics { },
                    icono = Icons.Outlined.GpsFixed,
                )
            }
        }
        val anillo: @Composable () -> Unit = {
            NxAnilloBrillo(
                avanceTiempo = AsistenciaPremiumRules.avanceEquipo(resumen),
                avanceEvidencia = null,
                tamano = 88.dp,
                modifier = Modifier.semantics { contentDescription = "${resumen.conEntrada} de ${resumen.total} con entrada" },
            ) {
                Text(
                    AsistenciaPremiumRules.fraccionEquipo(resumen),
                    style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum", fontWeight = FontWeight.Bold),
                    color = c.fg,
                    maxLines = 1,
                )
            }
        }
        // Las cuentas por estado ya están en la tira de abajo (y filtran la lista): aquí solo lo que pide acción y cuántos ya entraron.
        val cuentas: @Composable (Modifier) -> Unit = { m ->
            Column(m, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    AsistenciaPremiumRules.atencionEquipo(resumen),
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                    color = if (resumen.sinEntrada > 0) c.warningText else c.successText,
                )
                Text(
                    AsistenciaPremiumRules.detalleEquipo(resumen),
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.fg2,
                )
            }
        }
        Column(Modifier.padding(16.dp)) {
            if (apilar) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    anillo()
                    cuentas(Modifier.fillMaxWidth())
                }
            } else {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    anillo()
                    cuentas(Modifier.weight(1f))
                }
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
