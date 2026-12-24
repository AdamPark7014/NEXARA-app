package mx.nexara.mobile.nativeapp.ui.console.clients

import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.data.api.UpdateClientContactBody

/** Lo que se teclea de la parte fiscal en la ficha del cliente: hace falta completa para facturarle. */
data class DatosFiscales(
    val nombre: String = "",
    val razonSocial: String = "",
    val rfc: String = "",
    val codigoPostal: String = "",
    val regimen: String = "",
)

/**
 * Datos fiscales del cliente desde el teléfono. Solo quien edita el padrón (`puedeEditar`); el servidor rechaza a los demás.
 * Lo que ya estaba guardado y no se toca no se vuelve a revisar: un RFC viejo mal escrito no impide corregir el teléfono.
 * Prueba: `DatosFiscalesRulesTest`. Espejo iOS: `DatosFiscalesReglas.swift`.
 */
object DatosFiscalesRules {
    const val NOMBRE_MAX = 160
    const val RFC_MAX = 13

    /** Clave, nombre, si vale para persona moral y si vale para persona física (`apps/web/lib/sat-fiscal.ts`). */
    private data class Regimen(val clave: String, val nombre: String, val moral: Boolean, val fisica: Boolean)

    private val REGIMENES = listOf(
        Regimen("601", "General de Ley Personas Morales", true, false),
        Regimen("603", "Personas Morales con Fines no Lucrativos", true, false),
        Regimen("605", "Sueldos y Salarios e Ingresos Asimilados a Salarios", false, true),
        Regimen("606", "Arrendamiento", false, true),
        Regimen("607", "Enajenación o Adquisición de Bienes", false, true),
        Regimen("608", "Demás ingresos", false, true),
        Regimen("610", "Residentes en el Extranjero sin Establecimiento Permanente", true, true),
        Regimen("611", "Ingresos por Dividendos", false, true),
        Regimen("612", "Actividades Empresariales y Profesionales", false, true),
        Regimen("614", "Ingresos por intereses", false, true),
        Regimen("615", "Obtención de premios", false, true),
        Regimen("616", "Sin obligaciones fiscales", false, true),
        Regimen("620", "Sociedades Cooperativas de Producción", true, false),
        Regimen("621", "Incorporación Fiscal", false, true),
        Regimen("622", "Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras", true, false),
        Regimen("623", "Opcional para Grupos de Sociedades", true, false),
        Regimen("624", "Coordinados", true, false),
        Regimen("625", "Ingresos por Plataformas Tecnológicas", false, true),
        Regimen("626", "Simplificado de Confianza", true, true),
    )

    private val RFC = Regex("^[A-ZÑ&]{3,4}\\d{6}[A-Z0-9]{3}$")

    private fun limpio(valor: String?): String = valor?.trim().orEmpty()

    fun normalizarRfc(valor: String?): String = limpio(valor).uppercase().filterNot { it == ' ' || it == '-' }

    /** «R601» es como lo guardan algunas facturas viejas; aquí va la clave sola. */
    fun clave(regimen: String?): String = limpio(regimen).uppercase().removePrefix("R")

    /** «601 · General de Ley Personas Morales»; una clave desconocida se enseña tal cual y sin clave no hay texto. */
    fun etiqueta(regimen: String?): String? {
        val c = clave(regimen).ifEmpty { return null }
        return REGIMENES.firstOrNull { it.clave == c }?.let { "${it.clave} · ${it.nombre}" } ?: c
    }

    /** Las claves que le tocan a ese RFC: 12 letras es empresa, 13 es persona; si el RFC no se entiende, todas. */
    fun regimenesPara(rfc: String): List<String> {
        val r = normalizarRfc(rfc)
        val valido = RFC.matches(r)
        return REGIMENES.filter {
            when {
                valido && r.length == 12 -> it.moral
                valido && r.length == 13 -> it.fisica
                else -> true
            }
        }.map { it.clave }
    }

    fun de(client: ClientDto): DatosFiscales = DatosFiscales(
        nombre = limpio(client.name),
        razonSocial = limpio(client.legalName),
        rfc = normalizarRfc(client.taxId),
        codigoPostal = limpio(client.fiscalZipCode),
        regimen = clave(client.fiscalRegime),
    )

    fun errorDeNombre(client: ClientDto, d: DatosFiscales): String? =
        if (limpio(d.nombre) != limpio(client.name) && limpio(d.nombre).length < 2) "Escribe el nombre (mínimo 2 letras)" else null

    fun errorDeRfc(client: ClientDto, d: DatosFiscales): String? {
        val r = normalizarRfc(d.rfc)
        return if (r.isEmpty() || r == normalizarRfc(client.taxId) || RFC.matches(r)) null
        else "El RFC lleva 12 caracteres si es empresa o 13 si es persona"
    }

    fun errorDeCodigoPostal(client: ClientDto, d: DatosFiscales): String? {
        val cp = limpio(d.codigoPostal)
        return if (cp.isEmpty() || cp == limpio(client.fiscalZipCode) || (cp.length == 5 && cp.all(Char::isDigit))) null
        else "El código postal lleva 5 dígitos"
    }

    fun hayError(client: ClientDto, d: DatosFiscales): Boolean =
        errorDeNombre(client, d) != null || errorDeRfc(client, d) != null || errorDeCodigoPostal(client, d) != null

    /** Agrega a lo que ya se iba a mandar del contacto solo lo fiscal que cambió. */
    fun sumar(cuerpo: UpdateClientContactBody, client: ClientDto, d: DatosFiscales): UpdateClientContactBody {
        val antes = de(client)
        return cuerpo.copy(
            name = limpio(d.nombre).takeIf { it != antes.nombre },
            legalName = limpio(d.razonSocial).takeIf { it != antes.razonSocial },
            taxId = normalizarRfc(d.rfc).takeIf { it != antes.rfc },
            fiscalZipCode = limpio(d.codigoPostal).takeIf { it != antes.codigoPostal },
            fiscalRegime = clave(d.regimen).takeIf { it != antes.regimen },
        )
    }

    /** Lo que todavía falta para poder facturarle, en palabras; `null` si está completo. */
    fun faltaParaFacturar(d: DatosFiscales): String? {
        val faltan = listOfNotNull(
            "razón social".takeIf { limpio(d.razonSocial).isEmpty() },
            "RFC".takeIf { normalizarRfc(d.rfc).isEmpty() },
            "código postal".takeIf { limpio(d.codigoPostal).isEmpty() },
            "régimen".takeIf { clave(d.regimen).isEmpty() },
        )
        if (faltan.isEmpty()) return null
        val lista = if (faltan.size == 1) faltan[0] else faltan.dropLast(1).joinToString(", ") + " y " + faltan.last()
        return "Para facturarle falta: $lista."
    }
}
