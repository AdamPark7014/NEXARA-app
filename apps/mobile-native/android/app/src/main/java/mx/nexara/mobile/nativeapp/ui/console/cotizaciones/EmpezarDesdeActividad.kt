package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/**
 * «Para hacer una cotización se debe de iniciar la actividad de la cotización» (Adam, 18-12-2026). Igual que la web: se
 * cotiza desde una de mis actividades de cotización (la que no está iniciada se inicia en el mismo toque) o se crea la
 * propia, se inicia y se abre el formulario. La API no deja cotizar desde una actividad sin iniciar.
 */
@Composable
internal fun EmpezarDesdeActividad(
    s: NuevaCotizacionUiState,
    onCotizar: (Long) -> Unit,
    onIniciar: (Long) -> Unit,
    onCrear: (String) -> Unit,
    onReintentar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var que by rememberSaveable { mutableStateOf("") }
    NxScreenScaffold(modifier = modifier) {
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            item(key = "explica") {
                Text(
                    "Toda cotización sale de su actividad: iníciala y cotiza. Al enviar la cotización al cliente, la actividad queda hecha.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                )
            }
            s.errorActividades?.let { item(key = "error") { NxErrorBlock(it, onRetry = onReintentar) } }
            val lista = s.actividades
            when {
                lista == null -> item(key = "cargando") { NxSkeletonList() }
                lista.isNotEmpty() -> item(key = "lista") {
                    NxGrupo(titulo = "Tus actividades de cotización") {
                        lista.forEachIndexed { i, a ->
                            NxFila(
                                principal = a.titulo.orEmpty(),
                                secundario = listOfNotNull(a.anNumber, if (a.iniciada) "Iniciada" else a.estatus).joinToString(" · "),
                                separador = i < lista.lastIndex,
                                flecha = false,
                                fin = {
                                    if (a.iniciada) {
                                        NxSecondaryButton(text = "Cotizar", onClick = { onCotizar(a.id) }, modifier = Modifier.testTag("cotizar-${a.id}"))
                                    } else {
                                        NxSecondaryButton(
                                            text = "Iniciar",
                                            onClick = { onIniciar(a.id) },
                                            loading = s.iniciando == a.id,
                                            enabled = s.iniciando == null,
                                            modifier = Modifier.testTag("iniciar-${a.id}"),
                                        )
                                    }
                                },
                            )
                        }
                    }
                }
                else -> item(key = "vacio") {
                    Text("No tienes actividades de cotización abiertas.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                }
            }
            item(key = "nueva") {
                NxGrupo(titulo = "¿Otra cotización?", pie = "Qué vas a cotizar y para quién. Ej.: cámaras para la bodega de IPADE.") {
                    NxFormTextField(
                        value = que,
                        onValueChange = { que = it.take(180) },
                        label = "Qué vas a cotizar",
                        imeAction = ImeAction.Done,
                        modifier = Modifier.fillMaxWidth().testTag("cotizar-que"),
                    )
                }
            }
            item(key = "crear") {
                NxPrimaryButton(
                    text = "Crear, iniciar y cotizar",
                    onClick = { onCrear(que) },
                    enabled = s.iniciando == null && NuevaCotizacionRules.puedeCrearActividad(que),
                    loading = s.iniciando == -1L,
                )
            }
        }
    }
}
