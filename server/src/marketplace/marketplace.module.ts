import { Module } from '@nestjs/common';
import { MarketplaceController } from './marketplace.controller';
import { ProductsService } from './products.service';

@Module({
  controllers: [MarketplaceController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class MarketplaceModule {}
