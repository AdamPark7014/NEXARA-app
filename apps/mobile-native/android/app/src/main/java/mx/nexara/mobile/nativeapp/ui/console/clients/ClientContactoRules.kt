package mx.nexara.mobile.nativeapp.ui.console.clients

import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.data.api.ClientPermissionsDto
import mx.nexara.mobile.nativeapp.data.api.UpdateClientContactBody

/**
 * Corregir el contacto de un cliente desde la ficha (tanda 2 de «funciones que faltan», 20-12-2026): teléfono, correo y dirección fiscal.
 * Reglas puras; prueba: `ClientContactoRulesTest`. Espejo iOS: `ClientContactoRules.swift`.
 *
 * Quien edita el padrón corrige cualquier cliente; el vendedor solo los de su cartera (suyos o sin encargado). La regla de negocio vive en el
 * servidor (`soloContactoDelCliente`); aquí solo se evita ofrecer el botón donde el servidor diría 403, y se manda únicamente lo que cambió.
 */
object ClientContactoRules {
    const val ETIQUETA = "Editar contacto"
    const val ETIQUETA_COMPLETA = "Editar datos"

    /** Quien edita el padrón corrige también lo fiscal; el vendedor, solo el contacto. */
    fun etiqueta(permisos: ClientPermissionsDto): String = if (permisos.puedeEditar) ETIQUETA_COMPLETA else ETIQUETA

    const val TELEFONO_MAX = 40
    const val CORREO_MAX = 160
    const val DIRECCION_MAX = 300

    /** ¿Se ofrece «Editar contacto»? Con [ClientPermissionsDto.puedeEditarContacto], y si no edito el padrón, que el cliente sea mío o de nadie. */
    fun puedeEditar(permisos: ClientPermissionsDto, client: ClientDto?, miId: Long?): Boolean {
        if (client == null || !permisos.puedeEditarContacto) return false
        if (permisos.puedeEditar) return true
        val encargado = client.owner?.id ?: return true
        return miId != null && miId > 0L && encargado == miId
    }

    private fun limpio(valor: String?): String = valor?.trim().orEmpty()

    fun errorDeCorreo(correo: String): String? {
        val c = correo.trim()
        return when {
            c.isEmpty() -> null
            c.length > CORREO_MAX -> "Máximo $CORREO_MAX caracteres"
            !c.contains('@') || !c.substringAfter('@').contains('.') || c.contains(' ') -> "Correo inválido"
            else -> null
        }
    }

    /** Vacío vale (se borra); si trae algo, que sea un teléfono: al menos 7 dígitos y solo los signos de siempre. */
    fun errorDeTelefono(telefono: String): String? {
        val t = telefono.trim()
        if (t.isEmpty()) return null
        if (t.length > TELEFONO_MAX) return "Máximo $TELEFONO_MAX caracteres"
        if (!t.all { it.isDigit() || it in " +-().,x#ext" }) return "Solo números, espacios y + - ( )"
        return if (t.count { it.isDigit() } < 7) "Faltan dígitos (mínimo 7)" else null
    }

    fun errorDeDireccion(direccion: String): String? =
        if (direccion.trim().length > DIRECCION_MAX) "Máximo $DIRECCION_MAX caracteres" else null

    /**
     * Lo que se manda: solo los campos que cambiaron frente al cliente tal como está, ya recortados; uno vaciado viaja como `""`.
     * `null` si no cambió nada o algún campo no es válido (el botón «Guardar» no se enciende).
     */
    fun cambios(
        client: ClientDto,
        telefono: String,
        correo: String,
        direccion: String,
        fiscales: DatosFiscales? = null,
    ): UpdateClientContactBody? {
        if (fiscales != null && DatosFiscalesRules.hayError(client, fiscales)) return null
        if (errorDeTelefono(telefono) != null || errorDeCorreo(correo) != null || errorDeDireccion(direccion) != null) return null
        val contacto = UpdateClientContactBody(
            billingPhone = telefono.trim().takeIf { it != limpio(client.billingPhone) },
            billingEmail = correo.trim().takeIf { it != limpio(client.billingEmail) },
            fiscalAddress = direccion.trim().takeIf { it != limpio(client.fiscalAddress) },
        )
        val cuerpo = if (fiscales == null) contacto else DatosFiscalesRules.sumar(contacto, client, fiscales)
        return cuerpo.takeUnless { it == UpdateClientContactBody() }
    }

    /** El cliente como queda tras guardar: lo que se corrige aquí se toma de la respuesta; sectores, puente y encargado se conservan. */
    fun aplicar(client: ClientDto, actualizado: ClientDto): ClientDto = client.copy(
        billingPhone = actualizado.billingPhone,
        billingEmail = actualizado.billingEmail,
        fiscalAddress = actualizado.fiscalAddress,
        name = actualizado.name ?: client.name,
        legalName = actualizado.legalName,
        taxId = actualizado.taxId,
        fiscalZipCode = actualizado.fiscalZipCode,
        fiscalRegime = actualizado.fiscalRegime,
    )
}
