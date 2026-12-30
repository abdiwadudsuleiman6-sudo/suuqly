import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthPayload, CurrentUser, JwtAuthGuard, signToken } from '../common/auth.guard';
import { stripMongo, SupplierEntity, UserEntity } from '../schemas';
import { Address, CategorySlug, GarissaZone, Supplier, User } from '../types';
import { DEFAULT_SUPPLIER_BANNER, DEFAULT_SUPPLIER_LOGO, slugify } from '../utils/pricing';

function sanitizeUser(user: User) {
  const { passwordHash: _, ...safe } = user;
  return safe;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    @InjectModel(UserEntity.name) private readonly userModel: Model<UserEntity>,
    @InjectModel(SupplierEntity.name) private readonly supplierModel: Model<SupplierEntity>
  ) {}

  @Post('register')
  async register(
    @Body()
    body: {
      name?: string;
      email?: string;
      phone?: string;
      password?: string;
      role?: 'customer' | 'seller';
      businessName?: string;
      neighborhood?: GarissaZone;
      category?: CategorySlug;
      address?: string;
    }
  ) {
    const {
      name,
      email,
      phone,
      password,
      role = 'customer',
      businessName,
      neighborhood = 'Garissa Town',
      category = 'groceries-wholesale',
      address = '',
    } = body;

    if (!name || !email || !password || !phone) {
      throw new BadRequestException('Name, email, phone, and password are required.');
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.userModel.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new ConflictException('An account with this email already exists.');
    }

    const now = new Date().toISOString();
    const userId = `usr-${randomUUID().slice(0, 8)}`;
    const userRole = role === 'seller' ? 'seller' : 'customer';
    let businessId: string | undefined;
    let createdSupplier: Supplier | null = null;

    if (userRole === 'seller') {
      if (!businessName || !businessName.trim()) {
        throw new BadRequestException('Business name is required for supplier registration.');
      }
      businessId = `sup-${randomUUID().slice(0, 8)}`;
      const supplierData: Supplier = {
        id: businessId,
        ownerId: userId,
        name: businessName.trim(),
        slug: `${slugify(businessName)}-${businessId.slice(-4)}`,
        tagline: `Trusted ${neighborhood} supplier on Suuqly`,
        description: `${businessName.trim()} serving retail and wholesale buyers across ${neighborhood} and Garissa County.`,
        category,
        neighborhood,
        address: address || `${neighborhood}, Garissa County`,
        phone: phone.trim(),
        email: normalizedEmail,
        openingHours: 'Mon–Sat 8:00 AM – 6:30 PM',
        isOpen: true,
        verified: false,
        verificationStatus: 'pending',
        rating: 5.0,
        reviewCount: 0,
        yearsInBusiness: 1,
        responseRate: 100,
        logoUrl: DEFAULT_SUPPLIER_LOGO,
        bannerUrl: DEFAULT_SUPPLIER_BANNER,
        createdAt: now,
      };
      const supDoc = await this.supplierModel.create(supplierData);
      createdSupplier = stripMongo<Supplier>(supDoc);
    }

    const userData: User = {
      id: userId,
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      passwordHash: bcrypt.hashSync(password, 10),
      role: userRole,
      businessId,
      wishlist: [],
      addresses: [
        {
          id: `addr-${randomUUID().slice(0, 6)}`,
          label: 'Primary Garissa Address',
          zone: neighborhood,
          streetDetails: address || `${neighborhood} Main Stage`,
          phone: phone.trim(),
          isDefault: true,
        },
      ],
      active: true,
      createdAt: now,
    };

    const userDoc = await this.userModel.create(userData);
    const user = stripMongo<User>(userDoc);

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
    });

    return {
      token,
      user: sanitizeUser(user),
      supplier: createdSupplier,
    };
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email?: string; password?: string }) {
    const { email, password } = body;
    if (!email || !password) {
      throw new BadRequestException('Email and password are required.');
    }

    const userDoc = await this.userModel.findOne({ email: email.trim().toLowerCase() }).lean();
    if (!userDoc || !bcrypt.compareSync(password, userDoc.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (!userDoc.active) {
      throw new ForbiddenException('Account suspended. Contact Suuqly Garissa support.');
    }

    const user = stripMongo<User>(userDoc);
    const supplierDoc = user.businessId
      ? await this.supplierModel.findOne({ id: user.businessId }).lean()
      : null;

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
    });

    return {
      token,
      user: sanitizeUser(user),
      supplier: supplierDoc ? stripMongo<Supplier>(supplierDoc) : null,
    };
  }

  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(
    @Body() body: { email?: string; phone?: string; newPassword?: string }
  ) {
    const { email, phone, newPassword } = body;
    if (!email || !newPassword || newPassword.length < 6) {
      throw new BadRequestException('Email and a new password (min 6 chars) are required.');
    }
    const user = await this.userModel.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      throw new NotFoundException('No account found with that email.');
    }
    if (phone && phone.replace(/\D/g, '').slice(-9) !== user.phone.replace(/\D/g, '').slice(-9)) {
      throw new BadRequestException('Phone number does not match our records for this account.');
    }
    user.passwordHash = bcrypt.hashSync(newPassword, 10);
    await user.save();
    return { message: 'Password updated successfully. You can now log in.' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() auth: AuthPayload) {
    const userDoc = await this.userModel.findOne({ id: auth.userId }).lean();
    if (!userDoc) {
      throw new NotFoundException('User not found');
    }
    const user = stripMongo<User>(userDoc);
    const supplierDoc = user.businessId
      ? await this.supplierModel.findOne({ id: user.businessId }).lean()
      : null;
    return {
      user: sanitizeUser(user),
      supplier: supplierDoc ? stripMongo<Supplier>(supplierDoc) : null,
    };
  }

  @Put('profile')
  @UseGuards(JwtAuthGuard)
  async updateProfile(
    @CurrentUser() auth: AuthPayload,
    @Body() body: { name?: string; phone?: string; addresses?: Address[] }
  ) {
    const user = await this.userModel.findOne({ id: auth.userId });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (typeof body.name === 'string' && body.name.trim()) user.name = body.name.trim();
    if (typeof body.phone === 'string' && body.phone.trim()) user.phone = body.phone.trim();
    if (Array.isArray(body.addresses)) user.addresses = body.addresses;
    await user.save();
    return { user: sanitizeUser(stripMongo<User>(user)) };
  }

  @Post('wishlist/:productId')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async toggleWishlist(
    @CurrentUser() auth: AuthPayload,
    @Param('productId') productId: string
  ) {
    const user = await this.userModel.findOne({ id: auth.userId });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const exists = user.wishlist.includes(productId);
    user.wishlist = exists
      ? user.wishlist.filter((id) => id !== productId)
      : [...user.wishlist, productId];
    await user.save();
    return { wishlist: user.wishlist, added: !exists };
  }
}
