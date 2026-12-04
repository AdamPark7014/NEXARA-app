package mx.nexara.mobile.nativeapp.ui.console.modulos

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Los favoritos de «Módulos» viven en el teléfono (no en la cuenta). `null` = la persona nunca los tocó:
 * rigen los de omisión de [ModulosRules.favoritosPorOmision]; una lista vacía es «no quiero ninguno».
 */
class ModulosFavoritosStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val _favoritos = MutableStateFlow(cargar())
    val favoritos: StateFlow<List<String>?> = _favoritos.asStateFlow()

    fun guardar(claves: List<String>) {
        prefs.edit().putString(KEY, claves.joinToString(",")).apply()
        _favoritos.value = claves
    }

    private fun cargar(): List<String>? =
        prefs.getString(KEY, null)?.split(",")?.map { it.trim() }?.filter { it.isNotEmpty() }

    private companion object {
        const val PREFS = "nexara_modulos"
        const val KEY = "favoritos"
    }
}
