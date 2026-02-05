import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global() // rendre visible ce module globalement
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
