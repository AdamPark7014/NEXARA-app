import SwiftUI

// MARK: - La hoja de Filtros de «Mis actividades» (Actividades «Obra», 21-12-2026)
//
// Estado, prioridad, tipo, cliente y fecha (Hoy / Esta semana). Filtran en el teléfono la lista que ya se cargó
// (`GET me/activities`): no hay endpoint nuevo. Los cambios se ven de inmediato en la lista de atrás; el botón de abajo
// dice cuántas actividades dejan pasar («Ver 2 actividades») y solo cierra la hoja. Las reglas viven en
// `ActividadesPremiumReglas`.

struct ActividadesFiltrosHoja: View {
    @Binding var filtros: ActividadesPremiumReglas.Filtros
    /// Los tipos que de verdad hay en la lista; con menos de dos no se ofrece la sección.
    let tipos: [String]
    /// Cuántas actividades dejan pasar estos filtros (lista, seguimiento y hechas hoy).
    let contar: (ActividadesPremiumReglas.Filtros) -> Int

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 0) {
            cabecera
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    seccion("ESTADO") { chipsDeEstado }
                    seccion("PRIORIDAD") { chipsDePrioridad }
                    // Con un tipo ya puesto siempre sale la sección: hace falta su chip para quitarlo.
                    if tiposMostrados.count > 1 || filtros.tipo != nil {
                        seccion("TIPO") { chipsDeTipo }
                    }
                    seccion("CLIENTE") {
                        NxSearchField(text: $filtros.cliente, placeholder: "Buscar cliente")
                    }
                    seccion("FECHA") { chipsDeFecha }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.m)
            }
            pie
        }
        .background(NxColors.surface)
        .accessibilityIdentifier("actividades-filtros-hoja")
    }

    // MARK: Cabecera y pie

    private var cabecera: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(ActividadesPremiumReglas.tituloFiltros)
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            Button(ActividadesPremiumReglas.textoLimpiar) {
                NxHaptics.tick()
                filtros = ActividadesPremiumReglas.Filtros()
            }
            .font(NxType.labelLarge)
            .foregroundStyle(filtros.hayFiltros ? NxColors.brandText : NxColors.muted)
            .disabled(!filtros.hayFiltros)
            .frame(minHeight: NxMetrics.minTap)
            .accessibilityIdentifier("actividades-filtros-limpiar")
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, NxSpacing.m)
    }

    private var pie: some View {
        NxBotonMarca(ActividadesPremiumReglas.textoVerActividades(contar(filtros))) {
            dismiss()
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, NxSpacing.s)
        .padding(.bottom, NxSpacing.m)
        .accessibilityIdentifier("actividades-filtros-ver")
    }

    private func seccion<Contenido: View>(_ titulo: String, @ViewBuilder _ contenido: () -> Contenido) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titulo)
                .font(NxV2Type.nota)
                .fontWeight(.semibold)
                .tracking(0.8)
                .foregroundStyle(NxColors.fg2)
                .accessibilityAddTraits(.isHeader)
            contenido()
        }
    }

    // MARK: Chips

    private var chipsDeEstado: some View {
        CoreFlowLayout(spacing: 8) {
            ForEach(ActividadesPremiumReglas.Estado.allCases, id: \.self) { estado in
                NxFilterPill(label: estado.etiqueta, selected: filtros.estado == estado) {
                    filtros.estado = estado
                }
            }
        }
    }

    private var chipsDePrioridad: some View {
        CoreFlowLayout(spacing: 8) {
            ForEach(ActividadesPremiumReglas.Prioridad.allCases, id: \.self) { prioridad in
                NxFilterPill(label: prioridad.etiqueta, selected: filtros.prioridad == prioridad) {
                    filtros.prioridad = prioridad
                }
            }
        }
    }

    /// Los tipos de la lista y, si el filtro puesto ya no está en ella (la lista se actualizó), también ese.
    private var tiposMostrados: [String] {
        if let puesto = filtros.tipo, !tipos.contains(puesto) { return tipos + [puesto] }
        return tipos
    }

    /// Sin «Todos»: tocar el tipo elegido lo suelta.
    private var chipsDeTipo: some View {
        CoreFlowLayout(spacing: 8) {
            ForEach(tiposMostrados, id: \.self) { tipo in
                NxFilterPill(label: tipo, selected: filtros.tipo == tipo) {
                    filtros.tipo = filtros.tipo == tipo ? nil : tipo
                }
            }
        }
    }

    /// Hoy y Esta semana; tocar el elegido lo suelta.
    private var chipsDeFecha: some View {
        CoreFlowLayout(spacing: 8) {
            ForEach([ActividadesPremiumReglas.Fecha.hoy, ActividadesPremiumReglas.Fecha.estaSemana], id: \.self) { fecha in
                NxFilterPill(label: fecha.etiqueta, selected: filtros.fecha == fecha) {
                    filtros.fecha = filtros.fecha == fecha ? .cualquiera : fecha
                }
            }
        }
    }
}
