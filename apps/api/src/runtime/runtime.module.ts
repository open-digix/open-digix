import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { IdentityModule } from '../identity/identity.module';
import { RuntimeController } from './runtime.controller';
import { RuntimeRepository } from './runtime.repository';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import { RuntimeService } from './runtime.service';

@Module({
  imports: [CatalogModule, IdentityModule],
  controllers: [RuntimeController],
  providers: [RuntimeRepository, RuntimeDashboardRepository, RuntimeService],
})
export class RuntimeModule {}
