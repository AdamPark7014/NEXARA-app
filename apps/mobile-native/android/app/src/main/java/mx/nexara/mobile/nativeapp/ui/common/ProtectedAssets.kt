package mx.nexara.mobile.nativeapp.ui.common

import android.content.Context
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BrokenImage
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.ImageLoader
import coil.compose.SubcomposeAsyncImage
import coil.disk.DiskCache
import coil.memory.MemoryCache
import coil.request.ImageRequest
import coil.request.SuccessResult
import androidx.core.graphics.drawable.toBitmap
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.apiAssetOrigin
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient

/**
 * Lo que vive bajo /uploads exige `Authorization`: una foto de evidencia pedida sin token
 * contesta 401 y en pantalla sale el ícono roto. Este cargador de Coil agrega
 * la sesión (y la empresa) solo a peticiones hacia el API, nunca a otros hosts.
 */
object ProtectedAssets {
    fun resolve(raw: String?): String = resolveProtectedUploadUrl(raw)

    @Volatile
    private var loader: ImageLoader? = null

    fun imageLoader(context: Context): ImageLoader =
        loader ?: synchronized(this) {
            loader ?: build(context.applicationContext).also { loader = it }
        }

    /**
     * La foto como mapa de bits (para lo que no es Compose: los pines de Google Maps). Con la sesión, chica ([ladoPx]) y sin
     * hardware, porque se vuelve a dibujar en un lienzo. null = no hay o no se pudo: quien la pide pinta las iniciales.
     */
    suspend fun bitmap(context: Context, url: String?, ladoPx: Int): Bitmap? {
        val resuelta = resolve(url)
        if (resuelta.isBlank()) return null
        if (resuelta.startsWith("data:", ignoreCase = true)) {
            return withContext(Dispatchers.Default) { decodeDataUrlBitmap(resuelta, ladoPx) }
        }
        val pedido = ImageRequest.Builder(context).data(resuelta).size(ladoPx).allowHardware(false).build()
        return ((imageLoader(context).execute(pedido) as? SuccessResult)?.drawable)?.toBitmap()
    }

    /**
     * ¿Esta dirección es de nuestro servidor? Mismo protocolo, nombre y puerto; si el origen no se puede leer, no lo es.
     * Un enlace de fuera o el mismo servidor sin cifrar nunca reciben la sesión.
     */
    internal fun esDelServidor(url: HttpUrl, origen: String): Boolean {
        val nuestro = origen.toHttpUrlOrNull() ?: return false
        return url.scheme == nuestro.scheme && url.host == nuestro.host && url.port == nuestro.port
    }

    private fun build(context: Context): ImageLoader {
        val auth = AuthRepository(context)
        val origen = apiAssetOrigin()
        val client = OkHttpClient.Builder()
            .connectTimeout(18, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val request = chain.request()
                if (!esDelServidor(request.url, origen)) return@addInterceptor chain.proceed(request)
                // Al API siempre con la identidad del teléfono; la sesión, si la hay.
                val builder = ApiClient.aplicarIdentidad(request.newBuilder())
                val token = auth.token()
                if (!token.isNullOrBlank()) {
                    builder.header("Authorization", "Bearer $token")
                    auth.companyId()?.takeIf { it > 0L }?.let { builder.header("X-Company-Id", it.toString()) }
                }
                chain.proceed(builder.build())
            }
            .build()
        return ImageLoader.Builder(context)
            .okHttpClient(client)
            .memoryCache { MemoryCache.Builder(context).maxSizePercent(0.25).build() }
            .diskCache {
                DiskCache.Builder()
                    .directory(context.cacheDir.resolve("image_cache"))
                    .maxSizeBytes(256L * 1024 * 1024)
                    .build()
            }
            .crossfade(true)
            .build()
    }
}

/** Imagen protegida (foto de evidencia, avatar) o `data:` recién capturada. */
@Composable
fun ProtectedImage(
    url: String?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
) {
    val context = LocalContext.current
    val resolved = remember(url) { ProtectedAssets.resolve(url) }
    if (resolved.startsWith("data:", ignoreCase = true)) {
        DataUrlImage(resolved, contentDescription, modifier, contentScale, maxEdgePx = 720)
        return
    }
    val request = remember(resolved) {
        ImageRequest.Builder(context)
            .data(resolved.ifBlank { null })
            .crossfade(true)
            .build()
    }
    SubcomposeAsyncImage(
        model = request,
        contentDescription = contentDescription,
        imageLoader = ProtectedAssets.imageLoader(context),
        modifier = modifier,
        contentScale = contentScale,
        loading = {
            Box(
                modifier = Modifier.fillMaxSize().background(NxColors.Border),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
            }
        },
        error = {
            // 404 (el archivo ya no está en el servidor) u otro fallo: se dice, no se deja un hueco.
            Column(
                modifier = Modifier.fillMaxSize().background(NxColors.Sunken).padding(4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Default.BrokenImage, contentDescription = null, tint = NxColors.Muted)
                Text(
                    "Archivo no disponible",
                    fontSize = 12.sp,
                    color = NxColors.Muted,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                )
            }
        },
    )
}

