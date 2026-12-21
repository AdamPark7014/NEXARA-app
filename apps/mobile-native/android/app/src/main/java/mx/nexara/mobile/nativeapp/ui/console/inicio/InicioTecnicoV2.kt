package mx.nexara.mobile.nativeapp.ui.console.inicio

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.LocalGasStation
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material3.Checkbox
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.activities.SesionActividadRules
import mx.nexara.mobile.nativeapp.ui.console.activities.sesion
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloBrillo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo
import mx.nexara.mobile.nativeapp.ui.enterprise.punto
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/*
 * Inicio del técnico (dirección v2, punto 2): UN protagonista, la tarjeta «Ahora», con la acción principal
 * adentro; la jornada baja a una línea; sin anillo ni segundo reloj; sin botón flotante. En otras pestañas, un
 * mini-reproductor persistente sobre la barra. Lo que sigue hoy y accesos rápidos editables.
 *
 * Cómo se conecta (ya hecho en InicioScreen.kt y ConsoleNavHost.kt):
 *   InicioScreen  → JornadaLinea(...) bajo el saludo, AhoraTarjeta(...) en lugar de ActualCard, AccesosRapidos(...) al pie.
 *   ConsoleNavHost → MiniReproductor(...) encima de NxBottomTabBar, con inicioState.actual y PausarPropiaDialog.
 */

// ── Jornada en una línea ────────────────────────────────────────────────────

/** «En jornada · entrada 08:52 · GPS activo» y a la derecha lo trabajado («0:49 h»). Sin tarjeta y sin segundo reloj. */
@Composable
fun JornadaLinea(
    texto: String,
    trabajado: String?,
    enJornada: Boolean,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .then(if (onClick != null) Modifier.clip(RoundedCornerShape(12.dp)).clickable(role = Role.Button, onClick = onClick) else Modifier)
            .semantics(mergeDescendants = true) {
                contentDescription = texto + (trabajado?.let { ", llevas $it" } ?: "")
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(if (enJornada) c.success else c.muted))
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = c.fg2, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (trabajado != null) {
            Text(trabajado, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = c.fg)
        }
    }
}

// ── La tarjeta «Ahora» ──────────────────────────────────────────────────────

/** Estado de la actividad en palabras y tono, sin folio (el técnico no lo usa). */
internal fun estadoAhora(a: MyActivityItemDto): Pair<String, NxTone> = when {
    a.enPausa == true -> "Ahora · En pausa" to NxTone.Warning
    a.enCurso == true -> "Ahora · En curso" to NxTone.Brand
    a.inicioRealAt.isNullOrBlank() && (a.minutosReales ?: 0.0) <= 0.0 -> "Ahora · Por iniciar" to NxTone.Neutral
    else -> "Ahora · Sigue" to NxTone.Info
}

/**
 * El protagonista: la actividad de ahora. Cliente y lugar, el tiempo en 34 negrita tabular, una barra lineal
 * de 6 contra el plan y la acción principal de 56 a 2/3 del ancho con «Pausar» al otro tercio. «Cómo llegar»
 * abre el mapa con el lugar. La evidencia faltante ("2/4") y el ETA necesitan datos que la API aún no manda.
 */
