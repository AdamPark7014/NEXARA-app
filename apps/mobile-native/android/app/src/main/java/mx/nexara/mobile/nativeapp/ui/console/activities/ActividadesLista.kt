package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxEscribirIcono
import mx.nexara.mobile.nativeapp.ui.console.util.abrirContacto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.texto

/*
 * Piezas de Actividades en lenguaje de lista (maqueta v4, 24-12-2026). Espejo de `ActividadesLista.swift`; qué dice cada renglón lo decide
 * [ActividadesListaRules].
 */

/** La línea fina entre renglones de un grupo: empieza donde el texto, no bajo el dibujo. */
@Composable
internal fun DivisorDeLista() = HorizontalDivider(modifier = Modifier.padding(start = 62.dp), color = NxTheme.colors.borderSubtle)

/** La flecha de «esto se abre». */
@Composable
internal fun FlechaDeFila() =
    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxTheme.colors.muted, modifier = Modifier.size(18.dp))

/** Un chip de la fila de arriba: lo mío, el equipo y su periodo van en UNA sola fila. */
internal data class PastillaDeActividades(val etiqueta: String, val conteo: Int?, val elegida: Boolean, val onClick: () -> Unit)

@Composable
internal fun FilaDePastillas(pastillas: List<PastillaDeActividades>, modifier: Modifier = Modifier, sangrado: Boolean = true) {
    NxFilterBar(modifier = modifier, sangrado = if (sangrado) NxMedidas.MargenLateral else 0.dp) {
        pastillas.forEach { p -> NxFilterPill(label = p.etiqueta, count = p.conteo, selected = p.elegida, onClick = p.onClick) }
    }
}

/**
 * «✦ Asignar» en tinta, a la derecha del título. Quien reparte elige entre dictarla y tomar un formato; quien solo se autoasigna va directo
 * a la hoja de la IA. Sin permiso para ninguna ([onFormatos] y [onIa] en `null`), no ocupa lugar.
 */
@Composable
internal fun ActividadesAsignarBoton(onFormatos: (() -> Unit)?, onIa: (() -> Unit)?) {
    if (onFormatos == null && onIa == null) return
    val c = NxTheme.colors
    var abierto by remember { mutableStateOf(false) }
    val alTocar: () -> Unit = {
        when {
            onFormatos != null && onIa != null -> abierto = true
            onFormatos != null -> onFormatos()
            else -> onIa?.invoke()
        }
    }
    // El mismo margen derecho que el contenido (la barra ya pone 4).
    Box(Modifier.padding(end = 12.dp)) {
        Row(
            Modifier
                .height(36.dp)
                .clip(NxShapes.Pill)
                .background(c.fg)
                .clickable(role = Role.Button, onClick = alTocar)
                .semantics(mergeDescendants = true) { contentDescription = if (onFormatos != null) "Asignar actividad" else "Asignarme con IA" }
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Filled.AutoAwesome, contentDescription = null, tint = c.surface, modifier = Modifier.size(14.dp))
            Text(if (onFormatos != null) "Asignar" else "Asignarme", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.surface, maxLines = 1)
        }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }, containerColor = c.card) {
            DropdownMenuItem(text = { Text("Dilo y la IA la arma") }, onClick = { abierto = false; onIa?.invoke() })
            DropdownMenuItem(text = { Text("Elegir un formato") }, onClick = { abierto = false; onFormatos?.invoke() })
        }
    }
}

