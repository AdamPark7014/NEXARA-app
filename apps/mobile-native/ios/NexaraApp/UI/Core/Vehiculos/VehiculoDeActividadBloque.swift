import SwiftUI

/// Reglas del bloque «Vehículo» del detalle de una actividad (`GET vehicles/por-actividad/:id`). Espejo de
/// `apps/web/components/vehiculos/VehiculoDeActividad.tsx` y del `VehiculoDeActividadBloque.kt` de Android. La API
/// decide qué ve cada rol (los montos solo dirección y la gestora): aquí no se recalcula nada, solo se dice con
/// palabras. Todo es puro y se prueba sin pantalla.
enum VehiculoDeActividadRules {

    /// Sin unidad no hay bloque: una actividad que no usó vehículo no pinta nada ni deja un hueco.
    static func hayQueMostrar(_ usos: [UsoVehiculoActividad]?) -> Bool {
        !(usos ?? []).isEmpty
    }

    static func sigueFuera(_ uso: UsoVehiculoActividad) -> Bool { uso.sigueFuera }

    /// «En uso», «Devuelto» (como la web y Android) o el estado tal cual si todavía no salió.
    static func estadoTexto(_ uso: UsoVehiculoActividad) -> String {
        if sigueFuera(uso) { return FlotillaRules.textoEnUso }
        if uso.devolucion != nil { return FlotillaRules.textoDevuelto }
        return limpio(uso.estatus) ?? "Sin salida"
    }

    /// «En uso» siempre en el verde de marca.
    static func estadoTono(_ uso: UsoVehiculoActividad) -> NxTone {
        if sigueFuera(uso) { return .brand }
        if uso.devolucion != nil { return .success }
        return .neutral
    }

    static func unidadTexto(_ uso: UsoVehiculoActividad) -> String {
        limpio(uso.unidad?.nombre) ?? "Unidad"
    }

    static func placasTexto(_ uso: UsoVehiculoActividad) -> String? {
        limpio(uso.unidad?.placas)
    }

    /// Quien responde por la unidad: el encargado y, si no hay, quien la pidió.
    static func respondeTexto(_ uso: UsoVehiculoActividad) -> String {
        limpio(uso.encargado?.nombre) ?? limpio(uso.solicitante?.nombre) ?? "—"
    }

    /// «4 dic, 09:30 · 48,215 km»; «—» si no hay hora.
    static func momentoTexto(en: String?, km: Int?, ahora: Date = NxClock.now) -> String {
        guard let hora = FlotillaRules.fechaHora(iso: en, ahora: ahora) else { return "—" }
        return [hora, CapturaGuiadaRules.kmTexto(km)].compactMap { $0 }.joined(separator: " · ")
    }

    static func salidaTexto(_ uso: UsoVehiculoActividad, ahora: Date = NxClock.now) -> String {
        momentoTexto(en: uso.salida?.en, km: uso.salida?.km, ahora: ahora)
    }

    /// El regreso hecho o, si falta, el previsto («Previsto 4 dic, 18:00»).
    static func regresoTexto(_ uso: UsoVehiculoActividad, ahora: Date = NxClock.now) -> String {
        if let devolucion = uso.devolucion {
            return momentoTexto(en: devolucion.en, km: devolucion.km, ahora: ahora)
        }
        if let previsto = FlotillaRules.fechaHora(iso: uso.regresoPrevisto, ahora: ahora) {
            return "Previsto \(previsto)"
        }
        return "—"
    }

    /// «120 km de 130 km esperados»; sin km recorridos, «—».
    static func recorridoTexto(_ uso: UsoVehiculoActividad) -> String {
        guard let recorridos = CapturaGuiadaRules.kmTexto(uso.kmRecorridos) else { return "—" }
        if let esperados = CapturaGuiadaRules.kmTexto(uso.kmEsperados) {
            return "\(recorridos) de \(esperados) esperados"
        }
        return recorridos
    }

