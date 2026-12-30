package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectoResumenRules.EstadoDia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

private fun EstadoDia.tono(): NxTone = when (this) {
    EstadoDia.HECHO -> NxTone.Success
    EstadoDia.EN_CURSO -> NxTone.Info
    EstadoDia.PROGRAMADO -> NxTone.Neutral
    EstadoDia.ATRASADO -> NxTone.Danger
    EstadoDia.POR_APROBAR -> NxTone.Warning
}

@Composable
private fun TituloTarjeta(texto: String, pie: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(texto, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
        if (!pie.isNullOrBlank()) Text(pie, fontSize = 13.sp, color = NxColors.Fg2)
    }
}

/** «Cronología por día»: un renglón por día de obra, con cuántas van cerradas, quién y cómo va. */
@Composable
internal fun CronologiaPorDia(crono: ProyectoResumenRules.Cronologia, hoy: LocalDate, onVerTodos: () -> Unit, onAbrir: (Long) -> Unit) {
    var todos by rememberSaveable { mutableStateOf(false) }
    val dias = if (todos) crono.dias else ProyectoResumenRules.ventana(crono.dias, hoy)
    MoreTarjeta {
        TituloTarjeta("Cronología por día", ProyectoResumenRules.pieCronologia(crono))
        dias.forEach { d -> DiaRenglon(d, onAbrir) }
        if (crono.dias.size > dias.size) {
            TextButton(onClick = { todos = true }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Ver los ${crono.dias.size} días") }
        } else if (todos && crono.dias.size > ProyectoResumenRules.DIAS_VISIBLES) {
            TextButton(onClick = onVerTodos, modifier = Modifier.heightIn(min = 48.dp)) { Text("Ver las actividades") }
        }
    }
}

@Composable
private fun DiaRenglon(d: ProyectoResumenRules.DiaDeObra, onAbrir: (Long) -> Unit) {
    var todas by rememberSaveable(d.fecha.toString()) { mutableStateOf(false) }
    val piezas = ProyectoResumenRules.piezasVisibles(d.piezas, todas)
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "Día ${d.numero}",
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.BrandDark,
                modifier = Modifier.background(NxColors.BrandSoft, RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 2.dp),
            )
            Text(
                d.cuando,
                fontSize = 14.sp,
                fontWeight = if (d.estado == EstadoDia.EN_CURSO) FontWeight.SemiBold else FontWeight.Medium,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(d.estado.etiqueta, d.estado.tono())
        }
        // Una por renglón, con su nombre completo: juntas en un párrafo se cortaban y no se podían abrir.
        Column(Modifier.fillMaxWidth()) {
            piezas.forEach { a ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                        .then(if (a.id != null) Modifier.clickable { onAbrir(a.id) } else Modifier)
                        .heightIn(min = 48.dp).padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        if (a.hecha) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                        contentDescription = if (a.hecha) "Cerrada" else "Pendiente",
                        tint = if (a.hecha) NxColors.Success else NxColors.Muted,
                        modifier = Modifier.size(20.dp),
                    )
                    Text(a.titulo, fontSize = 14.sp, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    // Con el día diciendo lo mismo, repetirlo en cada renglón sobra.
                    a.nota?.takeIf { it != d.estado.etiqueta }?.let { Text(it, fontSize = 13.sp, color = NxColors.Fg2) }
                }
            }
            if (piezas.size < d.piezas.size) {
                TextButton(onClick = { todas = true }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Ver las ${d.piezas.size} del día") }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            // Barra segmentada: un tramo por actividad del día, lleno si ya cerró.
            Row(Modifier.weight(1f).height(6.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                repeat(d.total) { i ->
                    Box(
                        Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(3.dp))
                            .background(if (i < d.hechas) NxColors.Success else NxColors.Sunken),
                    )
                }
            }
            Text("${d.hechas} de ${d.total}", fontSize = 13.sp, color = NxColors.Fg2)
            Row {
                d.personas.take(3).forEachIndexed { i, p ->
                    Box(Modifier.offset(x = (-8 * i).dp)) { PersonAvatar(p.nombre, p.avatarUrl, size = 24.dp) }
                }
            }
        }
    }
}

/** «Para cerrar el proyecto»: requerimientos, actividades cerradas y acta. Tocar uno lleva a su pestaña. */
@Composable
internal fun ParaCerrarTarjeta(p: ProyectoResumenRules.ParaCerrar, onIr: (ProyectoResumenRules.Ir) -> Unit) {
    MoreTarjeta {
        TituloTarjeta("Para cerrar el proyecto", p.texto)
        p.items.forEach { item ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { onIr(item.ir) }.heightIn(min = 48.dp).padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    if (item.hecho) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                    contentDescription = if (item.hecho) "Listo" else "Pendiente",
                    tint = if (item.hecho) NxColors.Success else NxColors.Muted,
                    modifier = Modifier.size(22.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text(item.titulo, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = NxColors.Slate)
                    Text(item.detalle, fontSize = 13.sp, color = NxColors.Fg2)
                }
            }
        }
    }
}

/** «Equipo y su papel»: el responsable arriba y cada quien con lo que hace. Se edita en la pestaña Equipo. */
@Composable
internal fun EquipoYSuPapel(filas: List<ProyectoResumenRules.FilaEquipo>) {
    MoreTarjeta {
        TituloTarjeta("Equipo y su papel")
        if (filas.isEmpty()) {
            Text("Todavía no hay nadie en el equipo.", fontSize = 13.sp, color = NxColors.Fg2)
        }
        filas.forEach { f ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(vertical = 4.dp)) {
                PersonAvatar(f.persona.nombre, f.persona.avatarUrl, size = 40.dp, userId = f.persona.id)
                Column(Modifier.weight(1f)) {
                    Text(f.persona.nombre?.trim().orEmpty().ifEmpty { "Persona" }, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                    Text(f.hace, fontSize = 13.sp, color = NxColors.Fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                NxStatusChip(f.papel, if (f.responsable) NxTone.Info else NxTone.Neutral)
            }
        }
    }
}

/** «Dinero del proyecto»: costo de obra contra lo cotizado. Venta y margen no salen aquí. */
@Composable
internal fun DineroDelProyecto(d: ProyectoResumenRules.LecturaDinero) {
    MoreTarjeta {
        TituloTarjeta("Dinero del proyecto")
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Costo de obra", fontSize = 13.sp, color = NxColors.Fg2, modifier = Modifier.weight(1f))
            Text(d.real, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            d.deCotizado?.let { Text(it, fontSize = 13.sp, color = NxColors.Fg2) }
        }
        d.barra?.let { b ->
            Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(NxColors.Sunken)) {
                Box(
                    Modifier.fillMaxWidth(b.coerceAtLeast(0.02f)).fillMaxHeight().clip(CircleShape)
                        .background(if (d.pasado) NxColors.Warning else NxColors.Brand),
                )
            }
        }
        Text(d.nota, fontSize = 13.sp, color = if (d.pasado) NxColors.Warning else NxColors.Fg2)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(16.dp))
            Text("Venta y margen: en Costos, desde la computadora. Son confidenciales.", fontSize = 13.sp, color = NxColors.Muted)
        }
    }
}