/**
 * La foto de una persona para ponerla ENCIMA de sus iniciales: sin círculo de carga ni ícono de archivo roto. Mientras carga, o si falla, no pinta
 * nada y se ven las iniciales de abajo.
 */
@Composable
fun AvatarFoto(url: String?, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val resolved = remember(url) { ProtectedAssets.resolve(url) }
    if (resolved.isBlank()) return
    if (resolved.startsWith("data:", ignoreCase = true)) {
        val bitmap by produceState<Bitmap?>(initialValue = null, resolved) {
            value = withContext(Dispatchers.Default) { decodeDataUrlBitmap(resolved, 480) }
        }
        bitmap?.let { Image(bitmap = it.asImageBitmap(), contentDescription = null, modifier = modifier, contentScale = ContentScale.Crop) }
        return
    }
    val request = remember(resolved) { ImageRequest.Builder(context).data(resolved).crossfade(true).build() }
    SubcomposeAsyncImage(
        model = request,
        contentDescription = null,
        imageLoader = ProtectedAssets.imageLoader(context),
        modifier = modifier,
        contentScale = ContentScale.Crop,
        loading = {},
        error = {},
    )
}

/** Muestra un `data:image/...;base64` sin pasarlo por la red. */
@Composable
fun DataUrlImage(
    dataUrl: String,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    maxEdgePx: Int = 1280,
) {
    val bitmap by produceState<Bitmap?>(initialValue = null, dataUrl, maxEdgePx) {
        value = withContext(Dispatchers.Default) { decodeDataUrlBitmap(dataUrl, maxEdgePx) }
    }
    val bmp = bitmap
    if (bmp == null) {
        Box(modifier.background(NxColors.Border))
        return
    }
    Image(
        bitmap = bmp.asImageBitmap(),
        contentDescription = contentDescription,
        modifier = modifier,
        contentScale = contentScale,
    )
}

fun decodeDataUrlBitmap(dataUrl: String, maxEdgePx: Int): Bitmap? {
    val comma = dataUrl.indexOf(',')
    if (comma < 0) return null
    return runCatching {
        val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val edge = maxOf(bounds.outWidth, bounds.outHeight)
        var sample = 1
        while (edge > 0 && edge / (sample * 2) >= maxEdgePx) sample *= 2
        BitmapFactory.decodeByteArray(
            bytes,
            0,
            bytes.size,
            BitmapFactory.Options().apply { inSampleSize = sample },
        )
    }.getOrNull()
}

fun openMapsAt(context: Context, lat: Double, lng: Double) {
    openExternalUrl(context, "https://www.google.com/maps?q=$lat,$lng")
}

/**
 * Botón que descarga un PDF protegido con la sesión y lo abre en el visor de la
 * app (no depende de que el teléfono tenga lector de PDF).
 */
@Composable
fun ProtectedPdfButton(
    url: String,
    modifier: Modifier = Modifier,
    label: String = "Abrir PDF",
    title: String = "Hoja de servicio",
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var file by remember { mutableStateOf<File?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(modifier) {
        OutlinedButton(
            onClick = {
                if (loading) return@OutlinedButton
                scope.launch {
                    loading = true
                    error = null
                    try {
                        file = withContext(Dispatchers.IO) {
                            val bajado = downloadAuthedToCache(
                                context,
                                ProtectedAssets.resolve(url),
                                "evidencia-${abs(url.hashCode())}.pdf",
                            )
                            // Con el título por nombre («Hoja de servicio.pdf»): es el que ve
                            // quien lo recibe por WhatsApp o lo guarda en Descargas.
                            runCatching { guardarEnCache(context, title, bajado.readBytes(), "pdf") }
                                .onSuccess { bajado.delete() }
                                .getOrDefault(bajado)
                        }
                    } catch (e: Exception) {
                        error = if (e.message.orEmpty().contains("HTTP 404")) {
                            "El PDF ya no está en el servidor: hay que pedir que lo vuelva a subir."
                        } else {
                            e.toUserMessage("No se pudo abrir el PDF")
                        }
                    } finally {
                        loading = false
                    }
                }
            },
            enabled = !loading,
        ) {
            if (!loading) {
                Icon(Icons.Outlined.Description, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(6.dp))
            }
            Text(if (loading) "Descargando…" else label)
        }
        error?.let {
            Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
    }

    file?.let { pdf ->
        ProtectedPdfDialog(file = pdf, title = title, onClose = { file = null })
    }
}

/**
 * El PDF protegido dentro de la app, con **Guardar**, **Compartir** y **Abrir con…**
 * (antes solo había «Abrir con…», que sin lector de PDF instalado no hacía nada).
 */
@Composable
fun ProtectedPdfDialog(file: File, title: String, onClose: () -> Unit) {
    DocumentoDialog(archivo = file, titulo = title, mime = "application/pdf", onClose = onClose)
}
