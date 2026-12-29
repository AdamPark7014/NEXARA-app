import SwiftUI

// MARK: - «Cómo va cada puesto» en el Inicio de dirección (Adam, 21-12-2026)
//
// «Métele muchísimo a la vista del CEO… que vean cómo van con base a sus compañeros». Dirección ve los dos rangos del
// ranking (`GET desempeno?grupo=`): los cinco primeros, seguidos, y «Ver completo» para desplegar ahí mismo a todos los
// del rango, también a quien aún no tiene lugar (Adam, 27-12: «aquí se salta lugares… no enseña todos»).
// La regla (quién tiene lugar, el orden) vive en la API; aquí solo se elige qué filas se enseñan.

enum InicioRankingReglas {
    static let aLaVista = 5

    /// Cerrado, los primeros con lugar y seguidos; completo, todos: primero quien tiene lugar y luego quien aún no.
    static func filas(_ ranking: DesempenoRanking, completo: Bool) -> [DesempenoFila] {
        let con = ranking.filas.filter { $0.lugar != nil }
        guard completo else { return Array(con.prefix(aLaVista)) }
        return con + ranking.filas.filter { $0.lugar == nil }
    }

    /// «Ver completo · 14 personas»; `nil` si ya se ven todas.
    static func botonCompleto(_ ranking: DesempenoRanking, completo: Bool) -> String? {
        let total = ranking.filas.count
        guard total > filas(ranking, completo: false).count else { return nil }
        if completo { return "Ver menos" }
        return total == 1 ? "Ver completo · 1 persona" : "Ver completo · \(total) personas"
    }

    /// Cuántas actividades medidas le faltan para tener lugar; `nil` si ya lo tiene.
    static func faltan(_ f: DesempenoFila, minimo: Int) -> String? {
        let n = minimo - f.resumen.medidas
        guard f.lugar == nil, n > 0 else { return nil }
        return n == 1 ? "falta 1" : "faltan \(n)"
    }

    /// «12 de 14 a tiempo · 1 no cumplida».
    static func detalle(_ r: DesempenoResumen) -> String {
        if r.medidas == 0 {
            if r.noCumplidas == 0 { return "Sin actividades medidas esta semana" }
            return r.noCumplidas == 1 ? "1 no cumplida" : "\(r.noCumplidas) no cumplidas"
        }
        let aTiempo = r.alto + r.enTiempo
        var texto = "\(aTiempo) de \(r.medidas) a tiempo"
        if r.noCumplidas == 1 { texto += " · 1 no cumplida" }
        if r.noCumplidas > 1 { texto += " · \(r.noCumplidas) no cumplidas" }
        return texto
    }

    /// El nombre corto del chip: «Campo y soporte» → «Campo».
    static func chip(_ grupo: DesempenoGrupo) -> String {
        switch grupo.id {
        case "campo": return "Campo y soporte"
        case "mandos": return "Administración y mandos"
        default: return grupo.titulo
        }
    }
}

@MainActor
final class InicioRankingModelo: ObservableObject {
    @Published var grupo = "campo"
    @Published private(set) var ranking: DesempenoRanking?
    @Published private(set) var fallo = false

    func cargar() async {
        let rango = DesempenoRules.periodoDe(.semana, DesempenoRules.hoyMx())
        do {
            ranking = try await DesempenoRepository.ranking(desde: rango.desde, hasta: rango.hasta, grupo: grupo)
            fallo = false
        } catch {
            // Sin ranking (403 o red) la sección no sale: el resto del Inicio sigue igual.
            guard !Task.isCancelled else { return }
            if let ranking { grupo = ranking.grupo } else { fallo = true }
        }
    }
}

struct InicioRankingPuestos: View {
    let refreshToken: Int
    let onAbrir: (() -> Void)?
    let onPersona: (Int) -> Void

    @StateObject private var modelo = InicioRankingModelo()
    @State private var completo = false

    private struct Clave: Equatable { let grupo: String; let token: Int }

