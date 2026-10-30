import type { MigrationInterface, QueryRunner } from 'typeorm';

const MEDIA_INDEXES = [
  `CREATE INDEX "IDX_7157aad07c73f6a6ae3bbd5ef5" ON "media" ("tmdbId") `,
  `CREATE INDEX "IDX_7ff2d11f6a83cb52386eaebe74" ON "media" ("imdbId") `,
  `CREATE INDEX "IDX_c730c2d67f271a372c39a07b7e" ON "media" ("status") `,
  `CREATE INDEX "IDX_f8233358694d1677a67899b90a" ON "media" ("tmdbId", "mediaType") `,
];

const dropMediaIndexes = async (queryRunner: QueryRunner) => {
  await queryRunner.query(`DROP INDEX "IDX_7157aad07c73f6a6ae3bbd5ef5"`);
  await queryRunner.query(`DROP INDEX "IDX_7ff2d11f6a83cb52386eaebe74"`);
  await queryRunner.query(`DROP INDEX "IDX_c730c2d67f271a372c39a07b7e"`);
  await queryRunner.query(`DROP INDEX "IDX_f8233358694d1677a67899b90a"`);
};

// With a single Radarr server the per-media server id carries nothing
export class DropMediaServiceId1793372679753 implements MigrationInterface {
  name = 'DropMediaServiceId1793372679753';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await dropMediaIndexes(queryRunner);
    await queryRunner.query(
      `CREATE TABLE "temporary_media" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, "mediaType" varchar NOT NULL, "tmdbId" integer NOT NULL, "imdbId" varchar, "status" integer NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updatedAt" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "mediaAddedAt" datetime DEFAULT (CURRENT_TIMESTAMP), "externalServiceId" integer, "externalServiceSlug" varchar)`
    );
    await queryRunner.query(
      `INSERT INTO "temporary_media"("id", "mediaType", "tmdbId", "imdbId", "status", "createdAt", "updatedAt", "mediaAddedAt", "externalServiceId", "externalServiceSlug") SELECT "id", "mediaType", "tmdbId", "imdbId", "status", "createdAt", "updatedAt", "mediaAddedAt", "externalServiceId", "externalServiceSlug" FROM "media"`
    );
    await queryRunner.query(`DROP TABLE "media"`);
    await queryRunner.query(`ALTER TABLE "temporary_media" RENAME TO "media"`);
    for (const index of MEDIA_INDEXES) {
      await queryRunner.query(index);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await dropMediaIndexes(queryRunner);
    await queryRunner.query(`ALTER TABLE "media" RENAME TO "temporary_media"`);
    await queryRunner.query(
      `CREATE TABLE "media" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, "mediaType" varchar NOT NULL, "tmdbId" integer NOT NULL, "imdbId" varchar, "status" integer NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updatedAt" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "mediaAddedAt" datetime DEFAULT (CURRENT_TIMESTAMP), "serviceId" integer, "externalServiceId" integer, "externalServiceSlug" varchar)`
    );
    await queryRunner.query(
      `INSERT INTO "media"("id", "mediaType", "tmdbId", "imdbId", "status", "createdAt", "updatedAt", "mediaAddedAt", "externalServiceId", "externalServiceSlug") SELECT "id", "mediaType", "tmdbId", "imdbId", "status", "createdAt", "updatedAt", "mediaAddedAt", "externalServiceId", "externalServiceSlug" FROM "temporary_media"`
    );
    await queryRunner.query(`DROP TABLE "temporary_media"`);
    for (const index of MEDIA_INDEXES) {
      await queryRunner.query(index);
    }
  }
}
