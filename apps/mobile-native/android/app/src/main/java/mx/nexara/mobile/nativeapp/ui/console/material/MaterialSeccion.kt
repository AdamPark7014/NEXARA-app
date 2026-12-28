package mx.nexara.mobile.nativeapp.ui.console.material

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.ui.console.asignar.FotoDePieza
import mx.nexara.mobile.nativeapp.ui.console.asignar.TipoDePieza
import mx.nexara.mobile.nativeapp.ui.console.herramientas.FilaDeHerramienta
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import mx.nexara.mobile.nativeapp.ui.console.herramientas.ListaDeHerramientas
import mx.nexara.mobile.nativeapp.ui.console.herramientas.MiniaturasProtegidas
import mx.nexara.mobile.nativeapp.ui.console.herramientas.nx
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * Material del almacén: el personal ve lo suyo; quien opera el almacén, además, lo que espera respuesta, entrega o regreso. Cada
 * solicitud enseña solo el paso que sigue. Web: `Material.tsx`; espejo iOS: `MaterialVista.swift`.
 */
internal fun LazyListScope.seccionMaterial(
    estado: MaterialUiState,
    miId: Long?,
    pide: Boolean,
    onVista: (MaterialRules.Vista) -> Unit,
    onReintentar: () -> Unit,
    onPedir: () -> Unit,
    onAsignar: () -> Unit,
    onAccion: (MaterialRules.Accion, SolicitudMaterialDto) -> Unit,
) {
    val vista = estado.vista
    val vistas = MaterialRules.vistas(estado.opera, pide)
    if (vista != null && vistas.size > 1) {
        item(key = "material-encabezado") {
            NxEncabezadoDeModulo(
                pastillas = vistas.map { v -> NxPastilla(etiqueta = v.etiqueta, seleccionada = v == vista, onClick = { onVista(v) }) },
                comoMenu = true,
            )
        }
    }
    val filas = estado.filas
    val error = estado.error
    if (error != null) {
        item(key = "material-error") {
            if (filas == null) NxErrorBlock(error, onRetry = onReintentar) else MoreAvisoDesactualizado(error, onCerrar = onReintentar)
        }
    }
    when {
        filas == null -> if (error == null) item(key = "material-esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 120.dp) }

        filas.isEmpty() -> item(key = "material-vacio") {
            val (titulo, texto) = MaterialRules.vacio(vista ?: MaterialRules.Vista.MIO)
            val mio = vista == MaterialRules.Vista.MIO
            NxEmptyState(
                title = titulo,
                subtitle = texto,
                actionLabel = if (!mio) "Asignar material" else "Pedir material".takeIf { pide },
                onAction = if (!mio) onAsignar else onPedir.takeIf { pide },
                icon = IconosModulo.Almacen,
            )
        }

        else -> item(key = "material-lista") {
            ListaDeHerramientas(filas) { x ->
                FilaDeMaterial(x, vista == MaterialRules.Vista.MIO, miId, estado.opera, ocupada = estado.ocupada == x.id) { onAccion(it, x) }
            }
        }
    }
}

@Composable
private fun FilaDeMaterial(
    x: SolicitudMaterialDto,
    enLoMio: Boolean,
    miId: Long?,
    opera: Boolean,
    ocupada: Boolean,
    onAccion: (MaterialRules.Accion) -> Unit,
) {
    val trabajo = MaterialRules.trabajo(x)
    val cuando = HerramientasRules.fechaCorta(x.paraCuando).ifEmpty { null }?.let { "para el $it" }
    FilaDeHerramienta {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            if (!enLoMio) NxAvatar(MaterialRules.persona(x), modifier = Modifier.abrePersona(x.usuario?.id, MaterialRules.persona(x)), fotoUrl = x.usuario?.avatarUrl, lado = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    if (enLoMio) trabajo else MaterialRules.persona(x),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                listOfNotNull(trabajo.takeIf { !enLoMio }, cuando).joinToString(" · ").ifEmpty { null }?.let { Dato(it) }
            }
            MaterialRules.Estatus.de(x)?.let { NxStatusChip(it.texto, it.tono.nx()) }
        }
        LocalAbrirFicha.current.actividad.con(x.actividad?.id)?.let { NxRenglonFicha("Actividad", trabajo, onClick = it) }
        x.items.orEmpty().forEach { r ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                FotoDePieza(r.imagenUrl, TipoDePieza.MATERIAL)
                Column(Modifier.weight(1f)) {
                    Text(MaterialRules.nombre(r), fontSize = 15.sp, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Dato(MaterialRules.comoVa(r))
                }
            }
        }
        listOfNotNull(
            MaterialRules.quienAsigno(x, miId),
            x.nota?.trim()?.ifEmpty { null },
            x.motivoRechazo?.trim()?.ifEmpty { null }?.let { "Motivo: $it" },
            x.comprobacionNota?.trim()?.ifEmpty { null },
        ).forEach { Dato(it) }
        Fotos("Cómo salió", x.entregaFotos)
        Fotos("Dónde quedó", x.comprobacionFotos)
        MaterialRules.queSigue(x, miId, opera)?.let { Dato(it) }
        val acciones = MaterialRules.acciones(x, miId, opera)
        if (acciones.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // El paso que sigue queda a la derecha, donde alcanza el pulgar; negar va en texto.
                acciones.sortedBy { !it.niega }.forEach { a ->
                    if (a.niega) {
                        TextButton(onClick = { onAccion(a) }, enabled = !ocupada) {
                            Text(a.verbo, color = NxColors.DangerText, fontWeight = FontWeight.SemiBold)
                        }
                    } else {
                        NxBotonDeFila(titulo = a.verbo, onClick = { onAccion(a) }, habilitado = !ocupada)
                    }
                }
            }
        }
    }
}

@Composable
private fun Dato(texto: String) =
    Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)

@Composable
private fun Fotos(titulo: String, urls: List<String>?) {
    if (urls.isNullOrEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(titulo, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        MiniaturasProtegidas(urls = urls, descripcion = titulo)
    }
}