    var body: some View {
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .task(id: Clave(grupo: modelo.grupo, token: refreshToken)) { await modelo.cargar() }
            if let ranking = modelo.ranking {
                let filas = InicioRankingReglas.filas(ranking, completo: completo)
                let boton = InicioRankingReglas.botonCompleto(ranking, completo: completo)
                let pie = completo && filas.contains { $0.lugar == nil }
                    ? "Para tener lugar hacen falta \(ranking.minimoMedidas) actividades medidas en la semana." : nil
                NxSeccionMaqueta("Cómo va cada puesto", accion: onAbrir == nil ? nil : "Desempeño",
                                 identificador: "inicio-ranking", onAccion: onAbrir) {
                    chips(ranking)
                    NxAgrupada(pie: pie, vidrio: true) {
                        if filas.isEmpty {
                            Text("Aún nadie junta \(ranking.minimoMedidas) actividades medidas esta semana.")
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.muted)
                                .padding(14)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                            if i > 0 { NxAgrupadaDivisor() }
                            Button { onPersona(fila.persona.id) } label: { filaVista(fila, minimo: ranking.minimoMedidas) }
                                .buttonStyle(.plain)
                        }
                        if let boton {
                            NxAgrupadaDivisor()
                            Button {
                                NxHaptics.tick()
                                completo.toggle()
                            } label: {
                                Text(boton)
                                    .font(NxV2Type.secundarioFuerte)
                                    .foregroundStyle(NxColors.brandText)
                                    .frame(maxWidth: .infinity, minHeight: 48)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("inicio-ranking-completo")
                        }
                    }
                }
            }
        }
    }

    private func chips(_ ranking: DesempenoRanking) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(ranking.grupos) { g in
                    let activo = g.id == modelo.grupo
                    Button {
                        guard !activo else { return }
                        NxHaptics.tick()
                        modelo.grupo = g.id
                    } label: {
                        Text(InicioRankingReglas.chip(g))
                            .font(NxFont.fijo(size: 13, weight: .semibold))
                            .foregroundStyle(activo ? NxColors.surface : NxColors.fg2)
                            .padding(.horizontal, 12)
                            .frame(height: 32)
                            .background(activo ? NxColors.fg : NxColors.card.opacity(0.7), in: Capsule())
                            .overlay(Capsule().stroke(activo ? Color.clear : NxColors.borderSubtle, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(activo ? .isSelected : [])
                }
            }
            .padding(.horizontal, 2)
        }
    }

    private func filaVista(_ fila: DesempenoFila, minimo: Int) -> some View {
        let nivel = fila.resumen.nivel
        let faltan = InicioRankingReglas.faltan(fila, minimo: minimo)
        let color: Color
        if fila.lugar == nil { color = NxColors.muted } else if nivel == "BAJO" { color = NxColors.dangerText } else if nivel == "ALTO" { color = NxColors.successText } else { color = NxColors.fg }
        // Lo que aún no cuenta no se califica: sin lugar no hay índice.
        let indice = fila.lugar == nil ? "—" : fila.resumen.indice.map(String.init) ?? "—"
        let lectura = fila.lugar.map { "Lugar \($0), \(fila.persona.nombre), índice \(indice)" }
            ?? ["Sin lugar", fila.persona.nombre, faltan].compactMap { $0 }.joined(separator: ", ")
        return HStack(spacing: 10) {
            medalla(fila.lugar)
            NxFilaMaqueta(
                .persona(nombre: fila.persona.nombre, url: fila.persona.avatarUrl, punto: nil),
                titulo: fila.persona.nombre,
                subtitulo: InicioRankingReglas.detalle(fila.resumen)
            ) {
                NxValorFila(valor: indice, nota: fila.lugar == nil ? faltan : "índice", color: color)
            }
            .padding(.leading, -14)
        }
        .padding(.leading, 14)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(lectura)
    }

    private func medalla(_ lugar: Int?) -> some View {
        let fondo: Color
        switch lugar {
        case 1: fondo = Color(red: 0.88, green: 0.64, blue: 0.13)
        case 2: fondo = Color(red: 0.60, green: 0.65, blue: 0.71)
        case 3: fondo = Color(red: 0.76, green: 0.49, blue: 0.29)
        default: fondo = NxColors.borderSubtle
        }
        return Text(lugar.map(String.init) ?? "–")
            .font(NxFont.fijo(size: 11, weight: .bold))
            .monospacedDigit()
            .foregroundStyle((lugar ?? 99) <= 3 ? Color.white : NxColors.fg2)
            .frame(width: 22, height: 22)
            .background(fondo, in: Circle())
            .accessibilityHidden(true)
    }
}
