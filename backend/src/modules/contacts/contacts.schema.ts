import { z } from 'zod';
import { phoneSchema } from '../../utils/phone.js';

const nameSchema = z
  .string()
  .trim()
  .min(2, 'Contact name must be at least 2 characters')
  .max(80, 'Contact name is too long');

const prioritySchema = z.coerce
  .number()
  .int('Priority must be a whole number')
  .min(1, 'Priority must be between 1 and 5')
  .max(5, 'Priority must be between 1 and 5');

export const createContactSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  priority: prioritySchema.optional(),
});

export const updateContactSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.optional(),
    priority: prioritySchema.optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });

export const contactIdSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid contact id'),
});

export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;
