import SwiftUI

// MARK: - Las 3 vertientes en el Inicio (maqueta «reestructura por vertientes», 21-12-2026)
//
// Bajo el saludo, como la web `/erp/inicio`: Proyectos, Servicios y Operativo en tres tarjetas iguales, cada una con su
// ícono de color, su nombre y la cifra que no vale cero («3 en obra»), o una frase corta si todavía no hay cifra. Las
// reglas de quién las ve son las de Módulos (`ModulosRules.vertientes`): solo quien lleva Proyectos o Clientes. Comercial
// vive dentro de Operativo, así que aquí no lleva tarjeta propia. Android: `InicioVertientes.kt`.

enum InicioVertientesRules {
    /// La frase corta de la tarjeta cuando no hay cifra que contar.
    static func frase(_ vertiente: ModulosRules.Vertiente) -> String {
        switch vertiente {
        case .proyectos: return "Obra y cotizaciones"
        case .servicios: return "Pólizas y tickets"
        case .comercial: return "Ventas y entregas"
        case .operativo: return "Tareas de la oficina"
        }
    }

    /// La cifra principal: la primera parte que no vale cero de la línea de su área.
    static func cifra(_ linea: String?) -> String? {
        guard let linea else { return nil }
        return CifrasDeVertientes.sinCeros(linea).first
    }

    /// «4 en obra» → «4» y «en obra»: la cifra va grande y su palabra debajo. `nil` si no empieza con un número.
    static func partir(_ cifra: String) -> (numero: String, palabra: String)? {
        guard let corte = cifra.firstIndex(of: " ") else { return nil }
        let numero = String(cifra[..<corte])
        let palabra = cifra[cifra.index(after: corte)...].trimmingCharacters(in: .whitespaces)
        guard let primero = numero.first, primero.isNumber, !palabra.isEmpty else { return nil }
        return (numero, palabra)
    }

    /// Las tarjetas del Inicio: las de Módulos sin Comercial, máximo tres. Quien solo lleva clientes comerciales la ve primero y
    /// en lugar de Operativo.
    static func cuadros(_ todos: [ModulosRules.CuadroVertiente], comercialPrimero: Bool = false) -> [ModulosRules.CuadroVertiente] {
        let fuera: ModulosRules.Vertiente = comercialPrimero ? .operativo : .comercial
        // Sin pantalla que abrir desde Inicio (Clientes no es un módulo extra) no hay tarjeta.
        let quedan = todos.filter { $0.vertiente != fuera && ($0.modulo == nil || $0.modulo?.extra != nil) }
        return Array((quedan.filter { $0.vertiente == .comercial } + quedan.filter { $0.vertiente != .comercial }).prefix(3))
    }
}

struct InicioVertientes: View {
    let extras: [CoreExtraModule]
    let tieneClientes: Bool
    let tieneActividades: Bool
    let refreshToken: Int
    let onAbrir: (CoreExtraModule) -> Void
    let onActividades: () -> Void

    @StateObject private var modelo = ModulosModelo()

    private var cuadros: [ModulosRules.CuadroVertiente] {
        let visibles = ModulosRules.visibles(extras: extras, tieneClientes: tieneClientes)
        return InicioVertientesRules.cuadros(
            ModulosRules.vertientes(visibles: visibles),
            comercialPrimero: ClientSector.soloComercial(SessionStore.shared.currentUser?.email)
        )
    }

    var body: some View {
        let lista = cuadros
        if !lista.isEmpty {
            HStack(alignment: .top, spacing: 8) {
                ForEach(lista) { cuadro in
                    tarjeta(cuadro)
                }
            }
            .task(id: "\(refreshToken)-\(lista.map(\.id).joined(separator: ","))") {
                await modelo.cargarVertientes(lista.map(\.vertiente))
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("inicio-vertientes")
        }
    }

    private func tarjeta(_ cuadro: ModulosRules.CuadroVertiente) -> some View {
        let cifra = InicioVertientesRules.cifra(modelo.cifrasVertientes[cuadro.vertiente]?.linea)
        let partida = cifra.flatMap(InicioVertientesRules.partir)
        let texto = cifra ?? InicioVertientesRules.frase(cuadro.vertiente)
        let forma = RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
        return Button {
            abrir(cuadro)
        } label: {
            VStack(alignment: .leading, spacing: 0) {
                NxIconoTintado(clave: cuadro.vertiente.rawValue, lado: 34)
                    .padding(.bottom, 8)
                Text(cuadro.vertiente.titulo)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                if let partida {
                    // Maqueta v4: la cifra manda y su palabra va debajo.
                    Text(partida.numero)
                        .font(NxFont.titulo(26, relativeTo: .title))
                        .monospacedDigit()
                        .foregroundStyle(cuadro.tintaTexto)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(partida.palabra)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                } else {
                    Text(texto)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 2)
                }
                Spacer(minLength: 0)
            }
            .multilineTextAlignment(.leading)
            .padding(12)
            .frame(maxWidth: .infinity, minHeight: 124, alignment: .topLeading)
            .background { NxVidrioFondo(forma: forma) }
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(cuadro.vertiente.titulo), \(texto)")
        .accessibilityHint("Abre \(cuadro.vertiente.titulo)")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("inicio-vertiente-\(cuadro.vertiente.rawValue)")
    }

    private func abrir(_ cuadro: ModulosRules.CuadroVertiente) {
        NxHaptics.tick()
        OperativoRules.areaPedida = OperativoRules.area(deTarjeta: cuadro.vertiente)
        if let extra = cuadro.modulo?.extra {
            onAbrir(extra)
        } else {
            onActividades()
        }
    }
}
