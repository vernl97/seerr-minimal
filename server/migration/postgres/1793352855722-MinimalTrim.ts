import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MinimalTrim1793352855722 implements MigrationInterface {
  name = 'MinimalTrim1793352855722';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Per-user settings only held language, region and notification
    // options, and push subscriptions fed web push; neither has an entity
    // anymore and generate does not drop them
    await queryRunner.query(
      `DROP TABLE IF EXISTS "user_push_subscription" CASCADE`
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "user_settings" CASCADE`);
    // 4K requests would otherwise turn into duplicate regular requests
    await queryRunner.query(`DELETE FROM "media_request" WHERE "is4k" = true`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5d6218de4f547909391a5c1347"`
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "resetPasswordGuid"`
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "recoveryLinkExpirationDate"`
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "movieQuotaLimit"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "movieQuotaDays"`);
    await queryRunner.query(`ALTER TABLE "media_request" DROP COLUMN "is4k"`);
    await queryRunner.query(
      `ALTER TABLE "media_request" DROP COLUMN "serverId"`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" DROP COLUMN "profileId"`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" DROP COLUMN "rootFolder"`
    );
    await queryRunner.query(`ALTER TABLE "media_request" DROP COLUMN "tags"`);
    await queryRunner.query(
      `ALTER TABLE "media_request" DROP COLUMN "ignoreQuota"`
    );
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "status4k"`);
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "serviceId4k"`);
    await queryRunner.query(
      `ALTER TABLE "media" DROP COLUMN "externalServiceId4k"`
    );
    await queryRunner.query(
      `ALTER TABLE "media" DROP COLUMN "externalServiceSlug4k"`
    );
  }

  // The dropped tables and their data are not restored
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "media" ADD "externalServiceSlug4k" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media" ADD "externalServiceId4k" integer`
    );
    await queryRunner.query(`ALTER TABLE "media" ADD "serviceId4k" integer`);
    await queryRunner.query(
      `ALTER TABLE "media" ADD "status4k" integer NOT NULL DEFAULT '1'`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "ignoreQuota" boolean NOT NULL DEFAULT false`
    );
    await queryRunner.query(`ALTER TABLE "media_request" ADD "tags" text`);
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "rootFolder" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "profileId" integer`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "serverId" integer`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "is4k" boolean NOT NULL DEFAULT false`
    );
    await queryRunner.query(`ALTER TABLE "user" ADD "movieQuotaDays" integer`);
    await queryRunner.query(`ALTER TABLE "user" ADD "movieQuotaLimit" integer`);
    await queryRunner.query(
      `ALTER TABLE "user" ADD "recoveryLinkExpirationDate" TIMESTAMP WITH TIME ZONE`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "resetPasswordGuid" character varying`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5d6218de4f547909391a5c1347" ON "media" ("status4k") `
    );
  }
}
