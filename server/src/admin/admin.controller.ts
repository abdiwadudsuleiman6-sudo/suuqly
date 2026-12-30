import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthPayload, CurrentUser, JwtAuthGuard, Roles, RolesGuard } from '../common/auth.guard';
import {
  ComplaintEntity,
  OrderEntity,
  ProductEntity,
  RfqEntity,
  stripMongo,
  SupplierEntity,
  UserEntity,
} from '../schemas';
import { Complaint, Order, Product, Supplier, User } from '../types';

@ApiTags('Admin & Complaints')
@ApiBearerAuth()
@Controller()
export class AdminController {
  constructor(
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>,
    @InjectModel(ProductEntity.name) private readonly productModel: Model<ProductEntity>,
    @InjectModel(OrderEntity.name) private readonly orderModel: Model<OrderEntity>,
    @InjectModel(RfqEntity.name) private readonly rfqModel: Model<RfqEntity>,
    @InjectModel(ComplaintEntity.name) private readonly complaintModel: Model<ComplaintEntity>
  ) {}

  @Post('complaints')
  @UseGuards(JwtAuthGuard)
  async createComplaint(
    @CurrentUser() auth: AuthPayload,
    @Body()
    body: { subject?: string; description?: string; orderId?: string; supplierId?: string }
  ) {
    const user = await this.userModel.findOne({ id: auth.userId }).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (!body.subject || !body.description) {
      throw new BadRequestException('Subject and description are required.');
    }
    const complaintData: Complaint = {
      id: `cmp-${randomUUID().slice(0, 8)}`,
      userId: user.id,
      userName: user.name,
      orderId: body.orderId,
      supplierId: body.supplierId,
      subject: body.subject.trim(),
      description: body.description.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    const doc = await this.complaintModel.create(complaintData);
    return { complaint: stripMongo<Complaint>(doc) };
  }

  @Get('complaints/my')
  @UseGuards(JwtAuthGuard)
  async myComplaints(@CurrentUser() auth: AuthPayload) {
    const docs = await this.complaintModel
      .find({ userId: auth.userId })
      .sort({ createdAt: -1 })
      .lean();
    return { complaints: docs.map((c) => stripMongo<Complaint>(c)) };
  }

  @Get('admin/overview')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async overview() {
    const [
      totalUsers,
      totalSuppliers,
      verifiedSuppliers,
      pendingSuppliers,
      totalProducts,
      orders,
      totalRfqs,
      openComplaints,
    ] = await Promise.all([
      this.userModel.countDocuments(),
      this.supplierModel.countDocuments(),
      this.supplierModel.countDocuments({ verified: true }),
      this.supplierModel.countDocuments({ verificationStatus: 'pending' }),
      this.productModel.countDocuments(),
      this.orderModel.find({}, { totalKes: 1, status: 1, paymentStatus: 1 }).lean(),
      this.rfqModel.countDocuments(),
      this.complaintModel.countDocuments({ status: { $ne: 'resolved' } }),
    ]);

    const totalGmvKes = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.totalKes, 0);
    const paidGmvKes = orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((sum, o) => sum + o.totalKes, 0);

    return {
      kpis: {
        totalUsers,
        totalSuppliers,
        verifiedSuppliers,
        pendingSuppliers,
        totalProducts,
        totalOrders: orders.length,
        totalRfqs,
        totalGmvKes,
        paidGmvKes,
        openComplaints,
      },
    };
  }

  @Get('admin/suppliers')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async listSuppliers() {
    const [supplierDocs, productCounts] = await Promise.all([
      this.supplierModel.find().lean(),
      this.productModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$supplierId', count: { $sum: 1 } } },
      ]),
    ]);
    const countMap = new Map(productCounts.map((c) => [c._id, c.count]));
    const suppliers = supplierDocs.map((s) => ({
      ...stripMongo<Supplier>(s),
      productCount: countMap.get(s.id) || 0,
    }));
    return { suppliers };
  }

  @Patch('admin/suppliers/:id/verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async verifySupplier(
    @Param('id') id: string,
    @Body() body: { verified?: boolean; verificationStatus?: 'pending' | 'verified' | 'rejected' }
  ) {
    const supplier = await this.supplierModel.findOne({ id });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
    if (typeof body.verified === 'boolean') supplier.verified = body.verified;
    if (body.verificationStatus) {
      supplier.verificationStatus = body.verificationStatus;
      supplier.verified = body.verificationStatus === 'verified';
    }
    await supplier.save();
    return { supplier: stripMongo<Supplier>(supplier) };
  }

  @Get('admin/users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async listUsers() {
    const docs = await this.userModel.find().lean();
    const users = docs.map((u) => {
      const { passwordHash: _, ...safe } = stripMongo<User>(u);
      return safe;
    });
    return { users };
  }

  @Patch('admin/users/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async updateUserStatus(
    @Param('id') id: string,
    @Body() body: { active?: boolean }
  ) {
    const user = await this.userModel.findOne({ id });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role === 'admin') {
      throw new BadRequestException('Cannot suspend an admin account.');
    }
    user.active = Boolean(body?.active);
    await user.save();
    const { passwordHash: _, ...safe } = stripMongo<User>(user);
    return { user: safe };
  }

  @Get('admin/products')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async listProducts() {
    const [productDocs, supplierDocs] = await Promise.all([
      this.productModel.find().lean(),
      this.supplierModel.find({}, { id: 1, name: 1 }).lean(),
    ]);
    const supMap = new Map(supplierDocs.map((s) => [s.id, s.name]));
    const products = productDocs.map((p) => ({
      ...stripMongo<Product>(p),
      supplierName: supMap.get(p.supplierId) || 'Unknown',
    }));
    return { products };
  }

  @Patch('admin/products/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async updateProductStatus(
    @Param('id') id: string,
    @Body() body: { status?: string }
  ) {
    const product = await this.productModel.findOne({ id });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (body.status !== 'active' && body.status !== 'flagged' && body.status !== 'archived') {
      throw new BadRequestException('Invalid product status');
    }
    product.status = body.status;
    await product.save();
    return { product: stripMongo<Product>(product) };
  }

  @Get('admin/orders')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async listOrders() {
    const docs = await this.orderModel.find().sort({ createdAt: -1 }).lean();
    return { orders: docs.map((o) => stripMongo<Order>(o)) };
  }

  @Get('admin/complaints')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async listComplaints() {
    const docs = await this.complaintModel.find().sort({ createdAt: -1 }).lean();
    return { complaints: docs.map((c) => stripMongo<Complaint>(c)) };
  }

  @Patch('admin/complaints/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async resolveComplaint(
    @Param('id') id: string,
    @Body() body: { status?: 'open' | 'investigating' | 'resolved'; resolutionNote?: string }
  ) {
    const complaint = await this.complaintModel.findOne({ id });
    if (!complaint) {
      throw new NotFoundException('Complaint not found');
    }
    if (body.status) complaint.status = body.status;
    if (typeof body.resolutionNote === 'string') {
      complaint.resolutionNote = body.resolutionNote.trim();
    }
    if (body.status === 'resolved') {
      complaint.resolvedAt = new Date().toISOString();
    }
    await complaint.save();
    return { complaint: stripMongo<Complaint>(complaint) };
  }
}
