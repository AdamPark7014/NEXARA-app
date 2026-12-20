package mx.nexara.mobile.nativeapp.security

/**
 * Reglas puras del paso «Activa huella o rostro» y del desbloqueo al volver (20-12-2026). Sin Android: se prueban en la JVM
 * (`ActivaBiometriaReglasTest`). Espejo de `BiometriaOfertaReglas.swift` de iOS.
 *
 * El paso aparece UNA sola vez, justo después del primer inicio de sesión con éxito, y solo si el teléfono tiene huella o rostro
 * dados de alta. «Activar» y «Ahora no» escriben en el MISMO interruptor que ya existe en Mi perfil › «Bloqueo de app»
 * (`AppLock.setEnabled`): lo que se elige aquí es lo que se ve y se cambia allá.
 */
object ActivaBiometriaReglas {

    /**
     * ¿Se enseña «Activa huella o rostro» después de entrar?
     *
     * @param biometriaDisponible el teléfono tiene huella o rostro dados de alta (no basta con un PIN: el paso habla de biometría).
     * @param yaSeOfrecio el paso ya se vio en este teléfono (se anota al elegir «Activar» o «Ahora no»).
     * @param yaEligio la persona ya tocó el interruptor de «Bloqueo de app» en Mi perfil antes de que existiera este paso:
     *   esa elección se respeta y no se le vuelve a preguntar.
     * @param esMuestra sesión de demostración (en Android no existe; se deja por paridad con iOS).
     */
    fun debeOfrecer(
        biometriaDisponible: Boolean,
        yaSeOfrecio: Boolean,
        yaEligio: Boolean,
        esMuestra: Boolean = false,
    ): Boolean = biometriaDisponible && !yaSeOfrecio && !yaEligio && !esMuestra

    /** Lo que queda en el interruptor «Bloqueo de app» tras la elección: «Activar» lo enciende, «Ahora no» lo apaga. */
    fun bloqueoTrasElegir(activar: Boolean): Boolean = activar

    /**
     * Primer nombre para el saludo: «Diego Ramírez Soto» → «Diego». Sin nombre, la parte del correo antes de la arroba
     * y, si tampoco hay, vacío (el saludo entonces no lleva nombre).
     */
    fun primerNombre(nombre: String?, correo: String? = null): String {
        val delNombre = nombre.orEmpty().trim().split(Regex("\\s+")).firstOrNull { it.isNotBlank() }
        if (delNombre != null) return delNombre
        return correo.orEmpty().trim().substringBefore('@').trim()
    }

    /** «Hola de nuevo, Diego» (sin nombre: «Hola de nuevo»). */
    fun saludoDeDesbloqueo(nombre: String?, correo: String? = null): String {
        val pila = primerNombre(nombre, correo)
        return if (pila.isEmpty()) "Hola de nuevo" else "Hola de nuevo, $pila"
    }

    /** Lo que se lee en el aviso del sistema al activar: una línea, sin tecnicismos. */
    const val TITULO_ACTIVAR = "Activa huella o rostro"
    const val SUBTITULO_ACTIVAR = "Confirma que eres tú para activarlo"
    const val TITULO_DESBLOQUEAR = "Desbloquear NEXARA"
    const val SUBTITULO_DESBLOQUEAR = "Confirma tu identidad para continuar"

    /** Aviso cuando la persona cancela o falla el aviso del sistema al activar (se queda en la pantalla, sin perder nada). */
    const val AVISO_NO_CONFIRMADO =
        "No se pudo confirmar. Inténtalo de nuevo o toca «Ahora no»."
}
