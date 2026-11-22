import type { EmergencyContact } from '../types';
import { api } from './api';

export interface ContactPayload {
  name: string;
  phone: string;
  priority?: number;
}

export interface UpdateContactPayload {
  name?: string;
  phone?: string;
  priority?: number;
}

export async function checkPhoneStatus(phone: string): Promise<boolean> {
  const { data } = await api.get<{ exists: boolean }>('/users/phone-status', {
    params: { phone },
  });
  return data.exists;
}

export async function listContacts(): Promise<EmergencyContact[]> {
  const { data } = await api.get<{ contacts: EmergencyContact[] }>('/contacts');
  return data.contacts;
}

export async function createContact(payload: ContactPayload): Promise<EmergencyContact> {
  const { data } = await api.post<{ contact: EmergencyContact }>('/contacts', payload);
  return data.contact;
}

export async function updateContact(
  contactId: string,
  payload: UpdateContactPayload,
): Promise<EmergencyContact> {
  const { data } = await api.put<{ contact: EmergencyContact }>(
    `/contacts/${contactId}`,
    payload,
  );
  return data.contact;
}

export async function deleteContact(contactId: string): Promise<void> {
  await api.delete(`/contacts/${contactId}`);
}