@Composable
internal fun AhoraTarjeta(
    a: MyActivityItemDto,
    accionEnCurso: Boolean,
    accionError: String?,
    onPrimary: (InicioRules.Accion) -> Unit,
    onDetalle: () -> Unit,
    onPausar: () -> Unit,
    /** «Terminar actividad» a la vista (abre Evidencias sin cámara, con lo que falta); null = no se ofrece. */
    onTerminar: (() -> Unit)? = null,
    /** La unidad que sigue fuera («Nissan Frontier · TXA-12-34») y el atajo «Registrar regreso»; null = no hay unidad por regresar. */
    vehiculo: String? = null,
    onRegresoVehiculo: (() -> Unit)? = null,
    /**
     * A1 «Obra» (Adam, 20-12): el lugar con coordenadas (el `destino` del detalle de la actividad). Con él la tarjeta lleva arriba la franja de
     * MAPA REAL con el pin del lugar y, si hay, la posición propia; tocar el mapa abre «Cómo llegar». Sin él la tarjeta queda como antes.
     */
    destino: NxPuntoMapa? = null,
    /** Última posición conocida de la persona (si ya dio permiso de ubicación); null = solo el pin del lugar. */
    posicion: NxPuntoMapa? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    val accion = InicioRules.accion(a)
    val lugar = InicioRules.lugar(a)
    val pausable = a.despachador != true && SesionActividadRules.puedePausar(a.sesion(), a.estatus)
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a, a.enCurso) {
        while (a.enCurso == true) {
            delay(1_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    val avance = InicioRules.avancePlan(a, segundos)
    val (estado, tono) = estadoAhora(a)
    // El contador de evidencia manda en la tarjeta («Evidencia 2 de 4»): dice cuánto falta para poder terminar.
    // «Terminar actividad» siempre a la vista cuando ya empezó la captura y la principal es otra (fotos, hoja): lleva a Evidencias,
    // sin abrir la cámara, y dice qué falta. Cuando la principal YA es terminar, no se repite.
    val conTerminar = onTerminar != null && InicioRules.terminarAparte(a, accion)
    // Con evidencia incompleta el botón está apagado y DICE por qué (cuántos pasos faltan): no se puede cerrar a medias.
    val motivo = if (conTerminar) InicioRules.motivoNoTerminar(a) else null
    // Ola 2: «Evidencia 1 de 4» y «Faltan 3 de 4 pasos» eran el mismo dato: si el motivo ya se lee bajo el botón, no se repite arriba.
    val evidencia = InicioRules.avance(a)?.takeIf { motivo == null }?.let { (hechos, total) -> "Evidencia $hechos de $total" }
    val pie = listOfNotNull(InicioRules.pieBanda(a), evidencia).joinToString(" · ").ifEmpty { null }
        ?: if (segundos == null) "Programada para hoy" else null

    val horizontal = mx.nexara.mobile.nativeapp.ui.enterprise.nxDosColumnas()
    // La franja de mapa va solo con el teléfono de pie (acostado, la tarjeta ya va en dos columnas y no sobra alto).
    val conMapa = destino != null && !horizontal
    val luz = InicioRules.pastillaBanda(a)
    val tonoLuz = when (ActivitySemaforo.luz(a.semaforo)?.clave) {
        ActivitySemaforo.ROJO -> NxTone.Danger
        ActivitySemaforo.AMARILLO -> NxTone.Warning
        else -> NxTone.Success
    }
    val info: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit = {
            // Toda la fila abre la actividad: la flecha lo dice (antes la tarjeta no parecía tocable). Con mapa, el estado y el semáforo
            // van como chips sobre el mapa.
            if (!conMapa) Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onDetalle),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                NxStatusChip(estado, tono)
                Spacer(Modifier.weight(1f))
                // El semáforo con su color (verde, ámbar, rojo): se lee de un vistazo, no como un gris más.
                luz?.let {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(tonoLuz.punto()))
                    Text(it, style = MaterialTheme.typography.labelMedium, color = tonoLuz.texto())
                }
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = "Abrir la actividad", tint = c.muted, modifier = Modifier.size(20.dp))
            }
            Text(
                InicioRules.titulo(a),
                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                color = c.fg,
                maxLines = if (conMapa) 2 else 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable(role = Role.Button, onClick = onDetalle),
            )
            if (lugar != null && !conMapa) {
                // Compacta (36 dp): «Cómo llegar» conserva su zona táctil de 44 dp saliéndose del renglón.
                Row(Modifier.fillMaxWidth().height(36.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.Place, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                    Text(lugar, style = MaterialTheme.typography.bodyLarge, color = c.fg2, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(
                        Modifier
                            .requiredHeight(44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable(onClickLabel = "Cómo llegar a $lugar", role = Role.Button) { abrirMapa(context, lugar) }
                            .padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(Icons.Outlined.Navigation, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
                        Text("Cómo llegar", color = c.brandText, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            // A1 «Obra» (Adam, 20-12): el anillo grande con brillo. Exterior = el tiempo contra el plan; interior = la evidencia. La cifra
            // va adentro y, al lado, TIEMPO (plan y entrega) y EVIDENCIA (pasos y el que sigue). Sin porcentaje (Ola 2, 19-12: la cifra
            // y el plan ya lo dicen). Con letra grande el anillo y los datos se apilan.
            val tiempoTexto = segundos?.let { InicioRules.tiempoCorrido(it) }
            val (cifra, unidad) = tiempoTexto?.let { NxAnilloMedidas.partirTiempo(it) }
                ?: ((InicioRules.horaDe(a.fechaInicio) ?: "—") to "programada")
            val plan = InicioRules.pieBanda(a)
            val evidenciaPasos = InicioRules.avance(a)
            val sigue = InicioRules.pasosQueFaltan(a).firstOrNull()?.replaceFirstChar { it.uppercaseChar() }
            val apilarAnillo = LocalDensity.current.fontScale >= 1.3f
            // Compacto (Adam, 20-12: «debería tener accesos rápidos»): el anillo baja de 136 a 96 para que los accesos
            // queden a la vista en un teléfono de 390×844; con letra grande se apila y vuelve a crecer.
            val ladoAnillo = if (apilarAnillo) 148.dp else 96.dp
            val anillo: @Composable () -> Unit = {
                NxAnilloBrillo(
                    avanceTiempo = avance,
                    avanceEvidencia = evidenciaPasos?.let { (hechos, total) -> if (total > 0) hechos.toFloat() / total else null },
                    excedida = a.excedida == true,
                    tamano = ladoAnillo,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            cifra,
                            // La cifra mide una cuarta parte del anillo (una quinta si es «1:05»): cabe dentro del anillo interior.
                            style = MaterialTheme.typography.displaySmall.copy(
                                fontFeatureSettings = "tnum",
                                fontWeight = FontWeight.Bold,
                                fontSize = (ladoAnillo.value * if (cifra.length > 3) 0.2f else 0.25f).sp,
                                lineHeight = (ladoAnillo.value * if (cifra.length > 3) 0.24f else 0.3f).sp,
                            ),
                            color = c.fg,
                            maxLines = 1,
                        )
                        if (unidad.isNotEmpty()) Text(unidad, style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1)
                    }
                }
            }
            val datos: @Composable (Modifier) -> Unit = { m ->
                Column(m, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    DatoDelAnillo("TIEMPO", plan ?: if (segundos == null) "Programada para hoy" else "Sin plan", NxAnilloMedidas.Teal)
                    evidenciaPasos?.let { (hechos, total) ->
                        DatoDelAnillo("EVIDENCIA", "$hechos de $total pasos", NxAnilloMedidas.Cielo, sigue?.let { "Sigue: $it" })
                    }
                }
            }
            val lectura = (segundos?.let { "Llevas ${it / 60} minutos" } ?: "Programada") + (pie?.let { ". $it" } ?: "")
            if (apilarAnillo) {
                Column(
                    Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = lectura },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    anillo()
                    datos(Modifier.fillMaxWidth())
                }
            } else {
                Row(
                    // Sin anunciar cada segundo: la lectura cambia por minuto.
                    Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = lectura },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    anillo()
                    datos(Modifier.weight(1f))
                }
            }
    }
    val acciones: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit = {
            accionError?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText) }
            // Ola 2 (punto 1): UNA acción principal, la que toca ahora, a todo lo ancho; «Pausar» y «Terminar actividad» son de texto (la
            // secundaria con contorno de antes pesaba casi como la principal y la tarjeta tenía tres botones).
            // Fase 0 del Inicio premium: el principal del día con el degradado de marca y 58 dp (antes, tinta plana de 56).
            NxBotonMarca(
                text = InicioRules.etiquetaCorta(accion),
                onClick = { onPrimary(accion) },
                loading = accionEnCurso,
                icon = when (accion.kind) {
                    InicioRules.AccionKind.INICIAR, InicioRules.AccionKind.REANUDAR -> Icons.Outlined.PlayArrow
                    else -> null
                },
                modifier = Modifier.fillMaxWidth(),
            )
            if (pausable || conTerminar) {
                // Fila y motivo pegados (sin el hueco de 8 dp entre bloques): «Faltan 3 de 4 pasos» es del botón de arriba.
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(0.dp)) {
                    // Con letra grande (o el teléfono acostado) las dos de texto se apilan: ninguna se corta.
                    val apilar = horizontal || LocalDensity.current.fontScale >= 1.3f
                    val pausar: @Composable () -> Unit = {
                        NxTextButton(text = "Pausar", onClick = onPausar, icon = Icons.Outlined.Pause, contentColor = c.fg2)
                    }
                    val terminar: @Composable () -> Unit = {
                        NxTextButton(
                            text = "Terminar actividad",
                            onClick = { onTerminar?.invoke() },
                            enabled = motivo == null,
                            icon = Icons.Outlined.TaskAlt,
                            modifier = Modifier.semantics { if (motivo != null) stateDescription = "No disponible. $motivo" },
                        )
                    }
                    if (apilar) {
                        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                            if (pausable) pausar()
                            if (conTerminar) terminar()
                        }
                    } else {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                            if (pausable) pausar()
                            if (conTerminar) terminar()
                        }
                    }
                    // En gris de apoyo, no en ámbar: es una guía de lo que falta, no un error. Una sola línea («Faltan 3 de 4 pasos»); los
                    // pasos concretos los dice «Evidencia 1 de 4» y el botón principal (el siguiente paso).
                    motivo?.let {
                        Text(
                            it.substringBefore(":"),
                            style = MaterialTheme.typography.bodySmall,
                            color = c.fg2,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().clearAndSetSemantics { },
                        )
                    }
                }
            }
            // La unidad sigue fuera: «Registrar regreso» en la misma tarjeta, en una fila (con la tinta de Vehículos) y a un toque del
            // checklist de regreso. Antes el texto mandaba a navegar a Módulos › Vehículos.
            if (vehiculo != null && onRegresoVehiculo != null) {
                androidx.compose.material3.HorizontalDivider(color = c.border, thickness = 0.5.dp)
                val fuenteRegreso = remember { MutableInteractionSource() }
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .nxPresion(fuenteRegreso)
                        .clickable(interactionSource = fuenteRegreso, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onRegresoVehiculo)
                        .heightIn(min = 56.dp)
                        .semantics(mergeDescendants = true) { contentDescription = "Registrar regreso de $vehiculo. La unidad sigue en uso." },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    NxMosaico(mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, c.isDark), Icons.Outlined.DirectionsCar, lado = 40.dp)
                    Column(Modifier.weight(1f)) {
                        Text("Registrar regreso", style = MaterialTheme.typography.titleSmall, color = c.brandText)
                        Text("$vehiculo sigue en uso", style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                }
            }
            InicioRules.notaAccion(accion)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
    }
    // Con mapa la tarjeta no lleva relleno: la franja va de borde a borde arriba y el resto lleva su propio margen de 16.
    NxTarjetaVidrio(contentPadding = androidx.compose.foundation.layout.PaddingValues(if (conMapa) 0.dp else 16.dp)) {
        if (horizontal) {
            // Acostado: la actividad a la izquierda y sus acciones a la derecha; la tarjeta cabe en ~200 dp de alto.
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) { info() }
                Column(Modifier.width(240.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { acciones() }
            }
        } else if (conMapa) {
            FranjaMapaAhora(
                destino = destino,
                posicion = posicion,
                lugar = lugar,
                estado = estado,
                tono = tono,
                luz = luz,
                tonoLuz = tonoLuz,
                onDetalle = onDetalle,
                onComoLlegar = { comoLlegar(context, destino, lugar) },
            )
            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { info(); acciones() }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { info(); acciones() }
        }
    }
}

