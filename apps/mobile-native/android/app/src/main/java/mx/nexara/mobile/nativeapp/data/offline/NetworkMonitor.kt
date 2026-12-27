package mx.nexara.mobile.nativeapp.data.offline

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Con mala señal el teléfono dice que hay red, la lectura falla y se enseña lo último guardado: aquí se anota, para decirlo.
 * Se quita cuando el servidor contesta algo que se pidió después; una respuesta que ya venía en camino no cuenta.
 */
class LecturaGuardada {
    private val _viendo = MutableStateFlow(false)
    val viendo: StateFlow<Boolean> = _viendo.asStateFlow()
    private var marca = Long.MIN_VALUE

    @Synchronized
    fun guardada(ahora: Long) {
        marca = ahora
        _viendo.value = true
    }

    @Synchronized
    fun contesto(pedidaEn: Long) {
        if (pedidaEn >= marca) _viendo.value = false
    }

    companion object {
        val app = LecturaGuardada()
    }
}

object NetworkMonitor {
    private val _isOnline = MutableStateFlow(true)
    val isOnline: StateFlow<Boolean> = _isOnline.asStateFlow()

    private var installed = false

    fun install(context: Context) {
        if (installed) return
        installed = true
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        _isOnline.value = cm.activeNetwork?.let { net ->
            cm.getNetworkCapabilities(net)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        } ?: false

        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        cm.registerNetworkCallback(
            request,
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    _isOnline.value = true
                }

                override fun onLost(network: Network) {
                    _isOnline.value = cm.activeNetwork?.let { n ->
                        cm.getNetworkCapabilities(n)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
                    } ?: false
                }
            },
        )
    }
}
