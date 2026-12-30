import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ProductEntity,
  ReviewEntity,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { ProductsService } from './products.service';

const MOCK_SUPPLIERS = [
  {
    id: 'sup-solar',
    name: 'Tana River Solar',
    verified: true,
    neighborhood: 'Garissa Town',
    yearsInBusiness: 8,
    responseRate: 98,
    rating: 4.9,
    isOpen: true,
    verificationStatus: 'verified',
  },
  {
    id: 'sup-dairy',
    name: 'Garissa Camel Dairy',
    verified: true,
    neighborhood: 'Bula Iftin',
    yearsInBusiness: 11,
    responseRate: 97,
    rating: 4.8,
    isOpen: true,
    verificationStatus: 'verified',
  },
];

const MOCK_PRODUCTS = [
  {
    id: 'prod-1',
    supplierId: 'sup-solar',
    title: '450W Solar Panel',
    slug: '450w-solar-panel',
    description: 'Tier-1 solar panel for Garissa',
    category: 'electronics-solar',
    unit: 'panel',
    unitPriceKes: 16500,
    priceTiers: [{ minQty: 1, maxQty: null, priceKes: 16500 }],
    moq: 1,
    stock: 100,
    images: ['https://example.com/solar.jpg'],
    featured: true,
    tradeAssurance: true,
    status: 'active',
    rating: 4.9,
    reviewCount: 2,
    soldCount: 230,
    specs: {},
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prod-2',
    supplierId: 'sup-dairy',
    title: 'Fresh Camel Milk 5L',
    slug: 'fresh-camel-milk-5l',
    description: 'Chilled dairy milk',
    category: 'livestock-camel-milk',
    unit: '5L jerrycan',
    unitPriceKes: 950,
    priceTiers: [{ minQty: 1, maxQty: null, priceKes: 950 }],
    moq: 1,
    stock: 200,
    images: ['https://example.com/milk.jpg'],
    featured: false,
    tradeAssurance: true,
    status: 'active',
    rating: 4.8,
    reviewCount: 1,
    soldCount: 680,
    specs: {},
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

function createFindChain<T>(docs: T[]) {
  const chain = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(docs),
  };
  return chain;
}

describe('ProductsService (unit tests)', () => {
  let service: ProductsService;
  let productModel: {
    find: jest.Mock;
    findOne: jest.Mock;
    countDocuments: jest.Mock;
    aggregate: jest.Mock;
  };
  let supplierModel: {
    find: jest.Mock;
    findOne: jest.Mock;
    updateOne: jest.Mock;
  };
  let reviewModel: {
    find: jest.Mock;
    create: jest.Mock;
  };
  let userModel: {
    findOne: jest.Mock;
  };

  beforeEach(async () => {
    productModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      countDocuments: jest.fn(),
      aggregate: jest.fn(),
    };
    supplierModel = {
      find: jest.fn().mockReturnValue(createFindChain(MOCK_SUPPLIERS)),
      findOne: jest.fn(),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    reviewModel = {
      find: jest.fn(),
      create: jest.fn(),
    };
    userModel = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: getModelToken(ProductEntity.name), useValue: productModel },
        { provide: getModelToken(SupplierEntity.name), useValue: supplierModel },
        { provide: getModelToken(ReviewEntity.name), useValue: reviewModel },
        { provide: getModelToken(UserEntity.name), useValue: userModel },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  it('applies MongoDB server-side pagination (page, limit, skip) and returns totalPages', async () => {
    const chain = createFindChain([MOCK_PRODUCTS[1]]);
    productModel.find.mockReturnValue(chain);
    productModel.countDocuments.mockResolvedValue(24);

    const result = await service.listProducts({ page: 2, limit: 5 });

    expect(chain.skip).toHaveBeenCalledWith(5);
    expect(chain.limit).toHaveBeenCalledWith(5);
    expect(productModel.countDocuments).toHaveBeenCalledTimes(1);
    expect(result.total).toBe(24);
    expect(result.page).toBe(2);
    expect(result.limit).toBe(5);
    expect(result.totalPages).toBe(5);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].supplier?.name).toBe('Garissa Camel Dairy');
  });

  it('filters products by category directly in the MongoDB query filter', async () => {
    const chain = createFindChain([MOCK_PRODUCTS[0]]);
    productModel.find.mockReturnValue(chain);
    productModel.countDocuments.mockResolvedValue(1);

    const result = await service.listProducts({ category: 'electronics-solar' });

    const [appliedFilter] = productModel.find.mock.calls[0];
    expect(appliedFilter.category).toBe('electronics-solar');
    expect(appliedFilter.status).toBe('active');
    expect(appliedFilter.supplierId).toEqual({ $in: ['sup-solar', 'sup-dairy'] });
    expect(result.total).toBe(1);
    expect(result.products[0].id).toBe('prod-1');
  });

  it('filters products using case-insensitive regex search across fields and supplier names', async () => {
    const chain = createFindChain([MOCK_PRODUCTS[0]]);
    productModel.find.mockReturnValue(chain);
    productModel.countDocuments.mockResolvedValue(1);

    await service.listProducts({ search: 'Solar' });

    const [appliedFilter] = productModel.find.mock.calls[0];
    expect(appliedFilter.$or).toBeDefined();
    expect(appliedFilter.$or.length).toBe(4);
    expect(appliedFilter.$or[0].title).toBeInstanceOf(RegExp);
    expect(appliedFilter.$or[0].title.test('450W solar panel')).toBe(true);
    expect(appliedFilter.$or[3]).toEqual({ supplierId: { $in: ['sup-solar'] } });
  });

  it('returns empty paginated payload immediately when no open suppliers match filters', async () => {
    supplierModel.find.mockReturnValue(createFindChain([]));

    const result = await service.listProducts({ neighborhood: 'Sankuri', page: 1, limit: 10 });

    expect(productModel.find).not.toHaveBeenCalled();
    expect(result).toEqual({ products: [], total: 0, page: 1, limit: 10, totalPages: 1 });
  });

  it('maps sort=price-asc to MongoDB ascending unitPriceKes sort', async () => {
    const chain = createFindChain(MOCK_PRODUCTS);
    productModel.find.mockReturnValue(chain);
    productModel.countDocuments.mockResolvedValue(2);

    await service.listProducts({ sort: 'price-asc' });

    expect(chain.sort).toHaveBeenCalledWith({ unitPriceKes: 1 });
  });

  it('throws NotFoundException when fetching a non-existent product', async () => {
    productModel.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });

    await expect(service.getProductByIdOrSlug('does-not-exist')).rejects.toThrow(
      NotFoundException
    );
  });

  it('throws BadRequestException when adding a review with an empty comment', async () => {
    productModel.findOne.mockResolvedValue({
      id: 'prod-1',
      supplierId: 'sup-solar',
      reviewCount: 0,
      rating: 5,
      save: jest.fn(),
    });
    userModel.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ id: 'usr-1', name: 'Amina' }),
    });

    await expect(
      service.addReview('prod-1', 'usr-1', { rating: 5, comment: '   ' })
    ).rejects.toThrow(BadRequestException);
    expect(reviewModel.create).not.toHaveBeenCalled();
  });
});
