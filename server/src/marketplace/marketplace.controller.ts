import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthPayload, CurrentUser, JwtAuthGuard } from '../common/auth.guard';
import { MpesaService } from '../mpesa/mpesa.service';
import { ProductQueryParams, ProductsService } from './products.service';

@ApiTags('Marketplace')
@Controller()
export class MarketplaceController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly mpesaService: MpesaService
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'API health check and M-Pesa mode status' })
  health() {
    return {
      ok: true,
      service: 'Suuqly API (NestJS + MongoDB)',
      currency: 'KES',
      mpesa: this.mpesaService.getMpesaModeInfo(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('products')
  @ApiOperation({
    summary: 'List products with MongoDB server-side pagination, search, and filtering',
  })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  @ApiQuery({ name: 'limit', required: false, example: 12 })
  @ApiQuery({ name: 'category', required: false, example: 'electronics-solar' })
  @ApiQuery({ name: 'search', required: false, example: 'solar' })
  @ApiQuery({ name: 'q', required: false, description: 'Alias for search' })
  @ApiQuery({ name: 'neighborhood', required: false, example: 'Garissa Town' })
  @ApiQuery({ name: 'supplierId', required: false })
  @ApiQuery({ name: 'verifiedOnly', required: false, example: 'true' })
  @ApiQuery({ name: 'minPrice', required: false, example: 500 })
  @ApiQuery({ name: 'maxPrice', required: false, example: 50000 })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['featured', 'price-asc', 'price-desc', 'rating', 'sold'],
  })
  async listProducts(@Query() queryParams: ProductQueryParams) {
    return this.productsService.listProducts(queryParams);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Get product details, supplier profile, and reviews' })
  async getProduct(@Param('id') id: string) {
    return this.productsService.getProductByIdOrSlug(id);
  }

  @Post('products/:id/reviews')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit a review for a product' })
  async addReview(
    @Param('id') productId: string,
    @CurrentUser() auth: AuthPayload,
    @Body() body: { rating?: number; comment?: string }
  ) {
    return this.productsService.addReview(productId, auth.userId, body);
  }

  @Get('suppliers')
  @ApiOperation({ summary: 'List suppliers with optional category/neighborhood filtering' })
  async listSuppliers(@Query() queryParams: Record<string, string>) {
    return this.productsService.listSuppliers(queryParams);
  }

  @Get('suppliers/:id')
  @ApiOperation({ summary: 'Get supplier storefront details and active products' })
  async getSupplier(@Param('id') id: string) {
    return this.productsService.getSupplierByIdOrSlug(id);
  }
}
