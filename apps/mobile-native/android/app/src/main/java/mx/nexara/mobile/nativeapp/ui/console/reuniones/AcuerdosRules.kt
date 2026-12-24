package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.MisAcuerdosDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAcuerdoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Los acuerdos ya guardados, sin Android (se prueban en la JVM: `AcuerdosRulesTest`). Espejo de la web
 * (`AcuerdosGuardados.tsx` y `AcuerdosAbiertos.tsx`): cómo va cada uno y qué puede hacerle quien lo mira. El permiso lo
 * da el servidor; aquí solo se deja de ofrecer lo que va a rebotar.
 */
object AcuerdosRules {
    enum class Opcion(val etiqueta: String, val estado: String?, val listo: String) {
        CUMPLIDO("Ya se cumplió", "CUMPLIDO", "Acuerdo cumplido"),
        EN_PROCESO("Va en proceso", "EN_PROCESO", "Quedó en proceso"),
        CORREGIR("Corregir", null, "Acuerdo corregido"),
        CANCELAR("Cancelar el acuerdo", "CANCELADO", "Acuerdo cancelado"),
    }

    enum class Filtro(val etiqueta: String, val vacio: String, val pasa: (AcuerdoDto) -> Boolean) {
        TODOS("Todos", "Ningún acuerdo abierto", { true }),
        MIOS("Míos", "Nada a tu nombre", { it.mio == true }),
        TARDE("Van tarde", "Nada va tarde", { it.vencido == true }),
    }

    /** Sigue sin cumplirse. Una lección o un riesgo no se cumplen; si su actividad ya terminó, el acuerdo tampoco espera. */
    fun abierto(a: AcuerdoDto): Boolean =
        esAcuerdo(a) && a.cumplidoPorActividad != true && (a.estado == "PENDIENTE" || a.estado == "EN_PROCESO")

    private fun esAcuerdo(a: AcuerdoDto): Boolean = a.tipo == null || a.tipo == "ACUERDO"

    /** Cómo va, en una insignia. */
    fun estado(a: AcuerdoDto): ReunionesTablero.Insignia {
        fun i(texto: String, tono: NxTone) = ReunionesTablero.Insignia(texto, tono)
        return when {
            a.tipo == "RIESGO" -> i("Riesgo", NxTone.Warning)
            a.tipo == "LECCION" -> i("Lección aprendida", NxTone.Info)
            a.estado == "CUMPLIDO" || a.cumplidoPorActividad == true -> i("Cumplido", NxTone.Success)
            a.estado == "CANCELADO" -> i("Cancelado", NxTone.Neutral)
            a.vencido == true -> i(if (a.diasVencido == 1) "1 día tarde" else "${a.diasVencido ?: 0} días tarde", NxTone.Danger)
            a.estado == "EN_PROCESO" -> i("En proceso", NxTone.Info)
            a.activity != null -> i("Actividad creada", NxTone.Success)
            else -> i("Pendiente", NxTone.Neutral)
        }
    }

    /**
     * Lo que se le ofrece a quien lo mira. [mueve]: es suyo o conduce la reunión; [conduce]: además lo puede cancelar;
     * [corrige]: está en su reunión, donde se cambia el texto, el responsable o la fecha.
     */
    fun opciones(a: AcuerdoDto, mueve: Boolean, conduce: Boolean, corrige: Boolean): List<Opcion> {
        val sigue = abierto(a) && mueve
        return buildList {
            if (sigue) add(Opcion.CUMPLIDO)
            if (sigue && a.estado != "EN_PROCESO") add(Opcion.EN_PROCESO)
            if (conduce && corrige) add(Opcion.CORREGIR)
            if (sigue && conduce) add(Opcion.CANCELAR)
        }
    }

    /** «Crear actividad» en uno que se guardó sin ella. */
    fun puedeSerActividad(a: AcuerdoDto, permitido: Boolean): Boolean =
        permitido && abierto(a) && a.activity == null && (a.responsableId ?: a.responsable?.id) != null

    /** «David · vie 18 dic · AN-3». */
    fun linea(a: AcuerdoDto): String = listOf(
        ReunionesTablero.primerNombre(a.responsable?.nombre),
        ReunionesTablero.diaCorto(ReunionesTablero.claveDia(a.fechaCompromiso)),
        a.activity?.anNumber.orEmpty(),
    ).filter { it.isNotBlank() }.joinToString(" · ")

    /** De qué reunión salió: «Avance Biblioteca, mié 16 dic». */
    fun reunion(a: AcuerdoDto): String = listOf(a.meeting?.titulo.orEmpty(), ReunionesTablero.diaCorto(ReunionesTablero.claveDia(a.meeting?.fecha)))
        .filter { it.isNotBlank() }.joinToString(", ")

    /** Un servidor anterior a `acuerdos/abiertos` solo sabe decir cuáles son míos: esos se mueven, y nada más. */
    fun deRespaldo(mios: MisAcuerdosDto): MisAcuerdosDto {
        val abiertos = mios.acuerdos.orEmpty().filter(::abierto).map { it.copy(mio = true, puede = PuedeAcuerdoDto(mover = true, abrirReunion = true, crearActividad = false)) }
        return MisAcuerdosDto(total = abiertos.size, vencidos = abiertos.count { it.vencido == true }, acuerdos = abiertos)
    }
}