/** Un dato junto al anillo: la etiqueta pequeña en mayúsculas con su color, el valor en negrita y, si hay, una línea de apoyo. Lleva una barra vertical del color del trazo que le corresponde. */
@Composable
private fun DatoDelAnillo(etiqueta: String, valor: String, color: androidx.compose.ui.graphics.Color, apoyo: String? = null) {
    val c = NxTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Min)) {
        Box(Modifier.width(3.dp).fillMaxHeight().clip(CircleShape).background(color))
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(etiqueta, style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.8.sp, fontWeight = FontWeight.SemiBold), color = c.fg2)
            Text(valor, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.fg)
            if (apoyo != null) Text(apoyo, style = MaterialTheme.typography.bodySmall, color = c.fg2)
        }
    }
}

/** Abre la app de mapas con el lugar como búsqueda (sin coordenadas ni ETA: la API aún no los manda). */
private fun abrirMapa(context: Context, lugar: String) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=${Uri.encode(lugar)}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(intent) }
}

/**
 * «Cómo llegar» con las coordenadas del lugar: navegación por voz de la app de mapas; si no hay (o falla), cualquier app de mapas con el
 * pin y el nombre; y de último, las indicaciones de Google Maps en el navegador. Nunca revienta: sin ninguna app, no pasa nada.
 */