    /// El costo del viaje solo llega a quien puede verlo; `nil` = no se enseña.
    static func costoViajeTexto(_ uso: UsoVehiculoActividad) -> String? {
        guard let costo = uso.costoViaje, costo.isFinite, costo >= 0 else { return nil }
        return Dinero.pesos(Dinero.deApi(costo))
    }

    /// Los avisos de km del servidor, ya en español.
    static func avisosKm(_ uso: UsoVehiculoActividad) -> [String] {
        (uso.alertasKm ?? []).compactMap { limpio($0.mensaje) }
    }

    static func danosPorRevisar(_ uso: UsoVehiculoActividad) -> Int { uso.danos?.propuestos ?? 0 }

    static func danosConfirmados(_ uso: UsoVehiculoActividad) -> Int { uso.danos?.confirmados ?? 0 }

    static func danosPorRevisarTexto(_ cantidad: Int) -> String {
        cantidad == 1 ? "1 daño por revisar" : "\(cantidad) daños por revisar"
    }

    static func danosConfirmadosTexto(_ cantidad: Int) -> String {
        cantidad == 1 ? "1 confirmado" : "\(cantidad) confirmados"
    }

    /// «2 incidencias · $3,500.00» (el monto solo si la API lo manda).
    static func incidenciasTexto(_ uso: UsoVehiculoActividad) -> String? {
        let cantidad = (uso.incidencias ?? []).count
        guard cantidad > 0 else { return nil }
        let base = cantidad == 1 ? "1 incidencia" : "\(cantidad) incidencias"
        if let costo = uso.costoIncidencias, costo.isFinite, costo >= 0 {
            return "\(base) · \(Dinero.pesos(Dinero.deApi(costo)))"
        }
        return base
    }

    static func tieneDanosOIncidencias(_ uso: UsoVehiculoActividad) -> Bool {
        danosPorRevisar(uso) > 0 || danosConfirmados(uso) > 0 || !(uso.incidencias ?? []).isEmpty
    }

    static let recordatorioFuera = "La unidad sigue en uso. Al terminar, usa «Registrar regreso», con sus fotos, en Más › Vehículos."

    /// Con el botón a la vista no hace falta decir a dónde ir (Android `RECORDATORIO_FUERA_CON_BOTON`).
    static let recordatorioFueraConBoton = "La unidad sigue en uso. Al terminar, registra el regreso con sus fotos."

    /// La unidad sigue fuera y quien mira responde por ella (encargado o, si no hay, solicitante): a los demás, solo el aviso.
    static func puedeRegistrarRegreso(_ uso: UsoVehiculoActividad, miId: Int?) -> Bool {
        guard let miId, sigueFuera(uso), let responde = uso.encargado?.id ?? uso.solicitante?.id else { return false }
        return responde == miId
    }

    private static func limpio(_ texto: String?) -> String? {
        guard let t = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }
}

/// Lo que pide el detalle de la actividad: los usos de unidad de esta actividad. Vacío cuando el interruptor
/// `vehiculos.captura_guiada` está apagado (nada nuevo se enseña), cuando no hubo unidad, cuando la persona no puede
/// verlos (403) o cuando no hay señal: el bloque se esconde solo y nunca estorba el detalle.
enum VehiculoDeActividadCarga {
    static func usos(activityId: Int) async -> [UsoVehiculoActividad] {
        guard await CapturaGuiadaInterruptor.shared.activa() else { return [] }
        do {
            return try await CapturaGuiadaRepository.shared.porActividad(activityId).usos ?? []
        } catch {
            return []
        }
    }
}

/// El bloque «Vehículo» dentro del detalle de una actividad: la unidad que se usó, de la salida al regreso. No se
/// pinta nada (ni un hueco) si no hubo unidad. Quien lo abre le pasa los usos ya leídos (`VehiculoDeActividadCarga`).
struct VehiculoDeActividadBloque: View {
    let usos: [UsoVehiculoActividad]

