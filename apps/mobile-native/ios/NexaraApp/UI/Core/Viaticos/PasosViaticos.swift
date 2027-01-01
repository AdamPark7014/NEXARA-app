import SwiftUI

/// El orden de un viático, en cinco pasos (Adam, 24-12-2026: «no deja claro el esquema y la secuencia»): los mismos pasos, en
/// el mismo orden y con las mismas palabras que `apps/web/lib/viaticos-pasos.ts` y `PasosViaticosRules.kt`.
enum PasosViaticosRules {
    enum Paso: Int, CaseIterable, Identifiable {
        case autorizar = 1, depositar, comprobar, revisar, cerrado

        var id: Int { rawValue }
        var numero: Int { rawValue }

        var titulo: String {
            switch self {
            case .autorizar: return "Por aprobar"
            case .depositar: return "Por depositar"
            case .comprobar: return "Por comprobar"
            case .revisar: return "Tickets por revisar"
            case .cerrado: return "Cerrados"
            }
        }

        var quien: String {
            switch self {
            case .autorizar: return "Encargado de proyectos y luego Dirección"
            case .depositar, .revisar: return "Administración"
            case .comprobar: return "Quien gastó sube sus tickets"
            case .cerrado: return "Comprobados o rechazados"
            }
        }
    }

    /// Quién mira: lo que decide si un paso le toca.
    struct Quien: Equatable {
        var id: Int?
        var puedeAutorizar = false
        var puedeDepositar = false
        var revisaTickets = false
    }

    /// En qué pasos está. Normalmente uno; dos si faltan tickets y los que ya subió esperan revisión.
    static func de(_ v: Viatico) -> [Paso] {
        let enRevision = (v.liquidacion?.ticketsEnRevision ?? 0) + (v.liquidacion?.ticketsSinConfirmar ?? 0) > 0
        switch v.estatus {
        case "Rechazado", "Cancelado": return [.cerrado]
        case "Aprobado": return enRevision ? [.depositar, .revisar] : [.depositar]
        case "Pagado":
            let va = ViaticosBandeja.comprobacion(v)
            if va == "FALTA" { return enRevision ? [.comprobar, .revisar] : [.comprobar] }
            return enRevision || va == "EN_REVISION" ? [.revisar] : [.cerrado]
        default: return [.autorizar]
        }
    }

    private static func esMio(_ v: Viatico, _ quien: Quien) -> Bool {
        guard let yo = quien.id else { return false }
        return (v.usuario?.id ?? v.usuarioId) == yo
    }

    /// Si en ese paso le toca a quien mira. Nadie revisa sus propios tickets.
    static func teTocaEn(_ v: Viatico, _ paso: Paso, _ quien: Quien) -> Bool {
        guard de(v).contains(paso) else { return false }
        switch paso {
        // La API dice por viático si te toca (39e719eab); sin ese dato, el permiso general y «Pendiente».
        case .autorizar: return v.puedeDecidir?.aprobar ?? (quien.puedeAutorizar && v.estatus == "Pendiente")
        case .depositar: return quien.puedeDepositar
        case .comprobar: return esMio(v, quien)
        case .revisar: return quien.revisaTickets && !esMio(v, quien)
        case .cerrado: return false
        }
    }

    /// El dinero que se mueve en ese paso, en centavos: lo pedido, lo que falta depositar, lo que falta comprobar, lo que
    /// espera revisión.
    static func montoEn(_ v: Viatico, _ paso: Paso) -> Int {
        switch paso {
        case .autorizar: return v.solicitadoCentavos
        case .depositar: return v.porDepositar.map { Dinero.deApi($0) } ?? v.vigenteCentavos
        case .comprobar: return v.liquidacion?.faltaComprobar.map { Dinero.deApi($0) } ?? v.vigenteCentavos
        case .revisar: return v.liquidacion?.enRevisionCentavos ?? 0
        case .cerrado:
            guard v.estaPagado else { return 0 }
            let comprobado = v.comprobadoCentavos ?? 0
            return comprobado > 0 ? comprobado : v.vigenteCentavos
        }
    }