/** Las cifras del equipo en UNA tarjeta de celdas iguales; tocar una filtra y tocarla otra vez vuelve a todos. */
@Composable
internal fun ActividadesTiraDeCifras(items: List<NxMetric>, seleccion: String?, onSelect: (String) -> Unit, modifier: Modifier = Modifier, pie: String? = null) {
    if (items.isEmpty()) return
    val c = NxTheme.colors
    // Con letra grande, dos por renglón: en cuatro se cortaría la palabra.
    val porFila = if (LocalDensity.current.fontScale >= 1.3f) 2 else items.size
    Column(modifier.fillMaxWidth().nxVidrio(NxFormaGrupo)) {
        items.chunked(porFila).forEachIndexed { f, fila ->
            if (f > 0) HorizontalDivider(color = c.borderSubtle)
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                fila.forEachIndexed { i, m ->
                    if (i > 0) Box(Modifier.width(1.dp).fillMaxHeight().background(c.borderSubtle))
                    val elegida = seleccion == m.clave
                    val lectura = listOfNotNull(m.etiqueta, m.valor, m.pista).joinToString(", ")
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .background(if (elegida) c.brandSoft else Color.Transparent)
                            .clickable(role = Role.Button) { onSelect(m.clave) }
                            .semantics(mergeDescendants = true) { contentDescription = lectura; selected = elegida }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(1.dp),
                    ) {
                        Text(
                            m.valor,
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                            color = m.color?.let { nxTinta(it) } ?: c.fg,
                            maxLines = 1,
                        )
                        Text(
                            m.etiqueta.lowercase(),
                            fontSize = 11.sp,
                            color = if (elegida) c.fg else c.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
        if (pie != null) {
            HorizontalDivider(color = c.borderSubtle)
            Text(pie, fontSize = 13.sp, color = c.fg2, modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
        }
    }
}

/**
 * Una persona del equipo en un renglón: foto con el punto de su estado, su línea y, a la derecha, el avance o el globo para escribirle.
 * Tocar el renglón abre su día; dejar el dedo puesto ofrece «Llamar».
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun EquipoPersonaFila(
    user: TeamBoardUserDto,
    meId: Long?,
    onClick: () -> Unit,
    ahora: Instant = NxReloj.ahora(),
    onLigar: ((TeamBoardOpenActivityDto) -> Unit)? = null,
) {
    val c = NxTheme.colors
    val contexto = LocalContext.current
    val aro = EquipoEstado.aro(user.status)
    val linea = ActividadesListaRules.persona(user, ahora)
    val trabajando = aro == EquipoAro.TRABAJANDO
    val nombre = CoreActivityRules.shortName(user.nombre).ifEmpty { "—" } + if (meId != null && user.id == meId) " (tú)" else ""
    val llamar = ContactoRules.llamarA(user.id, meId, user.telefono)
    var menu by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        Box {
            NxFilaMaqueta(
                titulo = nombre,
                subtitulo = linea.texto,
                colorSubtitulo = linea.tono?.texto() ?: c.muted,
                izquierda = {
                    Box(Modifier.semantics { contentDescription = aro.estado }) {
                        PersonAvatar(user.nombre, user.avatarUrl, 36.dp)
                        Box(
                            Modifier
                                .align(Alignment.BottomEnd)
                                .offset(x = 1.dp, y = 1.dp)
                                .size(11.dp)
                                .clip(CircleShape)
                                .background(nxTinta(aro.color))
                                .border(2.dp, c.card, CircleShape),
                        )
                    }
                },
                derecha = {
                    if (trabajando) {
                        ActividadesListaRules.avance(user)?.let { NxValorFila(it) }
                    } else {
                        // Sin Chat en la cuenta o siendo uno mismo, no se pinta.
                        NxEscribirIcono(personaId = user.id, yoId = meId, nombre = user.nombre)
                    }
                },
                // En negativo: el id de una persona no se confunde con el de una actividad (`BoardPerson` en ConsoleNavHost).
                modifier = Modifier.nxRenglonAbierto(-user.id).combinedClickable(
                    role = Role.Button,
                    onClickLabel = "Abre su día",
                    onClick = onClick,
                    onLongClickLabel = if (llamar != null) "Llamar" else null,
                    onLongClick = if (llamar != null) ({ menu = true }) else null,
                ),
            )
            if (llamar != null) {
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = c.card) {
                    DropdownMenuItem(
                        text = { Text("Llamar") },
                        leadingIcon = { Icon(Icons.Outlined.Call, contentDescription = null) },
                        onClick = {
                            menu = false
                            abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.LLAMAR, llamar))
                        },
                    )
                }
            }
        }
        // Solo si falta decir de quién es: lo ya ligado se cambia dentro de la actividad.
        val abierta = user.openActivities.orEmpty().firstOrNull()
        if (onLigar != null && abierta != null && LigarRules.deQuienTexto(abierta) == null) {
            Text(
                "+ Ligar a cliente o proyecto",
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.brandText,
                maxLines = 1,
                modifier = Modifier
                    .clickable(role = Role.Button) { onLigar(abierta) }
                    .padding(start = 62.dp, end = 14.dp, bottom = 12.dp),
            )
        }
    }
}

/** Una lista que enseña las primeras y guarda el resto detrás de «Ver N más». */
@Composable
internal fun <T> ActividadesListaCorta(items: List<T>, clave: String, visibles: Int = 8, fila: @Composable (T) -> Unit) {
    var todas by rememberSaveable(clave) { mutableStateOf(false) }
    val vista = ActividadesListaRules.recorte(items, visibles, todas)
    NxGrupo(vidrio = true) {
        vista.forEachIndexed { i, item ->
            if (i > 0) DivisorDeLista()
            fila(item)
        }
        if (items.size > visibles + 1) {
            DivisorDeLista()
            Box(
                Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Button) { todas = !todas },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (todas) "Ver menos" else "Ver ${items.size - visibles} más",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxTheme.colors.brandText,
                )
            }
        }
    }
}
