package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET
import retrofit2.http.Query

/**
 * «Tu firma» (en la app, «Tus aprobaciones») — espejo de `GET workflow/mi-firma` (API v2 §2): lo que decidió la persona de la sesión en el
 * flujo de aprobaciones, por semana de México (lunes a domingo). Reemplaza la cuenta local «desde este teléfono».
 *
 * Cualquier sesión de personal puede preguntarlo (a quien no aprueba le contesta en ceros). `desde` y `hasta` son días `AAAA-MM-DD`; el rango se
 * redondea a semanas completas, sin `hasta` es hoy y sin `desde` son las 8 semanas que terminan en la de `hasta` (máximo 26).
 *
 * **Alcance, declarado por el servidor:** `fuentes: ["workflow"]`. Lo aprobado por las rutas directas (gastos, viáticos, vehículos, cotizaciones,
 * solicitudes de RH) todavía no entra, y la pantalla lo dice en el pie. Los importes se declaran `String?` (regla de los DTO).
 */
interface MiFirmaApi {

    @GET("workflow/mi-firma")
    suspend fun resumen(@Query("desde") desde: String? = null, @Query("hasta") hasta: String? = null): MiFirmaDto
}

data class MiFirmaDto(
    val desde: String? = null,
    val hasta: String? = null,
    val fuentes: List<String>? = null,
    /** `true` si había más de 5,000 decisiones y se dejaron fuera las más antiguas. */
    val truncado: Boolean? = null,
    /** Todas las semanas del rango, de la más antigua a la más reciente, en ceros si no hubo decisiones. */
    val semanas: List<MiFirmaSemanaDto>? = null,
    val totales: MiFirmaSemanaDto? = null,
)

data class MiFirmaSemanaDto(
    /** El lunes de la semana (`AAAA-MM-DD`); el total del rango no lo trae. */
    val semana: String? = null,
    val hasta: String? = null,
    val aprobadas: Int? = null,
    val rechazadas: Int? = null,
    /** Pesos; lo que está en otra moneda no se suma (cuenta en [otraMoneda]). */
    val montoAprobado: String? = null,
    val montoRechazado: String? = null,
    /** Decididas sin importe (cierres de actividad). */
    val sinMonto: Int? = null,
    val otraMoneda: Int? = null,
    /** De las decididas, cuántas fueron «en nombre de» quien delegó. */
    val enNombreDe: Int? = null,
    /** Personas distintas cuya solicitud aprobó. */
    val personasDestrabadas: Int? = null,
    /** Cuánto llevaba cada paso esperando su decisión; `null` si no hubo decisiones. */
    val esperaPromedioHoras: Double? = null,
)
