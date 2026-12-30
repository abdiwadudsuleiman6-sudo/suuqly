import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Suuqly API (E2E)', () => {
  let app: INestApplication;
  let connection: Connection;
  let buyerToken: string;
  let sellerToken: string;

  beforeAll(async () => {
    process.env.MONGO_URI =
      process.env.E2E_MONGO_URI || 'mongodb://127.0.0.1:27017/suuqly_e2e_test';
    process.env.JWT_SECRET = 'suuqly-e2e-test-secret';
    process.env.SKIP_SEED = 'false';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.enableCors({ origin: true, credentials: true });
    app.setGlobalPrefix('api');
    await app.init();

    connection = moduleFixture.get<Connection>(getConnectionToken());
  });

  afterAll(async () => {
    if (connection) {
      await connection.dropDatabase();
    }
    if (app) {
      await app.close();
    }
  });

  it('authenticates seeded users, paginates products in MongoDB, and completes RFQ -> Order workflow', async () => {
    // 1. Health check
    const healthRes = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(healthRes.body.ok).toBe(true);

    // 2. Server-side pagination & filtering (C8)
    const page1Res = await request(app.getHttpServer())
      .get('/api/products?page=1&limit=5')
      .expect(200);
    expect(page1Res.body.products).toHaveLength(5);
    expect(page1Res.body.total).toBe(24);
    expect(page1Res.body.page).toBe(1);
    expect(page1Res.body.limit).toBe(5);
    expect(page1Res.body.totalPages).toBe(5);

    const filterRes = await request(app.getHttpServer())
      .get('/api/products?category=electronics-solar&search=solar&page=1&limit=10')
      .expect(200);
    expect(filterRes.body.total).toBeGreaterThan(0);
    expect(
      filterRes.body.products.every((p: { category: string }) => p.category === 'electronics-solar')
    ).toBe(true);

    // 3. Reject invalid credentials & login Buyer + Seller
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'customer@suuqly.co.ke', password: 'WrongPassword!' })
      .expect(401);

    const buyerLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'customer@suuqly.co.ke', password: 'Customer123!' })
      .expect(200);
    buyerToken = buyerLogin.body.token;
    expect(buyerToken).toBeTruthy();

    const sellerLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'seller1@suuqly.co.ke', password: 'Seller123!' })
      .expect(200);
    sellerToken = sellerLogin.body.token;
    expect(sellerToken).toBeTruthy();

    // 4. Buyer cannot access Admin overview (RBAC 403)
    await request(app.getHttpServer())
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    // 5. Complete RFQ workflow: Buyer creates RFQ -> Seller quotes -> Buyer accepts -> Order created
    const createRfqRes = await request(app.getHttpServer())
      .post('/api/rfqs')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        productId: 'prod-1',
        quantity: 10,
        targetPriceKes: 14000,
        deliveryZone: 'Bula Iftin',
        notes: 'E2E automated RFQ test',
      })
      .expect(201);
    const rfqId = createRfqRes.body.rfq.id;
    expect(createRfqRes.body.rfq.status).toBe('pending');

    const quoteRes = await request(app.getHttpServer())
      .post(`/api/seller/rfqs/${rfqId}/quote`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        offeredUnitPriceKes: 14200,
        deliveryFeeKes: 0,
        leadTime: 'Same-day Garissa dispatch',
        message: 'Confirmed bulk rate for 10 panels.',
      })
      .expect(201);
    expect(quoteRes.body.rfq.status).toBe('quoted');
    expect(quoteRes.body.rfq.supplierQuote.totalPriceKes).toBe(142000);

    const acceptRes = await request(app.getHttpServer())
      .post(`/api/rfqs/${rfqId}/accept`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(acceptRes.body.rfq.status).toBe('accepted');
    expect(acceptRes.body.order.subtotalKes).toBe(142000);
    expect(acceptRes.body.order.status).toBe('Confirmed');

    // 6. Verify persisted order appears in buyer's order history
    const myOrdersRes = await request(app.getHttpServer())
      .get('/api/orders/my')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(
      myOrdersRes.body.orders.some((o: { id: string }) => o.id === acceptRes.body.order.id)
    ).toBe(true);
  });
});