    struct Resumen: Equatable, Identifiable {
        let paso: Paso
        let cuantos: Int
        let centavos: Int
        let teTocan: Int

        var id: Int { paso.rawValue }

        /// De quién es el paso o, si a quien mira le toca algo, cuántos.
        var detalle: String {
            switch teTocan {
            case 0: return cuantos == 0 ? "Nada por ahora" : paso.quien
            case 1: return "Te toca 1"
            default: return "Te tocan \(teTocan)"
            }
        }
    }

    static func resumen(_ lista: [Viatico], _ quien: Quien) -> [Resumen] {
        Paso.allCases.map { p in
            let suyos = lista.filter { de($0).contains(p) }
            return Resumen(
                paso: p,
                cuantos: suyos.count,
                centavos: suyos.reduce(0) { $0 + montoEn($1, p) },
                teTocan: suyos.filter { teTocaEn($0, p, quien) }.count
            )
        }
    }

    /// Solo los pasos con algo (o el que se está viendo): cinco renglones en cero empujaban lo propio fuera de la pantalla.
    /// A quien deposita su paso se le dice aunque esté en cero: sin él no sabía si no había nada o si no se cargó.
    static func visibles(_ resumen: [Resumen], elegido: Paso?, deposita: Bool = false) -> [Resumen] {
        resumen.filter { $0.cuantos > 0 || $0.paso == elegido || (deposita && $0.paso == .depositar) }
    }

    /// Con qué paso abre la pantalla: el primero que espera a quien mira; si nada espera, todos.
    static func inicial(_ resumen: [Resumen]) -> Paso? { resumen.first { $0.teTocan > 0 }?.paso }

    /// Contabilidad no pide ni recibe solicitudes: sin nada propio ni tickets por revisar, lo suyo es el reporte y no «Míos» vacío.
    static func abreEnReporte(mios: [Viatico], delEquipo: [Viatico], ticketsPorRevisar: Int) -> Bool {
        mios.isEmpty && delEquipo.isEmpty && ticketsPorRevisar == 0
    }

    /// Si la pantalla abre en «Solicitudes»: algo de los demás le espera a quien mira, o lo suyo está vacío y lo de su gente no.
    static func abreEnSolicitudes(mios: [Viatico], delEquipo: [Viatico], _ quien: Quien) -> Bool {
        inicial(resumen(delEquipo, quien)) != nil || (mios.isEmpty && !delEquipo.isEmpty)
    }

    /// Los de un paso (todos sin paso), primero los que le tocan a quien mira.
    static func enPaso(_ lista: [Viatico], _ paso: Paso?, _ quien: Quien) -> [Viatico] {
        guard let paso else { return lista }
        let suyos = lista.filter { de($0).contains(paso) }
        return suyos.filter { teTocaEn($0, paso, quien) } + suyos.filter { !teTocaEn($0, paso, quien) }
    }

    /// Estados que repiten el nombre del paso: «Por autorizar · Por aprobar» decía lo mismo dos veces.
    static let yaLoDiceElPaso: Set<String> = ["Por aprobar", "Por depositar", "Falta comprobar"]

    /// «Por comprobar»: en qué va un viático. Sin «Paso 3 de 5», que no casaba con los pasos dibujados en su detalle.
    static func enQueVa(_ v: Viatico) -> String {
        let paso = de(v).first ?? .autorizar
        return paso == .cerrado ? "Cerrado" : paso.titulo
    }

    /// Un color por paso, el mismo en la lista y en el detalle: «Por comprobar» salía ámbar en una y verde en el otro.
    static func tono(_ v: Viatico, cerrado: NxTone) -> NxTone {
        switch de(v).first ?? .autorizar {
        case .autorizar, .comprobar, .revisar: return .warning
        case .depositar: return .info
        case .cerrado: return cerrado
        }
    }

