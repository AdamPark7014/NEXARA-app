package mx.nexara.mobile.nativeapp.access

/**
 * Cuentas de plataforma NEXARA — espejo de `apps/web/lib/platform-accounts.ts`.
 *
 * Claudia (tester) debe tener EXACTAMENTE los mismos permisos que Christian
 * (dueño de la plataforma / CEO) sin aparecer como empleada. Cualquier
 * decisión de permisos que antes comparaba contra `gerencia@nexara.com.mx`
 * directo debe usar [isCeoEquivalentEmail] en su lugar, y cualquier lista de
 * "equipo" / "asignar a" / asistencia debe descartar [isNonEmployeeEmail].
 */
object PlatformAccounts {
    const val CEO_EMAIL = "gerencia@nexara.com.mx"
    const val DEVELOPER_EMAIL = "developer@nexara.com.mx"
    const val CLAUDIA_TESTER_EMAIL = "claudia.bernal@nexara.com.mx"
    const val PLAY_REVIEW_EMAIL = "play.review@nexara.com.mx"
    /** Getzemani Del Valle (Dirección General): equivale al CEO y no es personal operativo. */
    const val DIRECCION_GENERAL_EMAIL = "getzemani.delvalle@nexara.com.mx"

    fun norm(email: String?): String = email?.trim()?.lowercase().orEmpty()

    /** Christian, Getzemani y Claudia (tester). */
    private val CEO_EQUIVALENT_EMAILS = setOf(CEO_EMAIL, DIRECCION_GENERAL_EMAIL, CLAUDIA_TESTER_EMAIL)

    fun isCeoEquivalentEmail(email: String?): Boolean = norm(email) in CEO_EQUIVALENT_EMAILS

    /**
     * Dirección: el rol CEO, además de Christian/Getzemani/Claudia por correo. Adam (04-11-2026) prueba con su
     * cuenta, que es CEO, y veía otra app: lo que decide por correo no sale para quien tiene el rol.
     */
    fun esDireccion(email: String?, roleKey: String?): Boolean =
        isCeoEquivalentEmail(email) || roleKey?.trim()?.lowercase() in setOf("ceo", "super_admin")

    /**
     * Pagar nómina y emitir recibos: Christian, Getsemaní y quien tiene superadministración (Adam). El rol «ceo» solo no basta.
     * Espejo de `puedePagarNomina` del API, que es quien decide.
     */
    fun puedePagarNomina(email: String?, superAdmin: Boolean): Boolean = superAdmin || isCeoEquivalentEmail(email)

    fun isDeveloperEmail(email: String?): Boolean = norm(email) == DEVELOPER_EMAIL

    /**
     * Borrar para siempre (que desaparezca de la base): solo Christian, Getzemani y Adam. Adam, 20-12-2026: «solo
     * nivel ceo getzy christian o adam deben poder eliminar stock». Claudia (tester) queda fuera a propósito.
     * Espejo de `BORRADO_DEFINITIVO_EMAILS` en `apps/api/src/common/borrado-definitivo.ts`; quien decide es el API.
     */
    private val BORRADO_DEFINITIVO_EMAILS = setOf(CEO_EMAIL, DIRECCION_GENERAL_EMAIL, DEVELOPER_EMAIL)

    fun puedeBorrarDefinitivo(email: String?): Boolean = norm(email) in BORRADO_DEFINITIVO_EMAILS

    /**
     * Cuentas de plataforma / pruebas que NUNCA deben listarse como empleados
     * (equipo, pizarra, pickers de "asignar a", listas de asistencia/comida).
     */
    private val NON_EMPLOYEE_EMAILS = setOf(
        CEO_EMAIL,
        DIRECCION_GENERAL_EMAIL,
        DEVELOPER_EMAIL,
        CLAUDIA_TESTER_EMAIL,
        PLAY_REVIEW_EMAIL,
    )

    fun isNonEmployeeEmail(email: String?): Boolean = norm(email) in NON_EMPLOYEE_EMAILS

    /** Liz (Lizeth Antonio, coord_admin): externa por correo; otro coord_admin sí checa. */
    const val LIZ_EMAIL = "lizeth.antonio@nexara.com.mx"

    /**
     * Externas (Adam, 17-12-2026): Tere (rol rh) y Liz (por correo). No checan, no registran comida ni llevan
     * actividades o salidas propias. Espejo de `esExterna` en `apps/api/src/common/platform-accounts.ts`.
     */
    fun esExterna(email: String?, roleKey: String?): Boolean =
        roleKey?.trim()?.lowercase() == "rh" || norm(email) == LIZ_EMAIL

    fun esLiz(email: String?): Boolean = norm(email) == LIZ_EMAIL

    /**
     * Supervisa sin actividades propias: dirección/plataforma o las externas (Tere y Liz).
     * Siguen en nómina; no ven «Mis actividades» ni salen como asignables.
     */
    fun sinActividades(email: String?, roleKey: String?): Boolean =
        isNonEmployeeEmail(email) || esExterna(email, roleKey)
}
