package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ApartadoDto
import mx.nexara.mobile.nativeapp.data.api.ExistenciaCodigoDto

/** Apartar material sin sacarlo del almacén. Mismas reglas que la web y `createReservation` del servidor. */
object ApartadoRules {
    data class Opcion(val id: Long, val nombre: String, val disponible: Double)

    /** Solo los almacenes donde queda algo sin apartar. */
    fun opciones(existencias: List<ExistenciaCodigoDto>?): List<Opcion> =
        existencias.orEmpty().mapNotNull { e ->
            val id = e.warehouseId ?: return@mapNotNull null
            val libre = EscaneoRules.disponible(e)
            if (libre <= 0) null else Opcion(id, e.almacen?.trim().orEmpty().ifEmpty { "Almacén $id" }, libre)
        }.distinctBy { it.id }

    fun error(cantidad: Double?, almacen: Opcion?, motivo: String): String? = when {
        almacen == null -> "Elige de qué almacén."
        cantidad == null -> "Escribe una cantidad mayor a cero."
        cantidad > almacen.disponible -> "No alcanza: ahí quedan ${AlmacenRules.formato(almacen.disponible)} sin apartar."
        motivo.isBlank() -> "Escribe para qué se aparta."
        else -> null
    }

    fun titulo(a: ApartadoDto): String {
        val almacen = a.warehouse?.name?.trim().orEmpty().ifEmpty { a.warehouse?.code?.trim().orEmpty() }
        val cantidad = AlmacenRules.formato(AlmacenRules.numero(a.quantity))
        return if (almacen.isEmpty()) cantidad else "$cantidad en $almacen"
    }

    /** «Cotización COT-12 · vence 30 dic · Iván». La fecha ya viene escrita: un día sin hora no se convierte. */
    fun detalle(a: ApartadoDto, vence: String?): String =
        listOfNotNull(
            a.reason?.trim()?.ifEmpty { null },
            vence?.let { "vence $it" },
            a.createdBy?.nombre?.trim()?.ifEmpty { null },
        ).joinToString(" · ")

    /** Los apartados de esta existencia: los de su almacén. Sin almacén en alguno de los dos lados se queda, para no esconder nada. */
    fun deEsteAlmacen(apartados: List<ApartadoDto>, almacenId: Long?): List<ApartadoDto> =
        apartados.filter { a ->
            val suyo = a.warehouse?.id
            almacenId == null || suyo == null || suyo == almacenId
        }

    /** «Material para Marco Ruiz»: para qué se apartó. */
    fun paraQue(a: ApartadoDto): String = a.reason?.trim()?.ifEmpty { null } ?: "Sin motivo escrito"

    /** «Lo apartó Iván · vence 30 dic»: quién y hasta cuándo. */
    fun quienYHasta(a: ApartadoDto, vence: String?): String? =
        listOfNotNull(
            a.createdBy?.nombre?.trim()?.ifEmpty { null }?.let { "Lo apartó $it" },
            vence?.let { "vence $it" },
        ).joinToString(" · ").ifEmpty { null }
}