internal fun comoLlegar(context: Context, punto: NxPuntoMapa, lugar: String?) {
    val uris = listOf(InicioMapaRules.uriNavegacion(punto), InicioMapaRules.uriGeo(punto, lugar), InicioMapaRules.uriWeb(punto))
    for (uri in uris) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (runCatching { context.startActivity(intent) }.isSuccess) return
    }
}

// ── La franja de mapa de «Ahora» (A1 «Obra») ────────────────────────────────

/** Alto de la franja de mapa de la tarjeta «Ahora». */
private val AltoFranjaMapa = 96.dp

/**
 * Lo que va encima del mapa: estado (arriba a la izquierda, abre la actividad), semáforo (arriba a la derecha), el lugar (abajo a la
 * izquierda) y «Cómo llegar» (abajo a la derecha). Los chips llevan fondo de tarjeta casi opaco: se leen sobre cualquier mapa, claro u oscuro.
 */
@Composable
private fun FranjaMapaAhora(
    destino: NxPuntoMapa,
    posicion: NxPuntoMapa?,
    lugar: String?,
    estado: String,
    tono: NxTone,
    luz: String?,
    tonoLuz: NxTone,
    onDetalle: () -> Unit,
    onComoLlegar: () -> Unit,
) {
    val c = NxTheme.colors
    // El lugar y, si hay y no está encima (ya en el sitio), la posición propia.
    val pines = remember(destino, posicion) {
        InicioMapaRules.puntosAhora(destino, posicion).map { p ->
            if (p == destino) NxPinMapa(p, NxPinTipo.LUGAR, titulo = lugar) else NxPinMapa(p, NxPinTipo.PROPIA, titulo = "Tu posición")
        }
    }
    val descripcion = buildString {
        append("Mapa")
        if (!lugar.isNullOrBlank()) append(": $lugar")
        if (posicion != null) append(". Se ve tu posición")
        append(". Toca para ")
        append(InicioMapaRules.etiquetaComoLlegar(lugar).replaceFirstChar { it.lowercase() })
    }
    Box(Modifier.fillMaxWidth().height(AltoFranjaMapa)) {
        // El mapa deja libres arriba y abajo las bandas de los chips; el logo de Google sube sobre ellos y el pin queda en lo libre.
        NxMapaInicio(
            pines = pines,
            modifier = Modifier.matchParentSize().clearAndSetSemantics { },
            relleno = androidx.compose.foundation.layout.PaddingValues(top = 38.dp, bottom = 36.dp),
        )
        // La capa que se toca: todo el mapa abre «Cómo llegar».
        Box(
            Modifier
                .matchParentSize()
                .clickable(onClickLabel = InicioMapaRules.TITULO_COMO_LLEGAR, role = Role.Button, onClick = onComoLlegar)
                .semantics { contentDescription = descripcion },
        )
        Row(
            Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, top = 8.dp).align(Alignment.TopStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                Modifier
                    .clip(mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes.Pill)
                    .background(c.card.copy(alpha = 0.96f))
                    .clickable(role = Role.Button, onClick = onDetalle),
            ) { NxStatusChip(estado, tono) }
            Spacer(Modifier.weight(1f))
            if (luz != null) {
                Row(
                    Modifier
                        .clip(mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes.Pill)
                        .background(c.card.copy(alpha = 0.96f))
                        .padding(horizontal = 10.dp, vertical = 4.dp)
                        .clearAndSetSemantics { contentDescription = "Semáforo: $luz" },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(tonoLuz.punto()))
                    Text(luz, style = MaterialTheme.typography.labelMedium, color = tonoLuz.texto(), maxLines = 1)
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, bottom = 8.dp).align(Alignment.BottomStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!lugar.isNullOrBlank()) {
                // El lugar toma lo que sobra junto a «Cómo llegar» (sin Spacer con peso: se repartía el ancho a la mitad y cortaba el nombre).
                Row(
                    Modifier
                        .weight(1f)
                        .wrapContentWidth(Alignment.Start)
                        .clip(mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes.Pill)
                        .background(c.card.copy(alpha = 0.96f))
                        .padding(horizontal = 10.dp, vertical = 5.dp)
                        .clearAndSetSemantics { },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Outlined.Place, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp))
                    Text(lugar, style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            } else {
                Spacer(Modifier.weight(1f))
            }
            Row(
                Modifier
                    .clip(mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes.Pill)
                    .background(c.brand)
                    .padding(horizontal = 10.dp, vertical = 5.dp)
                    .clearAndSetSemantics { },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Outlined.Navigation, contentDescription = null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(14.dp))
                Text(
                    InicioMapaRules.TITULO_COMO_LLEGAR,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = androidx.compose.ui.graphics.Color.White,
                    maxLines = 1,
                )
            }
        }
    }
}

