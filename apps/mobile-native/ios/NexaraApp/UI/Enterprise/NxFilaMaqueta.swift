import SwiftUI

// MARK: - El «lenguaje de lista» de la maqueta aprobada (Adam, 21-12-2026: «Exacto de eso hablo»)
//
// Toda la app habla igual: listas agrupadas; cada fila con su dibujo de color en un cuadro TINTADO (o la foto de la
// persona), título y una línea abajo, y la cifra a la derecha. Espaciado compacto: nada de tarjetas grandotas.

/// El tinte suave del cuadro de cada dibujo (el mismo de la maqueta y de `NxFilaMaqueta.kt`).
enum NxIconoTinte {
    static func color(_ clave: String) -> Color {
        let nombre = NxIconoColor.dibujo(clave) ?? clave
        let (r, g, b, a): (Double, Double, Double, Double)
        switch nombre {
        case "barras", "asistencia", "maleta", "cotizaciones", "chat", "herramientas", "comercial": (r, g, b, a) = (59, 125, 216, 0.11)
        case "servicios", "reuniones": (r, g, b, a) = (124, 98, 201, 0.12)
        case "operativo", "vehiculo", "comida": (r, g, b, a) = (240, 138, 60, 0.13)
        case "aprobaciones", "actividades", "inicio", "usuarios", "tarjeta": (r, g, b, a) = (43, 179, 160, 0.13)
        case "desempeno", "almacen": (r, g, b, a) = (245, 185, 66, 0.17)
        case "incidencias": (r, g, b, a) = (229, 72, 58, 0.11)
        case "factura": (r, g, b, a) = (201, 80, 122, 0.12)
        case "pagos": (r, g, b, a) = (63, 174, 107, 0.12)
        default: (r, g, b, a) = (107, 118, 134, 0.10)
        }
        return Color(red: r / 255, green: g / 255, blue: b / 255).opacity(a)
    }
}

/// El dibujo de color sobre su cuadro tintado (36 pt en filas, 44 en cabeceras).
struct NxIconoTintado: View {
    let clave: String
    var lado: CGFloat = 36

    var body: some View {
        NxIconoColorDibujo(clave: clave, lado: lado * 0.62)
            .frame(width: lado, height: lado)
            .background(NxIconoTinte.color(clave), in: RoundedRectangle(cornerRadius: lado * 0.31, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// La cifra de la derecha de una fila: valor grande y, si hay, una nota chica abajo («de 19», «pts»).
struct NxValorFila: View {
    let valor: String
    var nota: String? = nil
    var color: Color = NxColors.fg

    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            Text(valor)
                .font(NxFont.titulo(16, relativeTo: .body))
                .monospacedDigit()
                .foregroundStyle(color)
                .lineLimit(1)
            if let nota, !nota.isEmpty {
                Text(nota)
                    .font(NxFont.fijo(size: 11, weight: .medium))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
        }
        .fixedSize()
    }
}

/// Una fila de lista: dibujo tintado o foto, título, línea de abajo y lo de la derecha.
struct NxFilaMaqueta<Derecha: View>: View {
    enum Izquierda {
        case dibujo(String)
        case persona(nombre: String, url: String?, punto: Color?)
        case ninguna
    }

    let izquierda: Izquierda
    let titulo: String
    var subtitulo: String? = nil
    var colorSubtitulo: Color = NxColors.muted
    let derecha: Derecha

    init(
        _ izquierda: Izquierda,
        titulo: String,
        subtitulo: String? = nil,
        colorSubtitulo: Color = NxColors.muted,
        @ViewBuilder derecha: () -> Derecha
    ) {
        self.izquierda = izquierda
        self.titulo = titulo
        self.subtitulo = subtitulo
        self.colorSubtitulo = colorSubtitulo
        self.derecha = derecha()
    }

    var body: some View {
        HStack(spacing: 12) {
            switch izquierda {
            case .dibujo(let clave):
                NxIconoTintado(clave: clave)
            case .persona(let nombre, let url, let punto):
                NxAvatar(nombre: nombre, url: url, size: 36, estilo: .persona, punto: punto)
            case .ninguna:
                EmptyView()
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(titulo)
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                if let subtitulo, !subtitulo.isEmpty {
                    Text(subtitulo)
                        .font(NxFont.fijo(size: 13, weight: .regular))
                        .foregroundStyle(colorSubtitulo)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            derecha
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }
}

extension NxFilaMaqueta where Derecha == NxChevronMaqueta {
    init(_ izquierda: Izquierda, titulo: String, subtitulo: String? = nil, colorSubtitulo: Color = NxColors.muted) {
        self.init(izquierda, titulo: titulo, subtitulo: subtitulo, colorSubtitulo: colorSubtitulo) { NxChevronMaqueta() }
    }
}

/// El botón chico a la derecha de una fila («Aprobar», «Justificar»): píldora suave de 32 con 44 de toque.
struct NxBotonDeFila: View {
    let titulo: String
    var lleno: Bool = false
    var habilitado: Bool = true
    /// Retirar o cancelar: en rojo, como en el resto de la app.
    var peligro: Bool = false
    let accion: () -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            Text(titulo)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(lleno ? Color.white : peligro ? NxColors.dangerText : NxColors.brandText)
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(lleno ? NxColors.rgb(NxProfundidad.botonMedio) : peligro ? NxColors.sunken : NxColors.brandSoft, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(!habilitado)
        .opacity(habilitado ? 1 : 0.5)
        .fixedSize()
    }
}

/// El botón redondo a la derecha de una fila (escribirle a alguien, ir al lugar): 36 con 44 de toque.
struct NxBotonRedondoDeFila: View {
    let systemImage: String
    let etiqueta: String
    let accion: () -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            Image(systemName: systemImage)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(NxColors.brandText)
                .frame(width: 36, height: 36)
                .background(NxColors.brandSoft, in: Circle())
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(etiqueta)
    }
}

struct NxChevronMaqueta: View {
    var body: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.muted.opacity(0.7))
            .accessibilityHidden(true)
    }
}

/// Encabezado de sección de la maqueta: título a la izquierda y «Ver …» en el color de marca a la derecha.
struct NxSeccionMaqueta<Contenido: View>: View {
    let titulo: String
    var accion: String? = nil
    var onAccion: (() -> Void)? = nil
    var identificador: String? = nil
    let contenido: Contenido

    init(
        _ titulo: String,
        accion: String? = nil,
        identificador: String? = nil,
        onAccion: (() -> Void)? = nil,
        @ViewBuilder contenido: () -> Contenido
    ) {
        self.titulo = titulo
        self.accion = accion
        self.identificador = identificador
        self.onAccion = onAccion
        self.contenido = contenido()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(titulo)
                    .font(NxV2Type.seccion)
                    .tracking(-0.3)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if let accion, let onAccion {
                    Button {
                        NxHaptics.tick()
                        onAccion()
                    } label: {
                        Text(accion)
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.brandText)
                            .frame(minHeight: 32)
                            // Se ve de 32 y se toca de 44, sin separar el título de su lista.
                            .contentShape(Rectangle().inset(by: -6))
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier(identificador.map { "\($0)-ver" } ?? "")
                }
            }
            .padding(.horizontal, 4)
            contenido
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(identificador ?? "")
    }
}

/// «⋯» de un renglón con lo que casi nunca se usa y no tiene vuelta: en rojo en cada fila gritaba más que el dato.
struct NxMasDeFila: View {
    let de: String
    let titulo: String
    let accion: () -> Void

    var body: some View {
        Menu {
            Button(titulo, systemImage: "trash", role: .destructive, action: accion)
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Más opciones de \(de)")
    }
}
