import { api } from './api';

export interface ZoneReport {
  y: number;
  x: number;
  day: string;
  online: boolean;
}

export interface ZoneData {
  confirmed: [number, number][];
  possible: [number, number][];
  attribution: string | null;
}

export async function fetchZones(latitude: number, longitude: number): Promise<ZoneData> {
  const { data } = await api.get<ZoneData>('/zones', { params: { latitude, longitude } });
  return data;
}

export async function uploadZoneReports(reports: ZoneReport[]): Promise<void> {
  await api.post('/zones/reports', { reports });
}
