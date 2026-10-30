import Media from '@server/entity/Media';
import { MediaRequest } from '@server/entity/MediaRequest';
import { Session } from '@server/entity/Session';
import { User } from '@server/entity/User';
import { MediaRequestSubscriber } from '@server/subscriber/MediaRequestSubscriber';
import { MediaSubscriber } from '@server/subscriber/MediaSubscriber';
import type { DataSourceOptions, EntityTarget, Repository } from 'typeorm';
import { DataSource } from 'typeorm';

const entities = [Media, MediaRequest, Session, User];

const subscribers = [MediaRequestSubscriber, MediaSubscriber];

const logging = process.env.DB_LOG_QUERIES?.toLowerCase() === 'true';

const database = process.env.CONFIG_DIRECTORY
  ? `${process.env.CONFIG_DIRECTORY}/db/db.sqlite3`
  : 'config/db/db.sqlite3';

const testConfig: DataSourceOptions = {
  type: 'sqlite',
  database: ':memory:',
  synchronize: true,
  dropSchema: true,
  logging,
  entities,
  migrations: ['server/migration/**/*.ts'],
  subscribers,
};

const devConfig: DataSourceOptions = {
  type: 'sqlite',
  database,
  synchronize: true,
  migrationsRun: false,
  logging,
  enableWAL: true,
  entities,
  migrations: ['server/migration/**/*.ts'],
  subscribers,
};

const prodConfig: DataSourceOptions = {
  type: 'sqlite',
  database,
  synchronize: false,
  migrationsRun: false,
  logging,
  enableWAL: true,
  entities,
  migrations: ['dist/migration/**/*.js'],
  subscribers,
};

function getDataSource(): DataSourceOptions {
  if (process.env.NODE_ENV === 'test') {
    return testConfig;
  } else if (process.env.NODE_ENV === 'production') {
    return prodConfig;
  }
  return devConfig;
}

const dataSource = new DataSource(getDataSource());

export const getRepository = <Entity extends object>(
  target: EntityTarget<Entity>
): Repository<Entity> => {
  return dataSource.getRepository(target);
};

export default dataSource;
