import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/auth.guard';
import { MpesaTransactionEntity, OrderEntity, stripMongo } from '../schemas';
import { MpesaService } from './mpesa.service';

@ApiTags('M-Pesa')
@Controller('mpesa')
export class MpesaController {
  constructor(
    private readonly mpesaService: MpesaService,
    @InjectModel(MpesaTransactionEntity.name)
    private readonly mpesaModel: Model<MpesaTransactionEntity>,
    @InjectModel(OrderEntity.name)
    private readonly orderModel: Model<OrderEntity>
  ) {}

  @Get('mode')
  getMode() {
    return this.mpesaService.getMpesaModeInfo();
  }

  @Get('status/:checkoutRequestId')
  @UseGuards(JwtAuthGuard)
  async getStatus(@Param('checkoutRequestId') checkoutRequestId: string) {
    const txDoc = await this.mpesaModel.findOne({ checkoutRequestId }).lean();
    if (!txDoc) {
      throw new NotFoundException('M-Pesa transaction not found');
    }
    const orderDocs = await this.orderModel.find({ id: { $in: txDoc.orderIds } }).lean();
    return {
      transaction: stripMongo(txDoc),
      orders: orderDocs.map((o) => stripMongo(o)),
    };
  }

  @Post('demo-confirm')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async demoConfirm(@Body() body: { checkoutRequestId?: string; approve?: boolean }) {
    const { checkoutRequestId, approve = true } = body;
    if (!checkoutRequestId) {
      throw new BadRequestException('checkoutRequestId is required.');
    }
    const tx = await this.mpesaService.processMpesaResult({
      checkoutRequestId,
      success: Boolean(approve),
      resultDesc: approve
        ? 'Daraja Sandbox Demo: Customer entered PIN. M-Pesa Escrow funded.'
        : 'Daraja Sandbox Demo: Customer cancelled STK prompt.',
    });
    if (!tx) {
      throw new NotFoundException('Transaction not found');
    }
    const orderDocs = await this.orderModel.find({ id: { $in: tx.orderIds } }).lean();
    return {
      transaction: tx,
      orders: orderDocs.map((o) => stripMongo(o)),
    };
  }

  @Post('callback')
  @HttpCode(200)
  async darajaCallback(
    @Body()
    body: {
      Body?: {
        stkCallback?: {
          CheckoutRequestID?: string;
          ResultCode?: number;
          ResultDesc?: string;
          CallbackMetadata?: { Item?: { Name: string; Value?: string | number }[] };
        };
      };
    }
  ) {
    const stkCallback = body?.Body?.stkCallback;
    if (!stkCallback?.CheckoutRequestID) {
      return { ResultCode: 1, ResultDesc: 'Invalid callback payload' };
    }

    const success = Number(stkCallback.ResultCode) === 0;
    const items = stkCallback.CallbackMetadata?.Item || [];
    const receiptItem = items.find((i) => i.Name === 'MpesaReceiptNumber');

    await this.mpesaService.processMpesaResult({
      checkoutRequestId: stkCallback.CheckoutRequestID,
      success,
      receiptNumber: receiptItem?.Value ? String(receiptItem.Value) : undefined,
      resultDesc: stkCallback.ResultDesc,
    });

    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }
}
