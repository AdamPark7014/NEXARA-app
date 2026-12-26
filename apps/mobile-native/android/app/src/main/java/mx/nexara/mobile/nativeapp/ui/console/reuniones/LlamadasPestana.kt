package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/** Las llamadas por día, con sus filtros. Al tocar una se abre [HojaLlamada]. */
internal fun LazyListScope.llamadas(
    s: HistorialLlamadasUiState,
    yo: Long,
    hoy: String,
    filtro: ReunionesTablero.FiltroLlamadas,
    onFiltro: (ReunionesTablero.FiltroLlamadas) -> Unit,
    onAbrir: (LlamadaHistorialDto) -> Unit,
    onMas: () -> Unit,
    onReintentar: () -> Unit,
) {
    if (s.encendidas == false) item(key = "apagadas") { NxInfoNote("Las llamadas están apagadas. Dirección las prende en Centro de control, en Empresa.") }
    val filas = s.filas
    if (filas == null) {
        item(key = "ll-carga") {
            if (s.error == null) {
                NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
            } else {
                NxEmptyState(title = s.error, subtitle = "", actionLabel = "Reintentar", onAction = onReintentar, icon = Icons.Outlined.Call)
            }
        }
        return
    }
    s.error?.let { item(key = "ll-error") { NxErrorBlock(it, onRetry = onReintentar) } }
    if (filas.isEmpty()) {
        item(key = "ll-vacio") {
            NxEmptyState(
                title = "Aún no hay llamadas",
                subtitle = "Se llama desde el chat o desde el perfil de una persona. Cada llamada deja aquí su minuta.",
                icon = Icons.Outlined.Call,
            )
        }
        return
    }
    item(key = "ll-filtros") {
        NxEncabezadoDeModulo(
            pastillas = ReunionesTablero.filtrosDeLlamadas(filas, filtro).map { (f, n) -> NxPastilla(etiqueta = f.etiqueta, conteo = n, seleccionada = f == filtro, onClick = { onFiltro(f) }) },
            comoMenu = true,
        )
    }
    ReunionesTablero.porDia(filas.filter(filtro.pasa), hoy) { ReunionesTablero.diaDeLlamada(it.inicio) }.forEach { dia ->
        item(key = "ll-${dia.clave}") {
            NxGrupo(titulo = dia.titulo) {
                dia.filas.forEachIndexed { i, f ->
                    NxFila(
                        principal = ReunionesTablero.tituloDeLlamada(f, yo),
                        secundario = ReunionesTablero.lineaDeLlamada(f),
                        inicio = { SelloReunion(selloDe(f)) },
                        fin = { HoraDeFila(ReunionesTablero.horaDeLlamada(f.inicio)) },
                        onClick = { onAbrir(f) },
                        separador = i < dia.filas.lastIndex,
                        extra = { ChipDeFila(ReunionesTablero.insigniaDeLlamada(f)) },
                    )
                }
            }
        }
    }
    if (s.hayMas) {
        item(key = "ll-mas") { NxSecondaryButton(text = "Ver más antiguas", onClick = onMas, loading = s.cargandoMas, enabled = !s.cargandoMas, modifier = Modifier.fillMaxWidth()) }
    }
}

private fun selloDe(f: LlamadaHistorialDto): String = if (f.origen == "REUNION") "VIDEO" else "LLAMADA"

/** Una llamada de cerca: quiénes, si contestaron, y volver a llamar o ver su minuta. */
@Composable
internal fun HojaLlamada(
    f: LlamadaHistorialDto,
    yo: Long,
    hoy: String,
    /** Las llamadas están encendidas y este teléfono no está en otra. */
    puedeLlamar: Boolean,
    onDismiss: () -> Unit,
    onLlamar: (List<Long>, Boolean) -> Unit,
    onVerReunion: (Long) -> Unit,
) {
    val aQuien = if (puedeLlamar) ReunionesTablero.aQuienRegresar(f, yo) else emptyList()
    val reunion = f.meetingId?.takeIf { f.contestadaAt != null }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Llamada",
        pie = if (aQuien.isEmpty() && reunion == null) null else {
            {
                if (reunion != null) {
                    NxPrimaryButton(text = if (f.minuta == "POR_APROBAR") "Revisar la minuta" else "Ver la reunión", onClick = { onVerReunion(reunion) })
                }
                if (aQuien.isNotEmpty()) {
                    val icono = if (f.video == true) Icons.Outlined.Videocam else Icons.Outlined.Call
                    val llamar = { onLlamar(aQuien, f.video == true) }
                    if (reunion == null) {
                        NxPrimaryButton(text = "Volver a llamar", onClick = llamar, icon = icono)
                    } else {
                        NxSecondaryButton(text = "Volver a llamar", onClick = llamar, icon = icono, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
        },
    ) { LlamadaDeCerca(f, yo, hoy) }
}

/** Lo de adentro de [HojaLlamada], aparte para pintarla en las capturas. */
@Composable
internal fun LlamadaDeCerca(f: LlamadaHistorialDto, yo: Long, hoy: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        SelloReunion(selloDe(f), lado = 44.dp)
        Column(Modifier.weight(1f)) {
            Text(ReunionesTablero.deQueLlamada(f), style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
            Text(ReunionesTablero.tituloDeLlamada(f, yo), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        }
        ChipDeReunion(ReunionesTablero.insigniaDeLlamada(f))
    }
    Text(ReunionesTablero.lineaCompletaDeLlamada(f, hoy), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
    f.motivo?.trim()?.ifEmpty { null }?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) }
    val personas = f.personas.orEmpty()
    if (personas.isNotEmpty()) {
        NxGrupo(titulo = "Quiénes", color = NxColors.Sunken) {
            personas.forEachIndexed { i, p ->
                NxFila(
                    principal = p.nombre?.trim().orEmpty().ifEmpty { "Alguien" },
                    inicio = { NxAvatar(nombre = p.nombre, fotoUrl = p.foto, lado = 32.dp) },
                    fin = { ChipDeReunion(ReunionesTablero.estadoEnLlamada(p.estado)) },
                    separador = i < personas.lastIndex,
                )
            }
        }
    }
    if (f.contestadaAt == null && !ReunionesTablero.viva(f)) {
        Text("Nadie contestó, así que no tiene minuta.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
    }
}
