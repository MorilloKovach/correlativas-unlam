import type { CarreraMeta, DepartamentoMeta, Materia } from '../types';

export const departamentos: DepartamentoMeta[] = [
  {
    id: 'diit',
    name: 'Departamento de Ingeniería e Investigaciones Tecnológicas',
    carreras: [
      {
        id: 'informatica',
        name: 'Ingeniería en Informática',
        intermediateTitle: 'Técnico Universitario en Desarrollo de Software',
        subjectCount: 63,
      },
      {
        id: 'electronica',
        name: 'Ingeniería Electrónica',
        intermediateTitle: 'Técnico Universitario en Electrónica',
        subjectCount: 68,
      },
      {
        id: 'industrial',
        name: 'Ingeniería Industrial',
        intermediateTitle: 'Técnico Universitario en Gestión Industrial',
        subjectCount: 60,
      },
      {
        id: 'mecanica',
        name: 'Ingeniería Mecánica',
        subjectCount: 48,
      },
      {
        id: 'civil',
        name: 'Ingeniería Civil',
        intermediateTitle: 'Técnico Universitario en Construcción',
        subjectCount: 70,
      },
      {
        id: 'energias',
        name: 'Ingeniería en Energías Renovables',
        subjectCount: 58,
      },
    ],
  },
  {
    id: 'arq',
    name: 'Departamento de Arquitectura',
    carreras: [
      {
        id: 'arquitectura',
        name: 'Arquitectura',
        subjectCount: 55,
      },
    ],
  },
  {
    id: 'dcp',
    name: 'Departamento de Derecho y Ciencias Políticas',
    carreras: [
      {
        id: 'abogacia',
        name: 'Abogacía',
        subjectCount: 40,
      },
      {
        id: 'ciencia_politica',
        name: 'Licenciatura en Ciencia Política',
        subjectCount: 37,
      },
    ],
  },
  {
    id: 'odontologia_dept',
    name: 'Departamento de Odontología',
    carreras: [
      {
        id: 'odontologia',
        name: 'Odontología',
        subjectCount: 35,
      },
    ],
  },
  {
    id: 'cs_salud',
    name: 'Departamento de Ciencias de la Salud',
    carreras: [
      {
        id: 'medicina',
        name: 'Medicina',
        subjectCount: 36,
      },
      {
        id: 'nutricion',
        name: 'Licenciatura en Nutrición',
        subjectCount: 44,
      },
      {
        id: 'enfermeria',
        name: 'Licenciatura en Enfermería',
        intermediateTitle: 'Enfermero/a Profesional',
        subjectCount: 49,
      },
      {
        id: 'kinesiologia',
        name: 'Licenciatura en Kinesiología y Fisiatría',
        subjectCount: 52,
      },
    ],
  },
  {
    id: 'cs_economicas',
    name: 'Departamento de Ciencias Económicas',
    carreras: [
      {
        id: 'administracion',
        name: 'Licenciatura en Administración',
        intermediateTitle: 'Técnico Universitario en Administración',
        subjectCount: 36,
      },
      {
        id: 'contador',
        name: 'Contador Público',
        intermediateTitle: 'Técnico Universitario en Contabilidad',
        subjectCount: 36,
      },
      {
        id: 'comercio',
        name: 'Licenciatura en Comercio Internacional',
        intermediateTitle: 'Técnico Universitario en Comercio Internacional',
        subjectCount: 36,
      },
      {
        id: 'economia',
        name: 'Licenciatura en Economía',
        intermediateTitle: 'Analista Económico',
        subjectCount: 40,
      },
    ],
  },
  {
    id: 'cs_sociales',
    name: 'Departamento de Humanidades y Ciencias Sociales',
    carreras: [
      {
        id: 'laborales',
        name: 'Licenciatura en Relaciones Laborales',
        intermediateTitle: 'Técnico Universitario en Relaciones Laborales',
        subjectCount: 37,
      },
      {
        id: 'comunicacion',
        name: 'Licenciatura en Comunicación Social',
        intermediateTitle: 'Técnico Universitario en Periodismo',
        subjectCount: 41,
      },
      {
        id: 'trabajo_social',
        name: 'Licenciatura en Trabajo Social',
        intermediateTitle: 'Tecnicatura Universitaria en Servicios Sociales',
        subjectCount: 39,
      },
      {
        id: 'educacion_fisica',
        name: 'Licenciatura en Educación Física',
        subjectCount: 54,
      },
      {
        id: 'profesorado_educacion_fisica',
        name: 'Profesorado en Educación Física',
        subjectCount: 47,
      },
    ],
  },
];

const careerLoaders: Record<string, () => Promise<Materia[]>> = {
  informatica: () => import('./informatica').then((m) => m.informatica),
  electronica: () => import('./electronica').then((m) => m.electronica),
  industrial: () => import('./industrial').then((m) => m.industrial),
  mecanica: () => import('./mecanica').then((m) => m.mecanica),
  civil: () => import('./civil').then((m) => m.civil),
  energias: () => import('./energias').then((m) => m.energias),
  arquitectura: () => import('./arqui').then((m) => m.arquitectura),
  abogacia: () => import('./abogacia').then((m) => m.abogacia),
  ciencia_politica: () => import('./ciencia_politica').then((m) => m.ciencia_politica),
  odontologia: () => import('./odontologia').then((m) => m.odontologia),
  medicina: () => import('./medicina').then((m) => m.medicina),
  nutricion: () => import('./nutricion').then((m) => m.nutricion),
  enfermeria: () => import('./enfermeria').then((m) => m.enfermeria),
  kinesiologia: () => import('./kinesiologia').then((m) => m.kinesiologia),
  administracion: () => import('./administracion').then((m) => m.administracion),
  contador: () => import('./contador').then((m) => m.contador),
  comercio: () => import('./comercio').then((m) => m.comercio),
  economia: () => import('./economia').then((m) => m.economia),
  laborales: () => import('./laborales').then((m) => m.laborales),
  comunicacion: () => import('./comunicacion').then((m) => m.comunicacion),
  trabajo_social: () => import('./trabajo_social').then((m) => m.trabajo_social),
  educacion_fisica: () => import('./educacion_fisica').then((m) => m.educacion_fisica),
  profesorado_educacion_fisica: () =>
    import('./profesorado_educacion_fisica').then((m) => m.profesorado_educacion_fisica),
};

const allCarreras: CarreraMeta[] = departamentos.flatMap((dept) => dept.carreras);
const carreraById = new Map<string, CarreraMeta>(allCarreras.map((c) => [c.id, c]));
const planCache = new Map<string, Materia[]>();

export const getAllCarreras = (): CarreraMeta[] => {
  return allCarreras;
};

export const getCarreraById = (id: string): CarreraMeta | undefined => {
  return carreraById.get(id);
};

export function getCachedCarreraPlan(id: string): Materia[] | undefined {
  return planCache.get(id);
}

export async function loadCarreraPlan(id: string): Promise<Materia[]> {
  const cached = planCache.get(id);
  if (cached) return cached;

  const loader = careerLoaders[id];
  if (!loader) return [];

  const plan = await loader();
  planCache.set(id, plan);
  return plan;
}
