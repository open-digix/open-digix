import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MaterialsModule } from '../materials/materials.module';
import { AppShareAccessController } from './app-share-access.controller';
import { AppShareAccessService } from './app-share-access.service';
import { AppShareController } from './app-share.controller';
import { AppShareRepository } from './app-share.repository';
import { AppShareService } from './app-share.service';

@Module({
  imports: [IdentityModule, MaterialsModule],
  controllers: [AppShareController, AppShareAccessController],
  providers: [AppShareRepository, AppShareService, AppShareAccessService],
})
export class AppShareModule {}
