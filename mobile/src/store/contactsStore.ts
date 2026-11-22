import { create } from 'zustand';
import * as contactsService from '../services/contacts';
import type { ContactPayload, UpdateContactPayload } from '../services/contacts';
import type { EmergencyContact } from '../types';
import { getApiErrorMessage } from '../utils/errors';

export const MAX_CONTACTS = 5;

export type ContactsStatus = 'idle' | 'loading' | 'ready' | 'error';

interface ContactsState {
  contacts: EmergencyContact[];
  status: ContactsStatus;
  error: string | null;
  load: () => Promise<void>;
  addContact: (payload: ContactPayload) => Promise<EmergencyContact>;
  updateContact: (contactId: string, payload: UpdateContactPayload) => Promise<EmergencyContact>;
  removeContact: (contactId: string) => Promise<void>;
  reset: () => void;
}

function sortContacts(contacts: EmergencyContact[]): EmergencyContact[] {
  return [...contacts].sort((a, b) => a.priority - b.priority);
}

function nextAvailablePriority(contacts: EmergencyContact[], excludeId?: string): number {
  const used = new Set(
    contacts.filter((contact) => contact._id !== excludeId).map((contact) => contact.priority),
  );
  for (let priority = 1; priority <= MAX_CONTACTS; priority += 1) {
    if (!used.has(priority)) return priority;
  }
  return 1;
}

export { nextAvailablePriority };

export const useContactsStore = create<ContactsState>((set, get) => ({
  contacts: [],
  status: 'idle',
  error: null,

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading', error: null });
    try {
      const contacts = await contactsService.listContacts();
      set({ contacts: sortContacts(contacts), status: 'ready', error: null });
    } catch (error) {
      set({ status: 'error', error: getApiErrorMessage(error) });
    }
  },

  addContact: async (payload) => {
    const contact = await contactsService.createContact(payload);
    set((state) => ({ contacts: sortContacts([...state.contacts, contact]), status: 'ready' }));
    return contact;
  },

  updateContact: async (contactId, payload) => {
    const updated = await contactsService.updateContact(contactId, payload);
    set((state) => ({
      contacts: sortContacts(
        state.contacts.map((contact) => (contact._id === updated._id ? updated : contact)),
      ),
      status: 'ready',
    }));
    return updated;
  },

  removeContact: async (contactId) => {
    await contactsService.deleteContact(contactId);
    set((state) => ({
      contacts: state.contacts.filter((contact) => contact._id !== contactId),
    }));
  },

  reset: () => set({ contacts: [], status: 'idle', error: null }),
}));