    var body: some View {
        if VehiculoDeActividadRules.hayQueMostrar(usos) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSectionHeader(title: "Vehículo", subtitle: "La unidad de esta actividad, de la salida al regreso.")
                    .padding(.top, NxSpacing.listGap)
                ForEach(usos) { uso in
                    TarjetaDeUso(uso: uso)
                }
            }
        }
    }
}

/// Un uso de unidad: nombre y placas con su estado, los datos de la salida al regreso, los avisos de km y los daños.
private struct TarjetaDeUso: View {
    let uso: UsoVehiculoActividad

    private var conBoton: Bool {
        let usuario = SessionStore.shared.currentUser
        let miId = usuario.flatMap { Int($0.id) }
        return VehiculoDeActividadRules.puedeRegistrarRegreso(uso, miId: miId) && CoreNavigation.canOpenExtra(usuario, .vehiculos)
    }

    var body: some View {
        let avisos = VehiculoDeActividadRules.avisosKm(uso)
        let porRevisar = VehiculoDeActividadRules.danosPorRevisar(uso)
        let confirmados = VehiculoDeActividadRules.danosConfirmados(uso)
        let incidencias = VehiculoDeActividadRules.incidenciasTexto(uso)
        NxPanelShell(spacing: NxSpacing.xs) {
            HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(VehiculoDeActividadRules.unidadTexto(uso))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    if let placas = VehiculoDeActividadRules.placasTexto(uso) {
                        Text(placas)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: VehiculoDeActividadRules.estadoTexto(uso), tone: VehiculoDeActividadRules.estadoTono(uso))
            }
            .padding(.bottom, NxSpacing.xs)

            DatoDeUso(etiqueta: "Responde", valor: VehiculoDeActividadRules.respondeTexto(uso))
            DatoDeUso(etiqueta: "Salida", valor: VehiculoDeActividadRules.salidaTexto(uso))
            DatoDeUso(etiqueta: "Regreso", valor: VehiculoDeActividadRules.regresoTexto(uso))
            DatoDeUso(etiqueta: "Recorrido", valor: VehiculoDeActividadRules.recorridoTexto(uso))
            if let costo = VehiculoDeActividadRules.costoViajeTexto(uso) {
                DatoDeUso(etiqueta: "Costo del viaje", valor: costo)
            }

            if !avisos.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(Array(avisos.enumerated()), id: \.offset) { _, aviso in
                        Text(aviso)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.top, NxSpacing.xs)
            }

            if VehiculoDeActividadRules.tieneDanosOIncidencias(uso) {
                HStack(spacing: 8) {
                    if porRevisar > 0 {
                        NxStatusChip(text: VehiculoDeActividadRules.danosPorRevisarTexto(porRevisar), tone: .warning)
                    }
                    if confirmados > 0 {
                        NxStatusChip(text: VehiculoDeActividadRules.danosConfirmadosTexto(confirmados), tone: .danger)
                    }
                    if let incidencias {
                        Text(incidencias)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.top, NxSpacing.xs)
            }

            if VehiculoDeActividadRules.sigueFuera(uso) {
                Text(conBoton ? VehiculoDeActividadRules.recordatorioFueraConBoton : VehiculoDeActividadRules.recordatorioFuera)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, NxSpacing.xs)
                if conBoton {
                    NxPrimaryButton("Registrar regreso", systemImage: "car") {
                        DeepLinkCoordinator.shared.ingest(destination: .core(CoreLink(module: .actividades, extra: .vehiculos)))
                    }
                    .padding(.top, NxSpacing.xs)
                }
            }
        }
    }
}

/// «Etiqueta · valor»: la etiqueta chica a la izquierda y el valor, alineado a la derecha, que puede crecer.
private struct DatoDeUso: View {
    let etiqueta: String
    let valor: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 16) {
            Text(etiqueta)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .frame(minWidth: 88, alignment: .leading)
            Text(valor)
                .font(NxType.bodyLarge.monospacedDigit())
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .frame(minHeight: 36)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(etiqueta): \(valor)")
    }
}
