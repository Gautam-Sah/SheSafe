import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { EmergencyContact } from '../src/models/EmergencyContact.js';
import { User } from '../src/models/User.js';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('shesafe-contacts-test'));
  await Promise.all([User.init(), EmergencyContact.init()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), EmergencyContact.deleteMany({})]);
});

async function registerUser(email = 'asha@example.com') {
  const response = await request(app).post('/api/auth/register').send({
    name: 'Asha Rao',
    email,
    phone: '+919876543210',
    password: 'Secure123',
    confirmPassword: 'Secure123',
  });
  expect(response.status).toBe(201);
  return {
    token: response.body.token as string,
    userId: response.body.user._id as string,
  };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe('Phase 2 emergency contacts API', () => {
  it('requires authentication for every contact route', async () => {
    const responses = await Promise.all([
      request(app).get('/api/contacts'),
      request(app).post('/api/contacts').send({ name: 'Mum', phone: '+919876543211' }),
      request(app).put('/api/contacts/64b7f0c2f1a2b3c4d5e6f789').send({ name: 'Mum' }),
      request(app).delete('/api/contacts/64b7f0c2f1a2b3c4d5e6f789'),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
  });

  it('validates contact input', async () => {
    const { token } = await registerUser();
    const response = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'A', phone: '123', priority: 9 });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
    const fields = response.body.details.map((item: { field: string }) => item.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'phone', 'priority']));
  });

  it('creates contacts with normalized phones and sequential priorities', async () => {
    const { token } = await registerUser();

    const first = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Mum', phone: '+91 98765 43211' });
    expect(first.status).toBe(201);
    expect(first.body.contact).toMatchObject({
      name: 'Mum',
      phone: '+919876543211',
      priority: 1,
    });
    expect(first.body.contact.userId).toBeTruthy();

    const second = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Dad', phone: '9876543212', priority: 3 });
    expect(second.status).toBe(201);
    expect(second.body.contact.priority).toBe(3);

    const list = await request(app).get('/api/contacts').set(auth(token));
    expect(list.status).toBe(200);
    expect(list.body.contacts.map((contact: { name: string }) => contact.name)).toEqual([
      'Mum',
      'Dad',
    ]);
    expect(list.body.contacts.map((contact: { priority: number }) => contact.priority)).toEqual([
      1, 3,
    ]);
  });

  it('rejects a priority already assigned to another contact', async () => {
    const { token } = await registerUser();
    await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Mum', phone: '+919876543211', priority: 2 });

    const duplicate = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Dad', phone: '+919876543212', priority: 2 });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toContain('Priority 2');
  });

  it('enforces the five-contact limit', async () => {
    const { token } = await registerUser();
    for (let index = 1; index <= 5; index += 1) {
      const response = await request(app)
        .post('/api/contacts')
        .set(auth(token))
        .send({ name: `Contact ${index}`, phone: `+9198765432${String(index).padStart(2, '0')}` });
      expect(response.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Contact 6', phone: '+919876543299' });

    expect(sixth.status).toBe(409);
    expect(sixth.body.error).toContain('up to 5');
  });

  it('updates contact details and priority', async () => {
    const { token } = await registerUser();
    const created = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Mum', phone: '+919876543211', priority: 1 });

    const updated = await request(app)
      .put(`/api/contacts/${created.body.contact._id}`)
      .set(auth(token))
      .send({ name: 'Mother', phone: '+91 98765 43222', priority: 4 });

    expect(updated.status).toBe(200);
    expect(updated.body.contact).toMatchObject({
      name: 'Mother',
      phone: '+919876543222',
      priority: 4,
    });

    await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Dad', phone: '+919876543212', priority: 2 });
    const conflict = await request(app)
      .put(`/api/contacts/${created.body.contact._id}`)
      .set(auth(token))
      .send({ priority: 2 });
    expect(conflict.status).toBe(409);
  });

  it('deletes a contact', async () => {
    const { token } = await registerUser();
    const created = await request(app)
      .post('/api/contacts')
      .set(auth(token))
      .send({ name: 'Mum', phone: '+919876543211' });

    const deleted = await request(app)
      .delete(`/api/contacts/${created.body.contact._id}`)
      .set(auth(token));
    expect(deleted.status).toBe(200);

    const list = await request(app).get('/api/contacts').set(auth(token));
    expect(list.body.contacts).toHaveLength(0);
  });

  it('scopes contacts to their owner', async () => {
    const owner = await registerUser('owner@example.com');
    const other = await registerUser('other@example.com');
    const created = await request(app)
      .post('/api/contacts')
      .set(auth(owner.token))
      .send({ name: 'Mum', phone: '+919876543211' });
    const contactId = created.body.contact._id as string;

    const otherList = await request(app).get('/api/contacts').set(auth(other.token));
    expect(otherList.body.contacts).toHaveLength(0);

    const update = await request(app)
      .put(`/api/contacts/${contactId}`)
      .set(auth(other.token))
      .send({ name: 'Hijacked' });
    expect(update.status).toBe(404);

    const remove = await request(app)
      .delete(`/api/contacts/${contactId}`)
      .set(auth(other.token));
    expect(remove.status).toBe(404);

    const ownerList = await request(app).get('/api/contacts').set(auth(owner.token));
    expect(ownerList.body.contacts[0]).toMatchObject({ name: 'Mum' });
  });

  it('rejects malformed contact ids', async () => {
    const { token } = await registerUser();
    const response = await request(app)
      .delete('/api/contacts/not-an-id')
      .set(auth(token));
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Invalid request parameters');
  });
});
