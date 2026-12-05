import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceRepository } from './attendance.repository';
import { AttendanceService } from './attendance.service';
import {
  EMPLOYEE_PROJECTION_SOURCE,
  EmployeeSourceAdapter,
  UnavailableEmployeeSource,
} from './attendance.source';

/**
 * Deliberately not registered in AppModule until the integration PR registers
 * the published catalog feature, migration and revocable Employee grant.
 */
@Module({
  controllers: [AttendanceController],
  providers: [
    AttendanceRepository,
    AttendanceService,
    EmployeeSourceAdapter,
    {
      provide: EMPLOYEE_PROJECTION_SOURCE,
      useClass: UnavailableEmployeeSource,
    },
  ],
})
export class AttendanceModule {}