    /// A qué se carga, con su nombre: lo manda resuelto la API nueva; con una anterior, la actividad.
    static func cargo(_ v: Viatico) -> String {
        for nombre in [v.cargo?.nombre, v.actividad?.anNumber] {
            let limpio = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !limpio.isEmpty { return limpio }
        }
        return "Operativo"
    }

    static func vacio(_ paso: Paso?) -> String {
        switch paso {
        case .none: return "Tu equipo no tiene viáticos."
        case .autorizar?: return "Nada espera autorización."
        case .depositar?: return "Nada por depositar."
        case .comprobar?: return "Todos ya subieron sus tickets."
        case .revisar?: return "No hay tickets por revisar."
        case .cerrado?: return "Todavía no hay viáticos cerrados."
        }
    }

    /// Lo comprobado este mes y los pasajes que apuntaron los traslados de hoy, en una línea; `nil` si no hay nada.
    static func pie(_ lista: [Viatico], ahora: Date = NxClock.now) -> String? {
        let c = ViaticosBandeja.cifras(lista, ahora: ahora)
        var partes: [String] = []
        if c.comprobadoMes > 0 { partes.append("Comprobado en \(c.mes): \(Dinero.pesos(c.comprobadoMes))") }
        if c.trasladosHoy > 0 { partes.append("Pasajes de traslados hoy: \(Dinero.pesos(c.pasajesHoy))") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }
}

/// La secuencia de un viático a la vista: cinco pasos numerados, cuántos hay en cada uno, cuánto suman y de quién es. Se toca
/// un paso para ver solo los suyos; se vuelve a tocar para verlos todos. Espejo de `PasosViaticos.tsx` y `PasosViaticos.kt`.
struct PasosViaticosVista: View {
    let resumen: [PasosViaticosRules.Resumen]
    let elegido: PasosViaticosRules.Paso?
    var pie: String? = nil
    let onElegir: (PasosViaticosRules.Paso?) -> Void

    var body: some View {
        NxAgrupada(pie: pie, vidrio: true) {
            ForEach(resumen) { r in
                fila(r)
                if r.paso != resumen.last?.paso { NxAgrupadaDivisor() }
            }
        }
        .accessibilityIdentifier("viaticos-pasos")
    }

    private func fila(_ r: PasosViaticosRules.Resumen) -> some View {
        let activo = r.paso == elegido
        let toca = r.teTocan > 0
        let dinero = r.centavos > 0 ? Dinero.pesos(r.centavos) : nil
        return Button {
            NxHaptics.tick()
            onElegir(activo ? nil : r.paso)
        } label: {
            HStack(spacing: 12) {
                // Un punto, no el número del paso: junto a «1» y «Te toca 1» se leía como otra cantidad.
                // Sin nada que le toque a quien mira no se aparta su lugar: el hueco parecía un icono que no cargó.
                if resumen.contains(where: { $0.teTocan > 0 }) {
                    Circle()
                        .fill(activo || toca ? NxColors.brandDeep : Color.clear)
                        .frame(width: 10, height: 10)
                        .frame(width: 24, height: 24)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(r.paso.titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text(r.detalle)
                        .font(toca ? NxType.bodySmall.weight(.semibold) : NxType.bodySmall)
                        .foregroundStyle(toca ? NxColors.brandText : NxColors.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 1) {
                    Text("\(r.cuantos)")
                        .font(NxFont.fijo(size: 17, weight: .bold).monospacedDigit())
                        .foregroundStyle(r.cuantos == 0 ? NxColors.muted : NxColors.fg)
                    if let dinero {
                        Text(dinero)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(activo ? NxColors.brandText.opacity(0.10) : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(["\(r.paso.titulo): \(r.cuantos)", dinero, r.detalle].compactMap { $0 }.joined(separator: ". "))
        .accessibilityAddTraits(activo ? [.isButton, .isSelected] : .isButton)
        .accessibilityIdentifier("viaticos-paso-\(r.paso.numero)")
    }
}