// ── Mini-reproductor ────────────────────────────────────────────────────────

/**
 * Barra de 56 sobre la barra inferior mientras haya una actividad corriendo y estés en otra pestaña:
 * el título, el cronómetro y «Pausar». Tocarla abre la actividad. El cronómetro no se anuncia cada segundo.
 */
@Composable
fun MiniReproductor(
    a: MyActivityItemDto,
    onAbrir: () -> Unit,
    onPausar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a) {
        while (true) {
            delay(1_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    val pausable = a.despachador != true && SesionActividadRules.puedePausar(a.sesion(), a.estatus)
    val fuente = remember { MutableInteractionSource() }
    Row(
        modifier
            .fillMaxWidth()
            .background(c.card)
            .nxPresion(fuente)
            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onAbrir)
            .heightIn(min = 56.dp)
            .padding(start = 16.dp, end = 4.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "En curso: ${InicioRules.titulo(a)}, llevas ${(segundos ?: 0L) / 60} minutos. Toca para abrir."
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(c.brand))
        Column(Modifier.weight(1f)) {
            Text(InicioRules.titulo(a), style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            InicioRules.lugar(a)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Text(
            segundos?.let { InicioRules.tiempoCorrido(it) } ?: "",
            style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
            modifier = Modifier.clearAndSetSemantics { },
        )
        if (pausable) {
            // El botón de texto del sistema (Ola 1, punto 5); en verde de marca aunque el módulo de abajo tenga su tinta.
            mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton(text = "Pausar", onClick = onPausar, contentColor = c.brandText)
        } else {
            Spacer(Modifier.width(12.dp))
        }
    }
}

// ── Accesos rápidos ─────────────────────────────────────────────────────────

internal fun InicioV2Rules.Acceso.icono() = when (this) {
    InicioV2Rules.Acceso.PEDIR_MATERIAL -> IconosModulo.Almacen
    InicioV2Rules.Acceso.PEDIR_HERRAMIENTA -> IconosModulo.Herramientas
    InicioV2Rules.Acceso.REGISTRAR_VIATICO -> IconosModulo.Viaticos
    InicioV2Rules.Acceso.CARGAR_GASOLINA -> Icons.Outlined.LocalGasStation
    InicioV2Rules.Acceso.SACAR_VEHICULO -> Icons.Outlined.DirectionsCar
    InicioV2Rules.Acceso.REGISTRAR_GASTO -> IconosModulo.Gastos
}

/** Cada acceso lleva la tinta de SU módulo (la misma de la lanzadera): «Almacén» no se parece a «Herramientas». */
private fun InicioV2Rules.Acceso.tinta(oscuro: Boolean): NxTinta = when (modulo) {
    CoreExtraModule.GASTOS, CoreExtraModule.VIATICOS, CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS ->
        mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(modulo.key, oscuro)
    else -> mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, oscuro)
}

/** Alto mínimo de cada acceso: ícono de 34 + dos renglones de 12 sp + márgenes. */
private val AltoAcceso = 78.dp

/** Los accesos elegidos viven en el teléfono. `null` = nunca los tocó: rigen los de omisión. */
class AccesosRapidosStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("nexara_accesos_rapidos", Context.MODE_PRIVATE)
    fun leer(): List<String>? = prefs.getString("claves", null)?.split(",")?.map { it.trim() }?.filter { it.isNotEmpty() }
    fun guardar(claves: List<String>) = prefs.edit().putString("claves", claves.joinToString(",")).apply()
}

/**
 * Los cuatro accesos del día en UNA fila de mosaicos verticales, cada uno con el color de SU módulo (A1 «Obra», Adam 20-12: «debería
 * tener accesos rápidos»): visibles sin bajar en 390×844, justo debajo de la tarjeta «Ahora». Con letra grande, lista de una columna.
 * Editables con «Editar».
 */
@Composable
fun AccesosRapidos(
    extras: List<CoreExtraModule>,
    onAbrir: (InicioV2Rules.Acceso) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val store = remember(context) { AccesosRapidosStore(context) }
    var guardados by remember { mutableStateOf(store.leer()) }
    var editando by remember { mutableStateOf(false) }
    val oscuro = NxTheme.colors.isDark
    val haptics = rememberNxHaptics()
    val accesos = remember(guardados, extras) { InicioV2Rules.accesosEfectivos(guardados, extras) }
    val disponibles = remember(extras) { InicioV2Rules.accesosDisponibles(extras) }
    if (disponibles.isEmpty()) return

    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        // Título compacto (24 dp de alto); «Editar» conserva su zona táctil de 48 dp saliéndose del renglón (los mosaicos, que van encima, ganan el toque).
        Row(Modifier.fillMaxWidth().height(24.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Accesos rápidos",
                style = MaterialTheme.typography.titleMedium,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            Box(
                Modifier
                    .requiredHeight(NxMedidas.Tactil)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(role = Role.Button) { editando = true }
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Editar", color = NxColors.BrandDark, style = MaterialTheme.typography.labelLarge)
            }
        }
        if (LocalDensity.current.fontScale < 1.15f) {
            // Cuatro columnas de mosaico vertical: el ícono (36) arriba y el verbo en hasta dos renglones de 12 sp. Todos del mismo alto.
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max)) {
                accesos.forEach { acceso ->
                    val fuente = remember { MutableInteractionSource() }
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .heightIn(min = AltoAcceso)
                            .nxPresion(fuente)
                            .nxVidrio(RoundedCornerShape(16.dp))
                            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClickLabel = acceso.etiqueta) {
                                haptics.tick()
                                onAbrir(acceso)
                            }
                            .padding(horizontal = 4.dp, vertical = 6.dp)
                            .semantics(mergeDescendants = true) { contentDescription = acceso.etiqueta },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
                    ) {
                        if (mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(acceso.modulo.name)) mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(acceso.modulo.name, lado = 40.dp) else NxMosaico(acceso.tinta(oscuro), acceso.icono(), lado = 34.dp)
                        Text(
                            acceso.etiqueta,
                            style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, lineHeight = 14.sp),
                            color = NxColors.Slate,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                    }
                }
                // Con menos de cuatro accesos, los huecos conservan el ancho de la columna (los mosaicos no se estiran).
                repeat((InicioV2Rules.MAX_ACCESOS - accesos.size).coerceAtLeast(0)) { Spacer(Modifier.weight(1f)) }
            }
        } else {
            // Letra grande: una lista de una columna (a 2×2 «herramienta» no cabía y se cortaba a media palabra).
            NxGrupo(vidrio = true) {
                accesos.forEachIndexed { i, acceso ->
                    NxFila(
                        principal = acceso.etiqueta,
                        inicio = { if (mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(acceso.modulo.name)) mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(acceso.modulo.name, lado = 40.dp) else NxMosaico(acceso.tinta(oscuro), acceso.icono(), lado = 40.dp) },
                        onClick = { haptics.tick(); onAbrir(acceso) },
                        separador = i < accesos.lastIndex,
                    )
                }
            }
        }
    }

    if (editando) {
        var elegidos by remember { mutableStateOf(accesos.map { it.clave }) }
        NxSheet(
            onDismiss = { editando = false },
            titulo = "Accesos rápidos",
            subtitulo = "Elige hasta ${InicioV2Rules.MAX_ACCESOS}",
            etiquetaAccion = "Listo",
            onAccion = {
                store.guardar(elegidos)
                guardados = elegidos
                editando = false
            },
        ) {
            disponibles.forEach { acceso ->
                val marcado = acceso.clave in elegidos
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = NxMedidas.Tactil)
                        .clickable(role = Role.Checkbox) {
                            elegidos = when {
                                marcado -> elegidos - acceso.clave
                                elegidos.size < InicioV2Rules.MAX_ACCESOS -> elegidos + acceso.clave
                                else -> elegidos
                            }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColor.tiene(acceso.modulo.name)) mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro(acceso.modulo.name, lado = 46.dp) else NxMosaico(acceso.tinta(oscuro), acceso.icono(), lado = 40.dp)
                    Text(acceso.etiqueta, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Checkbox(checked = marcado, onCheckedChange = null)
                }
            }
        }
    }
}
