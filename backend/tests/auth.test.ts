import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { signAccessToken, verifyAccessToken } from '../src/utils/jwt.js';

describe('Phase 1 authentication API', () => {
  it('rejects registration with invalid input', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      phone: '123',
      password: 'short',
      confirmPassword: 'different',
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
    expect(Array.isArray(response.body.details)).toBe(true);
    const fields = response.body.details.map((item: { field: string }) => item.field);
    expect(fields).toContain('email');
    expect(fields).toContain('phone');
    expect(fields).toContain('password');
  });

  it('rejects registration when passwords do not match', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Asha Rao',
      email: 'asha@example.com',
      phone: '+919876543210',
      password: 'Secure123',
      confirmPassword: 'Secure124',
    });

    expect(response.status).toBe(400);
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'confirmPassword' })]),
    );
  });

  it('rejects login without credentials', async () => {
    const response = await request(app).post('/api/auth/login').send({});
    expect(response.status).toBe(400);
  });

  it('protects the current-user endpoint', async () => {
    const response = await request(app).get('/api/auth/me');
    expect(response.status).toBe(401);
  });

  it('protects profile management endpoints', async () => {
    const response = await request(app).patch('/api/users/me').send({ name: 'New Name' });
    expect(response.status).toBe(401);
  });
});

describe('JWT utilities', () => {
  it('round-trips a user id', () => {
    const token = signAccessToken('64b7f0c2f1a2b3c4d5e6f789');
    expect(verifyAccessToken(token)).toEqual({ sub: '64b7f0c2f1a2b3c4d5e6f789' });
  });

  it('rejects a tampered token', () => {
    const token = signAccessToken('64b7f0c2f1a2b3c4d5e6f789');
    expect(() => verifyAccessToken(`${token}x`)).toThrow();
  });
});
