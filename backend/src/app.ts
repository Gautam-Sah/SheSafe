import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { corsOrigins, env } from './config/env.js';
import { authLimiter, globalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { contactsRouter } from './modules/contacts/contacts.routes.js';
import { emergencyRouter, locationRouter } from './modules/emergency/emergency.routes.js';
import { hospitalsRouter, mapRouter, policeRouter } from './modules/places/places.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  }),
);
app.use(express.json({ limit: '100kb' }));
app.use(globalLimiter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', environment: env.NODE_ENV, timestamp: new Date().toISOString() });
});

app.use('/api/auth', authLimiter, authRouter);
app.use('/api/users', usersRouter);
app.use('/api/contacts', contactsRouter);
app.use('/api/emergency', emergencyRouter);
app.use('/api/location', locationRouter);
app.use('/api/police', policeRouter);
app.use('/api/hospitals', hospitalsRouter);
app.use('/api/map', mapRouter);

app.use(notFoundHandler);
app.use(errorHandler);
