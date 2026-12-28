import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import path from 'path';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { MpesaModule } from './mpesa/mpesa.module';
import { OrdersModule } from './orders/orders.module';
import { RfqsModule } from './rfqs/rfqs.module';
import { SellerModule } from './seller/seller.module';
import { UploadModule } from './upload/upload.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(__dirname, '../.env'),
        path.resolve(__dirname, '../../.env'),
      ],
    }),
    MongooseModule.forRootAsync({
      useFactory: () => {
        const uri = process.env.MONGO_URI?.trim();
        if (!uri) {
          throw new Error(
            'Missing MONGO_URI environment variable. Set MONGO_URI in server/.env (see .env.example).'
          );
        }
        return { uri };
      },
    }),
    DatabaseModule,
    MpesaModule,
    AuthModule,
    MarketplaceModule,
    OrdersModule,
    RfqsModule,
    SellerModule,
    AdminModule,
    UploadModule,
  ],
})
export class AppModule {}
