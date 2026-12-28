package mx.nexara.mobile.nativeapp.ui.chat

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import java.io.File
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ChatStickerDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Lo que va dentro de la hoja «Stickers»: crear uno y los propios. Tocar uno lo manda. */
@Composable
internal fun ChatStickersContenido(
    stickers: List<ChatStickerDto>?,
    error: String?,
    onCrear: () -> Unit,
    onEnviar: (ChatStickerDto) -> Unit,
    onQuitar: (ChatStickerDto) -> Unit,
    onReintentar: () -> Unit,
) {
    val c = NxTheme.colors
    var editando by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when {
            stickers == null && error != null -> NxErrorBlock(error, onReintentar)
            stickers == null -> NxLoadingBlock("Buscando tus stickers…")
            else -> {
                if (error != null) Text(error, style = MaterialTheme.typography.bodySmall, color = c.fg2)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (stickers.isEmpty()) "Hazlos con tus fotos y mándalos de un toque." else "Mis stickers",
                        style = MaterialTheme.typography.bodyMedium,
                        color = c.muted,
                        modifier = Modifier.weight(1f),
                    )
                    if (stickers.isNotEmpty()) TextButton(onClick = { editando = !editando }) { Text(if (editando) "Listo" else "Editar") }
                }
                LazyVerticalGrid(
                    columns = GridCells.Adaptive(76.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 340.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item(key = "crear") {
                        Column(
                            Modifier.aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(c.brandSoft).clickable(role = Role.Button, onClick = onCrear),
                            verticalArrangement = Arrangement.Center,
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Icon(Icons.Filled.Add, contentDescription = null, tint = c.brandText)
                            Text("Crear", style = MaterialTheme.typography.labelMedium, color = c.brandText)
                        }
                    }
                    items(stickers, key = { it.id }) { s ->
                        val n = stickers.indexOf(s) + 1
                        Box(
                            Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable(role = Role.Button, onClickLabel = if (editando) "Quitar" else "Mandar") { if (editando) onQuitar(s) else onEnviar(s) }
                                .semantics { contentDescription = if (editando) "Quitar mi sticker $n" else "Mandar mi sticker $n" },
                        ) {
                            NxAsyncImage(toAbsoluteAssetUrl(s.url), null, Modifier.fillMaxSize().padding(4.dp), ContentScale.Fit)
                            if (editando) {
                                Box(Modifier.align(Alignment.TopEnd).size(24.dp).background(Color(0xB3000000), CircleShape), contentAlignment = Alignment.Center) {
                                    Icon(Icons.Filled.Close, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** La hoja completa: pedir la foto, recortarla y crear. */
@Composable
internal fun ChatStickersHoja(
    stickers: List<ChatStickerDto>?,
    error: String?,
    creando: Boolean,
    context: Context,
    onCrear: (File, String, () -> Unit) -> Unit,
    onEnviar: (ChatStickerDto) -> Unit,
    onQuitar: (ChatStickerDto) -> Unit,
    onReintentar: () -> Unit,
    onCerrar: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var foto by remember { mutableStateOf<Bitmap?>(null) }
    var fallaFoto by remember { mutableStateOf<String?>(null) }
    var recorte by remember { mutableStateOf(RecorteSticker()) }
    val elegir = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        fallaFoto = null
        scope.launch {
            val leida = withContext(Dispatchers.IO) { leerFoto(context, uri) }
            if (leida == null) fallaFoto = "No se pudo leer esa foto. Prueba con otra."
            recorte = RecorteSticker()
            foto = leida
        }
    }
    val elegida = foto
    NxSheet(
        onDismiss = { if (elegida != null && !creando) foto = null else if (!creando) onCerrar() },
        titulo = if (elegida == null) "Stickers" else "Crear sticker",
        etiquetaAccion = if (elegida == null) null else "Crear sticker",
        onAccion = if (elegida == null) null else ({
            scope.launch {
                val archivo = withContext(Dispatchers.IO) { runCatching { guardarRecorte(context, elegida, recorte) }.getOrNull() }
                if (archivo == null) fallaFoto = "No se pudo recortar la foto. Prueba con otra."
                else onCrear(archivo, if (recorte.circulo) "circulo" else "cuadro") { foto = null }
            }
        }),
        accionCargando = creando,
    ) {
        if (elegida == null) {
            ChatStickersContenido(stickers, fallaFoto ?: error, { elegir.launch("image/*") }, onEnviar, onQuitar, onReintentar)
        } else {
            ChatRecortarSticker(elegida, recorte, { recorte = it }, fallaFoto ?: error)
        }
    }
}

internal data class RecorteSticker(val zoom: Float = 1f, val x: Float = 0f, val y: Float = 0f, val cuadro: Float = 0f, val circulo: Boolean = false)

/** La foto llena el cuadro; se mueve con un dedo y se acerca con dos (o con la barra). */
@Composable
internal fun ChatRecortarSticker(foto: Bitmap, r: RecorteSticker, onCambio: (RecorteSticker) -> Unit, error: String?) {
    val c = NxTheme.colors
    val actual by rememberUpdatedState(r)
    val cambiar by rememberUpdatedState(onCambio)
    val corto = minOf(foto.width, foto.height).toFloat()
    fun dentro(v: RecorteSticker) = v.copy(
        x = ChatMedios.limitar(v.x, foto.width / corto * v.cuadro, v.zoom, v.cuadro),
        y = ChatMedios.limitar(v.y, foto.height / corto * v.cuadro, v.zoom, v.cuadro),
    )
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BoxWithConstraints(Modifier.widthIn(max = 280.dp).fillMaxWidth().aspectRatio(1f)) {
            val cuadro = constraints.maxWidth.toFloat()
            LaunchedEffect(cuadro) { if (actual.cuadro != cuadro) cambiar(dentro(actual.copy(cuadro = cuadro))) }
            Box(
                Modifier
                    .fillMaxSize()
                    .clip(if (r.circulo) CircleShape else RoundedCornerShape(14))
                    .background(c.sunken)
                    .pointerInput(foto) {
                        detectTransformGestures { _, mover, acercar, _ ->
                            val v = actual
                            cambiar(dentro(v.copy(zoom = (v.zoom * acercar).coerceIn(1f, 5f), x = v.x + mover.x, y = v.y + mover.y)))
                        }
                    }
                    .semantics { contentDescription = "La parte de la foto que se queda. Muévela con el dedo y acércala con la barra." },
            ) {
                val imagen = remember(foto) { foto.asImageBitmap() }
                Canvas(Modifier.fillMaxSize()) {
                    val escala = size.width / corto * r.zoom
                    val ancho = foto.width * escala
                    val alto = foto.height * escala
                    drawImage(
                        imagen,
                        dstOffset = IntOffset(((size.width - ancho) / 2f + r.x).roundToInt(), ((size.height - alto) / 2f + r.y).roundToInt()),
                        dstSize = IntSize(ancho.roundToInt(), alto.roundToInt()),
                        filterQuality = FilterQuality.Medium,
                    )
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(false to "Cuadro", true to "Círculo").forEach { (circulo, nombre) ->
                val puesto = r.circulo == circulo
                Text(
                    nombre,
                    style = MaterialTheme.typography.labelLarge,
                    color = if (puesto) c.brandText else c.fg2,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .widthIn(min = 112.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (puesto) c.brandSoft else c.surface)
                        .border(1.dp, if (puesto) c.brand else c.border, RoundedCornerShape(12.dp))
                        .clickable(role = Role.RadioButton) { onCambio(r.copy(circulo = circulo)) }
                        .padding(vertical = 14.dp),
                )
            }
        }
        Slider(
            value = r.zoom,
            onValueChange = { onCambio(dentro(r.copy(zoom = it))) },
            valueRange = 1f..5f,
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Acercar la foto" },
        )
        if (error != null) Text(error, style = MaterialTheme.typography.bodySmall, color = c.fg2, textAlign = TextAlign.Center)
    }
}

/** La foto ya derecha y sin pasar de 2,048 px por lado, para no llenar la memoria. `null` si no es una imagen. */
private fun leerFoto(context: Context, uri: Uri): Bitmap? = runCatching {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { lector, info, _ ->
            lector.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val mayor = maxOf(info.size.width, info.size.height)
            if (mayor > LADO_MAXIMO) lector.setTargetSampleSize((mayor + LADO_MAXIMO - 1) / LADO_MAXIMO)
        }
    } else {
        val medidas = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, medidas) }
        val mayor = maxOf(medidas.outWidth, medidas.outHeight)
        val opciones = BitmapFactory.Options().apply { inSampleSize = ((mayor + LADO_MAXIMO - 1) / LADO_MAXIMO).coerceAtLeast(1) }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opciones) }
    }
}.getOrNull()

private const val LADO_MAXIMO = 2048

/** Sube solo el cuadro elegido, en PNG para no perder lo transparente. El servidor le da la forma. */
private fun guardarRecorte(context: Context, foto: Bitmap, r: RecorteSticker): File {
    val (x, y, lado) = ChatMedios.recorte(foto.width, foto.height, r.zoom, r.x, r.y, r.cuadro)
    val cuadro = Bitmap.createScaledBitmap(Bitmap.createBitmap(foto, x, y, lado, lado), ChatMedios.LADO_STICKER, ChatMedios.LADO_STICKER, true)
    val archivo = File.createTempFile("sticker_", ".png", context.cacheDir)
    archivo.outputStream().use { check(cuadro.compress(Bitmap.CompressFormat.PNG, 100, it)) }
    return archivo
}
