/** Fictional clubs — original names/colors only (no licensed IP). */
export const TEAMS = [
  {
    id: 'aurora',
    name: 'FC Aurora',
    short: 'AUR',
    primary: '#e8b84a',
    secondary: '#1a1a2e',
    accent: '#ffffff',
  },
  {
    id: 'estrela',
    name: 'Estrela do Sul',
    short: 'EST',
    primary: '#c0392b',
    secondary: '#f5f5f5',
    accent: '#2c3e50',
  },
  {
    id: 'horizonte',
    name: 'Atlético Horizonte',
    short: 'HOR',
    primary: '#2980b9',
    secondary: '#ecf0f1',
    accent: '#1a5276',
  },
  {
    id: 'maritimo',
    name: 'Real Marítimo',
    short: 'MAR',
    primary: '#16a085',
    secondary: '#0e6655',
    accent: '#ffffff',
  },
  {
    id: 'verde',
    name: 'União Verde',
    short: 'UVE',
    primary: '#27ae60',
    secondary: '#145a32',
    accent: '#f9e79f',
  },
  {
    id: 'porto',
    name: 'Porto Azul',
    short: 'PAZ',
    primary: '#1a5276',
    secondary: '#85c1e9',
    accent: '#ffffff',
  },
  {
    id: 'dynamo',
    name: 'Dynamo Capital',
    short: 'DYN',
    primary: '#8e44ad',
    secondary: '#f4ecf7',
    accent: '#2c3e50',
  },
  {
    id: 'nova',
    name: 'Nova Geração',
    short: 'NOV',
    primary: '#e67e22',
    secondary: '#1c2833',
    accent: '#fdebd0',
  },
];

/** 4-4-2 formation slots as fractions of pitch (x from own goal, y 0..1). */
export const FORMATION_442 = [
  { role: 'GK', x: 0.06, y: 0.50 },
  { role: 'RB', x: 0.22, y: 0.18 },
  { role: 'CB', x: 0.20, y: 0.38 },
  { role: 'CB', x: 0.20, y: 0.62 },
  { role: 'LB', x: 0.22, y: 0.82 },
  { role: 'RM', x: 0.42, y: 0.18 },
  { role: 'CM', x: 0.40, y: 0.38 },
  { role: 'CM', x: 0.40, y: 0.62 },
  { role: 'LM', x: 0.42, y: 0.82 },
  { role: 'ST', x: 0.62, y: 0.38 },
  { role: 'ST', x: 0.62, y: 0.62 },
];

export function teamById(id) {
  return TEAMS.find((t) => t.id === id) || TEAMS[0];
}
