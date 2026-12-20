import SwiftUI

// MARK: - Pantalla de módulo compacta (Ola 1 del rediseño, 19-12-2026)
//
// Adam calificó la app en 2/10: «los módulos se ven excesivamente equis». La receta de una pantalla de módulo:
//  1. Título GRANDE nativo con la tinta del módulo (`nxBrandNavBar(…, modulo:)`), igual que las pestañas.
//  2. Búsqueda del sistema (`nxBuscar`): vive bajo el título y se esconde hasta que se jala la lista; ya no es una caja
//     de 44 pt que empuja la primera fila bajo el pliegue.
//  3. UNA sola fila de filtros (pestañas subrayadas o chips) fija bajo la barra (`nxEncabezadoFijo`), no dentro del scroll
//     ni apilada con otra.
//  4. Cifras solo si no son cero, en UNA línea de texto (`NxCifrasEnLinea`), no cuatro cajas.
//  5. La primera fila de la lista a la vista en un iPhone chico.
// Aplicada a Viáticos, Gastos, Proyectos y Herramientas (Ola 1), a Cotizaciones, Vehículos, Nómina y Desempeño (Ola 2) y a
// Almacén y Aprobaciones (Ronda 3).

enum NxModuloCompacto {
    /// Claves (`CoreExtraModule.rawValue`) de los módulos cuya raíz ya sigue la receta y por eso abre con título grande.
    /// Los demás siguen con la barra compacta hasta que se conviertan (un título grande sobre una pantalla que apila su
    /// cabecera fuera del scroll no se encoge y se come ~50 pt para siempre).
    static let conTituloGrande: Set<String> = [
        CoreExtraModule.viaticos.rawValue,
        CoreExtraModule.gastos.rawValue,
        CoreExtraModule.proyectos.rawValue,
        CoreExtraModule.herramientas.rawValue,
        // Ola 2 (19-12-2026):
        CoreExtraModule.cotizaciones.rawValue,
        CoreExtraModule.vehiculos.rawValue,
        CoreExtraModule.pagosEmpleados.rawValue,
        CoreExtraModule.kpisEquipo.rawValue,
        // Ronda 3 (19-12-2026): sus pestañas ya van fijas (`nxEncabezadoFijo`) o no existen; el título deja de ser el compacto
        // con ícono que ningún otro módulo usaba.
        CoreExtraModule.almacen.rawValue,
        CoreExtraModule.aprobaciones.rawValue,
    ]

    static func usaTituloGrande(_ clave: String) -> Bool { conTituloGrande.contains(clave) }
}

/// Una cifra de la línea de resumen. Las que valen cero NO se arman: quien llama solo agrega las que importan.
struct NxCifraEnLinea: Identifiable {
    let id: String
    /// «2», «$1,200».
    let valor: String
    /// Lo que cuenta la cifra: «esperan tu visto bueno».
    let etiqueta: String
    /// Resalta el valor en ámbar: algo pide una acción de quien mira.
    var pideAccion: Bool = false
}

/// Las cifras de una pantalla en UNA línea de texto («2 esperan tu visto bueno · $1,200 por comprobar»). Sin cifras (lista
/// vacía) no dibuja nada y no deja hueco.
struct NxCifrasEnLinea: View {
    let cifras: [NxCifraEnLinea]

    var body: some View {
        if !cifras.isEmpty {
            composicion
                .font(NxType.bodySmall)
                .foregroundColor(NxColors.fg2)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityElement(children: .combine)
        }
    }

    private var composicion: Text {
        var texto = Text("")
        for (indice, cifra) in cifras.enumerated() {
            if indice > 0 { texto = texto + Text("  ·  ") }
            let valor = Text(cifra.valor)
                .fontWeight(.semibold)
                .foregroundColor(cifra.pideAccion ? NxColors.warningText : NxColors.fg)
            texto = texto + valor + Text(" " + cifra.etiqueta)
        }
        return texto
    }
}

/// `.searchable` con interruptor: en una pantalla con varias vistas (Herramientas) la búsqueda solo existe donde filtra algo.
private struct NxBuscarSiAplica: ViewModifier {
    let aplica: Bool
    @Binding var texto: String
    let prompt: String

    @ViewBuilder
    func body(content: Content) -> some View {
        if aplica {
            content.searchable(text: $texto, placement: .navigationBarDrawer(displayMode: .automatic), prompt: prompt)
        } else {
            content
        }
    }
}

extension View {
    /// La búsqueda nativa del sistema para una lista de módulo: bajo el título grande y escondida hasta que se jala la
    /// lista (`automatic`). Va aplicada a la pantalla DENTRO de un `NavigationStack`. El texto lo filtra la pantalla.
    /// `aplica: false` la quita (la vista de ahora no tiene qué buscar).
    func nxBuscar(_ texto: Binding<String>, prompt: String, aplica: Bool = true) -> some View {
        modifier(NxBuscarSiAplica(aplica: aplica, texto: texto, prompt: prompt))
    }

    /// Fija `encabezado` (pestañas, fila de filtros) justo bajo la barra de navegación. A diferencia de apilarlo en un
    /// `VStack` sobre el `ScrollView`, deja al scroll tocando la barra y el título grande se encoge con él.
    func nxEncabezadoFijo<Encabezado: View>(@ViewBuilder _ encabezado: () -> Encabezado) -> some View {
        let fijo = encabezado()
        return safeAreaInset(edge: .top, spacing: 0) {
            fijo
                .frame(maxWidth: .infinity)
                .background(NxColors.surface)
        }
    }
}
