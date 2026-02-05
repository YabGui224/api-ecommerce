import { Injectable, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import { RegisterDto } from './dto/register.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { AuthResponseDto } from './dto/auth-response.dto';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
    
    
    private readonly SALT_ROUNDS = 12;
  constructor(private prisma: PrismaService, private jwtService: JwtService) {}

  async register(registerDto: RegisterDto): Promise<AuthResponseDto> {
    const { email, password, firstName, lastName } = registerDto;

    // Vérifier si l'utilisateur existe déjà
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    try {
        const hashedPassword = await bcrypt.hash(password, this.SALT_ROUNDS);
        // Créer un nouvel utilisateur
        const user = await this.prisma.user.create({
        data: {
            email,
            password: hashedPassword, // Assurez-vous que le mot de passe est hashé avant d'être stocké
            firstName,
            lastName,
        },
        select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            password: false,
        },
        });


        const tokens = await this.generateTokens(user.id, user.email);
        await this.updateRefreshToken(user.id, tokens.refreshToken);
        return {
            ...tokens,
            user
        }
    } catch (error) {
        console.error('Error during registration:', error);
        throw new InternalServerErrorException('Registration failed');
    }
  }

    private async updateRefreshToken(id: string, refreshToken: string): Promise<void> {
        await this.prisma.user.update({
            where: { id },
            data: { refreshToken },
        });
    }

    private async generateTokens(id: string, email: string): Promise<{ accessToken: string; refreshToken: string }> {
         const payload = { sub: id, email };
         const refreshId = randomBytes(16).toString('hex');
         const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(payload, { expiresIn: '15m' }),
            this.jwtService.signAsync({...payload, refreshId}, { expiresIn: '7d' })
         ])
         return { accessToken, refreshToken };
    }

    async refreshToken(userId: string): Promise<AuthResponseDto> {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                role: true,
                password: false,
            },
        });

        if (!user) {
            throw new UnauthorizedException('User not found');
        }

        const tokens = await this.generateTokens(user.id, user.email);
        await this.updateRefreshToken(user.id, tokens.refreshToken);
        return {
            ...tokens,
            user
        }
    }

    async logout(userId: string): Promise<void> {
        await this.prisma.user.update({
            where: { id: userId },
            data: { refreshToken: null },
        })
    }

    async login(loginDto: LoginDto):Promise<AuthResponseDto> {
        const { email, password } = loginDto;

        const user = await this.prisma.user.findUnique({
            where: {email}
        });

        if (!user || !(await bcrypt.compare(password, user.password))) {
            throw new UnauthorizedException('Invalid credentials');
        }

        const tokens = await this.generateTokens(user.id, user.email);
        await this.updateRefreshToken(user.id, tokens.refreshToken);
        return {
            ...tokens,
            user
        }
    }

}
