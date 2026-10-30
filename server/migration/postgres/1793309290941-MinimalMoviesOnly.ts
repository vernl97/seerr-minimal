import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MinimalMoviesOnly1793309290941 implements MigrationInterface {
  name = 'MinimalMoviesOnly1793309290941';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Tables for TV, issues, watchlists, blocklist, discover sliders and
    // override rules have no entity anymore; generate does not drop them
    for (const table of [
      'season_request',
      'season',
      'issue_comment',
      'issue',
      'watchlist',
      'blocklist',
      'discover_slider',
      'override_rule',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }
    await queryRunner.query(
      `DROP INDEX "public"."IDX_41a289eb1fa489c1bc6f38d9c3"`
    );
    await queryRunner.query(
      `ALTER TABLE "user_settings" DROP COLUMN "watchlistSyncMovies"`
    );
    await queryRunner.query(
      `ALTER TABLE "user_settings" DROP COLUMN "watchlistSyncTv"`
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "jellyfinUsername"`
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "jellyfinUserId"`);
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "jellyfinDeviceId"`
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "jellyfinAuthToken"`
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "tvQuotaLimit"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "tvQuotaDays"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "avatarETag"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "avatarVersion"`);
    await queryRunner.query(
      `ALTER TABLE "media_request" DROP COLUMN "languageProfileId"`
    );
    await queryRunner.query(
      `ALTER TABLE "media" DROP CONSTRAINT "UQ_41a289eb1fa489c1bc6f38d9c3c"`
    );
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "tvdbId"`);
    await queryRunner.query(
      `ALTER TABLE "media" DROP COLUMN "lastSeasonChange"`
    );
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "ratingKey"`);
    await queryRunner.query(`ALTER TABLE "media" DROP COLUMN "ratingKey4k"`);
    await queryRunner.query(
      `ALTER TABLE "media" DROP COLUMN "jellyfinMediaId"`
    );
    await queryRunner.query(
      `ALTER TABLE "media" DROP COLUMN "jellyfinMediaId4k"`
    );
  }

  // The dropped tables and their data are not restored
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "media" ADD "jellyfinMediaId4k" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media" ADD "jellyfinMediaId" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media" ADD "ratingKey4k" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media" ADD "ratingKey" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "media" ADD "lastSeasonChange" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`
    );
    await queryRunner.query(`ALTER TABLE "media" ADD "tvdbId" integer`);
    await queryRunner.query(
      `ALTER TABLE "media" ADD CONSTRAINT "UQ_41a289eb1fa489c1bc6f38d9c3c" UNIQUE ("tvdbId")`
    );
    await queryRunner.query(
      `ALTER TABLE "media_request" ADD "languageProfileId" integer`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "avatarVersion" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "avatarETag" character varying`
    );
    await queryRunner.query(`ALTER TABLE "user" ADD "tvQuotaDays" integer`);
    await queryRunner.query(`ALTER TABLE "user" ADD "tvQuotaLimit" integer`);
    await queryRunner.query(
      `ALTER TABLE "user" ADD "jellyfinAuthToken" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "jellyfinDeviceId" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "jellyfinUserId" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "jellyfinUsername" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "user_settings" ADD "watchlistSyncTv" boolean`
    );
    await queryRunner.query(
      `ALTER TABLE "user_settings" ADD "watchlistSyncMovies" boolean`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_41a289eb1fa489c1bc6f38d9c3" ON "media" ("tvdbId") `
    );
  }
}
