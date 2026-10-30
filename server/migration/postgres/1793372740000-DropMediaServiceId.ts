import type { MigrationInterface, QueryRunner } from 'typeorm';

// With a single Radarr server the per-media server id carries nothing
export class DropMediaServiceId1793372740000 implements MigrationInterface {
  name = 'DropMediaServiceId1793372740000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "serviceId"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "media" ADD "serviceId" integer`);
  }
}
