package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/** Lo que se hace desde los datos de la reunión. */
internal class AccionesDatos(
    val pasarLista: () -> Unit,
    val invitados: () -> Unit,
    val entrar: () -> Unit,
    val alternarVideollamada: () -> Unit,
    val copiar: (String) -> Unit,
    val compartir: (String) -> Unit,
    val invitarCliente: () -> Unit,
    val revisarResumen: () -> Unit,
    /** Se corrigió su cierre: se vuelve a leer. */
    val corregida: () -> Unit,
)

/**
 * Lo demás de la reunión (`DatosReunion.tsx`): de qué es, por dónde se entra, quiénes, la agenda y el resumen que ve el cliente. De
 * una por venir es lo que importa y se ve abierto; de una que ya pasó, se abre si hace falta.
 */
@Composable
internal fun DatosReunion(r: ReunionDetalleDto, s: ReunionDetalleUiState, porVenir: Boolean, acciones: AccionesDatos, abiertosAlInicio: Boolean = false) {
    var abiertos by rememberSaveable { mutableStateOf(abiertosAlInicio) }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (!porVenir) {
            NxGrupo {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 52.dp)
                        .clickable(role = Role.Button) { abiertos = !abiertos }
                        .semantics { stateDescription = if (abiertos) "Abierto" else "Cerrado" }
                        .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Datos de la reunión", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.rotate(if (abiertos) 180f else 0f))
                }
            }
        }
        if (porVenir || abiertos) Datos(r, s, acciones)
    }
}

@Composable
private fun Datos(r: ReunionDetalleDto, s: ReunionDetalleUiState, acciones: AccionesDatos) {
    val conduce = s.puedeConducir
    NotaDeReunion(
        listOfNotNull(ReunionesRules.TIPO[r.tipo], ReunionesRules.deQueEsDetalle(r.deQueEs), r.facilitador?.nombre?.let { "la conduce $it" }).joinToString(" · "),
    )
    r.deQueEs?.takeIf { it.destino == "PROYECTO" }?.let { d ->
        LocalAbrirFicha.current.proyecto.con(d.id)?.let {
            NxGrupo { NxRenglonFicha("Proyecto", d.nombre?.ifBlank { null } ?: "Ver el proyecto", Modifier.padding(horizontal = NxMedidas.MargenLateral), onClick = it) }
        }
    }
    if (r.estado == "PROGRAMADA" && r.medio != "LLAMADA") Videollamada(r, s, acciones)
    Quienes(r, conduce, acciones)
    DeFuera(r, conduce, acciones)
    r.agenda?.trim()?.takeIf { it.isNotEmpty() && r.medio != "LLAMADA" }?.let { agenda ->
        NxGrupo(titulo = "Agenda") { Text(agenda, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.padding(NxMedidas.MargenLateral)) }
    }
    s.resumenCliente?.takeIf { r.estado == "REALIZADA" }?.let { ResumenClienteBloque(it, s.resumenCarril, acciones.revisarResumen) }
    // Se cerró por error: la reabre quien la conduce o Dirección; los demás lo piden.
    r.id?.takeIf { r.estado == "REALIZADA" }?.let { id ->
        CorregirBoton(modulo = ModuloCorreccion.REUNION, registro = id.toString(), version = r.estado, onHecho = acciones.corregida)
    }
}

/** Los primeros que se ven; los demás, a un toque. */
private const val MAX_PERSONAS = 6

