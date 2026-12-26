package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import mx.nexara.mobile.nativeapp.data.api.ListaDeApoyoRules
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo

/** Una lista que alimenta un campo: lo que llegó, si no se pudo leer, y cómo volver a pedirla. Gemelo de `NxListaDeApoyo.swift`. */
@Stable
class ListaDeApoyo<T>(val nombre: String) {
    var lista by mutableStateOf<List<T>>(emptyList())
        internal set
    /** Falló y no hay nada que enseñar: es cuando el formulario avisa. */
    var noCargo by mutableStateOf(false)
        internal set
    /** Ya llegó al menos una vez: vacía quiere decir que no hay. */
    var leida by mutableStateOf(false)
        internal set
    internal var intento by mutableIntStateOf(0)

    fun recargar() {
        intento++
    }
}

/** [nombre] en plural y con artículo: «las personas». */
@Composable
fun <T> rememberListaDeApoyo(nombre: String, pedir: suspend () -> List<T>): ListaDeApoyo<T> {
    val actual by rememberUpdatedState(pedir)
    val estado = remember { ListaDeApoyo<T>(nombre) }
    LaunchedEffect(estado, estado.intento) {
        val llegada = leerDeApoyo { actual() }
        if (llegada != null) {
            estado.lista = llegada
            estado.leida = true
        }
        estado.noCargo = llegada == null && estado.lista.isEmpty()
    }
    return estado
}

/** El aviso del formulario cuando alguna de sus listas no llegó: dice cuáles y las vuelve a pedir. Sin fallas no pinta nada. */
@Composable
fun NxAvisoDeApoyo(vararg de: ListaDeApoyo<*>) {
    val caidas = de.filter { it.noCargo }
    NxAvisoDeApoyo(caidas.map { it.nombre }) { caidas.forEach { it.recargar() } }
}

@Composable
fun NxAvisoDeApoyo(noCargaron: List<String>, onReintentar: () -> Unit) {
    if (noCargaron.isEmpty()) return
    NxAlertBanner(
        NxAlert(
            id = "listas-de-apoyo",
            title = ListaDeApoyoRules.titulo(noCargaron),
            tone = NxTone.Danger,
            actionLabel = "Reintentar",
            onAction = onReintentar,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}
