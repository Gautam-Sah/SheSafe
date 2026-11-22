import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as contactsController from './contacts.controller.js';
import {
  contactIdSchema,
  createContactSchema,
  updateContactSchema,
} from './contacts.schema.js';

export const contactsRouter = Router();

contactsRouter.use(requireAuth);

contactsRouter.get('/', asyncHandler(contactsController.list));
contactsRouter.post(
  '/',
  validateBody(createContactSchema),
  asyncHandler(contactsController.create),
);
contactsRouter.put(
  '/:id',
  validateParams(contactIdSchema),
  validateBody(updateContactSchema),
  asyncHandler(contactsController.update),
);
contactsRouter.delete(
  '/:id',
  validateParams(contactIdSchema),
  asyncHandler(contactsController.remove),
);
