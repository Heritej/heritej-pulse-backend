import config from './jest.config.mjs';

export default {
  ...config,
  projects: [
    {
      ...config.projects[1],
      displayName: 'postgres',
      testMatch: ['<rootDir>/test/postgres/**/*.spec.ts'],
    },
  ],
};
