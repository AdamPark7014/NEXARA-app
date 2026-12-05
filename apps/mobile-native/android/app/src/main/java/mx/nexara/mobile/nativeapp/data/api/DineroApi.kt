package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET

/**
 * «Dinero» (FIN-11) en el teléfono — espejo de `apps/api/src/accounting/dinero/dinero.controller.ts`:
 *
 * | Pantalla                | Endpoint                | Permiso (cualquiera)                                         |
 * |-------------------------|-------------------------|--------------------------------------------------------------|
 * | Fila de dinero (Inicio) | `GET accounting/dinero` | `contabilidad.view` · `contabilidad.manage` · `accounting.view` |
 *
 * Es la misma cuenta que usan Hoy, el tablero ejecutivo y el resumen de las 8:00 (`armarDinero`): la app
 * **no suma ni resta nada**, solo pinta lo que el servidor ya contó. Sin el permiso el servidor contesta 403
 * y la fila simplemente no sale (`DineroInicioRules.puedeVer` evita pedirlo).
 *
 * Reglas de los DTO, iguales que en el resto del árbol: todo anulable con valor por omisión y **todo importe
 * como `String?`** (el adaptador de Moshi sabe leer un número JSON como texto, y nunca al revés). Quien
 * necesita los centavos llama a `DineroInicioRules.centavos`, que devuelve `null` cuando no entiende en vez
 * de un cero que nadie contó.
 */
interface DineroApi {

    /** Caja, por cobrar, por pagar, capital de trabajo y flujo a 13 semanas, en pesos mexicanos. */
    @GET("accounting/dinero")
    suspend fun resumen(): DineroDto
}

/** `GET accounting/dinero` (`armarDinero`). Solo lo que la fila de Inicio pinta; el flujo a 13 semanas no se declara. */
data class DineroDto(
    /** `AAAA-MM-DD` de México. */
    val hoy: String? = null,
    val caja: DineroCajaDto? = null,
    /** Facturas emitidas abiertas (total − cobrado). */
    val porCobrar: String? = null,
    val porPagar: DineroPorPagarDto? = null,
    val capitalDeTrabajo: String? = null,
    /** «La caja no alcanza la semana del 2026-12-14»; `null` si el flujo no se pone en rojo. */
    val alerta: String? = null,
)

data class DineroCajaDto(
    val total: String? = null,
    val cuentas: List<DineroCuentaDto>? = null,
)

data class DineroCuentaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val saldo: String? = null,
    val moneda: String? = null,
)

/** Proveedores, nómina en borrador, gastos y viáticos aprobados sin pagar. */
data class DineroPorPagarDto(
    val proveedores: String? = null,
    val nomina: String? = null,
    val gastos: String? = null,
    val viaticos: String? = null,
    val total: String? = null,
)
