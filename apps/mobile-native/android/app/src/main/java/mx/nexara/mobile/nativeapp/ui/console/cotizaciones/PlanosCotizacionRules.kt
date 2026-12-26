package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.PlanoCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.PlanoOrdenadoBody

/**
 * Planos y anexos, paquetes y folio de una cotización, como en el editor de la web (`SeccionPlanos.tsx`). iOS:
 * `PlanosCotizacionRules.swift`. El servidor vuelve a validar: una que ya salió no cambia sus anexos ni sus paquetes.
 */
object PlanosCotizacionRules {

    /** El mismo tope del servidor. */
    const val MAX_NOMBRE = 120
    const val MAX_CANTIDAD = 9_999

    const val AVISO_SUBIDO = "Anexo agregado. Sale en el PDF de la propuesta."
    const val AVISO_QUITADO = "Anexo quitado."
    const val AVISO_ORDEN = "Cambios guardados."
    const val AVISO_PAQUETE = "Paquete agregado. Revisa sus precios: son de referencia."
    const val AVISO_FOLIO = "Folio asignado."

    /** Ya salió al cliente o se cerró: primero se edita para crear una versión nueva. */
    fun editable(d: CotizacionDetalleDto): Boolean = d.id != null && d.bloqueada == false

    /** Los precios de los paquetes están en pesos. */
    fun admitePaquetes(d: CotizacionDetalleDto): Boolean = 
        editable(d) && EditarCotizacionRules.puede(d) && NuevaCotizacionRules.monedaDe(d.currency) == NuevaCotizacionRules.MONEDA

    fun esPropio(p: PlanoCotizacionDto): Boolean = p.origen != "actividad"

    /** Los propios primero, en su orden; los que no traen archivo no se enseñan. */
    fun lista(d: CotizacionDetalleDto): List<PlanoCotizacionDto> =
        d.planos.orEmpty().filter { !it.url.isNullOrBlank() }.sortedBy { if (esPropio(it)) 0 else 1 }

    fun propios(d: CotizacionDetalleDto): List<PlanoCotizacionDto> = lista(d).filter(::esPropio)

    fun esPdf(p: PlanoCotizacionDto): Boolean = p.tipo == "pdf" || p.url.orEmpty().lowercase().endsWith(".pdf")

    fun titulo(p: PlanoCotizacionDto): String = limpio(p.nombre).ifEmpty { "Anexo" }

    fun detalle(p: PlanoCotizacionDto): String {
        val tipo = if (esPdf(p)) "PDF" else "Imagen"
        return if (esPropio(p)) tipo else "$tipo · Del levantamiento"
    }

    /** Con su extensión: sin ella el visor no sabría si es PDF o imagen. */
    fun nombreDeArchivo(p: PlanoCotizacionDto): String {
        val ext = p.url.orEmpty().substringBefore('?').substringAfterLast('/').substringAfterLast('.', "").lowercase().take(5)
            .ifEmpty { if (esPdf(p)) "pdf" else "jpg" }
        val base = titulo(p)
        return if (base.lowercase().endsWith(".$ext")) base else "$base.$ext"
    }

    fun limpio(nombre: String?): String = nombre.orEmpty().replace(Regex("\\s+"), " ").trim().take(MAX_NOMBRE).trim()

    /** Lo escrito; si no, el nombre del archivo, y una foto de la cámara (que no trae nombre) se numera. */
    fun nombreAlSubir(escrito: String, archivo: String, yaHay: Int): String {
        limpio(escrito).takeIf { it.isNotEmpty() }?.let { return it }
        val base = limpio(archivo.substringBeforeLast('.'))
        return if (base.isEmpty() || base.lowercase().startsWith("comprobante")) "Anexo ${yaHay + 1}" else base
    }

    /** La lista completa como la pide el servidor, con el nombre nuevo de uno y movido [pasos] lugares. null = nada cambió. */
    fun ordenados(propios: List<PlanoCotizacionDto>, url: String, nombre: String, pasos: Int): List<PlanoOrdenadoBody>? {
        val antes = propios.mapNotNull { p -> p.url?.let { PlanoOrdenadoBody(it, titulo(p)) } }
        val i = antes.indexOfFirst { it.url == url }
        if (i < 0) return null
        val lista = antes.toMutableList()
        val movido = lista.removeAt(i).let { it.copy(nombre = limpio(nombre).ifEmpty { it.nombre }) }
        lista.add((i + pasos).coerceIn(0, lista.size), movido)
        return lista.takeIf { it != antes }
    }

    fun cantidad(texto: String): Int? = texto.trim().toIntOrNull()?.takeIf { it in 1..MAX_CANTIDAD }

    /** Ya trae partidas de ese paquete: el servidor las reemplaza, no las suma. */
    fun yaTiene(d: CotizacionDetalleDto, clave: String?): Boolean = clave != null && d.items.orEmpty().any { it.paqueteClave == clave }

    fun textoRefolio(folio: String?): String =
        "El folio ${limpio(folio).ifEmpty { "actual" }} no dice de quién es. El anterior queda guardado en versiones."
}
