import type { MigrationInterface, QueryRunner } from 'typeorm';

// Only the owner's Plex token is used; drop the ones stored for everyone else
export class ClearUnusedPlexTokens1794000000000 implements MigrationInterface {
  name = 'ClearUnusedPlexTokens1794000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "user" SET "plexToken" = NULL WHERE "id" != 1`
    );
  }

  public async down(): Promise<void> {
    // The tokens are gone; nothing to restore
  }
}
