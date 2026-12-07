/**
 * Tres obras reales de NEXARA para Proyectos (etapa 3). Las fotos salen de las evidencias que los técnicos suben a la
 * plataforma, escogidas sin rostros, marcas ajenas, pantallas con datos ni GPS; Adam las aprobó el 07-12-2026. Los
 * números son los del registro de actividades de cada obra a esa fecha. Sin nombres de cliente.
 */
export type FotoObra = { nombre: string; w: number; h: number; alt: string };
export type Obra = {
  id: string;
  titulo: string;
  lugar: string;
  texto: string;
  servicios: string[];
  actividades: number;
  fotos: number;
  periodo: string;
  fotosObra: FotoObra[];
};

export const OBRAS: Obra[] = [
  {
    id: "tlaxcala",
    titulo: "Cableado y canalización de una biblioteca",
    lugar: "Tlaxcala",
    texto:
      "Tubería, charola y cableado estructurado de todo el edificio, con su site, postes y cámaras exteriores. Cada día de obra quedó registrado con fotos.",
    servicios: ["Cableado", "Canalización", "CCTV"],
    actividades: 102,
    fotos: 733,
    periodo: "octubre a diciembre de 2026",
    fotosObra: [
      { nombre: "obra-tlaxcala-1", w: 960, h: 1280, alt: "Charola tipo malla con cable UTP azul peinado sobre el plafón" },
      { nombre: "obra-tlaxcala-4", w: 1280, h: 960, alt: "Red de charolas y tubería conduit en la losa antes del plafón" },
      { nombre: "obra-tlaxcala-2", w: 964, h: 1280, alt: "Bajada vertical de cable UTP por charola hacia la planta baja" },
      { nombre: "obra-tlaxcala-3", w: 960, h: 1280, alt: "Charola con haces de cable UTP ordenados junto a canalización metálica" },
      { nombre: "obra-tlaxcala-5", w: 964, h: 1280, alt: "Tubería conduit galvanizada en paralelo bajo la losa" },
    ],
  },
  {
    id: "cuautitlan",
    titulo: "Videovigilancia de una bodega",
    lugar: "Cuautitlán, Estado de México",
    texto: "Cámaras en la nave y el exterior, canalización entre columnas y un gabinete con su grabador en la caseta.",
    servicios: ["CCTV", "Canalización"],
    actividades: 18,
    fotos: 95,
    periodo: "noviembre de 2026",
    fotosObra: [
      { nombre: "obra-cuautitlan-1", w: 1280, h: 960, alt: "Gabinete de pared con el grabador de video instalado en la caseta" },
      { nombre: "obra-cuautitlan-2", w: 720, h: 1280, alt: "Cámara domo montada en una esquina con su tubería conduit" },
      { nombre: "obra-cuautitlan-3", w: 720, h: 1280, alt: "Cámara domo instalada bajo el techo de lámina de la nave" },
      { nombre: "obra-cuautitlan-4", w: 960, h: 1280, alt: "Cámara en el exterior de la nave con su canalización" },
      { nombre: "obra-cuautitlan-5", w: 1280, h: 720, alt: "Tubería conduit recorriendo la nave entre columnas" },
    ],
  },
  {
    id: "cdmx-site",
    titulo: "Migración de un site",
    lugar: "Ciudad de México",
    texto: "Rack nuevo con el cableado peinado y amarrado, parcheo etiquetado y canalización hasta el site, sin dejar a la oficina sin red.",
    servicios: ["Infraestructura", "Redes"],
    actividades: 12,
    fotos: 76,
    periodo: "octubre y noviembre de 2026",
    fotosObra: [
      { nombre: "obra-cdmx-site-1", w: 720, h: 1280, alt: "Rack con haces de cable UTP peinados y amarrados" },
      { nombre: "obra-cdmx-site-3", w: 1280, h: 590, alt: "Cable bajando por canalización hacia el rack" },
      { nombre: "obra-cdmx-site-2", w: 720, h: 1280, alt: "Panel de parcheo con los cables etiquetados" },
      { nombre: "obra-cdmx-site-4", w: 960, h: 1280, alt: "Canalización metálica con el cable que llega al site" },
      { nombre: "obra-cdmx-site-5", w: 577, h: 1280, alt: "Tubería conduit en muro con cable amarillo" },
    ],
  },
];
