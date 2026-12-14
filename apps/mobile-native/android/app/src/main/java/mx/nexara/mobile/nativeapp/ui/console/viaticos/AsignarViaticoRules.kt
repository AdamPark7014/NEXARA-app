package mx.nexara.mobile.nativeapp.ui.console.viaticos

/** Lo que decide «Asignar viático». Sin Android: `AsignarViaticoRulesTest`. Espejo: `AsignarViaticoRules.swift`. */
object AsignarViaticoRules {
    /** Persona, a qué se carga (proyecto, servicio u operativo), importe y concepto. */
    fun completo(personaId: Long?, destino: DestinoElegido?, centavos: Long, motivo: String): Boolean =
        personaId != null && destino != null && centavos > 0L && motivo.isNotBlank()

    fun filtrarPersonas(personas: List<Pair<Long, String>>, consulta: String): List<Pair<Long, String>> {
        val q = consulta.trim().lowercase()
        return if (q.isEmpty()) personas else personas.filter { (_, nombre) -> nombre.lowercase().contains(q) }
    }
}
