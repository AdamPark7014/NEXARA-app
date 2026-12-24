package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import java.io.File

/** Pinta la pantalla y encima las ventanas que abrió (menú, hoja, diálogo), como se verían en el teléfono. */
internal object CapturaConVentanas {
    fun guardar(actividad: ComponentActivity, destino: File) {
        val base = actividad.window.decorView.rootView
        val ancho = base.width
        val alto = base.height
        val bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
        val lienzo = Canvas(bitmap)
        base.draw(lienzo)
        for ((vista, p) in ventanasEncima(base)) {
            if (vista.width == 0 || vista.height == 0) continue
            if (p.flags and WindowManager.LayoutParams.FLAG_DIM_BEHIND != 0) {
                lienzo.drawColor(Color.argb((p.dimAmount * 255).toInt(), 0, 0, 0))
            }
            val h = p.gravity and Gravity.HORIZONTAL_GRAVITY_MASK
            val v = p.gravity and Gravity.VERTICAL_GRAVITY_MASK
            val x = when {
                vista.width >= ancho -> 0
                h == Gravity.CENTER_HORIZONTAL -> (ancho - vista.width) / 2 + p.x
                h == Gravity.RIGHT || h == Gravity.END -> ancho - vista.width - p.x
                else -> p.x
            }
            val y = when {
                vista.height >= alto -> 0
                v == Gravity.CENTER_VERTICAL -> (alto - vista.height) / 2 + p.y
                v == Gravity.BOTTOM -> alto - vista.height - p.y
                else -> p.y
            }
            lienzo.save()
            lienzo.translate(x.toFloat(), y.toFloat())
            vista.draw(lienzo)
            lienzo.restore()
        }
        destino.parentFile?.mkdirs()
        destino.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Suppress("UNCHECKED_CAST")
    private fun ventanasEncima(base: View): List<Pair<View, WindowManager.LayoutParams>> {
        val clase = Class.forName("android.view.WindowManagerGlobal")
        val global = clase.getMethod("getInstance").invoke(null)
        val vistas = clase.getDeclaredField("mViews").apply { isAccessible = true }.get(global) as List<View>
        val params = clase.getDeclaredField("mParams").apply { isAccessible = true }.get(global) as List<WindowManager.LayoutParams>
        return vistas.zip(params).filter { it.first !== base }
    }
}
