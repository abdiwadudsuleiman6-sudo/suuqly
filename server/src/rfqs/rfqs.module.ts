import { Module } from '@nestjs/common';
import { RfqsController } from './rfqs.controller';

@Module({
  controllers: [RfqsController],
})
export class RfqsModule {}
