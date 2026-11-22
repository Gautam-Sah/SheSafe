import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import * as contactsService from './contacts.service.js';

function contactId(req: Request): string {
  const id = req.params.id;
  if (typeof id !== 'string') throw ApiError.badRequest('Invalid contact id');
  return id;
}

export async function list(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const contacts = await contactsService.listContacts(req.userId);
  res.json({ contacts });
}

export async function create(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const contact = await contactsService.createContact(req.userId, req.body);
  res.status(201).json({ contact });
}

export async function update(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const contact = await contactsService.updateContact(req.userId, contactId(req), req.body);
  res.json({ contact });
}

export async function remove(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  await contactsService.deleteContact(req.userId, contactId(req));
  res.json({ message: 'Contact deleted successfully' });
}
