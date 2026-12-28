import React, { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DataTable, { PersonCell, ProgressCell, SelectionBar, StatusCell, WhenCell, type Column, type RowKey } from "./DataTable";

type Fila = { id: number; titulo: string; tecnico: string; hechas: number; pasos: number; estado: string };

const FILAS: Fila[] = [
  { id: 1, titulo: "Mantenimiento DVR", tecnico: "José Antonio Ramírez", hechas: 4, pasos: 6, estado: "EN_PROCESO" },
  { id: 2, titulo: "Alta de huellas", tecnico: "Paulina Torres", hechas: 3, pasos: 3, estado: "POR_VALIDAR" },
  { id: 3, titulo: "Enlace 5 GHz", tecnico: "Luis Joel Acosta", hechas: 1, pasos: 4, estado: "VENCIDA" },
];

const COLUMNAS: Column<Fila>[] = [
  { key: "titulo", label: "Actividad", render: (r) => r.titulo },
  { key: "quien", label: "Responsable", render: (r) => <PersonCell name={r.tecnico} subtitle="Técnico" /> },
  { key: "cuando", label: "Cuándo", render: () => <WhenCell time="Hoy 10:00" hint="En sitio desde 10:06" tone="success" /> },
  { key: "ev", label: "Evidencia", render: (r) => <ProgressCell value={r.hechas} max={r.pasos} /> },
  { key: "estado", label: "Estado", render: (r) => <StatusCell status={r.estado} /> },
];

describe("DataTable · fila que se abre al tocarla", () => {
  it("un botón de adentro hace lo suyo con el ratón y con Enter, sin abrir la fila; el resto de la fila sí la abre", async () => {
    const abrir = vi.fn();
    const adentro = vi.fn();
    render(
      <DataTable
        columns={[
          { key: "titulo", label: "Actividad" },
          { key: "boton", label: "Acción", render: () => <button onClick={adentro}>Copiar</button> },
        ]}
        rows={FILAS.slice(0, 1)}
        rowKey={(r) => r.id}
        onRowClick={abrir}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Copiar" }));
    screen.getByRole("button", { name: "Copiar" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(adentro).toHaveBeenCalledTimes(2);
    expect(abrir).not.toHaveBeenCalled();

    await userEvent.click(screen.getByText("Mantenimiento DVR"));
    screen.getByText("Mantenimiento DVR").closest("tr")!.focus();
    await userEvent.keyboard("{Enter}");
    expect(abrir).toHaveBeenCalledTimes(2);
  });
});

describe("DataTable · columnas y acciones", () => {
  it("una columna sin render ni accessor muestra el campo que se llama como su key", () => {
    type Periodo = { id: number; name: string; total: number; detalle: { a: number } };
    const { container } = render(
      <DataTable<Periodo>
        columns={[
          { key: "name", label: "Periodo" },
          { key: "total", label: "Total" },
          { key: "detalle", label: "Detalle" },
          { key: "noExiste", label: "Otro" },
        ]}
        rows={[{ id: 1, name: "Enero 2026", total: 12, detalle: { a: 1 } }]}
        rowKey={(r) => r.id}
      />,
    );
    const celdas = [...container.querySelectorAll("tbody td")].map((c) => c.textContent);
    // Un objeto o un campo que no existe se queda vacío: no tira la pantalla.
    expect(celdas).toEqual(["Enero 2026", "12", "", ""]);
  });

  it("las acciones de cada fila se ven sin pasar el mouse, salvo que la tabla pida lo contrario", () => {
    const { container, rerender } = render(
      <DataTable columns={COLUMNAS} rows={FILAS} rowKey={(r) => r.id} rowActions={() => <button type="button">Autorizar</button>} />,
    );
    expect(container.querySelector(".nx-table-wrap")).toHaveAttribute("data-row-actions", "visible");
    rerender(
      <DataTable columns={COLUMNAS} rows={FILAS} rowKey={(r) => r.id} rowActionsAlwaysVisible={false} rowActions={() => <button type="button">Autorizar</button>} />,
    );
    expect(container.querySelector(".nx-table-wrap")).not.toHaveAttribute("data-row-actions");
  });
});

describe("DataTable · API de siempre", () => {
  it("pinta encabezados y filas, y una fila con onRowClick responde a clic y teclado", async () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={COLUMNAS} rows={FILAS} rowKey={(r) => r.id} onRowClick={onRowClick} ariaLabel="Actividades" />);
    const tabla = screen.getByRole("region", { name: "Actividades" });
    expect(within(tabla).getAllByRole("columnheader")).toHaveLength(5);
    expect(within(tabla).getAllByRole("row")).toHaveLength(4);
    expect(within(tabla).queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(within(tabla).getByText("Alta de huellas"));
    expect(onRowClick).toHaveBeenCalledWith(FILAS[1]);
  });

  it("sin filas muestra el vacío; con loading, esqueletos", () => {
    const { rerender } = render(<DataTable columns={COLUMNAS} rows={[]} rowKey={(r: Fila) => r.id} emptyTitle="Nada por aquí" />);
    expect(screen.getByText("Nada por aquí")).toBeInTheDocument();
    rerender(<DataTable columns={COLUMNAS} rows={[]} rowKey={(r: Fila) => r.id} loading loadingRows={2} ariaLabel="Actividades" />);
    expect(screen.getByRole("region", { name: "Actividades" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Cargando registros…")).toBeInTheDocument();
  });
});

describe("DataTable · celdas auxiliares", () => {
  it("persona, avance, estado y hora se leen en la celda", () => {
    render(<DataTable columns={COLUMNAS} rows={FILAS} rowKey={(r) => r.id} />);
    expect(screen.getByText("José Antonio Ramírez")).toBeInTheDocument();
    expect(screen.getAllByText("Técnico")).toHaveLength(3);
    expect(screen.getByText("4/6")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")[0]).toHaveAttribute("aria-valuenow", "4");
    expect(screen.getByText("En proceso")).toBeInTheDocument();
    expect(screen.getByText("Por validar")).toBeInTheDocument();
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getAllByText("En sitio desde 10:06")).toHaveLength(3);
  });
});

describe("DataTable · acciones por fila", () => {
  it("agrega una columna final cuya acción no dispara el clic de la fila", async () => {
    const onRowClick = vi.fn();
    const aprobar = vi.fn();
    render(
      <DataTable
        columns={COLUMNAS}
        rows={FILAS}
        rowKey={(r) => r.id}
        onRowClick={onRowClick}
        rowActions={(r) => (
          <button type="button" onClick={() => aprobar(r.id)}>
            Aprobar
          </button>
        )}
      />,
    );
    expect(screen.getAllByRole("columnheader")).toHaveLength(6);
    expect(screen.getByRole("columnheader", { name: "Acciones" })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Aprobar" })[1]);
    expect(aprobar).toHaveBeenCalledWith(2);
    expect(onRowClick).not.toHaveBeenCalled();
  });
});

describe("DataTable · selección múltiple", () => {
  function Harness({ onChange }: { onChange?: (keys: RowKey[]) => void }) {
    const [sel, setSel] = useState<RowKey[]>([]);
    return (
      <DataTable
        columns={COLUMNAS}
        rows={FILAS}
        rowKey={(r) => r.id}
        selectable
        selectedKeys={sel}
        onSelectionChange={(keys) => {
          setSel(keys);
          onChange?.(keys);
        }}
        selectRowLabel={(r) => `Seleccionar ${r.titulo}`}
        selectionBar={({ count }) => <button type="button">Reasignar {count}</button>}
      />
    );
  }

  it("marca filas, muestra la barra flotante con el conteo y la quita con ×", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Alta de huellas" }));
    expect(onChange).toHaveBeenLastCalledWith([2]);
    const fila = screen.getByRole("checkbox", { name: "Seleccionar Alta de huellas" }).closest("tr");
    expect(fila).toHaveAttribute("aria-selected", "true");

    const barra = screen.getByRole("toolbar", { name: "Acciones de la selección" });
    expect(barra).toHaveTextContent("1 seleccionada");
    expect(within(barra).getByRole("button", { name: "Reasignar 1" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Enlace 5 GHz" }));
    expect(screen.getByRole("toolbar")).toHaveTextContent("2 seleccionadas");

    await userEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Quitar selección" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });

  it("la casilla de la cabecera marca todas, queda indeterminada con algunas y desmarca todas", async () => {
    render(<Harness />);
    const todas = screen.getByRole("checkbox", { name: "Seleccionar todas" });
    await userEvent.click(todas);
    expect(screen.getByRole("toolbar")).toHaveTextContent("3 seleccionadas");
    const cabecera = screen.getByRole("checkbox", { name: "Quitar selección de todas" }) as HTMLInputElement;
    expect(cabecera.checked).toBe(true);

    await userEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Enlace 5 GHz" }));
    const parcial = screen.getByRole("checkbox", { name: "Seleccionar todas" }) as HTMLInputElement;
    expect(parcial.indeterminate).toBe(true);
    expect(parcial.checked).toBe(false);

    await userEvent.click(parcial);
    expect(screen.getByRole("toolbar")).toHaveTextContent("3 seleccionadas");
    await userEvent.click(screen.getByRole("checkbox", { name: "Quitar selección de todas" }));
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });

  it("marcar la casilla no dispara el clic de la fila", async () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={COLUMNAS} rows={FILAS} rowKey={(r) => r.id} selectable selectedKeys={[]} onSelectionChange={() => {}} onRowClick={onRowClick} />);
    await userEvent.click(screen.getAllByRole("checkbox", { name: "Seleccionar fila" })[0]);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("SelectionBar suelta: etiqueta por defecto y botón de quitar", async () => {
    const onClear = vi.fn();
    render(
      <SelectionBar count={4} onClear={onClear}>
        <button type="button">Avisar</button>
      </SelectionBar>,
    );
    expect(screen.getByRole("toolbar")).toHaveTextContent("4 seleccionadas");
    await userEvent.click(screen.getByRole("button", { name: "Quitar selección" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe("DataTable · paginación", () => {
  type Fila = { id: number; nombre: string };
  const muchas: Fila[] = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, nombre: `Fila ${i + 1}` }));
  const cols: Column<Fila>[] = [{ key: "nombre", label: "Nombre" }];

  it("pagina de 50 en 50 y dice cuántas hay", async () => {
    render(<DataTable<Fila> columns={cols} rows={muchas} rowKey={(r) => r.id} />);
    expect(screen.getByText("Mostrando 1–50 de 120")).toBeTruthy();
    expect(screen.getByText("Fila 50")).toBeTruthy();
    expect(screen.queryByText("Fila 51")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(screen.getByText("Mostrando 51–100 de 120")).toBeTruthy();
    expect(screen.getByText("Fila 51")).toBeTruthy();
  });

  it("con pocas filas o pageSize={false} no pinta el pie", () => {
    const { rerender } = render(<DataTable<Fila> columns={cols} rows={muchas.slice(0, 10)} rowKey={(r) => r.id} />);
    expect(screen.queryByRole("navigation", { name: "Páginas de la tabla" })).toBeNull();
    rerender(<DataTable<Fila> columns={cols} rows={muchas} rowKey={(r) => r.id} pageSize={false} />);
    expect(screen.queryByRole("navigation", { name: "Páginas de la tabla" })).toBeNull();
    expect(screen.getByText("Fila 120")).toBeTruthy();
  });

  it("cada celda lleva su etiqueta para la vista de tarjetas en teléfono", () => {
    const { container } = render(<DataTable<Fila> columns={cols} rows={muchas.slice(0, 1)} rowKey={(r) => r.id} />);
    expect(container.querySelector('td[data-label="Nombre"]')).toBeTruthy();
  });
});