@Composable
private fun Quienes(r: ReunionDetalleDto, conduce: Boolean, acciones: AccionesDatos) {
    val gente = r.asistentes.orEmpty().filter { it.user != null }
    val realizada = r.estado == "REALIZADA"
    // Sin lista pasada no se sabe quién faltó: no se dice.
    val hayLista = realizada && gente.any { it.asistio == true }
    var todos by rememberSaveable { mutableStateOf(false) }
    val visibles = if (todos || gente.size <= MAX_PERSONAS) gente else gente.take(MAX_PERSONAS - 1)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        NxGrupo(titulo = if (r.estado == "PROGRAMADA") "Convocados" else "Estuvieron") {
            if (gente.isEmpty()) {
                Text(
                    if (conduce && r.estado != "CANCELADA") "Nadie todavía. Agrégalos en «Editar la reunión» para que la vean y les llegue la minuta." else "Nadie todavía.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(NxMedidas.MargenLateral),
                )
            }
            visibles.forEachIndexed { i, a ->
                NxFila(
                    principal = a.user?.nombre.orEmpty(),
                    secundario = "No estuvo".takeIf { hayLista && a.asistio != true },
                    inicio = { NxAvatar(nombre = a.user?.nombre, fotoUrl = a.user?.avatarUrl, lado = 32.dp) },
                    separador = i < visibles.lastIndex,
                )
            }
        }
        if (visibles.size < gente.size) NxTextButton(text = "Ver a las ${gente.size} personas", onClick = { todos = true })
        if (conduce && realizada) NxTextButton(text = "Pasar lista", onClick = acciones.pasarLista)
    }
}

@Composable
private fun DeFuera(r: ReunionDetalleDto, conduce: Boolean, acciones: AccionesDatos) {
    val lista = r.invitadosExternos.orEmpty().filter { !it.nombre.isNullOrBlank() }
    val cambia = conduce && r.estado != "CANCELADA"
    if (lista.isEmpty() && !cambia) return
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (lista.isNotEmpty()) {
            NxGrupo(titulo = "De fuera") {
                lista.forEachIndexed { i, inv ->
                    NxFila(
                        principal = inv.nombre.orEmpty(),
                        secundario = listOfNotNull(inv.empresa, inv.puesto).filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { null },
                        inicio = { NxAvatar(nombre = inv.nombre, fotoUrl = null, lado = 32.dp) },
                        separador = i < lista.lastIndex,
                    )
                }
            }
        }
        if (cambia) NxTextButton(text = if (lista.isEmpty()) "Agregar invitados de fuera" else "Cambiar invitados de fuera", onClick = acciones.invitados, icon = Icons.Outlined.PersonAdd)
    }
}

/** Entrar, el enlace para los de fuera y el cliente. Decide el servidor quién la enciende y quién entra. */
@Composable
private fun Videollamada(r: ReunionDetalleDto, s: ReunionDetalleUiState, acciones: AccionesDatos) {
    val activa = r.videollamada == true
    val cambia = s.videollamadasActivas && (r.acceso?.videollamada ?: s.puedeConducir)
    val libre = s.ocupado == null
    val enlace = r.salaCodigo?.takeIf { activa && it.isNotBlank() }?.let { "https://nexara.com.mx/sala/$it" }
    if (!activa && !cambia && s.clientesInvitables.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (activa && r.acceso?.entrar != false) {
            NxPrimaryButton(text = "Entrar a la videollamada", onClick = acciones.entrar, icon = Icons.Outlined.Videocam, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
        }
        if (cambia || enlace != null) {
            NxGrupo(titulo = "Videollamada", pie = "El enlace vale solo el día de la reunión. Los de fuera esperan a que alguien de dentro los deje pasar.".takeIf { enlace != null }) {
                if (cambia) PerfilFilaInterruptor(titulo = "A la hora, que les suene a todos en la app", checked = activa, enabled = libre, onChange = { acciones.alternarVideollamada() })
                if (enlace != null) {
                    Column(Modifier.padding(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("Enlace para invitados de fuera", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                            Text(enlace, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxSecondaryButton(text = "Copiar", onClick = { acciones.copiar(enlace) }, icon = Icons.Outlined.ContentCopy, modifier = Modifier.weight(1f))
                            NxSecondaryButton(text = "Compartir", onClick = { acciones.compartir(enlace) }, icon = Icons.Outlined.Share, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
        if (s.clientesInvitables.isNotEmpty()) {
            NxSecondaryButton(text = "Invitar cliente", onClick = acciones.invitarCliente, enabled = libre, icon = Icons.Outlined.PersonAdd, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp))
        }
        s.invitacion?.let { NotaDeReunion(LlamadaTextos.avisoDeInvitacion(it)) }
    }
}
