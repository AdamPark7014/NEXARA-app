package mx.nexara.mobile.nativeapp.ui.console.recibos

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import java.io.ByteArrayOutputStream

/**
 * El trazo del dedo → PNG de [FirmaReglas.ANCHO_PNG] × [FirmaReglas.ALTO_PNG], tinta oscura sobre fondo transparente (el PDF la
 * pone sobre el papel). Los puntos vienen en píxeles del lienzo de [anchoLienzo] × [altoLienzo]; se escalan al PNG.
 */
internal object FirmaPng {

    private const val TINTA = 0xFF0B1B3A.toInt()

    fun deTrazos(trazos: List<List<PuntoFirma>>, anchoLienzo: Float, altoLienzo: Float): ByteArray {
        val bmp = Bitmap.createBitmap(FirmaReglas.ANCHO_PNG, FirmaReglas.ALTO_PNG, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bmp)
            val ex = if (anchoLienzo > 0f) FirmaReglas.ANCHO_PNG / anchoLienzo else 1f
            val ey = if (altoLienzo > 0f) FirmaReglas.ALTO_PNG / altoLienzo else 1f
            val pincel = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = TINTA
                style = Paint.Style.STROKE
                strokeWidth = 5f
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
            }
            for (t in trazos) {
                if (t.isEmpty()) continue
                if (t.size == 1) {
                    // Un toque suelto (el punto de una «i»): un círculo, no una línea de largo cero.
                    pincel.style = Paint.Style.FILL
                    canvas.drawCircle(t[0].x * ex, t[0].y * ey, 3f, pincel)
                    pincel.style = Paint.Style.STROKE
                    continue
                }
                val ruta = Path()
                ruta.moveTo(t[0].x * ex, t[0].y * ey)
                // Curvas por los puntos medios: el trazo del dedo sale suave, no una poligonal.
                for (i in 1 until t.size) {
                    val a = t[i - 1]
                    val b = t[i]
                    ruta.quadTo(a.x * ex, a.y * ey, (a.x + b.x) / 2f * ex, (a.y + b.y) / 2f * ey)
                }
                ruta.lineTo(t.last().x * ex, t.last().y * ey)
                canvas.drawPath(ruta, pincel)
            }
            val salida = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, salida)
            return salida.toByteArray()
        } finally {
            bmp.recycle()
        }
    }
}
